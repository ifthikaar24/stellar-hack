import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { KitEventType, Networks } from "@creit.tech/stellar-wallets-kit/types";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { HanaModule } from "@creit.tech/stellar-wallets-kit/modules/hana";
import { LobstrModule } from "@creit.tech/stellar-wallets-kit/modules/lobstr";
import { RabetModule } from "@creit.tech/stellar-wallets-kit/modules/rabet";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { UserError } from "./errors.ts";

/** Error code wallets use when the user declines (SEP-43). */
const REJECTED = -4;

StellarWalletsKit.init({
  network: Networks.TESTNET,
  modules: [
    new VarialModule(),
    new xBullModule(),
    new AlbedoModule(),
    new LobstrModule(),
    new RabetModule(),
    new HanaModule(),
  ],
});

/** Calls back with the connected address, now and whenever it changes. */
export function watchAddress(callback: (address: string | null) => void): () => void {
  const stopUpdates = StellarWalletsKit.on(KitEventType.STATE_UPDATED, ({ payload }) =>
    callback(payload.address ?? null),
  );
  const stopDisconnects = StellarWalletsKit.on(KitEventType.DISCONNECT, () => callback(null));
  return () => {
    stopUpdates();
    stopDisconnects();
  };
}

/** Opens the wallet picker. Does nothing if the user closes it. */
export async function connect(): Promise<void> {
  try {
    await StellarWalletsKit.authModal();
  } catch (error) {
    const { message = "" } = error as { message?: string };
    if (/closed/i.test(message)) return;
    if (isRejection(error)) throw new UserError("rejected", "You declined the connection in your wallet.");
    throw new UserError("wallet", `Your wallet could not connect. ${message}`.trim());
  }
}

export const disconnect = () => StellarWalletsKit.disconnect();

export async function sign(xdr: string, address: string, networkPassphrase: string): Promise<string> {
  await requireNetwork(networkPassphrase);
  try {
    return (await StellarWalletsKit.signTransaction(xdr, { address, networkPassphrase })).signedTxXdr;
  } catch (error) {
    if (isRejection(error)) {
      throw new UserError("rejected", "You declined the transaction in your wallet. Nothing was charged.");
    }
    const { message = "" } = error as { message?: string };
    throw new UserError("wallet", `Your wallet could not sign. ${message}`.trim());
  }
}

async function requireNetwork(networkPassphrase: string) {
  let current: string | undefined;
  try {
    current = (await StellarWalletsKit.getNetwork()).networkPassphrase;
  } catch {
    return; // Some wallets cannot report their network. They are told it when signing.
  }
  if (current && current !== networkPassphrase) {
    throw new UserError("wrong_network", "Your wallet is on another network. Switch it to Testnet and try again.");
  }
}

function isRejection(error: unknown): boolean {
  const { code, message = "" } = error as { code?: number; message?: string };
  return code === REJECTED || /reject|declin|denied|cancel/i.test(message);
}
