import assert from "node:assert/strict";

const endpoint = process.argv[2] ?? "https://mcp.americanimmigrationhistory.wiki/mcp";
const version = "2025-11-25";
let sequence = 0;

async function send(method, params) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": version,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++sequence, method, params }),
    signal: AbortSignal.timeout(20000),
  });
  const message = await response.json();
  assert.equal(response.status, 200, JSON.stringify(message));
  assert.equal(message.id, sequence);
  assert.ok(message.result, JSON.stringify(message));
  return message.result;
}

async function call(name, args, invalid = false) {
  const result = await send("tools/call", { name, arguments: args });
  assert.equal(result.isError === true, invalid, JSON.stringify(result).slice(0, 450));
  const value = result.structuredContent;
  const rows = value.records ?? value.results ?? value.sourceLeads
    ?? (value.citations ? [value] : [...(value.left?.records ?? []), ...(value.right?.records ?? [])]);
  console.log(JSON.stringify({
    tool: name,
    count: rows.length,
    entries: rows.slice(0, 3).map(({ title, url, citations }) => ({ title, url, originalCitations: citations?.length ?? 0 })),
    edition: value.edition,
    ...(value.counts ? { counts: value.counts, checked: value.verifiedAt, publishedAt: value.publishedAt, stale: value.stale } : {}),
    ...(value.next || value.nextPage ? { next: value.next ?? value.nextPage } : {}),
    ...(value.error ? { error: value.error } : {}),
  }));
  return value;
}

const initialized = await send("initialize", { protocolVersion: version, clientInfo: { name: "Archive review client", version: "1.0.0" }, capabilities: {} });
assert.equal(initialized.serverInfo.title, "American Immigration History");
const { tools } = await send("tools/list", {});
assert.equal(tools.length, 10);
assert.ok(tools.every(({ annotations }) => annotations.readOnlyHint));
console.log(JSON.stringify({ server: initialized.serverInfo.title, protocol: initialized.protocolVersion, tools: tools.map(({ name }) => name) }));

const published = await call("status", {});
assert.equal(published.stale, false);
const records = await call("search", { query: "Freehold 2004", kind: "year" });
const milestone = records.results[0];
assert.ok(milestone.citations.length);
assert.deepEqual((await call("fetch", { id: milestone.id })).citations, milestone.citations);
const history = await call("timeline", { from: 1790, to: 1924, topic: "naturalization" });
assert.equal(history.next.year, 1795);
await call("timeline", { from: 1790, to: 1924, topic: "naturalization", cursor: history.next });
await call("timeline", { from: 1845, to: 1855, topic: "Irish immigration" });
await call("policy_history", { year: 1924, query: "immigration act" });
await call("state_history", { year: 2004, place: "NY", section: "population" });
await call("compare_data", { left: { year: 2004, place: "NY" }, right: { year: 2004, place: "CA" }, section: "population" });
await call("migration_guides", { query: "Vietnamese refugees" });
await call("search", { query: "Vietnamese refugees 1975", kind: "year" });
await call("coverage", { year: 1521, place: "ID", topic: "Idaho" });
await call("source_search", { query: "Idaho" });
await call("source_search", { query: "Ellis Island" });
await call("fetch", { id: "https://example.com/private-research" }, true);
console.log(JSON.stringify({ verified: true, message: "All ten tools verified using an independent anonymous MCP client." }));
