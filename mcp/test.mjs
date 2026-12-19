import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { archiveOrigin, encodePosting, indexRoot, normalizedTerms, termBucket } from "../scripts/search-worker.mjs";
import { createHandler } from "./worker.mjs";

const build = process.argv[2];
assert.ok(build, "Provide a generated site directory.");
const endpoint = "https://immigration-history-mcp.robeys-atlas.workers.dev/mcp";
const originalURL = archiveOrigin + "/year/2004/#milestone-2004-freehold-immigrant-day-laborers-open-a-church-based-hiring-hall";
const njURL = archiveOrigin + "/state/2004/#state-NJ-population-estimated-net-international-migration";
const sourceURL = archiveOrigin + "/sources/record/castle-garden-passenger-destinations/";
const guideURL = archiveOrigin + "/sources/guides/#wave-colonial-early-spanish-florida";
const sha = (body) => createHash("sha256").update(body).digest("hex");
const json = (body) => new Response(typeof body === "string" ? body : JSON.stringify(body), {
  headers: { "Content-Type": "application/json", "Last-Modified": "Fri, 18 Dec 2026 20:00:00 GMT" },
});

const approvedRequests = [];
const fixture = createHandler(async (input) => {
  const url = new URL(input);
  assert.equal(url.origin, archiveOrigin);
  approvedRequests.push(url.pathname);
  try { return json(await readFile(join(build, url.pathname.slice(1)), "utf8")); }
  catch { return new Response(null, { status: 404 }); }
});

async function rpc(handler, method, params, { version = "2025-11-25", ...config } = {}) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": version,
    ...config.headers,
  };
  if (version === "2026-07-28") {
    headers["Mcp-Method"] = method;
    if (method === "tools/call") headers["Mcp-Name"] = params.name;
    params = {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": version,
        "io.modelcontextprotocol/clientInfo": { name: "Archive test client", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    };
  }
  const response = await handler(new Request(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }), config.env);
  const payload = await response.json();
  return { status: response.status, payload };
}

async function tool(handler, name, args) {
  const { status, payload } = await rpc(handler, "tools/call", { name, arguments: args });
  assert.equal(status, 200);
  assert.ok(payload.result, JSON.stringify(payload));
  assert.deepEqual(JSON.parse(payload.result.content[0].text), payload.result.structuredContent);
  return { ...payload.result.structuredContent, isError: payload.result.isError === true };
}

test("Anonymous MCP clients discover the ten typed read-only tools", async () => {
  const legacy = await rpc(fixture, "initialize", { protocolVersion: "2025-11-25" });
  assert.equal(legacy.payload.result.protocolVersion, "2025-11-25");
  assert.equal(legacy.payload.result.resultType, undefined);
  const current = await rpc(fixture, "server/discover", {}, { version: "2026-07-28" });
  assert.equal(current.payload.result.resultType, "complete");
  assert.ok(current.payload.result.supportedVersions.includes("2026-07-28"));
  assert.equal(current.payload.result._meta["io.modelcontextprotocol/serverInfo"].title, "American Immigration History");
  const listed = await rpc(fixture, "tools/list", {}, { version: "2026-07-28" });
  assert.equal(listed.payload.result.resultType, "complete");
  assert.equal(listed.payload.result.tools.length, 10);
  assert.ok(listed.payload.result.tools.every(({ annotations, inputSchema, outputSchema }) =>
    annotations.readOnlyHint && !annotations.destructiveHint && inputSchema.type === "object" && outputSchema.type === "object"));
  assert.ok(!listed.payload.result.tools.some(({ name }) => /publish|delete|write|update/.test(name)));
  const fetched = await rpc(fixture, "tools/call", { name: "status", arguments: {} }, { version: "2026-07-28" });
  assert.equal(fetched.payload.result.resultType, "complete");
  assert.equal(fetched.payload.result.structuredContent.stale, false);
  const malformed = await fixture(new Request(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover" }),
  }));
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, -32020);
});

test("The release authenticates every published year, State Record collection and source register used by the plugin", async () => {
  const manifest = JSON.parse(await readFile(join(build, "archive-release.json"), "utf8"));
  const yearDirectory = JSON.parse(await readFile(join(build, "year/index.json"), "utf8"));
  const stateDirectory = JSON.parse(await readFile(join(build, "state/index.json"), "utf8"));
  const expected = ["/year/index.json", "/state/index.json", "/state/coverage.json", "/sources/index.json",
    ...yearDirectory.years.map(({ data }) => new URL(data).pathname),
    ...stateDirectory.years.map(({ data }) => new URL(data).pathname)];
  assert.deepEqual(Object.keys(manifest.publicData).sort(), expected.sort());
  for (const path of expected) assert.equal(sha(await readFile(join(build, path.slice(1)))), manifest.publicData[path], path);
});

