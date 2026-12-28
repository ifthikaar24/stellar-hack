/**
 * Drives the web app in Chrome against testnet: the free sample, then an empty
 * wallet buying and opening a pack and a single card. It declines one signature
 * and breaks two draws on purpose. `--refund` also refunds one from the page,
 * which takes about five more minutes.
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

declare global {
  interface Window {
    answerWallet: (request: unknown) => Promise<object>;
  }
}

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
      const answer = await window.answerWallet(data);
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

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const menu = (name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
  const shoot = async (name: string) => {
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
  };
  const failNextReveal = () => page.route("**/api/reveal", (route) => route.abort(), { times: 1 });
  /** What every card opened so far should add up to, per asset. */
  const totals = new Map<string, bigint>();
  let opened = 0;
  const revealLinks: string[] = [];

  /** Tap the pack on the stage and add up what the page says was in it. */
  async function openPack(sizes: number[]) {
    await button("Tap to open your pack").click();
    const result = page.getByText(/^Now in your wallet:/);
    await result.waitFor();
    const text = await result.innerText();
    const cards = text.replace("Now in your wallet: ", "").split(", ");
    assert.ok(sizes.includes(cards.length), text);
    assert.equal(await page.locator(".stage").getAttribute("data-cards"), String(cards.length));
    opened += cards.length;
    for (const [amount, code] of cards.map((card) => card.split(" "))) {
      totals.set(code, (totals.get(code) ?? 0n) + BigInt(Math.round(Number(amount) * 1e7)));
    }
    const link = await page.getByRole("link", { name: "View the transaction" }).getAttribute("href");
    assert.match(link!, /\/tx\/[0-9a-f]{64}$/);
    revealLinks.push(link!);
    await shoot(`opened-${cards.length}`);
    assert.ok(await button("Done").evaluate((element) => element === document.activeElement), "focus is lost");
    await page.keyboard.press("Enter");
    console.log(`  ${text}`);
  }

  await page.goto(vite.resolvedUrls!.local[0]);
  await button("Connect wallet").waitFor();
  await button("Try a free sample pack").press("Enter");
  await page.getByText("These cards are not yours").waitFor();
  await button("Back to the shop").click();
  console.log("Sample: opens without a wallet, by keyboard");

  await menu("Proof").click();
  await page.getByRole("heading", { name: "Latest pulls by everyone" }).waitFor();
  await menu("Pitch").click();
  const dots = page.getByRole("list", { name: "Slides" }).getByRole("button");
  for (let slide = 1; slide < (await dots.count()); slide++) {
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(
      (n) => document.querySelectorAll(".deck-controls li button")[n].ariaCurrent === "true",
      slide,
    );
  }
  await button("Go to the shop").click();
  await page.getByRole("heading", { name: "Pick your pack" }).waitFor();
  console.log("Pitch: the keys reach every slide");
  await menu("Collection").click();
  await page.getByText("Connect your wallet to see the cards").waitFor();
  await button("Connect wallet").click();
  await page.getByText("Varial", { exact: true }).click();
  await page.getByText("No cards yet").waitFor();
  await shoot("collection-empty");
  console.log("Collection: connects a wallet, and starts empty");
  await menu("Proof").click();
  await page.getByText("You have not opened a pack yet").waitFor();
  await button("Go to the shop").click();
  await button("Get test XLM").click();
  await button("Accept the test assets").waitFor();
  declineNext = true;
  await button("Accept the test assets").click();
  await page.getByText("You declined the transaction").waitFor();
  console.log("Declined signature: explained, nothing charged");
  await button("Accept the test assets").click();
  await button("Get 100 test mUSDC").click();
  await button("Buy a pack").waitFor();
  console.log("New wallet: funded, assets accepted, mUSDC received");

  console.log("Pack, after a failed draw and a retry:");
  await failNextReveal();
  await button("Buy a pack").click();
  await button("Try again").waitFor();
  await shoot("draw-failed");
  await button("Try again").click();
  await openPack([2, 3]);

  console.log("Single card, set aside and opened from the collection:");
  await page.getByText("Single card").click();
  await failNextReveal();
  await button("Buy a single card").click();
  await button("Open it later").click();
  await menu("Collection (1 to open)").click();
  await shoot("collection-pending");
  await button("Open").click();
  await openPack([1]);

  for (const asset of config.stocks) {
    assert.equal(await chain.balance(buyer.publicKey(), asset), totals.get(asset.code) ?? 0n, asset.code);
  }
  console.log("The wallet holds exactly what the cards showed");
  await menu("Collection").click();
  await page.locator(".binder .card").first().waitFor();
  const tiers = page.getByRole("group", { name: "Show cards by tier" }).getByRole("button");
  const counts = (await tiers.locator("strong").allInnerTexts()).map(Number);
  assert.equal(counts[0], opened);
  assert.equal(
    counts.slice(1).reduce((sum, count) => sum + count),
    opened,
    "tier counts do not add up",
  );
  await shoot("collection");
  const tier = counts.findIndex((count, index) => index > 0 && count > 0);
  await tiers.nth(tier).click();
  await page.waitForFunction((count) => document.querySelectorAll(".binder .card").length === count, counts[tier]);
  await shoot("collection-tier");
  // Every card leads to the transaction that really drew it.
  const proof = page.locator(".binder").getByRole("link", { name: "View transaction" });
  await proof.first().waitFor();
  const proven = await proof.first().getAttribute("href");
  assert.ok(revealLinks.includes(proven!), `${proven} is not one of the reveals`);
  console.log("Collection: counts every card by tier, and filters by one");

  if (process.argv.includes("--refund")) {
    await menu("Shop").click();
    await page.getByText("Single card").click();
    await failNextReveal();
    await button("Buy a single card").click();
    await button("Open it later").click();
    await menu("Collection (1 to open)").click();
    console.log("Waiting about five minutes for the refund to open...");
    await button("Refund 10 mUSDC").click({ timeout: 8 * 60_000 });
    await page.getByText(/^Refunded: Single/).waitFor();
    assert.equal(await chain.balance(buyer.publicKey(), config.usdc), 650_000_000n);
    console.log("Refund: 10 mUSDC returned");
  }

  await menu("Proof").click();
  const latest = page.getByRole("list", { name: "Your latest pulls" });
  for (const link of revealLinks) await latest.locator(`a[href="${link}"]`).waitFor();
  await shoot("proof");
  assert.equal(await latest.getByRole("link").count(), revealLinks.length, "the list holds pulls by others");
  console.log("Proof: shows only this wallet's pulls, linked to the same transactions");

  await page.reload();
  await button("Disconnect").waitFor();
  await latest.waitFor();
  assert.equal(new URL(page.url()).pathname, "/proof");
  console.log("Reload: still connected, on the same page");
  await menu("Collection").click();
  await page.goBack();
  await latest.waitFor();
  await menu("Shop").click();
  assert.equal(new URL(page.url()).pathname, "/");
  console.log("Addresses: every page has one, and Back works");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Buy a pack").waitFor();
  await shoot("phone");
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    const header = (await page.getByRole("navigation").boundingBox())!;
    const title = (await page.locator(".hero h1").boundingBox())!;
    assert.ok(header.y + header.height <= title.y, `the header covers the headline at ${width} pixels`);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360, "the phone layout overflows");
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
