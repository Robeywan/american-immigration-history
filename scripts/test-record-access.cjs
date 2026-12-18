const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { test } = require("node:test");
const { readArchive } = require("./build-yearly-index.cjs");
const { readStateIndex } = require("./build-state-records.cjs");
const { readSources } = require("./build-sources.cjs");
const { origin, escape, readJson, rootPath } = require("./publication.cjs");

const [rawSource, output] = process.argv.slice(2);
assert.ok(rawSource && output, "Usage: node scripts/test-record-access.cjs <public-source> <built-site>");
const source = resolve(rawSource);
const base = readJson(join(source, "assets", "records.json"));
const archive = readArchive(source, base);
const stateIndex = readStateIndex(source, archive, base.states);
const sourceIndex = readSources(source);
const read = (file) => readFileSync(join(output, file), "utf8");
const readOutputJson = (file) => JSON.parse(read(file));

function publicPage(path, view) {
  const html = read(path.slice(1) + "index.html");
  assert.ok(html.includes('<html lang="en">') && html.includes('aria-label="Main navigation"') && html.includes('href="#main"'), path);
  assert.ok(html.includes('<link rel="canonical" href="' + origin + path + '">'), path);
  const start = html.match(new RegExp('<section id="' + view + '-page"[^>]*>'))?.[0];
  assert.ok(start && !start.includes(" hidden"), path + " must render its main content without scripts");
  assert.ok(!html.includes("Enable JavaScript to browse"), path);
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)[1])["@graph"];
  assert.ok(graph.some((entry) => entry["@id"] === origin + path), path);
  return { html, graph: new Map(graph.map((entry) => [entry["@id"], entry])) };
}

test("The State Record table and directory link to every year and every place", () => {
  const directory = publicPage("/state/", "state").html;
  const index = readOutputJson("state/index.json");
  assert.equal(index.years.length, stateIndex.collections.size);
  for (const [position, [year, collection]] of [...stateIndex.collections].entries()) {
    const path = stateIndex.stateUrl(year);
    assert.ok(directory.includes('href="' + path + '"'), path);
    assert.equal(index.years[position].url, collection.url);
    assert.equal(index.years[position].entries, collection.count);
    const { html } = publicPage(path, "state");
    const coverage = html.match(/<table class="archive-table state-coverage-table">[\s\S]*?<\/table>/)?.[0];
    assert.ok(coverage?.includes("<caption") && coverage.includes('<th scope="col">Place</th>'), path);
    assert.equal((coverage.match(/scope="row"/g) ?? []).length, collection.records.length, path);
    for (const record of collection.records) {
      assert.ok(coverage.includes('href="' + stateIndex.stateUrl(year, record.code, true) + '"'), record.url);
      assert.ok(html.includes('id="' + stateIndex.placeAnchor(record.code) + '"'), record.url);
    }
  }
});

test("Every individual State Record preserves its date, summary, citations, bookmark, and old positional target", () => {
  for (const [year, expected] of stateIndex.collections) {
    const path = stateIndex.stateUrl(year);
    const { html, graph } = publicPage(path, "state");
    const data = readOutputJson(path.slice(1) + "records.json");
    assert.deepEqual(data, expected);
    const rows = new Map([...html.matchAll(/<tr id="([^"]+)" class="state-entry-row" data-state-entry>([\s\S]+?)<\/tr>/g)]
      .map(([, id, row]) => [id, row]));
    assert.equal(rows.size, expected.count, path);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    assert.equal(ids.length, new Set(ids).size, "Duplicate HTML anchor on " + path);

    for (const record of expected.records) {
      const place = html.match(new RegExp('<article id="' + stateIndex.placeAnchor(record.code) + '"[\\s\\S]*?<\\/article>'))[0];
      assert.ok(place.includes('href="' + rootPath(record.url) + '">Permanent link'), record.url);
      for (const milestone of record.relatedMilestones) {
        assert.ok(place.includes('href="' + rootPath(milestone.url) + '">' + escape(milestone.title)), milestone.url);
      }
      for (const { entries } of record.sections) {
        for (const entry of entries) {
          const row = rows.get(entry.anchor);
          assert.ok(row && row.includes(escape(entry.dateLabel)) && row.includes(escape(entry.title)), entry.url);
          assert.ok(row.includes('<p class="state-entry-summary">' + escape(entry.summary) + "</p>"), entry.url);
          assert.ok(row.includes('id="' + entry.legacyAnchor + '"') && row.includes('href="' + rootPath(entry.url) + '">Permanent link'), entry.url);
          for (const citation of entry.sources) {
            assert.ok(row.includes('<a href="' + escape(citation.url) + '">' + escape(citation.title) + "</a>"), entry.url);
          }
          assert.equal(graph.get(entry.url)?.headline, entry.title);
          assert.deepEqual(graph.get(entry.url).citation.map(({ url }) => url), entry.sources.map(({ url }) => url));
        }
      }
    }
  }
});