test("Milestones, State Records, original sources, and guide IDs resolve to exact published citations", async () => {
  const matches = await tool(fixture, "search", { query: "Freehold 2004", kind: "year" });
  assert.equal(matches.results[0].url, originalURL);
  assert.ok(matches.results[0].citations.length);
  const found = await tool(fixture, "fetch", { id: njURL });
  assert.ok(found.text.includes("40,207"));
  assert.equal(found.citations.length, 2);
  assert.equal(found.id, njURL);
  const sources = await tool(fixture, "source_search", { query: "Castle Garden" });
  assert.ok(sources.records.some(({ url, citations }) => url === sourceURL && citations[0].url !== url));
  const guides = await tool(fixture, "migration_guides", { query: "Early Spanish Florida" });
  const guide = guides.records.find(({ url }) => url === guideURL);
  assert.ok(guide.citations.length && guide.citations.every(({ url, archiveRecord }) =>
    url.startsWith("https://") && archiveRecord.startsWith(archiveOrigin + "/sources/record/")));
  const missing = await tool(fixture, "fetch", { id: archiveOrigin + "/year/2004/#milestone-2004-missing-entry" });
  assert.equal(missing.found, false);
  assert.match(missing.message, /gap/);
});

test("The research tools preserve chronology, pagination, comparisons, and gaps", async () => {
  const history = await tool(fixture, "timeline", { from: 1790, to: 1924, topic: "naturalization" });
  assert.deepEqual(history.searched, [1790, 1791, 1792, 1793, 1794]);
  assert.equal(history.next.year, 1795);
  assert.ok(history.records.some(({ year }) => year === 1790));
  const act = await tool(fixture, "policy_history", { year: 1924, query: "immigration act" });
  assert.ok(act.records.some(({ title, citations }) => /Johnson[–-]Reed|Immigration Act/i.test(title) && citations.length));
  assert.match(act.policyNote, /repeal/);
  const irish = await tool(fixture, "timeline", { from: 1845, to: 1855, topic: "irish immigration" });
  assert.ok(irish.records.length || /gap|no record/i.test(irish.coverage));
  const matching = await tool(fixture, "search", { query: "Irish immigration", limit: 6 });
  const ids = matching.results.map(({ id }) => id);
  assert.ok(ids.length);
  assert.equal(ids.length, new Set(ids).size);
  const arrivals = await tool(fixture, "state_history", { year: 2004, place: "US", page: 1, limit: 1 });
  assert.equal(arrivals.state.code, "US");
  assert.equal(arrivals.nextPage, 2);
  const next = await tool(fixture, "state_history", { year: 2004, place: "US", page: 2, limit: 1 });
  assert.notEqual(next.records[0].url, arrivals.records[0].url);
  const places = await tool(fixture, "compare_data", {
    left: { year: 2004, place: "NY" }, right: { year: 2004, place: "CA" }, section: "population", measure: "net international migration",
  });
  assert.ok(places.left.records[0].citations.length && places.right.records[0].citations.length);
  assert.match(places.caution, /denominators/);
  const incomparable = await tool(fixture, "compare_data", {
    left: { year: 1521, place: "ID" }, right: { year: 2004, place: "NY" }, section: "arrivals",
  });
  assert.match(incomparable.compatibility, /do not establish/);
  const vietnam = await tool(fixture, "migration_guides", { query: "Vietnamese refugees" });
  assert.ok(vietnam.records.every((guide) => guide.type === "migration research guide"));
  if (!vietnam.records.length) assert.match(vietnam.guidance, /no record/);
  const idaho = await tool(fixture, "coverage", { year: 1521, place: "ID", topic: "Idaho" });
  assert.equal(idaho.state.code, "ID");
  assert.equal(idaho.placeCoverage.name, "Idaho");
  assert.ok(idaho.placeCoverage.yearsWithRecords.includes(2004));
  assert.match(idaho.guidance, /does not establish/);
  const ellis = await tool(fixture, "source_search", { query: "Ellis Island" });
  assert.ok(ellis.records.length && ellis.records.every((source) => source.citations[0].url.startsWith("https://")));
  const published = await tool(fixture, "status", {});
  assert.match(published.revision, /^[a-f0-9]{64}$/);
  assert.equal(published.stale, false);
  assert.ok(published.counts.milestones > 10_000 && published.counts.stateEntries > 30_000);
});

