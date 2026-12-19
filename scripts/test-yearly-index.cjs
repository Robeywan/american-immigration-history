const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { test } = require("node:test");
const { readArchive } = require("./build-yearly-index.cjs");

const [source, build] = process.argv.slice(2);
assert.ok(source && build, "Usage: node scripts/test-yearly-index.cjs <public-source> <built-site>");
const origin = "https://americanimmigrationhistory.com";
const archive = readArchive(resolve(source));
const read = (file) => readFileSync(join(build, file), "utf8");
const readJson = (file) => JSON.parse(read(file));
const htmlText = (text) => text.replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

function yearSection(html) {
  const start = html.indexOf('<section id="year-page"');
  const end = html.indexOf('<section id="about-page"', start);
  assert.ok(start >= 0 && end > start, "Missing Yearly Index landmarks");
  return html.slice(start, end);
}

function testPageControls(html, canonical) {
  assert.ok(html.includes('<html lang="en">') && html.includes('<main id="main" tabindex="-1">'), canonical);
  assert.ok(html.includes('<a class="skip-link" href="#main">Skip to content</a>'), canonical);
  assert.ok(html.includes('<link rel="canonical" href="' + canonical + '">'), canonical);
  assert.equal((yearSection(html).match(/<h1\b/g) ?? []).length, 1, canonical + " primary heading");
  assert.doesNotMatch(yearSection(html).split(">")[0], /\bhidden\b/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, canonical + " duplicate HTML IDs");
}

test("The landing page, directory and sitemap expose every year through canonical links", () => {
  const home = read("index.html");
  const directory = read("year/index.html");
  testPageControls(home, origin + "/");
  testPageControls(directory, origin + "/year/");
  assert.ok(home.includes('href="/year/">All years</a>'));
  assert.equal((yearSection(home).match(/rel="bookmark"/g) ?? []).length, archive.entries.get(archive.lastYear).length);

  const index = readJson("year/index.json");
  assert.equal(index.years.length, archive.entries.size);
  const sitemap = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(sitemap.slice(0, index.years.length + 2), [origin + "/", origin + "/year/", ...index.years.map(({ url }) => url)]);
  assert.ok(read("robots.txt").includes("Sitemap: " + origin + "/sitemap.xml"));

  for (const [year, entries] of archive.entries) {
    const { url, data, milestones } = index.years[year - archive.firstYear];
    assert.equal(url, origin + archive.yearUrl(year));
    assert.equal(data, url + "milestones.json");
    assert.equal(milestones, entries.length);
    assert.ok(yearSection(directory).includes('href="' + archive.yearUrl(year) + '"'), "Directory omits " + year);
  }
});

test("All milestone links, explanations, citations, and State Record links are present in HTML and public data", () => {
  for (const [year, entries] of archive.entries) {
    const folder = "year/" + year + "/";
    const page = read(folder + "index.html");
    const section = yearSection(page);
    const canonical = origin + archive.yearUrl(year);
    testPageControls(page, canonical);

    const cards = [...section.matchAll(/<article class="panel entry" id="([^"]+)" aria-labelledby="([^"]+)">([\s\S]*?)<\/article>/g)];
    assert.equal(cards.length, entries.length, "HTML milestone count in " + year);
    const { milestones } = readJson(folder + "milestones.json");
    assert.deepEqual(milestones, entries);
    assert.ok(section.includes('href="/' + folder + 'milestones.json"'), year + " data link");

    const jsonLd = JSON.parse(page.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)[1]);
    assert.equal(jsonLd["@context"], "https://schema.org");
    const [website, pageData, ...articles] = jsonLd["@graph"];
    assert.equal(website["@type"], "WebSite");
    assert.equal(pageData["@id"], canonical);
    assert.equal(pageData.mainEntity.numberOfItems, entries.length);
    assert.equal(articles.length, entries.length);

    for (const [index, entry] of entries.entries()) {
      const [, anchor, heading, card] = cards[index];
      assert.equal(anchor, entry.anchor);
      assert.ok(card.includes('<h3 id="' + heading + '">' + htmlText(entry.title) + "</h3>"), entry.title);
      assert.ok(card.includes('<p class="entry-date">' + htmlText(entry.dateLabel) + "</p>"), entry.title);
      assert.ok(card.includes('<p class="entry-summary">' + htmlText(entry.summary) + "</p>"), entry.title);
      assert.ok(card.includes("rel=\"bookmark\"") && card.includes('href="/' + folder + "#" + entry.anchor + '"'), entry.title);
      for (const source of entry.sources) {
        assert.ok(card.includes('<a href="' + htmlText(source.url) + '">' + htmlText(source.title) + "</a>"), entry.title);
      }
      for (const { code, name } of entry.relatedStateRecords) {
        assert.ok(card.includes('href="/state/' + year + "/#state-" + code + '">' + htmlText(name)), entry.title);
      }

      const article = articles[index];
      assert.equal(article["@id"], entry.url);
      assert.equal(article.headline, entry.title);
      assert.equal(article.description, entry.summary);
      assert.equal(article.temporalCoverage, String(year));
      assert.deepEqual(article.citation.map(({ url }) => url), entry.sources.map(({ url }) => url));
      assert.equal(pageData.mainEntity.itemListElement[index].item["@id"], entry.url);
    }
  }
});

test("Only release files are published, and the app shell can be cached", () => {
  for (const sensitivePath of ["AGENTS.md", "scripts", "research", "mcp", ".wcag", ".git", ".github", "node_modules"]) {
    assert.ok(!existsSync(join(build, sensitivePath)), sensitivePath + " must stay out of the site artifact");
  }
  const worker = read("service-worker.js");
  const staticShell = worker.match(/const shellFiles = \[([\s\S]*?)\];/)[1];
  for (const [, path] of staticShell.matchAll(/'([^']+)'/g)) {
    const file = path.endsWith("/") ? path + "index.html" : path;
    assert.ok(existsSync(join(build, file)), "Missing app shell file " + file);
  }
});
