const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { test } = require("node:test");
const {
  archiveOrigin, indexRoot, recordChunkSize, termBucketCount, termBucket, postingId, postingWeight, handleSearch,
} = require("./search-worker.mjs");

const [build] = process.argv.slice(2);
assert.ok(build, "Specify the generated site directory.");
const searchUrl = "https://immigration-search.robeys-atlas.workers.dev/search/";
const file = (path) => join(build, path.replace(/^\//, ""));
const json = (path) => JSON.parse(readFileSync(file(path), "utf8"));
const index = json(indexRoot + "index.json");
const directory = indexRoot + index.revision + "/";
const all = Object.values(index.counts).reduce((total, count) => total + count, 0);

test("Native archive search forms submit to the public HTML endpoint", () => {
  for (const path of ["/", "/year/", "/year/2004/", "/state/", "/state/2004/", "/sources/", "/sources/page/2/",
    "/sources/record/castle-garden-passenger-destinations/", "/sources/guides/", "/about/"]) {
    const html = readFileSync(file(path + "index.html"), "utf8");
    const form = html.match(/<form[^>]+id="archive-search-form"[^>]*>/)?.[0];
    assert.ok(form, path);
    assert.ok(form.includes('method="get"') && form.includes('action="' + searchUrl + '"') && !form.includes("hidden"), path);
    assert.match(html, /<label[^>]+for="archive-query"[^>]*>Search the archive<\/label>/, path);
  }
});

test("Every published entry is searchable and links to its permanent public record", () => {
  const expected = new Map();
  const counts = { year: 0, state: 0, source: 0 };

  function expectRecord(url, kind, entry, originalUrl) {
    assert.ok(url.startsWith(archiveOrigin + "/") && !expected.has(url), url);
    expected.set(url, { title: entry.title, summary: entry.summary, originalUrl });
    counts[kind] += 1;
  }

  for (const { data } of json("/year/index.json").years) {
    for (const entry of json(new URL(data).pathname).milestones) expectRecord(entry.url, "year", entry);
  }
  for (const { data } of json("/state/index.json").years) {
    for (const record of json(new URL(data).pathname).records) {
      for (const { entries } of record.sections) {
        for (const entry of entries) expectRecord(entry.url, "state", entry);
      }
    }
  }
  const { sources, guides } = json("/sources/index.json");
  for (const source of sources) expectRecord(source.recordUrl, "source", source, source.url);
  for (const guide of guides) expectRecord(guide.url, "source", guide);
  assert.deepEqual(index.counts, counts);

  for (let offset = 0; offset < all; offset += recordChunkSize) {
    const rows = json(directory + "records/" + offset / recordChunkSize + ".json");
    assert.equal(rows.length, Math.min(recordChunkSize, all - offset));
    for (const row of rows) {
      const url = archiveOrigin + row.path;
      const { title, summary, originalUrl } = row;
      assert.deepEqual({ title, summary, originalUrl }, expected.get(url), url);
      expected.delete(url);
    }
  }
  assert.equal(expected.size, 0);

  const searchable = new Uint8Array(all);
  for (let bucket = 0; bucket < termBucketCount; bucket += 1) {
    for (const [term, postings] of Object.entries(json(directory + "terms/" + bucket + ".json"))) {
      assert.equal(termBucket(term), bucket);
      let previous = -1;
      for (const posting of postings) {
        const id = postingId(posting);
        const weight = postingWeight(posting);
        assert.ok(Number.isInteger(posting) && id > previous && id < all && weight > 0, term);
        previous = id;
        if (weight === 7) searchable[id] = 1;
      }
    }
  }
  assert.equal(searchable.indexOf(0), -1, "A published result is missing its title postings");
});

const read = async (path) => JSON.parse(await readFile(file(path), "utf8"));
const queryURL = (query = {}) => searchUrl + "?" + new URLSearchParams(query);

test("The endpoint returns no-script HTML, record-type filters, and permanent links", async () => {
  const samples = [
    ["Freehold 2004", "year", "/year/2004/#milestone-2004-freehold-immigrant-day-laborers-open-a-church-based-hiring-hall"],
    ["New Jersey 2004", "state", "/state/2004/#state-NJ-population-estimated-net-international-migration"],
    ["Castle Garden", "source", "/sources/record/castle-garden-passenger-destinations/"],
    ["early spanish florida", "source", "/sources/guides/#wave-colonial-early-spanish-florida"],
  ];
  for (const [q, kind, href] of samples) {
    const response = await handleSearch(new Request(queryURL({ q, kind })), read);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    const html = await response.text();
    assert.match(html, /<html lang="en">/);
    assert.ok(!html.includes("<script"));
    assert.ok(html.includes('rel="bookmark" href="' + archiveOrigin + href + '"'), q + " · " + href);
    assert.ok(html.includes('value="' + kind + '" selected'));
    const matches = [...html.matchAll(/rel="bookmark" href="([^"]+)"/g)];
    assert.ok(matches.length > 0 && matches.length <= 15);
    const base = archiveOrigin + (kind === "source" ? "/sources/" : "/" + kind + "/");
    assert.ok(matches.every(([, url]) => url.startsWith(base)));
    if (href.includes("/record/")) assert.match(html, /href="https:[^"]+">Open original source<\/a>/);
  }
});

test("Pagination, abbreviated queries, prefix searches, and errors remain usable without scripts", async () => {
  const query = { q: "Ellis Island", kind: "year" };
  const page1 = await (await handleSearch(new Request(queryURL(query)), read)).text();
  const page2 = await (await handleSearch(new Request(queryURL({ ...query, page: "2" })), read)).text();
  assert.match(page1, /href="\/search\/\?q=Ellis\+Island&amp;kind=year&amp;page=2">Next results/);
  assert.match(page2, /href="\/search\/\?q=Ellis\+Island&amp;kind=year&amp;page=1">Previous results/);
  const links = (html) => [...html.matchAll(/rel="bookmark" href="([^"]+)"/g)].map(([, url]) => url);
  const prior = new Set(links(page1));
  assert.equal(prior.size, 15);
  assert.equal(links(page2).length, 15);
  assert.ok(links(page2).every((url) => !prior.has(url)));

  for (const [q, kind] of [["naturalizat", "year"], ["U.S. Census Bureau 2004", "state"]]) {
    const response = await handleSearch(new Request(queryURL({ q, kind })), read);
    assert.equal(response.status, 200);
    assert.ok(links(await response.text()).length > 0, q);
  }

  const emptyRequest = await handleSearch(new Request(searchUrl), read);
  assert.equal(emptyRequest.status, 200);
  assert.match(await emptyRequest.text(), /Browse the archive/);
  const noMatches = await handleSearch(new Request(queryURL({ q: "zzqxqznzzzzzzzz" })), read);
  assert.equal(noMatches.status, 200);
  assert.match(await noMatches.text(), /No results.*Browse the archive/s);
  const invalid = await handleSearch(new Request(queryURL({ q: " !!! < > \" " })), read);
  assert.equal(invalid.status, 400);
  const invalidHtml = await invalid.text();
  assert.match(invalidHtml, /aria-invalid="true" aria-describedby="archive-search-status"/);
  assert.ok(invalidHtml.includes("&lt; &gt; &quot;"));
  const unavailable = await handleSearch(new Request(queryURL({ q: "Ellis Island" })), async () => { throw new Error("Offline"); });
  assert.equal(unavailable.status, 503);
  assert.match(await unavailable.text(), /temporarily unavailable.*Browse the archive/s);
});
