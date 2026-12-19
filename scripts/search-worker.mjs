export const archiveOrigin = "https://americanimmigrationhistory.com";
export const indexRoot = "/assets/archive-search/v1/";
export const recordChunkSize = 48;
export const termBucketCount = 1024;

const searchPath = "/search/";
const pageSize = 15;
const maxQueryLength = 160;
const maxTerms = 12;
const kinds = Object.freeze({ all: "All results", year: "Milestones", state: "State Records", source: "Sources" });
const kindOrder = ["year", "state", "source"];
const navigation = [["/year/", "Yearly Index"], ["/state/", "State Record"], ["/about/", "About the Project"], ["/sources/", "Source Index"]];
const htmlEntities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => htmlEntities[character]);
const linkTo = (path) => escape(archiveOrigin + path);
const formatNumber = new Intl.NumberFormat("en-US");

export function normalizedTerms(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/\b(u\.s|d\.c)\.?(?![a-z])/g, (abbreviation) => abbreviation.replaceAll(".", ""))
    .replace(/\b([a-z]{1,3})[-‑–]([0-9][a-z0-9]*)\b/g, "$1$2")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function termBucket(term) {
  // Prefixes share a bucket. A query like "naturalizat" can also match "naturalization".
  let hash = 2166136261;
  for (const character of term.slice(0, 3)) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  return (hash >>> 0) % termBucketCount;
}

// Keep document IDs sorted and reserve the last three bits for the field's search weight.
const weightCount = 8;
export const encodePosting = (id, weight) => id * weightCount + weight;
export const postingId = (posting) => Math.floor(posting / weightCount);
export const postingWeight = (posting) => posting % weightCount;

function matchTerm(bucket, term) {
  if (Object.hasOwn(bucket, term)) return bucket[term];
  if (term.length < 3) return [];
  const matches = new Map();
  for (const [word, postings] of Object.entries(bucket)) {
    if (!word.startsWith(term)) continue;
    for (const posting of postings) {
      const id = postingId(posting);
      if (posting > (matches.get(id) ?? -1)) matches.set(id, posting);
    }
  }
  return [...matches.values()].sort((left, right) => left - right);
}

function findMatches(postings, start, end) {
  const ordered = postings.sort((left, right) => left.length - right.length);
  const cursors = ordered.map(() => 0);
  const scores = Array.from({ length: (weightCount - 1) * ordered.length + 1 }, () => []);
  candidates:
  for (const first of ordered[0]) {
    const id = postingId(first);
    if (id < start) continue;
    if (id >= end) break;
    let score = postingWeight(first);
    for (let index = 1; index < ordered.length; index += 1) {
      const list = ordered[index];
      let cursor = cursors[index];
      while (cursor < list.length && postingId(list[cursor]) < id) cursor += 1;
      if (cursor === list.length) break candidates;
      cursors[index] = cursor;
      if (postingId(list[cursor]) !== id) continue candidates;
      score += postingWeight(list[cursor]);
    }
    scores[score].push(id);
  }
  return scores.reverse().flat();
}

function kindBounds(counts, kind) {
  let offset = 0;
  for (const name of kindOrder) {
    if (name === kind) return [offset, offset + counts[name]];
    offset += counts[name];
  }
  return [0, offset];
}