test("Validation, fixed origin, limits, and unavailable resources fail without returning stale evidence", async () => {
  const count = approvedRequests.length;
  const unsafe = await tool(fixture, "fetch", { id: "https://example.org/records.json" });
  assert.ok(unsafe.isError);
  assert.ok(approvedRequests.slice(count).every((path) => path === "/archive-release.json"));
  assert.ok((await tool(fixture, "search", { query: "immigration", limit: 10000 })).isError);
  assert.ok((await rpc(fixture, "tools/call", { name: "publish", arguments: {} })).payload.error);
  const refused = await rpc(fixture, "tools/list", {}, { headers: { Origin: "https://example.org" } });
  assert.equal(refused.status, 403);
  const limited = await rpc(fixture, "tools/call", { name: "status" }, {
    headers: { "CF-Connecting-IP": "192.0.2.2" }, env: { ARCHIVE_LIMIT: { limit: async () => ({ success: false }) } },
  });
  assert.equal(limited.status, 429);
  const missing = await tool(createHandler(async () => new Response(null, { status: 503 })), "status", {});
  assert.ok(missing.isError);
  assert.equal(missing.stale, null);
});

test("The directory verification token is served only at the requested HTTPS hostname and path", async () => {
  const challenge = "https://mcp.americanimmigrationhistory.wiki/.well-known/openai-apps-challenge";
  const env = { OPENAI_APPS_CHALLENGE: "isolated-domain-verification-token" };
  assert.equal((await fixture(new Request(challenge))).status, 404);
  const proof = await fixture(new Request(challenge), env);
  assert.equal(proof.status, 200);
  assert.equal(proof.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(await proof.text(), env.OPENAI_APPS_CHALLENGE);
  const fallback = new URL("/.well-known/openai-apps-challenge", endpoint);
  assert.equal((await fixture(new Request(fallback), env)).status, 404);
  assert.equal((await fixture(new Request(challenge.replace("https:", "http:")), env)).status, 404);
});

function publish({
  summary = "A verified summary.", cite = "https://www.loc.gov/item/existing/", date = "January 1",
  withdrawn, added, population = "Published estimate of 250 people.", sourceTitle = "Added source",
} = {}) {
  const year = 2004;
  const path = "/year/" + year + "/milestones.json";
  const anchor = "milestone-2004-sample";
  const event = (anchorText, title, text, citation, dateLabel) => ({
    anchor: anchorText, title, summary: text, year, dateLabel, url: archiveOrigin + "/year/" + year + "/#" + anchorText,
    sources: [{ title: "Original archive evidence", url: citation }], relatedStateRecords: [],
  });
  const rows = withdrawn ? [] : [
    event(anchor, "Sample immigration milestone", summary, cite, date),
    ...(added ? [event("milestone-2004-added", "Added research", "New public research evidence.", cite, date)] : []),
  ];
  const sources = { sources: [], guides: [] };
  const yearIndex = { eras: [{ name: "Sample", start: year, end: year }], years: [{ year, milestones: rows.length }] };
  const place = {
    code: "NJ", name: "New Jersey", year, url: archiveOrigin + "/state/2004/#state-NJ", count: added ? 1 : 0,
    status: added ? "Record available" : "Research pending", relatedMilestones: [],
    sections: [{ key: "population", label: "Population and origins", entries: added ? [{
      ...event("state-NJ-population-sample", "Sample population entry", population, cite, date),
      url: archiveOrigin + "/state/2004/#state-NJ-population-sample",
    }] : [] }],
  };
  if (added) sources.sources.push({
    id: "added-source", title: sourceTitle, summary, url: cite, recordUrl: archiveOrigin + "/sources/record/added-source/",
  });
  const publicFiles = {
    "/year/index.json": JSON.stringify(yearIndex),
    "/state/index.json": JSON.stringify({ years: [{ year, entries: place.count }] }),
    "/sources/index.json": JSON.stringify(sources),
    "/state/2004/records.json": JSON.stringify({ year, records: [place] }),
    [path]: JSON.stringify({ year, era: "Sample", milestones: rows }),
  };
  const publicData = Object.fromEntries(Object.entries(publicFiles).map(([name, body]) => [name, sha(body)]));
  const revision = sha(JSON.stringify(rows.map(({ title, summary }) => ({ title, summary })))).slice(0, 20);
  const search = { revision, counts: { year: rows.length, state: 0, source: 0 } };
  const release = { format: 1, search, publicData };
  const manifest = { ...release, revision: sha(JSON.stringify(release)) };
  const directory = indexRoot + revision + "/";
  const shards = new Map();
  for (const [index, row] of rows.entries()) {
    for (const term of new Set(normalizedTerms(row.title + " " + row.summary))) {
      const bucket = termBucket(term);
      const dictionary = shards.get(bucket) ?? Object.create(null);
      (dictionary[term] ??= []).push(encodePosting(index, 7));
      shards.set(bucket, dictionary);
    }
  }
  return {
    data: publicFiles, manifest,
    respond(path) {
      if (path === "/archive-release.json") return json(manifest);
      if (Object.hasOwn(publicFiles, path)) return json(publicFiles[path]);
      if (path === directory + "records/0.json") return json(rows.map(({ title, summary, url }) =>
        ({ title, summary, path: url.slice(archiveOrigin.length) })));
      const bucket = path.match(/\/terms\/(\d+)\.json$/)?.[1];
      return bucket ? json(shards.get(Number(bucket)) ?? {}) : new Response(null, { status: 404 });
    },
  };
}

test("A running deployment sees additions, corrected dates, citation-only changes, edits, and removals", async () => {
  let current = publish();
  const handler = createHandler(async (url) => current.respond(new URL(url).pathname));
  const sample = await tool(handler, "search", { query: "sample immigration" });
  const id = sample.results[0].id;
  const oldSearch = current.manifest.search.revision;

  current = publish({ cite: "https://www.loc.gov/item/revised/" });
  assert.equal(current.manifest.search.revision, oldSearch);
  const citations = await tool(handler, "search", { query: "sample immigration" });
  assert.match(citations.results[0].citations[0].url, /revised/);
  assert.notEqual(citations.edition, sample.edition);

  current = publish({ summary: "Corrected published text.", date: "February 3", added: true });
  const edited = await tool(handler, "fetch", { id });
  assert.equal(edited.id, id);
  assert.equal(edited.date, "February 3");
  assert.equal(edited.text, "Corrected published text.");
  const added = await tool(handler, "search", { query: "added research" });
  assert.equal(added.results.length, 1);
  assert.equal((await tool(handler, "state_history", { year: 2004, place: "NJ" })).records.length, 1);
  const source = (await tool(handler, "source_search", { query: "added source" })).records[0];
  assert.ok(source.id.endsWith("/sources/record/added-source/"));

  current = publish({ added: true, population: "Published estimate of 275 people.", sourceTitle: "Revised collection title" });
  const revisedPage = await tool(handler, "fetch", { id: source.id });
  assert.equal(revisedPage.title, "Revised collection title");
  assert.equal(revisedPage.url, source.url);
  assert.equal((await tool(handler, "source_search", { query: "revised collection" })).records[0].id, source.id);
  const corrected = (await tool(handler, "state_history", { year: 2004, place: "NJ" })).records[0];
  assert.match(corrected.text, /275 people/);

  current = publish({ withdrawn: true });
  assert.equal((await tool(handler, "fetch", { id })).found, false);
  assert.deepEqual((await tool(handler, "search", { query: "sample immigration" })).results, []);
});

test("A partial publication is retried and inconsistent citations are never returned", async () => {
  const old = publish();
  const changed = publish({ cite: "https://www.loc.gov/item/new-citation/" });
  const id = archiveOrigin + "/year/2004/#milestone-2004-sample";
  let manifestReads = 0;
  let dataFiles = old;
  const inconsistent = createHandler(async (input) => {
    const path = new URL(input).pathname;
    if (path === "/archive-release.json") {
      manifestReads += 1;
      return changed.respond(path);
    }
    return dataFiles.respond(path);
  });
  const failed = await tool(inconsistent, "fetch", { id });
  assert.equal(manifestReads, 2);
  assert.equal(failed.isError, true);
  assert.ok(!failed.citations);
  dataFiles = changed;
  const recovered = await tool(inconsistent, "fetch", { id });
  assert.match(recovered.citations[0].url, /new-citation/);
});
