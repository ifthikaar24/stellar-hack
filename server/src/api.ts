import { StrKey } from "@stellar/stellar-sdk";
import express, { type ErrorRequestHandler } from "express";
import { type ContractPack, Status } from "../../shared/contract.ts";
import { STOCKS, type StockCode, TIERS, type TierName, UNIT, formatAmount } from "../../shared/stocks.ts";
import { PASSPHRASE } from "../../shared/submit.ts";
import type { Chain } from "./chain.ts";
import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { RateLimiter } from "./limiter.ts";

const FAUCET_AMOUNT = 100n;
const MINUTE = 60_000;
const MAX_U64 = 2n ** 64n - 1n;

type PublicConfig = Pick<Config, "trustProxy" | "rpcUrl" | "contractId" | "usdc" | "stocks">;

interface Reveal {
  packId: string;
  /** `amount` is in shares, as a decimal string. */
  cards: { stock: StockCode; tier: TierName; amount: string }[];
  txHash: string | null;
}

function parsePackId(value: unknown): bigint {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text === "string" && /^\d{1,20}$/.test(text)) {
    const id = BigInt(text);
    if (id > 0n && id <= MAX_U64) return id;
  }
  throw new ApiError(400, "invalid_pack_id", "packId must be a positive whole number.");
}

export function createApp(config: PublicConfig, chain: Chain) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(express.json({ limit: "1kb" }));

  const faucetByIp = new RateLimiter(10, 60 * MINUTE);
  const faucetInFlight = new Set<string>();
  const revealsInFlight = new Map<bigint, Promise<Reveal>>();

  app.get("/api/config", (_req, res) => {
    res.json({
      rpcUrl: config.rpcUrl,
      networkPassphrase: PASSPHRASE,
      contractId: config.contractId,
      usdc: { code: config.usdc.code, issuer: config.usdc.issuer },
      stocks: config.stocks.map(({ code, issuer }) => ({ code, issuer })),
    });
  });

  app.post("/api/faucet", async (req, res) => {
    const address: unknown = req.body?.address;
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
      throw new ApiError(400, "invalid_address", "address must be a Stellar account address (G...).");
    }
    if (faucetInFlight.has(address)) {
      throw new ApiError(429, "rate_limited", "Your test mUSDC is already on its way.");
    }
    faucetInFlight.add(address);
    try {
      const balance = await chain.balance(address, config.usdc);
      if (balance === null) {
        throw new ApiError(409, "missing_trustline", "Accept mUSDC in your wallet first.");
      }
      if (balance >= FAUCET_AMOUNT * UNIT) {
        throw new ApiError(429, "balance_too_high", `You already have ${FAUCET_AMOUNT} mUSDC or more.`);
      }
      if (!faucetByIp.allow(req.ip ?? "unknown")) {
        throw new ApiError(429, "rate_limited", "Too many faucet requests. Try again in an hour.");
      }
      const txHash = await chain.sendUsdc(address, FAUCET_AMOUNT.toString());
      res.json({ amount: FAUCET_AMOUNT.toString(), txHash });
    } finally {
      faucetInFlight.delete(address);
    }
  });

  async function settled(packId: bigint, pack: ContractPack): Promise<Reveal> {
    if (pack.status === Status.Refunded) {
      throw new ApiError(409, "refunded", "This pack was refunded.");
    }
    return toReveal(packId, pack, await chain.findRevealTx(packId, pack));
  }

  async function reveal(packId: bigint): Promise<Reveal> {
    const pack = await chain.getPack(packId);
    if (!pack) throw new ApiError(404, "pack_not_found", "There is no pack with this ID.");
    if (pack.status !== Status.Pending) return settled(packId, pack);

    const [info, ledger, ...balances] = await Promise.all([
      chain.info(),
      chain.latestLedger(),
      ...config.stocks.map((stock) => chain.balance(pack.buyer, stock)),
    ]);
    if (ledger >= pack.bought_at + info.refund_timeout) {
      throw new ApiError(409, "reveal_expired", "This pack was not revealed in time. You can refund it.");
    }
    if (balances.includes(null)) {
      throw new ApiError(409, "missing_trustline", "Accept all three mock stocks in your wallet, then retry.");
    }

    try {
      const revealed = await chain.reveal(packId);
      return toReveal(packId, revealed.pack, revealed.txHash);
    } catch (error) {
      // The transaction may have landed even though we lost track of it.
      const latest = await chain.getPack(packId);
      if (latest && latest.status !== Status.Pending) return settled(packId, latest);
      throw error;
    }
  }

  // Anyone may ask for any pack: the outcome is random and always goes to the buyer.
  app.post("/api/reveal", async (req, res) => {
    const packId = parsePackId(req.body?.packId);
    let pending = revealsInFlight.get(packId);
    if (!pending) {
      pending = reveal(packId).finally(() => revealsInFlight.delete(packId));
      revealsInFlight.set(packId, pending);
    }
    res.json(await pending);
  });

  app.use("/api", () => {
    throw new ApiError(404, "not_found", "No such endpoint.");
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
    } else if (error?.expose && error.status < 500) {
      // Raised by express.json() for malformed or oversized bodies.
      res.status(error.status).json({ error: { code: "bad_request", message: "The request body is not valid." } });
    } else {
      console.error(error);
      const message = "The Stellar network did not confirm this. It is safe to try again.";
      res.status(502).json({ error: { code: "network_error", message } });
    }
  };
  app.use(onError);

  return app;
}

function toReveal(packId: bigint, pack: ContractPack, txHash: string | null): Reveal {
  return {
    packId: packId.toString(),
    cards: pack.cards
      .filter((card) => card.tier > 0)
      .map((card) => ({
        stock: STOCKS[card.stock].code,
        tier: TIERS[card.tier - 1].name,
        amount: formatAmount(card.amount),
      })),
    txHash,
  };
}