test("The Source Index paginates native links and publishes permanent sources and migration guides", () => {
  const data = readOutputJson("sources/index.json");
  assert.equal(data.sources.length, sourceIndex.entries.length);
  assert.equal(data.guides.length, sourceIndex.guides.length);
  assert.ok(read("sources/source-register.csv").startsWith('\uFEFF"Title","Institution"'));
  for (const listing of sourceIndex.pages) {
    const { html } = publicPage(listing.path, "sources");
    assert.equal((html.match(/<article class="panel source-card"/g) ?? []).length, listing.entries.length, listing.path);
    assert.ok(listing.entries.length <= sourceIndex.sourcesPerPage, listing.path);
    if (listing.page < listing.pageCount) {
      const next = sourceIndex.sourceIndexUrl(listing.track, listing.page + 1);
      assert.ok(html.includes('href="' + next + '#register-heading"'), listing.path);
    }
    for (const { id } of listing.entries) assert.ok(html.includes('href="' + sourceIndex.sourceUrl(id) + '"'), id);
  }
  for (const entry of sourceIndex.entries) {
    const path = sourceIndex.sourceUrl(entry.id);
    const { html, graph } = publicPage(path, "sources");
    assert.ok(html.includes(escape(entry.summary)) && html.includes('href="' + escape(entry.url) + '"'), path);
    assert.equal(graph.get(origin + path).mainEntity.url, entry.url);
  }

  const guidePage = publicPage("/sources/guides/", "sources");
  for (const guide of sourceIndex.guides) {
    assert.ok(guidePage.html.includes('id="' + guide.id + '"') && guidePage.html.includes('href="' + guide.url + '"'), guide.url);
    assert.equal(guidePage.graph.get(origin + guide.url).headline, guide.title);
    for (const id of guide.sources) assert.ok(guidePage.html.includes('href="' + sourceIndex.sourceUrl(id) + '"'), id);
  }
  publicPage("/about/", "about");
});

test("The XML sitemap covers the canonical archives and the site navigation uses public paths", () => {
  const paths = ["/", "/year/", ...[...archive.entries.keys()].map((year) => archive.yearUrl(year)),
    "/state/", ...[...stateIndex.collections.keys()].map((year) => stateIndex.stateUrl(year)),
    ...sourceIndex.pages.map(({ path }) => path),
    ...sourceIndex.entries.map(({ id }) => sourceIndex.sourceUrl(id)), "/sources/guides/", "/about/"];
  const locations = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  assert.deepEqual(locations, paths.map((path) => origin + path));
  assert.equal(locations.length, new Set(locations).size);
  for (const path of paths) assert.ok(existsSync(join(output, path.slice(1) + "index.html")), path);
  const home = read("index.html");
  for (const link of ['/state/' + archive.lastYear + '/', '/about/', '/sources/']) assert.ok(home.includes('href="' + link + '"'), link);
});
