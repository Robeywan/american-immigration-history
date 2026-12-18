const assert = require("node:assert/strict");
const { join } = require("node:path");
const {
  origin, siteName, escape, readJson, range, rootPath, publicSource,
  archivePage, structuredGraph, checkPermalinks, permalink,
} = require("./publication.cjs");

const idFile = join(__dirname, "state-entry-ids.json");
const goodId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readStateIndex(source, archive, byYear) {
  const helpers = require(join(source, "record-data.js"));
  const { stateSections, stateUrl, stateEntryAnchor, stateEntryId, legacyStateEntryAnchor } = helpers;
  const geography = readJson(join(source, "assets", "us-states.json"));
  const places = [
    { abbr: "US", name: "United States" },
    ...geography.map(({ abbr, name }) => ({ abbr, name })).sort((a, b) => a.name.localeCompare(b.name, "en-US")),
  ];
  const placeCodes = new Set(places.map(({ abbr }) => abbr));
  assert.equal(placeCodes.size, places.length, "Duplicate public state code");
  const groups = new Map();
  const collections = new Map();

  for (const year of archive.entries.keys()) {
    const rawPlaces = byYear[year] ?? {};
    for (const code of Object.keys(rawPlaces)) assert.ok(placeCodes.has(code), "Unsupported location in " + year + ": " + code);
    const related = new Map();
    for (const milestone of archive.entries.get(year)) {
      for (const { code } of milestone.relatedStateRecords) {
        if (!related.has(code)) related.set(code, []);
        related.get(code).push({ title: milestone.title, url: milestone.url });
      }
    }

    const records = places.map(({ abbr, name }) => {
      const record = rawPlaces[abbr] ?? {};
      const sections = stateSections.map(([key, label]) => {
        const ids = new Set();
        const entries = (record[key] ?? []).map((entry, index) => {
          const id = stateEntryId(entry);
          assert.ok(goodId.test(id) && !ids.has(id), "Invalid or duplicate State Record ID: " + year + "/" + abbr + "/" + key + "/" + id);
          assert.ok(entry.title?.trim() && entry.summary?.trim(), "Incomplete State Record: " + year + "/" + abbr + "/" + id);
          ids.add(id);
          const group = key + "/" + id;
          if (!groups.has(group)) groups.set(group, []);
          groups.get(group).push(year + "-" + abbr);
          const anchor = stateEntryAnchor(abbr, key, entry);
          return {
            id,
            anchor,
            legacyAnchor: legacyStateEntryAnchor(abbr, key, index + 1),
            url: origin + stateUrl(year) + "#" + anchor,
            dateLabel: entry.when || String(year),
            title: entry.title,
            summary: entry.summary,
            sources: (entry.sources ?? []).map((source) => publicSource(source, entry.title)),
          };
        });
        return { key, label, entries };
      });
      const count = sections.reduce((sum, section) => sum + section.entries.length, 0);
      const milestones = related.get(abbr) ?? [];
      const status = count ? "Record available" : milestones.length ? "Yearly Index milestones available" : "Research pending";
      return { code: abbr, name, url: origin + stateUrl(year, abbr), year, ...(record.summary ? { summary: record.summary } : {}),
        count, status, sections, relatedMilestones: milestones };
    });
    const count = records.reduce((sum, record) => sum + record.count, 0);
    collections.set(year, { year, url: origin + stateUrl(year), count, placesWithRecords: records.filter(({ count }) => count > 0).length, records });
  }

  for (const year of Object.keys(byYear)) assert.ok(collections.has(Number(year)), "Update the State Record range for " + year);
  const registered = Object.fromEntries([...groups.keys()].sort().map((key) => [key, groups.get(key).sort()]));
  return { ...helpers, archive, collections, registered };
}

function checkStateIds(stateIndex, refresh) {
  checkPermalinks(idFile, stateIndex.registered, refresh, "--register-state-permalinks.");
}