export async function findRecords(terms, kind, requestedPage, read, limit = pageSize) {
  const { revision, counts } = await read(indexRoot + "index.json");
  if (!/^[a-f0-9]{20}$/.test(revision ?? "") || !kindOrder.every((name) => Number.isSafeInteger(counts?.[name]) && counts[name] >= 0)) {
    throw new Error("Invalid public search catalogue.");
  }
  const path = indexRoot + revision + "/";
  const buckets = [...new Set(terms.map(termBucket))];
  const termIndex = new Map(await Promise.all(buckets.map(async (bucket) => [bucket, await read(path + "terms/" + bucket + ".json")])));
  const lists = terms.map((term) => matchTerm(termIndex.get(termBucket(term)), term));
  const matchedIds = lists.some((list) => list.length === 0) ? [] : findMatches(lists, ...kindBounds(counts, kind));
  const pages = Math.max(1, Math.ceil(matchedIds.length / limit));
  const page = Math.min(pages, requestedPage);
  const offset = (page - 1) * limit;
  const selectedIds = matchedIds.slice(offset, offset + limit);
  const chunkOf = (id) => Math.floor(id / recordChunkSize);
  const chunks = [...new Set(selectedIds.map(chunkOf))];
  const recordsByChunk = new Map(await Promise.all(chunks.map(async (chunk) => [chunk, await read(path + "records/" + chunk + ".json")])));
  const records = selectedIds.map((id) => recordsByChunk.get(chunkOf(id))[id % recordChunkSize]);
  if (records.some((record) => !record?.path?.startsWith("/"))) throw new Error("Incomplete search results.");
  return { total: matchedIds.length, pages, page, offset, records };
}

async function readPublicIndex(path) {
  const url = new URL(path, archiveOrigin);
  // HTML and all versioned files are published together. Use the same current index
  // for the entire request, even when a new copy of the archive is being deployed.
  if (path === indexRoot + "index.json") url.searchParams.set("minute", String(Math.floor(Date.now() / 60000)));
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Could not load public search data.");
  return response.json();
}

function recordCard(record) {
  const original = record.originalUrl?.startsWith("https://")
    ? '<p><a class="year-data-link" href="' + escape(record.originalUrl) + '">Open original source</a></p>' : "";
  return [
    '<li class="panel archive-search-card">',
    '<p class="eyebrow">' + escape(record.label) + '</p>',
    '<h2><a rel="bookmark" href="' + linkTo(record.path) + '" aria-label="'
      + escape(record.title + " · " + record.label) + '">' + escape(record.title) + '</a></h2>',
    '<p>' + escape(record.summary) + '</p>',
    original,
    '</li>',
  ].join("");
}

function pagination(query, kind, { page, pages }) {
  if (pages <= 1) return "";
  const pageLink = (number, label, direction) => {
    const params = new URLSearchParams({ q: query, kind, page: String(number) });
    return '<a rel="' + direction + '" href="' + searchPath + '?' + escape(params) + '">' + label + '</a>';
  };
  return '<nav class="archive-search-pagination" aria-label="Search result pages">'
    + (page > 1 ? pageLink(page - 1, "Previous results", "prev") : "")
    + '<span>Page ' + formatNumber.format(page) + ' of ' + formatNumber.format(pages) + '</span>'
    + (page < pages ? pageLink(page + 1, "Next results", "next") : "")
    + '</nav>';
}

function resultStatus(query, problem, result) {
  if (problem) return problem;
  if (!query) return "Search milestone titles and explanations, State Records, and the Source Index.";
  if (!result.total) return 'No results for “' + query + '”. Try fewer words or choose a different record type.';
  const first = formatNumber.format(result.offset + 1);
  const last = formatNumber.format(result.offset + result.records.length);
  const range = first === last ? first : first + "–" + last;
  const total = formatNumber.format(result.total);
  return 'Showing ' + range + ' of ' + total + (result.total === 1 ? ' result' : ' results') + ' for “' + query + '”.';
}

