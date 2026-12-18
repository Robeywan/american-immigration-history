const assert = require("node:assert/strict");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");

const origin = "https://americanimmigrationhistory.com";
const siteName = "American Immigration History";
const websiteId = origin + "/#archive";
const escapeCharacters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value) => String(value).replace(/[&<>"']/g, (character) => escapeCharacters[character]);
const readJson = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const jsonBlock = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const range = (start, end) => Array.from({ length: end - start + 1 }, (_, index) => start + index);
const rootPath = (url) => url.slice(origin.length);

function publicSource(source, title) {
  assert.ok(typeof source.title === "string" && source.title.trim(), "Missing source title for " + title);
  const url = new URL(source.url);
  assert.ok(url.protocol === "https:" && !url.username && !url.password, "Invalid public citation for " + title);
  return { title: source.title, url: source.url };
}

function archivePage(path, title, description, type = "CollectionPage") {
  const canonical = origin + path;
  return { "@type": type, "@id": canonical, url: canonical, name: title, description, isPartOf: { "@id": websiteId } };
}

function structuredGraph(page, records = []) {
  const website = { "@type": "WebSite", "@id": websiteId, url: origin + "/", name: siteName };
  return { "@context": "https://schema.org", "@graph": [website, page, ...records] };
}

function metadata(page, graph) {
  return `<meta name="description" content="${escape(page.description)}">
  <title>${escape(page.name)}</title>
  <link rel="canonical" href="${page.url}">
  <script type="application/ld+json">${jsonBlock(graph)}</script>`;
}

function checkPermalinks(file, updated, refresh, command) {
  const locked = existsSync(file) ? readJson(file) : {};
  for (const [key, ids] of Object.entries(locked)) {
    const current = new Set(updated[key]);
    for (const id of ids) {
      assert.ok(current.has(id), "Published link disappeared for " + key + ": " + id + ". Preserve the original ID.");
    }
  }
  if (refresh) {
    const lines = Object.entries(updated).map(([key, ids]) => "  " + JSON.stringify(key) + ": " + JSON.stringify(ids));
    writeFileSync(file, "{\n" + lines.join(",\n") + "\n}\n");
    return;
  }
  assert.deepEqual(Object.keys(updated), Object.keys(locked), "Register new permalink groups with " + command);
  for (const [key, ids] of Object.entries(updated)) {
    assert.deepEqual(ids, locked[key], "Register new permalinks for " + key + " with " + command);
  }
}

function permalink(href, title) {
  return `<p class="entry-permalink"><a rel="bookmark" aria-label="Permanent link to ${escape(title)}" href="${escape(href)}">Permanent link</a></p>`;
}

module.exports = { origin, siteName, escape, readJson, jsonBlock, range, rootPath,
  publicSource, archivePage, structuredGraph, metadata, checkPermalinks, permalink };