function stateYearControls(index, year) {
  const { firstYear, lastYear } = index.archive;
  function step(id, label, symbol, target) {
    const link = target >= firstYear && target <= lastYear
      ? `href="${index.stateUrl(target)}"`
      : 'role="link" aria-disabled="true"';
    return `<a class="icon-button" id="${id}" aria-label="${label}" ${link}>${symbol}</a>`;
  }
  return `${step("map-previous", "Previous research year", "←", year - 1)}
    <select id="map-year" class="date-select" hidden></select>
    ${step("map-next", "Next research year", "→", year + 1)}
    <a class="all-years-link" href="/state/">All years</a>`;
}

function stateViews(index, year) {
  return `<nav class="state-view-controls" aria-label="State Record view">
    <a class="arrow-link" id="state-map-link" href="${index.stateUrl(year)}#state-map" hidden>Map view</a>
    <a class="arrow-link" id="state-table-link" href="${index.stateUrl(year, "", true)}">Table view</a>
    <a class="year-data-link" id="state-year-data" href="${index.stateUrl(year)}records.json">State Record data (JSON)</a>
  </nav>`;
}

function coverageTable(collection, index) {
  const { year, records } = collection;
  const columns = ["Population", "Arrivals", "Policy", "Sources"];
  const links = records.map((record) => {
    const cells = record.sections.map(({ entries }) => `<td>${entries.length}</td>`).join("");
    return `<tr><th scope="row"><a href="${index.stateUrl(year, record.code, true)}">${escape(record.name)}</a></th>
      ${cells}<td>${record.count}</td><td>${escape(record.status)}</td></tr>`;
  }).join("\n");
  return `<section class="panel state-table-panel" id="state-table" aria-labelledby="state-table-heading" tabindex="-1">
    <h2 id="state-table-heading">State and national records in ${year}</h2>
    <p>Counts show entries in the archive. States and districts are listed by present-day boundaries.</p>
    <div class="archive-table-scroll" role="region" tabindex="0" aria-labelledby="state-table-heading">
      <table class="archive-table state-coverage-table">
        <caption class="visually-hidden">Archive entry counts by category and place in ${year}</caption>
        <thead><tr><th scope="col">Place</th>${columns.map((label) => `<th scope="col">${label}</th>`).join("")}
          <th scope="col">Total</th><th scope="col">Availability</th></tr></thead>
        <tbody>${links}</tbody>
      </table>
    </div>
  </section>`;
}

function entryRow(entry) {
  const citations = entry.sources.map(({ title, url }) => `<li><a href="${escape(url)}">${escape(title)}</a></li>`).join("");
  return `<tr id="${entry.anchor}" class="state-entry-row" data-state-entry>
    <td class="state-entry-date">${escape(entry.dateLabel)}</td>
    <td>
      <span class="legacy-entry-anchor" id="${entry.legacyAnchor}"></span>
      <h5 id="${entry.anchor}-heading" tabindex="-1">${escape(entry.title)}</h5>
      <p class="state-entry-summary">${escape(entry.summary)}</p>
      <ul class="record-links" aria-label="Sources">${citations}</ul>
      ${permalink(rootPath(entry.url), entry.title)}
    </td>
  </tr>`;
}

function placeRecord(record, index) {
  const { code, year, name, count, status, sections, relatedMilestones } = record;
  const anchor = index.placeAnchor(code);
  const categories = sections.filter(({ entries }) => entries.length).map(({ key, label, entries }) => `
    <section class="state-category" aria-labelledby="${anchor}-group-${key}">
      <h4 id="${anchor}-group-${key}">${escape(label)}</h4>
      <table class="archive-table state-entry-table">
        <caption class="visually-hidden">${escape(label)} for ${escape(name)} in ${year}</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Record and citations</th></tr></thead>
        <tbody>${entries.map(entryRow).join("\n")}</tbody>
      </table>
    </section>`
  ).join("\n");
  const milestones = relatedMilestones.length ? `<section class="state-related" aria-labelledby="${anchor}-milestones">
    <h4 id="${anchor}-milestones">Related Yearly Index milestones</h4>
    <ul class="record-links">${relatedMilestones.map(({ title, url }) => (
      `<li><a href="${rootPath(url)}">${escape(title)}</a></li>`
    )).join("")}</ul>
  </section>` : "";
  const description = record.summary ? `<p class="state-description">${escape(record.summary)}</p>` : "";
  return `<article id="${anchor}" class="panel state-history" aria-labelledby="${anchor}-heading" data-state-place="${code}" data-record-count="${count}">
    <div class="state-card-heading">
      <p class="eyebrow">${year} · ${code === "US" ? "National record" : code === "DC" ? "District record" : "State record"}</p>
      <h3 id="${anchor}-heading" tabindex="-1">${escape(name)}</h3>
      <p class="status"${count || relatedMilestones.length ? " data-available" : ""}>${escape(status)}</p>
      ${description}
      ${permalink(rootPath(record.url), name + " in " + year)}
    </div>
    <div class="state-record-document">${categories}${milestones}</div>
  </article>`;
}