function documentHTML({ query, kind, problem, invalid, result }) {
  const siteName = "American Immigration History";
  const title = query ? "Search results" : "Search the archive";
  const navLinks = navigation.map(([path, label]) => '<a href="' + linkTo(path) + '">' + label + '</a>').join("");
  const indexes = navigation.filter(([path]) => path !== "/about/")
    .map(([path, label]) => '<li><a href="' + linkTo(path) + '">' + label + '</a></li>').join("");
  const options = Object.entries(kinds).map(([value, label]) =>
    '<option value="' + value + '"' + (value === kind ? " selected" : "") + '>' + label + '</option>').join("");
  const results = result?.records.length
    ? '<ol class="archive-search-results" role="list" aria-label="Search results" start="' + (result.offset + 1) + '">' + result.records.map(recordCard).join("") + '</ol>'
      + pagination(query, kind, result)
    : '<nav aria-label="Browse the archive"><ul class="archive-search-indexes" role="list">' + indexes + '</ul></nav>';
  const inputState = invalid ? ' aria-invalid="true" aria-describedby="archive-search-status"' : "";
  const styles = linkTo("/styles.css?v=10");
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + '<meta name="theme-color" content="#132d40">\n'
    + '<title>' + title + ' | ' + siteName + '</title>\n'
    + '<link rel="icon" type="image/svg+xml" href="' + linkTo("/assets/emblem.svg") + '">\n'
    + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400..700&amp;family=Libre+Caslon+Display&amp;display=swap">\n'
    + '<link rel="stylesheet" href="' + styles + '">\n'
    + '</head>\n<body>\n<a class="skip-link" href="#main">Skip to content</a>'
    + '<header class="site-header"><div class="wrap masthead">'
    + '<a class="brand" href="' + linkTo("/") + '" aria-label="' + siteName + ' home">'
    + '<img src="' + linkTo("/assets/emblem.svg") + '" width="42" height="42" alt=""><span>' + siteName + '</span></a>'
    + '<nav class="site-nav" aria-label="Main navigation">' + navLinks + '</nav></div></header>\n'
    + '<main class="wrap content-page archive-results archive-html-search" id="main" tabindex="-1">'
    + '<h1>' + title + '</h1>'
    + '<form class="archive-search-form" role="search" aria-label="Archive" method="get" action="' + searchPath + '">'
    + '<div class="field archive-query-field"><label for="archive-query">Search the archive</label>'
    + '<input id="archive-query" name="q" type="search" maxlength="' + maxQueryLength + '" required value="' + escape(query) + '"' + inputState + '></div>'
    + '<div class="field"><label for="archive-search-kind">Record type</label>'
    + '<select id="archive-search-kind" name="kind">' + options + '</select></div>'
    + '<button class="archive-search-submit" type="submit">Search</button></form>'
    + '<p id="archive-search-status">' + escape(resultStatus(query, problem, result)) + '</p>'
    + results + '</main>\n'
    + '<footer class="site-footer"><div class="wrap footer-inner"><a class="footer-name" href="' + linkTo("/") + '">' + siteName + '</a>'
    + '<a href="' + linkTo("/sources/") + '">Source Index</a></div></footer>\n</body>\n</html>\n';
}

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src " + archiveOrigin + " https://fonts.googleapis.com; img-src " + archiveOrigin
    + "; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, follow",
};

export async function handleSearch(request, read = readPublicIndex) {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  if (url.pathname === "/" || url.pathname === "/search") {
    return new Response(null, { status: 308, headers: { Location: searchPath + url.search } });
  }
  if (url.pathname !== searchPath) return new Response("Page not found.", { status: 404 });
  const raw = (url.searchParams.get("q") ?? "").trim();
  const query = raw.slice(0, maxQueryLength);
  const terms = [...new Set(normalizedTerms(query))];
  const wantedKind = url.searchParams.get("kind");
  const kind = Object.hasOwn(kinds, wantedKind) ? wantedKind : "all";
  const pageNumber = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  let problem = "";
  let invalid = false;
  let status = 200;
  let result;
  if (url.searchParams.has("q") && (!terms.length || raw.length > maxQueryLength || terms.length > maxTerms)) {
    const message = !terms.length ? "Enter a word or year to search."
      : "Shorten your search to 160 characters and at most 12 different words.";
    problem = message;
    invalid = true;
    status = 400;
  } else if (query) {
    try {
      result = await findRecords(terms, kind, page, read);
    } catch {
      problem = "Search is temporarily unavailable. Try again or browse a record index below.";
      status = 503;
    }
  }
  return new Response(request.method === "HEAD" ? null : documentHTML({ query, kind, problem, invalid, result }), { status, headers });
}

export default { fetch: (request) => handleSearch(request) };
