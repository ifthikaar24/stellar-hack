import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "../../shared/contract.ts";
import { type Reveal, claimUsdc, fetchConfig, revealPack } from "./api.ts";
import { messageOf } from "./errors.ts";
import type { Account, Pack, Shop } from "./flow.ts";
import { type Stellar, createStellar } from "./stellar.ts";
import { watchAddress } from "./wallet.ts";

const REFRESH_MS = 15_000;

/** The pack on the stage, from purchase until the user moves on. */
interface Opening {
  packId: bigint;
  product: Product;
  reveal: Reveal | null;
  error: string | null;
}

export function useShop() {
  const stellar = useRef<Stellar | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  /** Everyone's recent packs, newest first. Null until they are loaded. */
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [contractId, setContractId] = useState<string | null>(null);
  const [opening, setOpening] = useState<Opening | null>(null);
  /** What the app is waiting for, shown on the main button. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  /** The connected address at this moment, for answers that arrive after a switch. */
  const current = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      if (!stellar.current) {
        const config = await fetchConfig();
        stellar.current = createStellar(config, () => setBusy("Confirming on Stellar…"));
        setContractId(config.contractId);
      }
      const chain = stellar.current;
      const nextShop = await chain.shop();
      setShop(nextShop);
      const [nextAccount, nextPacks] = await Promise.all([
        address ? chain.account(address) : null,
        chain.packs(nextShop.packs_sold),
      ]);
      // Ignore the answer if the user switched wallets meanwhile.
      if (current.current !== address) return;
      setAccount(nextAccount);
      setPacks(nextPacks);
      setLoadError(null);
    } catch (cause) {
      setLoadError(messageOf(cause));
    }
  }, [address]);

  useEffect(
    () =>
      watchAddress((next) => {
        if (next === current.current) return;
        current.current = next;
        setAddress(next);
        setAccount(null);
        setOpening(null);
        setError(null);
      }),
    [],
  );

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  /** Run one user action at a time, then reload balances from the chain. */
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(messageOf(cause));
    }
    await refresh();
    setBusy(null);
  }

  async function reveal(packId: bigint, product: Product) {
    setOpening({ packId, product, reveal: null, error: null });
    let outcome: Partial<Opening>;
    try {
      outcome = { reveal: await revealPack(packId.toString()) };
    } catch (cause) {
      outcome = { error: messageOf(cause) };
    }
    setOpening((now) => (now?.packId === packId ? { ...now, ...outcome } : now));
    void refresh();
  }

  const findRevealTx = useCallback(
    async (packId: bigint, ledger: number) => (await stellar.current?.findRevealTx(packId, ledger)) ?? null,
    [],
  );

  return {
    address,
    contractId,
    shop,
    account,
    packs,
    myPacks: (packs ?? []).filter((pack) => pack.buyer === address),
    findRevealTx,
    opening,
    busy,
    error,
    loadError,
    refresh,
    run,
    reveal,
    closePack: () => setOpening(null),
    fund: () => run("Getting test XLM…", () => stellar.current!.fund(address!)),
    addTrustlines: () => run("Approve in your wallet…", () => stellar.current!.addTrustlines(address!)),
    claimUsdc: () =>
      run("Sending mUSDC…", async () => {
        await claimUsdc(address!);
      }),
    buy: (product: Product) =>
      run("Approve in your wallet…", async () => {
        const packId = await stellar.current!.buyPack(address!, product);
        void reveal(packId, product);
      }),
    refund: (packId: bigint) =>
      run("Approve in your wallet…", async () => {
        await stellar.current!.refund(address!, packId);
        setOpening((now) => (now?.packId === packId ? null : now));
      }),
  };
}

export type ShopState = ReturnType<typeof useShop>;