function stateContent(index, year) {
  const collection = index.collections.get(year);
  return `${coverageTable(collection, index)}
    <section class="state-record-list" aria-labelledby="state-list-heading">
      <h2 id="state-list-heading">Records by place</h2>
      ${collection.records.map((record) => placeRecord(record, index)).join("\n")}
    </section>`;
}

function stateDirectory(index) {
  return `<section class="panel year-browser year-directory" aria-labelledby="state-directory-heading">
    <div class="record-heading">
      <h2 id="state-directory-heading">All State Record years</h2>
      <a class="year-data-link" href="/state/index.json">State Record index data (JSON)</a>
    </div>
    ${index.archive.eras.map(({ name, start, end }) => `<section class="year-directory-era" aria-labelledby="state-era-${start}">
      <h3 id="state-era-${start}">${escape(name)}</h3>
      <ul class="year-grid year-directory-grid">
        ${range(start, end).map((year) => {
          const { placesWithRecords } = index.collections.get(year);
          return `<li><a class="year-cell${placesWithRecords ? " has-record" : ""}" href="${index.stateUrl(year)}">
            <span>${year}</span> <small class="year-cell-count">${placesWithRecords}<span class="visually-hidden"> places with records</span></small>
          </a></li>`;
        }).join("\n")}
      </ul>
    </section>`).join("\n")}
  </section>`;
}

function statePageMetadata(index, path, year) {
  const title = year ? `${year} | State Record | ${siteName}` : `All years | State Record | ${siteName}`;
  const description = year
    ? `Read and cite the archive’s state, district, and national immigration records for ${year}.`
    : "Browse national, state, and district immigration records by year.";
  const page = archivePage(path, title, description);
  if (!year) {
    page.mainEntity = {
      "@type": "ItemList", numberOfItems: index.collections.size,
      itemListElement: [...index.collections].map(([yearNumber, collection], position) => ({
        "@type": "ListItem", position: position + 1, name: String(yearNumber), url: collection.url,
      })),
    };
    return { page, graph: structuredGraph(page) };
  }

  const { records } = index.collections.get(year);
  const nodes = [];
  const places = [];
  for (const record of records) {
    if (!record.count && !record.relatedMilestones.length) continue;
    places.push({ "@type": "ListItem", position: places.length + 1, item: { "@id": record.url } });
    nodes.push({
      "@type": "CollectionPage", "@id": record.url, url: record.url, name: `${record.name} in ${year}`,
      isPartOf: { "@id": page.url }, temporalCoverage: String(year),
      about: { "@type": "Place", name: record.name },
      hasPart: record.sections.flatMap(({ entries }) => entries.map(({ url }) => ({ "@id": url }))),
    });
    for (const { entries } of record.sections) {
      for (const entry of entries) {
        nodes.push({
          "@type": "Article", "@id": entry.url, url: entry.url, headline: entry.title, description: entry.summary,
          temporalCoverage: String(year), isPartOf: { "@id": record.url },
          citation: entry.sources.map(({ title, url }) => ({ "@type": "CreativeWork", name: title, url })),
        });
      }
    }
  }
  page.mainEntity = { "@type": "ItemList", numberOfItems: places.length, itemListElement: places };
  return { page, graph: structuredGraph(page, nodes) };
}

module.exports = { readStateIndex, checkStateIds, stateYearControls, stateViews, stateContent, stateDirectory, statePageMetadata };
