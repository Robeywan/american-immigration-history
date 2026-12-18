const assert = require("node:assert/strict");
const { join } = require("node:path");

const {
  origin, siteName, escape, readJson, publicSource, archivePage, structuredGraph, checkPermalinks, permalink,
} = require("./publication.cjs");

const idsFile = join(__dirname, "source-permalinks.json");
const safeId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readSources(source) {
  const helpers = require(join(source, "record-data.js"));
  const { sources, waves, reviewed } = readJson(join(source, "assets", "source-register.json"));
  const { sourceTracks, sourceIndexUrl, sourcesPerPage, sourceUrl, waveUrl, waveAnchor } = helpers;
  const entries = sources.map((sourceItem) => {
    const { id, institution, kind, period, geography, summary, use, tracks } = sourceItem;
    assert.ok(safeId.test(id) && tracks?.length && tracks.every((track) => Object.hasOwn(sourceTracks, track)), "Invalid source " + id);
    assert.ok([institution, kind, period, geography, summary, use].every((value) => typeof value === "string" && value.trim()), "Incomplete source " + id);
    return { id, ...publicSource(sourceItem, id), institution, kind, period, geography, summary, use, tracks };
  });
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  assert.equal(byId.size, entries.length, "Duplicate Source Index ID");
  const guides = waves.map((wave) => {
    const { track, period, title, geography, summary } = wave;
    assert.ok(Object.hasOwn(sourceTracks, track), "Invalid migration guide track " + track);
    assert.ok([period, title, geography, summary].every((value) => typeof value === "string" && value.trim()), "Incomplete migration guide " + title);
    assert.ok(wave.sources?.length && wave.sources.every((id) => byId.has(id)), "Missing source reference for " + title);
    const id = waveAnchor(wave);
    assert.ok(safeId.test(id), "Invalid migration guide ID " + id);
    return { id, track, period, title, geography, summary, url: waveUrl(wave), sources: wave.sources };
  });
  assert.equal(new Set(guides.map(({ id }) => id)).size, guides.length, "Duplicate migration guide ID");
  const listing = new Map([["all", entries], ...Object.keys(sourceTracks).map((track) => [track, entries.filter((entry) => entry.tracks.includes(track))])]);
  const pages = [];
  for (const [track, records] of listing) {
    const pageCount = Math.ceil(records.length / sourcesPerPage);
    for (let page = 1; page <= pageCount; page += 1) {
      const start = (page - 1) * sourcesPerPage;
      const end = Math.min(start + sourcesPerPage, records.length);
      pages.push({ path: sourceIndexUrl(track, page), track, page, pageCount, start, end,
        count: records.length, entries: records.slice(start, end) });
    }
  }

  return { ...helpers, entries, byId, guides, pages, reviewed,
    registered: { sources: entries.map(({ id }) => id).sort(), guides: guides.map(({ id }) => id).sort() } };
}

function checkSourceIds(index, refresh) {
  checkPermalinks(idsFile, index.registered, refresh, "--register-source-permalinks.");
}

function sourceCard(source, index, detail = false) {
  const heading = detail ? "h2" : "h3";
  const label = `source-record-${source.id}`;
  const external = `<a class="source-title" href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.title)} <span class="external-icon" aria-hidden="true">↗</span></a>`;
  return `<article class="panel source-card${detail ? " source-detail" : ""}" aria-labelledby="${label}">
    <p class="eyebrow">${escape(source.institution)}</p>
    <${heading} id="${label}">${external}</${heading}>
    <p class="source-period">${escape(source.kind)} · ${escape(source.period)}</p>
    <p class="source-geography">${escape(source.geography)}</p>
    <p class="source-summary">${escape(source.summary)}</p>
    <p class="source-use"><strong>For the archive</strong>${escape(source.use)}</p>
    ${permalink(index.sourceUrl(source.id), source.title)}
  </article>`;
}

function pageControls(index, listing) {
  const { page, pageCount, track } = listing;
  const step = (id, label, current) => {
    const link = current > 0 && current <= pageCount ? `href="${index.sourceIndexUrl(track, current)}#register-heading"`
      : 'role="link" aria-disabled="true"';
    return `<a id="${id}" ${link}>${label}</a>`;
  };
  return `${step("source-previous", "Previous", page - 1)}
    <span id="source-page-number">Page ${page} of ${pageCount}</span>
    ${step("source-next", "Next", page + 1)}`;
}

