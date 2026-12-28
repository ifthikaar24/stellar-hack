/**
 * Drives the web app in Chrome against testnet, from an empty wallet to an
 * opened pack. It also declines one signature and breaks one reveal on purpose.
 *
 * The page talks to a stand-in for the Varial extension, which answers the same
 * window messages and signs with a throwaway key.
 *
 * Needs Google Chrome. Set SCREENSHOTS to a folder to save pictures.
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { type Page, chromium } from "playwright-core";
import { createServer } from "vite";
import { createApp } from "../server/src/app.ts";
import { connect } from "../server/src/chain.ts";
import { config } from "../server/src/config.ts";
import { PASSPHRASE } from "../shared/submit.ts";

const buyer = Keypair.random();
let declineNext = false;

function answerWallet(request: { type: string; transactionXdr?: string }) {
  switch (request.type) {
    case "REQUEST_CONNECTION_STATUS":
      return { isConnected: true };
    case "REQUEST_ACCESS":
    case "REQUEST_PUBLIC_KEY":
      return { publicKey: buyer.publicKey() };
    case "REQUEST_NETWORK_DETAILS":
      return { networkDetails: { network: "TESTNET", networkPassphrase: PASSPHRASE } };
    case "SUBMIT_TRANSACTION": {
      if (declineNext) {
        declineNext = false;
        return { apiError: { code: -4, message: "The user rejected this request." } };
      }
      const tx = TransactionBuilder.fromXdr(request.transactionXdr!, PASSPHRASE);
      tx.sign(buyer);
      return { signedTransaction: tx.toXdr(), signerAddress: buyer.publicKey() };
    }
    default:
      return { apiError: { code: -1, message: `Unexpected request ${request.type}` } };
  }
}

async function installWallet(page: Page) {
  await page.exposeFunction("answerWallet", answerWallet);
  await page.addInitScript(() => {
    window.addEventListener("message", async ({ data }) => {
      if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const answer = await (window as any).answerWallet(data);
      window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: data.messageId, ...answer }, "*");
    });
  });
}

const chain = connect(config);
const api = createApp(config, chain).listen(0);
await new Promise((resolve) => api.once("listening", resolve));
const vite = await createServer({
  root: new URL("../web", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"),
  logLevel: "error",
  server: { port: 0, proxy: { "/api": `http://localhost:${(api.address() as AddressInfo).port}` } },
});
await vite.listen();
const browser = await chromium.launch({ channel: "chrome" });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.setDefaultTimeout(45_000);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await installWallet(page);

  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const shoot = async (name: string) => {
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png`, fullPage: true });
  };

  await page.goto(vite.resolvedUrls!.local[0]);
  await button("Connect wallet").waitFor();
  await shoot("1-shop");
  await button("Connect wallet").click();
  await page.getByText("Varial", { exact: true }).click();

  await button("Get test XLM").click();
  await button("Accept mUSDC and mTSLA").waitFor();
  declineNext = true;
  await button("Accept mUSDC and mTSLA").click();
  await page.getByText("You declined the transaction").waitFor();
  console.log("Declined signature: explained, nothing charged");
  await shoot("2-declined");
  await button("Accept mUSDC and mTSLA").click();
  await button("Get 100 test mUSDC").click();
  await button("Buy a pack for 10 mUSDC").waitFor();
  console.log("New wallet: funded, trustlines added, mUSDC received");

  await page.route("**/api/reveal", (route) => route.abort(), { times: 1 });
  await button("Buy a pack for 10 mUSDC").click();
  await button("Retry").waitFor();
  await shoot("3-reveal-failed");
  await button("Retry").click();
  await button("Tear it open").waitFor();
  console.log("Failed reveal: offered a retry, and the retry worked");
  await shoot("4-ready");
  await button("Tear it open").click();
  await page.waitForTimeout(500);
  await shoot("5-tearing");
  await page.getByText(/You pulled a/).waitFor();
  await page.waitForTimeout(1500);
  await shoot("6-card");
  const link = await page.getByRole("link", { name: "View the transaction" }).getAttribute("href");
  assert.match(link!, /\/tx\/[0-9a-f]{64}$/);

  const shown = parseFloat(await page.locator(".card-amount").innerText());
  const held = await chain.balance(buyer.publicKey(), config.stock);
  assert.equal(held, BigInt(Math.round(shown * 1e7)));
  console.log(`Card shows ${shown} mTSLA, which matches the wallet's balance on chain`);

  await button("Done").click();
  await button("Collection").click();
  await page.getByText(`${shown} mTSLA`).first().waitFor();
  await shoot("7-collection");
  await page.reload();
  await button("Disconnect").waitFor();
  console.log("Reload: still connected");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Buy a pack for 10 mUSDC").waitFor();
  await shoot("8-phone");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, "the phone layout overflows");
  assert.deepEqual(problems, []);
  console.log("Passed");
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (process.env.SCREENSHOTS) await page?.screenshot({ path: `${process.env.SCREENSHOTS}/failure.png` });
  throw error;
} finally {
  await browser.close();
  await vite.close();
  api.close();
}
