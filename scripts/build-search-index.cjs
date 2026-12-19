const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { origin, rootPath } = require("./publication.cjs");
const {
  archiveOrigin, indexRoot, recordChunkSize, termBucketCount, normalizedTerms, termBucket, encodePosting,
} = require("./search-worker.mjs");

function writeSearchIndex(output, archive, stateIndex, sourceIndex) {
  assert.equal(archiveOrigin, origin);
  const counts = { year: 0, state: 0, source: 0 };
  const buckets = Array.from({ length: termBucketCount }, () => Object.create(null));
  const documents = [];
  const seen = new Set();

  function add(kind, entry, label, context, path, originalUrl) {
    assert.ok(path.startsWith("/") && !path.startsWith("//") && !seen.has(path), "Invalid search permalink " + path);
    seen.add(path);
    const id = documents.length;
    const { title, summary } = entry;
    const terms = new Map();
    // Prefer words in the title, then dates, places, and source citations.
    for (const [text, weight] of [[summary, 1], [label + " " + context.join(" "), 3], [title, 7]]) {
      for (const term of normalizedTerms(text)) terms.set(term, weight);
    }
    for (const [term, weight] of terms) {
      const dictionary = buckets[termBucket(term)];
      (dictionary[term] ??= []).push(encodePosting(id, weight));
    }
    documents.push({ title, summary, label, path, ...(originalUrl ? { originalUrl } : {}) });
    counts[kind] += 1;
  }

  for (const [year, milestones] of [...archive.entries].reverse()) {
    for (const entry of milestones) {
      const places = entry.relatedStateRecords.flatMap(({ name, code }) => [name, code]);
      add("year", entry, "Milestone · " + entry.dateLabel,
        [year, ...places, ...entry.sources.map(({ title }) => title)], rootPath(entry.url));
    }
  }
  for (const [year, { records }] of [...stateIndex.collections].reverse()) {
    for (const record of records) {
      for (const section of record.sections) {
        for (const entry of section.entries) {
          add("state", entry, "State Record · " + record.name + " · " + entry.dateLabel,
            [year, record.code, section.label, ...entry.sources.map(({ title }) => title)], rootPath(entry.url));
        }
      }
    }
  }
  for (const source of sourceIndex.entries) {
    add("source", source, "Source · " + source.institution + " · " + source.period,
      [source.kind, source.geography, source.use], sourceIndex.sourceUrl(source.id), source.url);
  }
  for (const guide of sourceIndex.guides) {
    const citations = guide.sources.map((id) => sourceIndex.byId.get(id).title);
    add("source", guide, "Migration guide · " + guide.period, [guide.geography, ...citations], guide.url);
  }

  const files = [];
  for (let bucket = 0; bucket < termBucketCount; bucket += 1) {
    files.push(["terms/" + bucket + ".json", JSON.stringify(buckets[bucket])]);
  }
  for (let offset = 0; offset < documents.length; offset += recordChunkSize) {
    files.push(["records/" + (offset / recordChunkSize) + ".json", JSON.stringify(documents.slice(offset, offset + recordChunkSize))]);
  }
  const hash = createHash("sha256");
  for (const [path, contents] of files) hash.update(path + "\n" + contents + "\n");
  const revision = hash.digest("hex").slice(0, 20);
  const directory = join(output, indexRoot.slice(1));
  const current = join(directory, revision);
  mkdirSync(join(current, "terms"), { recursive: true });
  mkdirSync(join(current, "records"), { recursive: true });
  for (const [path, contents] of files) writeFileSync(join(current, path), contents);
  writeFileSync(join(directory, "index.json"), JSON.stringify({ revision, counts }) + "\n");
  console.log("Indexed " + documents.length.toLocaleString("en-US") + " public archive entries for search.");
  return { revision, counts };
}

module.exports = { writeSearchIndex };
