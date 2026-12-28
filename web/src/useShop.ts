import { useCallback, useEffect, useRef, useState } from "react";
import { type Reveal, claimUsdc, fetchConfig, revealPack } from "./api.ts";
import { messageOf } from "./errors.ts";
import type { Account, Pack, Product, Shop } from "./flow.ts";
import { type Stellar, createStellar } from "./stellar.ts";
import { watchAddress } from "./wallet.ts";

const REFRESH_MS = 15_000;

/** The pack on the stage, from purchase until the user moves on. */
export interface Opening {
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
  const [packs, setPacks] = useState<Pack[]>([]);
  const [opening, setOpening] = useState<Opening | null>(null);
  /** What the app is waiting for, shown on the main button. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const current = useRef(address);
  current.current = address;

  const refresh = useCallback(async () => {
    try {
      stellar.current ??= createStellar(await fetchConfig(), () => setBusy("Confirming on Stellar…"));
      const chain = stellar.current;
      const nextShop = await chain.shop();
      setShop(nextShop);
      if (address) {
        const [nextAccount, nextPacks] = await Promise.all([
          chain.account(address),
          chain.packs(address, nextShop.packs_sold),
        ]);
        // Ignore the answer if the user switched wallets meanwhile.
        if (current.current !== address) return;
        setAccount(nextAccount);
        setPacks(nextPacks);
      }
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
        setPacks([]);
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

  return {
    address,
    shop,
    account,
    packs,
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
