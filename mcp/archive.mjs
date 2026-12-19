import { archiveOrigin, findRecords, indexRoot, normalizedTerms } from "../scripts/search-worker.mjs";

const releasePath = "/archive-release.json";
const yearIndex = "/year/index.json";
const stateIndex = "/state/index.json";
const sourceIndex = "/sources/index.json";
const stateCoverage = "/state/coverage.json";
const collections = new Set([yearIndex, stateIndex, sourceIndex, stateCoverage]);
const periodFile = /^\/(?:year\/[1-9]\d{3}\/milestones|state\/[1-9]\d{3}\/records)\.json$/;
const digestPattern = /^[a-f0-9]{64}$/;
const revisionPattern = /^[a-f0-9]{20}$/;
const archiveData = "https://americanimmigrationhistory.com";
const pagesPerCall = 5;
const utf8 = new TextEncoder();
const notes = {
  gap: "A gap means this archive has no record for this selection. It does not establish that migration did not occur.",
  geography: "State labels use modern boundaries for reference. Preserve the historical jurisdiction described in each record.",
  evidence: "Source listings and migration research leads identify evidence to consult. Cite the specific record and original sources and distinguish published findings from leads.",
  comparisons: "Verify the measures, source definitions, reporting periods, residence or admission basis, units, denominators and geography before comparing. Missing values are unknown. Foreign-born population, net migration, admissions, visas, naturalizations and enforcement events measure different things.",
  policy: "Use these records as historical evidence. Check whether each date refers to enactment, implementation, amendment, a ruling or repeal. Use current official sources for present-day procedures or eligibility.",
};

export class ArchiveUnavailable extends Error {}