function guideList(index) {
  return `<section class="wrap content-page" aria-labelledby="migration-guides-heading">
    <div class="register-heading">
      <h2 id="migration-guides-heading">Migration waves and routes</h2>
      <a class="arrow-link" href="/sources/">Back to the Source Index <span aria-hidden="true">→</span></a>
    </div>
    <p class="guides-intro">Each lead pairs a movement or period with collections to check. The date ranges show the research focus.</p>
    <div class="wave-groups">
      ${Object.entries(index.sourceTracks).map(([track, label]) => `<section class="panel guide-collection" aria-labelledby="guide-track-${track}">
        <h3 id="guide-track-${track}">${escape(label)}</h3>
        <ul class="wave-list">
          ${index.guides.filter((guide) => guide.track === track).map((guide) => `<li class="wave-item" id="${guide.id}">
            <p class="eyebrow">${escape(guide.period)}</p>
            <h4>${escape(guide.title)}</h4>
            <p class="wave-geography">${escape(guide.geography)}</p>
            <p class="wave-summary">${escape(guide.summary)}</p>
            <ul class="wave-links" aria-label="Related sources">${guide.sources.map((id) => (
              `<li><a href="${index.sourceUrl(id)}">${escape(index.byId.get(id).title)}</a></li>`
            )).join("")}</ul>
            ${permalink(guide.url, guide.title)}
          </li>`).join("\n")}
        </ul></section>`).join("\n")}
    </div>
  </section>`;
}

function sourceDetail(index, entry) {
  return `<div class="wrap content-page">
    <a class="arrow-link source-detail-back" href="/sources/"><span aria-hidden="true">←</span> Back to the Source Index</a>
    ${sourceCard(entry, index, true)}
  </div>`;
}

function sourcePageMetadata(index, path, listing, detail) {
  const guides = path === "/sources/guides/";
  const area = index.sourceTracks[listing?.track];
  const name = detail ? `${detail.title} | Source Index | ${siteName}`
    : guides ? `Migration waves and routes | ${siteName}`
    : `${area ? area + " | " : ""}Source Index${listing?.page > 1 ? " · Page " + listing.page : ""} | ${siteName}`;
  const description = detail?.summary || (guides
    ? "Research guides with dates, places, and sources for immigration and migration routes."
    : "Find passenger lists, documents, population tables, and firsthand accounts in the American immigration archive.");
  const page = archivePage(path, name, description, detail ? "WebPage" : "CollectionPage");
  if (detail) {
    page.mainEntity = {
      "@type": "CreativeWork", name: detail.title, description: detail.summary, url: detail.url,
    };
    return { page, graph: structuredGraph(page) };
  }
  if (guides) {
    const nodes = index.guides.map(({ url, title, summary, sources }) => ({
      "@type": "Article", "@id": origin + url, url: origin + url, headline: title, description: summary,
      isPartOf: { "@id": page.url }, citation: sources.map((id) => {
        const entry = index.byId.get(id);
        return { "@type": "CreativeWork", name: entry.title, url: entry.url, subjectOf: { "@id": origin + index.sourceUrl(id) } };
      }),
    }));
    page.mainEntity = list(nodes.map((node) => ({ item: { "@id": node["@id"] } })));
    return { page, graph: structuredGraph(page, nodes) };
  }

  page.mainEntity = list(listing.entries.map((source) => ({ name: source.title, url: origin + index.sourceUrl(source.id) })));
  return { page, graph: structuredGraph(page) };
}

function list(items) {
  return { "@type": "ItemList", numberOfItems: items.length,
    itemListElement: items.map((item, position) => ({ "@type": "ListItem", position: position + 1, ...item })) };
}

function sourceCsv(index) {
  const columns = ["Title", "Institution", "Research area", "Type", "Period", "Geography", "Summary", "Use in the archive", "URL"];
  const rows = index.entries.map((entry) => [
    entry.title, entry.institution, entry.tracks.map((track) => index.sourceTracks[track]).join(" / "),
    entry.kind, entry.period, entry.geography, entry.summary, entry.use, entry.url,
  ]);
  const csvCell = (value) => {
    const safeValue = /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + safeValue.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

module.exports = { readSources, checkSourceIds, sourceCard, pageControls, guideList, sourceDetail, sourcePageMetadata, sourceCsv };
