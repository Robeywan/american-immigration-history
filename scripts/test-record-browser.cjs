const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");
const { startPreview } = require("./preview-yearly-index.cjs");

const [build] = process.argv.slice(2);
assert.ok(build, "Specify the generated site directory.");
const statePath = "/state/2004/";
const entry = "#state-NJ-population-estimated-net-international-migration";

async function checkPlain(browser, url) {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(url + statePath);
    assert.equal(await page.locator("#state-table tbody tr").count(), 52);
    assert.ok(await page.locator("#state-table").isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const newJersey = page.locator("#state-table").getByRole("link", { name: "New Jersey", exact: true });
    await newJersey.press("Enter");
    await page.waitForURL(url + statePath + "?view=table#state-NJ");
    const state = page.locator("#state-NJ");
    assert.ok(await state.getByRole("heading", { name: "New Jersey", exact: true }).isVisible());
    const row = state.locator(entry);
    await row.getByRole("link", { name: "Permanent link to Estimated net international migration" }).press("Enter");
    await page.waitForURL(url + statePath + entry);
    assert.ok(await row.isVisible());
    assert.ok((await row.locator(".state-entry-summary").textContent()).includes("40,207"));
    assert.equal(await row.getByRole("list", { name: "Sources" }).getByRole("link").count(), 2);
    const milestone = state.getByRole("link", { name: /Freehold immigrant day laborers/ });
    assert.match(await milestone.getAttribute("href"), /^\/year\/2004\/#milestone-/);

    await page.goto(url + "/sources/");
    assert.equal(await page.locator("#source-results .source-card").count(), 10);
    await page.getByRole("link", { name: "Next", exact: true }).press("Enter");
    await page.waitForURL(url + "/sources/page/2/#register-heading");
    assert.equal(await page.locator("#source-results .source-card").count(), 10);
    const sourceLink = page.locator("#source-results [rel=bookmark]").first();
    const sourcePath = await sourceLink.getAttribute("href");
    await sourceLink.press("Enter");
    await page.waitForURL(url + sourcePath);
    assert.ok(await page.locator(".source-detail .source-summary").isVisible());
    assert.ok(await page.locator(".source-detail .source-title").isVisible());

    await page.goto(url + "/sources/guides/#wave-colonial-early-spanish-florida");
    assert.ok(await page.getByRole("heading", { name: "Early Spanish Florida", exact: true }).isVisible());
    await page.goto(url + "/about/");
    assert.ok(await page.getByRole("heading", { name: "About the Project", exact: true }).isVisible());
  } finally {
    await context.close();
  }
}

async function checkInteractive(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  try {
    const page = await context.newPage();
    await page.goto(url + statePath);
    const map = page.locator(".us-map");
    await map.waitFor();
    assert.equal(await map.locator("a.map-link").count(), 51);
    const mapLink = map.getByRole("link", { name: "NJ · New Jersey", exact: true });
    await mapLink.press("Enter");
    await page.waitForURL(url + statePath + "#state-NJ");
    await page.locator("#state-record-title").filter({ hasText: /^New Jersey$/ }).waitFor();
    assert.equal(await mapLink.getAttribute("aria-current"), "location");
    await page.getByRole("link", { name: "Table view", exact: true }).press("Enter");
    await page.waitForURL(url + statePath + "?view=table#state-table");
    assert.ok(await page.locator("#state-table").isVisible());
    assert.equal(await page.locator("#state-map").isVisible(), false);
    const { violations } = await new AxeBuilder({ page }).include("#state-table").include("#state-NJ").include(".state-view-controls")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    assert.deepEqual(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), []);

    await page.goto(url + "/#state/1990/KY/arrivals-1");
    await page.waitForURL(url + "/state/1990/#legacy-state-KY-arrivals-1");
    const legacy = page.locator("tr").filter({ has: page.locator("#legacy-state-KY-arrivals-1") });
    assert.ok((await legacy.textContent()).includes("Kentucky Refugee Ministries"));
    assert.match(await legacy.getByRole("link", { name: /^Permanent link to / }).getAttribute("href"), /^\/state\/1990\/#state-KY-arrivals-/);

    await page.goto(url + "/#sources");
    await page.waitForURL(url + "/sources/");
    const search = page.getByRole("searchbox", { name: "Search sources", exact: true });
    await search.fill("Albion");
    assert.ok(await page.getByRole("link", { name: /^Permanent link to Albion/ }).isVisible());
    assert.ok(await page.locator("#source-results .source-card").count() <= 10);

    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.goto(url + "/state/1991/#state-KY");
    await page.locator(".us-map").waitFor();
    await page.locator("#state-record-title").filter({ hasText: /^Kentucky$/ }).waitFor();
    await page.goto(url + "/sources/page/3/");
    await page.locator("#source-page-number").filter({ hasText: /^Page 3 of / }).waitFor();
    assert.equal(await page.locator("#source-results .source-card").count(), 10);
  } finally {
    await context.close();
  }
}

async function verify() {
  const { url, server } = await startPreview(build);
  let browser;
  try {
    browser = await chromium.launch();
    await checkPlain(browser, url);
    await checkInteractive(browser, url);
    console.log("Verified the map, alternate table, citations without JavaScript, legacy bookmarks, Source Index, and offline State Records.");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