export function recordPath(value) {
  if (typeof value !== "string" || value.length > 300) return null;
  const prefix = archiveOrigin;
  const input = value.startsWith(prefix + "/") ? value.slice(prefix.length) : value;
  if (/^\/year\/[1-9]\d{3}\/#milestone-[1-9]\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input)) return input;
  if (/^\/state\/[1-9]\d{3}\/#state-[A-Z]{2}(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(input)) return input;
  if (/^\/sources\/record\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(input)) return input;
  if (/^\/sources\/guides\/#wave-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input)) return input;
  return null;
}

function matches(terms, ...values) {
  const available = new Set(normalizedTerms(values.join(" ")));
  return terms.every((term) => available.has(term)
    || (term.length >= 4 && [...available].some((word) => word.startsWith(term))));
}

function termsOf(string = "") {
  const terms = [...new Set(normalizedTerms(string))];
  if (terms.length > 12) throw new RangeError("Use at most 12 different search words.");
  return terms;
}

function pageRows(rows, page, limit) {
  const start = (page - 1) * limit;
  return { total: rows.length, nextPage: start + limit < rows.length ? page + 1 : null, records: rows.slice(start, start + limit) };
}

function noRecord() {
  return { found: false, message: "This permanent record was not found in the current public archive. " + notes.gap };
}

async function sha256(buffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readBytes(response, maximum) {
  if (!response.body || Number(response.headers.get("content-length")) > maximum) {
    await response.body?.cancel();
    throw new ArchiveUnavailable("Public document exceeds the configured limit.");
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) throw new ArchiveUnavailable("Public document exceeds the configured limit.");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}

export async function fetchJson(fetcher, url, expectedDigest) {
  try {
    const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(7000) });
    if (!response.ok || !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      throw new ArchiveUnavailable("The published archive document could not be loaded.");
    }
    const bytes = await readBytes(response, 4 * 1024 * 1024);
    if (expectedDigest && await sha256(bytes) !== expectedDigest) {
      throw new ArchiveUnavailable("The archive is publishing a new edition.");
    }
    return { body: JSON.parse(new TextDecoder().decode(bytes)), publishedAt: response.headers.get("last-modified") };
  } catch (error) {
    if (error instanceof ArchiveUnavailable) throw error;
    throw new ArchiveUnavailable("The published archive document could not be read.");
  }
}

async function snapshot(fetcher, refresh) {
  const manifestUrl = new URL(releasePath, archiveData);
  const now = Date.now();
  manifestUrl.searchParams.set("review", String(refresh ? now : Math.floor(now / 120000)));
  const { body: manifest, publishedAt } = await fetchJson(fetcher, manifestUrl.href);
  if (manifest.format !== 1 || !digestPattern.test(manifest.revision ?? "") || !revisionPattern.test(manifest.search?.revision ?? "")
    || !manifest.publicData || [yearIndex, stateIndex, sourceIndex].some((path) => !digestPattern.test(manifest.publicData[path] ?? ""))) {
    throw new ArchiveUnavailable("The archive release manifest could not be verified.");
  }
  const foundDigest = await sha256(utf8.encode(JSON.stringify({ format: manifest.format, search: manifest.search, publicData: manifest.publicData })));
  if (foundDigest !== manifest.revision) throw new ArchiveUnavailable("The archive release fingerprint is inconsistent.");
  const reads = new Map();

  function data(path) {
    if (!collections.has(path) && !periodFile.test(path)) throw new RangeError("Unsupported archive data path.");
    const signature = manifest.publicData[path];
    if (!digestPattern.test(signature ?? "")) return Promise.resolve(null);
    if (!reads.has(path)) {
      const url = new URL(path, archiveData);
      url.searchParams.set("archive", signature.slice(0, 20));
      reads.set(path, fetchJson(fetcher, url.href, signature).then(({ body }) => body));
    }
    return reads.get(path);
  }

  const searchPath = new RegExp("^" + indexRoot + manifest.search.revision + "/(?:terms|records)/\\d{1,6}\\.json$");
  function readSearch(path) {
    if (path === indexRoot + "index.json") return Promise.resolve(manifest.search);
    if (!searchPath.test(path)) throw new ArchiveUnavailable("The search catalogue path is inconsistent.");
    return fetchJson(fetcher, archiveData + path).then(({ body }) => body);
  }
  return { manifest, publishedAt, data, readSearch };
}

export async function withArchive(fetcher, operation) {
  for (const refresh of [false, true]) {
    try {
      const edition = await snapshot(fetcher, refresh);
      const output = await operation(edition);
      return { ...output, edition: edition.manifest.revision };
    } catch (error) {
      if (!(error instanceof ArchiveUnavailable) || refresh) throw error;
    }
  }
}

function milestone(entry, era) {
  return {
    id: entry.url, title: entry.title, text: entry.summary, date: entry.dateLabel, year: entry.year,
    era, type: "milestone", url: entry.url, citations: entry.sources,
    relatedStateRecords: entry.relatedStateRecords,
  };
}

function stateEntry(entry, record, section) {
  return {
    id: entry.url, title: entry.title, text: entry.summary, date: entry.dateLabel, year: record.year,
    place: record.name, section: section.label, type: "state entry", url: entry.url,
    citations: entry.sources, stateRecord: record.url, relatedMilestones: record.relatedMilestones,
  };
}

function sourceCitation(source) {
  return {
    title: source.title, url: source.url, institution: source.institution, period: source.period,
    geography: source.geography, evidenceType: source.kind, archiveRecord: source.recordUrl,
  };
}

function sourceEntry(source) {
  return {
    id: source.recordUrl, title: source.title, text: source.summary, type: "source listing",
    url: source.recordUrl, period: source.period, geography: source.geography, use: source.use,
    citations: [sourceCitation(source)], evidenceNote: notes.evidence,
  };
}

function migrationGuide(guide, sources) {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const resolved = guide.sources.map((id) => byId.get(id));
  if (resolved.some((source) => !source)) throw new ArchiveUnavailable("A migration guide citation has not been published.");
  return {
    id: guide.url, title: guide.title, text: guide.summary, type: "migration research guide", url: guide.url,
    period: guide.period, geography: guide.geography, citations: resolved.map(sourceCitation), evidenceNote: notes.evidence,
  };
}

function compactPlace(record) {
  return {
    code: record.code, place: record.name, year: record.year, recordCount: record.count, coverage: record.status,
    url: record.url, tableUrl: archiveOrigin + "/state/" + record.year + "/?view=table#state-table",
  };
}

async function statePlace(archive, year, code) {
  const collection = await archive.data("/state/" + year + "/records.json");
  return collection?.records.find((record) => record.code === code);
}

export async function fetchRecord(archive, { id }) {
  const path = recordPath(id);
  if (!path) throw new RangeError("Enter a permanent American Immigration History milestone, State Record, source or guide URL.");
  const url = archiveOrigin + path;
  const [page, anchor] = path.split("#");
  const year = Number(page.split("/")[2]);
  if (path.startsWith("/year/")) {
    const collection = await archive.data(page + "milestones.json");
    const entry = collection?.milestones.find((item) => item.url === url);
    return entry ? { found: true, ...milestone(entry, collection.era) } : noRecord();
  }
  if (path.startsWith("/state/")) {
    const code = anchor.split("-")[1];
    const record = await statePlace(archive, year, code);
    if (!record) return noRecord();
    if (anchor === "state-" + code) {
      const groups = record.sections.map(({ key, label, entries }) => ({ key, label, count: entries.length }));
      return {
        found: true, id: url, title: record.name + ", " + year, type: "state record", ...compactPlace(record),
        text: record.summary ?? record.status, groups, relatedMilestones: record.relatedMilestones,
        citations: [], note: "Use state_history for individually cited entries. " + notes.geography,
      };
    }
    for (const section of record.sections) {
      const entry = section.entries.find((item) => item.url === url);
      if (entry) return { found: true, ...stateEntry(entry, record, section) };
    }
    return noRecord();
  }
  const { sources, guides } = await archive.data(sourceIndex);
  const source = sources.find((item) => item.recordUrl === url);
  if (source) return { found: true, ...sourceEntry(source) };
  const guide = guides.find((item) => item.url === url);
  return guide ? { found: true, ...migrationGuide(guide, sources) } : noRecord();
}

export async function searchArchive(archive, { query, kind = "all", page = 1, limit = 5 }) {
  const terms = termsOf(query);
  if (!terms.length) throw new RangeError("Enter a word, place, name, or year.");
  let ranked;
  try {
    ranked = await findRecords(terms, kind, page, archive.readSearch, limit);
  } catch {
    throw new ArchiveUnavailable("The archive search index could not be verified.");
  }
  if (page > ranked.pages) return { results: [], total: ranked.total, nextPage: null, guidance: notes.gap };
  const results = await Promise.all(ranked.records.map(async (result) => {
    const match = await fetchRecord(archive, { id: result.path });
    if (!match.found || match.title !== result.title || match.text !== result.summary) {
      throw new ArchiveUnavailable("The public search and records disagree during publication.");
    }
    return match;
  }));
  const guidance = results.length ? notes.evidence : notes.gap;
  return { results, total: ranked.total, nextPage: page < ranked.pages ? page + 1 : null, guidance };
}

export async function timeline(archive, { from, to, era, place, topic, cursor, limit = 8 }) {
  const { years, eras } = await archive.data(yearIndex);
  const range = era && eras.find((item) => item.name.toLowerCase() === era.toLowerCase());
  if (era && !range) return { records: [], next: null, availableEras: eras.map(({ name }) => name), coverage: notes.gap };
  const earliest = from ?? range?.start ?? years[0].year;
  const latest = to ?? range?.end ?? years.at(-1).year;
  if (earliest > latest) throw new RangeError("The start year must be earlier than or equal to the end year.");
  const start = cursor?.year ?? earliest;
  const begin = Math.max(earliest, start);
  const requested = years.filter(({ year }) => year >= begin && year <= latest
    && (!range || (year >= range.start && year <= range.end)));
  const selected = requested.slice(0, pagesPerCall);
  const loaded = await Promise.all(selected.map(({ year }) => archive.data("/year/" + year + "/milestones.json")));
  const output = [];
  const terms = termsOf(topic);
  const searched = [];
  for (const collection of loaded) {
    if (!collection) throw new ArchiveUnavailable("The year directory and public archive are inconsistent.");
    searched.push(collection.year);
    const events = collection.milestones.filter((entry) => (!place || entry.relatedStateRecords.some(({ code }) => code === place))
      && matches(terms, entry.title, entry.summary, entry.sources.map(({ title }) => title)));
    const first = collection.year === start ? cursor?.offset ?? 0 : 0;
    for (let index = first; index < events.length; index += 1) {
      if (output.length === limit) {
        return { records: output, next: { year: collection.year, offset: index }, searched, geography: notes.geography };
      }
      output.push(milestone(events[index], collection.era));
    }
  }
  return {
    records: output, next: requested[pagesPerCall] ? { year: requested[pagesPerCall].year, offset: 0 } : null,
    searched, geography: notes.geography, coverage: output.length ? "The listed milestones reflect the selected years and archive filters." : notes.gap,
  };
}

export async function stateHistory(archive, { year, place, section = "all", page = 1, limit = 6 }) {
  const record = await statePlace(archive, year, place);
  if (!record) return { records: [], total: 0, nextPage: null, coverage: notes.gap };
  const matches = record.sections.filter(({ key }) => section === "all" || key === section)
    .flatMap((group) => group.entries.map((entry) => stateEntry(entry, record, group)));
  const { records, total, nextPage } = pageRows(matches, page, limit);
  return {
    state: compactPlace(record), records, total, nextPage,
    coverage: matches.length ? record.status : notes.gap, geography: notes.geography,
    relatedMilestones: record.relatedMilestones.slice(0, 16),
  };
}

export async function sourceSearch(archive, { query = "", track, page = 1, limit = 6 }, guide = false) {
  const { sources, guides } = await archive.data(sourceIndex);
  const terms = termsOf(query);
  const candidates = (guide ? guides : sources).filter((record) =>
    (!track || (guide ? record.track === track : record.tracks.includes(track)))
    && matches(terms, record.title, record.geography, record.period, record.summary, record.institution ?? ""));
  const { records, total, nextPage } = pageRows(candidates, page, limit);
  return {
    records: guide ? records.map((entry) => migrationGuide(entry, sources)) : records.map(sourceEntry),
    total, nextPage, guidance: candidates.length ? notes.evidence : notes.gap,
  };
}

const policyTopics = /\b(law|act|court|visa|treaty|program|order|regulation|ruling|citizenship|policy|ban|quotas?|naturalization)\b/i;
export async function policyHistory(archive, args) {
  if (args.year !== undefined) {
    const output = await timeline(archive, { from: args.year, to: args.year, place: args.place,
      topic: args.query, limit: args.limit ?? 8, cursor: args.cursor });
    return { ...output, records: output.records.filter(({ title, text }) => policyTopics.test(title + " " + text)), policyNote: notes.policy };
  }
  const output = await searchArchive(archive, { query: args.query, kind: "year", page: args.page, limit: args.limit });
  const relevant = output.results.filter(({ title, text, relatedStateRecords }) =>
    (!args.place || relatedStateRecords.some(({ code }) => code === args.place)) && policyTopics.test(title + " " + text));
  return { records: relevant, nextPage: output.nextPage, policyNote: notes.policy, coverage: relevant.length ? output.guidance : notes.gap };
}

export async function compareData(archive, { left, right, section, measure = "" }) {
  const [a, b] = await Promise.all([
    stateHistory(archive, { ...left, section, limit: 20 }),
    stateHistory(archive, { ...right, section, limit: 20 }),
  ]);
  const terms = termsOf(measure);
  const select = (entry) => entry.records
    .filter((item) => matches(terms, item.title, item.text)).slice(0, 6);
  const leftRecords = select(a);
  const rightRecords = select(b);
  const titles = new Set(rightRecords.map(({ title }) => title.toLowerCase()));
  const sharedTitles = [...new Set(leftRecords.filter(({ title }) => titles.has(title.toLowerCase())).map(({ title }) => title))];
  return {
    left: { state: a.state ?? left, records: leftRecords, coverage: leftRecords.length ? a.coverage : notes.gap },
    right: { state: b.state ?? right, records: rightRecords, coverage: rightRecords.length ? b.coverage : notes.gap },
    potentialMatches: sharedTitles,
    compatibility: sharedTitles.length ? "Matching measure titles require source-definition review before calculating differences." : "The selected records do not establish comparable measures.",
    caution: notes.comparisons,
  };
}

export async function coverage(archive, { year, place, topic } = {}) {
  const [directory, states, stateDirectory] = await Promise.all([
    archive.data(yearIndex), archive.data(stateIndex), place ? archive.data(stateCoverage) : null,
  ]);
  const firstYear = directory.years[0].year;
  const lastYear = directory.years.at(-1).year;
  const selected = year === undefined ? null : directory.years.find((row) => row.year === year);
  const state = selected && place ? await statePlace(archive, year, place) : null;
  const leads = topic ? await sourceSearch(archive, { query: topic, limit: 5 }) : null;
  return {
    firstYear, lastYear, eras: directory.eras,
    collectionCount: states.years.length, selection: selected ?? null, state: state ? compactPlace(state) : null,
    placeCoverage: stateDirectory?.places[place] ?? null,
    sourceLeads: leads?.records ?? [], guidance: notes.gap + " This index’s first year is not the beginning of migration or Indigenous history.",
    geography: notes.geography,
  };
}

export async function status(archive) {
  const [years, states, sources] = await Promise.all([archive.data(yearIndex), archive.data(stateIndex), archive.data(sourceIndex)]);
  return {
    revision: archive.manifest.revision, searchRevision: archive.manifest.search.revision,
    verifiedAt: new Date().toISOString(), publishedAt: archive.publishedAt, stale: false,
    counts: {
      milestones: years.years.reduce((sum, row) => sum + row.milestones, 0),
      stateEntries: states.years.reduce((sum, row) => sum + row.entries, 0),
      sources: sources.sources.length, migrationGuides: sources.guides.length,
    },
    availability: "Public records are verified against the current release on demand.",
    indexes: [archiveOrigin + "/year/", archiveOrigin + "/state/", archiveOrigin + "/sources/"],
  };
}
