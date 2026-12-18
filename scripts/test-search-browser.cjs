const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");
const { startPreview } = require("./preview-yearly-index.cjs");
const { archiveOrigin, handleSearch } = require("./search-worker.mjs");

const [build] = process.argv.slice(2);
assert.ok(build, "Specify the generated site directory.");
const searchUrl = "https://immigration-search.robeys-atlas.workers.dev/search/";
const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

async function browserContext(browser, preview, options) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options });
  const read = async (path) => JSON.parse(await readFile(join(build, path.slice(1)), "utf8"));
  // Exercise real native form submission and the delivered Worker response in this browser.
  await context.route(searchUrl + "**", async (route) => {
    const response = await handleSearch(new Request(route.request().url()), read);
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  await context.route(archiveOrigin + "/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: preview + url.pathname + url.search }) });
  });
  await context.route("https://fonts.googleapis.com/**", (route) => route.abort());
  return context;
}

async function noOverflow(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "The page should reflow within the viewport.");
}

async function verifyPlainSearch(browser, preview, width) {
  const narrow = width === 320;
  const context = await browserContext(browser, preview, { javaScriptEnabled: false, hasTouch: narrow,
    viewport: { width, height: 820 } });
  try {
    const page = await context.newPage();
    const query = page.getByRole("searchbox", { name: "Search the archive" });
    const searchButton = page.getByRole("button", { name: "Search", exact: true });
    await page.goto(preview + "/year/2004/");
    assert.ok(await query.isVisible());
    await noOverflow(page);
    await query.fill("Freehold 2004");
    if (narrow) await searchButton.tap();
    else await query.press("Enter");
    await page.waitForURL(searchUrl + "?q=Freehold+2004");
    await page.getByRole("heading", { name: "Search results", exact: true }).waitFor();
    await noOverflow(page);

    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "main");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "archive-query");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "archive-search-kind");

    const results = page.getByRole("list", { name: "Search results", exact: true });
    const milestone = results.getByRole("link", { name: /^Freehold immigrant day laborers/ });
    await milestone.press("Enter");
    await page.waitForURL(archiveOrigin + "/year/2004/#milestone-2004-freehold-immigrant-day-laborers-open-a-church-based-hiring-hall");
    const milestoneCard = page.locator("#milestone-2004-freehold-immigrant-day-laborers-open-a-church-based-hiring-hall");
    assert.ok(await milestoneCard.getByRole("list", { name: "Sources" }).getByRole("link").first().isVisible());

    await page.goto(preview + "/state/2004/");
    await query.fill("New Jersey 2004");
    await query.press("Enter");
    await page.getByLabel("Record type").selectOption("state");
    await searchButton.press("Enter");
    await page.waitForURL(searchUrl + "?q=New+Jersey+2004&kind=state");
    const stateResult = results.getByRole("link", { name: /Estimated net international migration · State Record · New Jersey · July 1, 2004/ });
    if (narrow) await stateResult.tap();
    else await stateResult.press("Enter");
    await page.waitForURL(archiveOrigin + "/state/2004/#state-NJ-population-estimated-net-international-migration");
    const stateEntry = page.locator("#state-NJ-population-estimated-net-international-migration");
    assert.ok(await stateEntry.getByRole("list", { name: "Sources" }).getByRole("link").first().isVisible());

    await page.goto(preview + "/sources/");
    await query.fill("Castle Garden");
    await query.press("Enter");
    await page.getByLabel("Record type").selectOption("source");
    await searchButton.press("Enter");
    await page.waitForURL(searchUrl + "?q=Castle+Garden&kind=source");
    const sourceResult = results.getByRole("link", { name: /^Castle Garden Passenger Destinations/ });
    await sourceResult.press("Enter");
    await page.waitForURL(archiveOrigin + "/sources/record/castle-garden-passenger-destinations/");
    assert.ok(await page.locator(".source-detail .source-summary").isVisible());

    await page.goto(searchUrl + "?q=Ellis+Island&kind=year");
    await page.getByRole("link", { name: "Next results", exact: true }).press("Enter");
    await page.waitForURL(searchUrl + "?q=Ellis+Island&kind=year&page=2");
    assert.ok(await page.getByText(/^Page 2 of /).isVisible());
    assert.equal(await page.getByLabel("Record type").inputValue(), "year");
  } finally {
    await context.close();
  }
}

async function verifyAxe(browser, preview, width) {
  const context = await browserContext(browser, preview, { viewport: { width, height: 820 } });
  try {
    const page = await context.newPage();
    for (const route of ["", "?q=Ellis+Island&kind=year", "?q=zzqxqznzzzzzzzz", "?q=%21%21%21"]) {
      await page.goto(searchUrl + route);
      await noOverflow(page);
      const { violations } = await new AxeBuilder({ page }).withTags(axeTags).analyze();
      assert.deepEqual(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), [], width + " · " + route);
    }
    await page.goto(preview + "/");
    const { violations } = await new AxeBuilder({ page }).include(".site-header").withTags(axeTags).analyze();
    assert.deepEqual(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), [], width + " · site header");

    if (width === 320) {
      await page.goto(searchUrl + "?q=Ellis+Island&kind=year");
      await page.evaluate(() => {
        // Exercise text resizing and WCAG 1.4.12 on a narrow viewport.
        document.documentElement.style.fontSize = "200%";
        const spacing = new CSSStyleSheet();
        spacing.replaceSync("* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }");
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, spacing];
      });
      assert.equal(await page.locator("html").evaluate((html) => getComputedStyle(html).fontSize), "32px");
      assert.ok(await page.locator("h1").evaluate((heading) => parseFloat(getComputedStyle(heading).letterSpacing) > 0));
      await noOverflow(page);
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      await page.getByRole("searchbox", { name: "Search the archive" }).press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "archive-search-kind");
      assert.ok(await page.getByRole("link", { name: "Next results", exact: true }).isVisible());
    }
  } finally {
    await context.close();
  }
}

async function verify() {
  const { url, server } = await startPreview(build);
  let browser;
  try {
    browser = await chromium.launch();
    for (const width of [320, 1280]) {
      await verifyPlainSearch(browser, url, width);
      await verifyAxe(browser, url, width);
    }
    console.log("Verified native search, keyboard and touch input, permanent records and sources, pagination, reflow, and WCAG 2.2 AA axe checks.");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
