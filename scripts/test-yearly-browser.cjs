const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");
const { startPreview } = require("./preview-yearly-index.cjs");

const [build] = process.argv.slice(2);
assert.ok(build, "Specify the generated site directory.");

async function checkAxe(page) {
  const { violations } = await new AxeBuilder({ page }).include("#year-page")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  assert.deepEqual(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), []);
}

async function verify() {
  const { url, server } = await startPreview(build);
  let browser;
  try {
    browser = await chromium.launch();
    const index = JSON.parse(readFileSync(join(build, "year", "index.json"), "utf8"));
    const lateYear = index.years.at(-1).year;
    const { milestones } = JSON.parse(readFileSync(join(build, "year", String(lateYear), "milestones.json"), "utf8"));
    const last = milestones.at(-1);
    const permalink = "/year/" + lateYear + "/#" + last.anchor;

    const plain = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await plain.newPage();
    await page.goto(url + "/");
    assert.equal(await page.locator("#year-entries .entry:visible").count(), milestones.length);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Skip to content");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "main");
    await page.getByRole("link", { name: "All years", exact: true }).press("Enter");
    await page.waitForURL(url + "/year/");
    await page.getByRole("link", { name: /^1521, / }).press("Enter");
    await page.waitForURL(url + "/year/1521/");
    assert.ok(await page.locator("#year-entries [rel=bookmark]").first().isVisible());
    await page.goto(url + permalink);
    const target = page.locator("#" + last.anchor);
    assert.equal(await target.getByRole("heading", { level: 3 }).textContent(), last.title);
    assert.deepEqual(await target.locator(".entry-summary").textContent(), last.summary);
    assert.equal(await target.getByRole("list", { name: "Sources" }).getByRole("link").first().getAttribute("href"), last.sources[0].url);
    assert.equal(await target.getByRole("link", { name: /^Permanent link to / }).getAttribute("href"), permalink);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await plain.close();

    const interactive = await browser.newContext({ viewport: { width: 1300, height: 900 } });
    const app = await interactive.newPage();
    await app.goto(url + "/year/2004/");
    await checkAxe(app);
    assert.equal(await app.locator("#year-entries .entry:visible").count(), 25);
    await app.getByRole("button", { name: "Show 25 more milestones" }).press("Enter");
    assert.equal(await app.locator("#year-entries .entry:visible").count(), 50);
    assert.equal(await app.evaluate(() => document.activeElement.tagName), "H3");

    const sample = "freehold-immigrant-day-laborers-open-a-church-based-hiring-hall";
    const samplePath = "/year/2004/#milestone-2004-" + sample;
    await app.goto(url + "/#year/2004/" + sample);
    await app.waitForURL(url + samplePath);
    assert.ok(await app.getByRole("heading", { name: /Freehold immigrant day laborers/ }).isVisible());

    await app.getByRole("searchbox", { name: "Search the archive" }).fill("Freehold 2004");
    await app.getByRole("searchbox", { name: "Search the archive" }).press("Enter");
    const found = app.locator("#archive-search-results").getByRole("link", { name: /Freehold immigrant day laborers/ });
    await found.waitFor();
    assert.equal(await found.getAttribute("href"), samplePath);

    await app.goto(url + permalink);
    assert.ok(await app.locator("#" + last.anchor).isVisible());
    await app.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await app.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await interactive.setOffline(true);
    await app.goto(url + "/year/1882/");
    const fallback = app.locator("#year-entries .entry").first();
    await fallback.waitFor();
    assert.equal(await app.locator("#year-record-heading").textContent(), "1882");
    assert.ok(await fallback.locator('[rel="bookmark"]').isVisible());
    await interactive.close();
    console.log("Verified keyboard navigation, no-JavaScript citation, legacy links, search, offline year browsing, and axe.");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
