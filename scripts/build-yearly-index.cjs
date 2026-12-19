const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");

const {
  origin, siteName, escape, readJson, range, rootPath, publicSource, archivePage, structuredGraph,
  metadata, checkPermalinks, permalink,
} = require("./publication.cjs");
const {
  readStateIndex, checkStateIds, stateYearControls, stateViews, stateContent, stateDirectory, statePageMetadata,
} = require("./build-state-records.cjs");
const {
  readSources, checkSourceIds, sourceCard, pageControls, guideList, sourceDetail, sourcePageMetadata, sourceCsv,
} = require("./build-sources.cjs");
const { writeSearchIndex } = require("./build-search-index.cjs");

const directoryUrl = "/year/";
const directoryDataUrl = "/year/index.json";
const idsFile = join(__dirname, "milestone-ids.json");

function readArchive(source, base) {
  const archive = require(join(source, "year-data.js"));
  const asset = (name) => readJson(join(source, "assets", name + ".json"));
  const { years: baseYears } = base ?? asset("records");
  const { stateUrl } = require(join(source, "record-data.js"));
  const additions = asset("contemporary-milestones");
  const links = asset("contemporary-state-links");
  const places = new Map(asset("us-states").map(({ abbr, name }) => [abbr, name]));
  const { firstYear, lastYear, milestoneAnchor, yearUrl } = archive;
  for (const year of [...Object.keys(baseYears), ...Object.keys(additions), ...Object.keys(links)]) {
    assert.ok(/^\d{4}$/.test(year) && +year >= firstYear && +year <= lastYear, "Update the Yearly Index range for " + year);
  }

  const years = archive.mergeYears(baseYears, additions, links);
  const entries = new Map();
  for (const year of range(firstYear, lastYear)) {
    const ids = new Set();
    entries.set(year, years[year].map((entry) => {
      const { id, title, summary } = entry;
      assert.ok(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !ids.has(id), "Duplicate or invalid milestone ID in " + year + ": " + id);
      assert.ok(title?.trim() && summary?.trim() && entry.sources?.length, "Incomplete milestone in " + year + ": " + title);
      ids.add(id);

      const relatedStateRecords = (entry.states ?? []).map((code) => {
        assert.ok(places.has(code), "Unknown State Record location " + code + " in " + year);
        return { code, name: places.get(code), url: origin + stateUrl(year, code) };
      });
      return {
        id,
        anchor: milestoneAnchor(year, id),
        url: origin + yearUrl(year, id),
        year,
        dateLabel: entry.when || String(year),
        title,
        summary,
        sources: entry.sources.map((item) => publicSource(item, title)),
        relatedStateRecords,
      };
    }));
  }

  const eras = archive.eras.map((era) => ({
    ...era,
    milestones: range(era.start, era.end).reduce((total, year) => total + entries.get(year).length, 0),
  }));
  return { ...archive, eras, entries };
}

function checkPermanentIds(entries, refresh) {
  const updated = Object.fromEntries([...entries].map(([year, items]) => [year, items.map(({ id }) => id).sort()]));
  checkPermalinks(idsFile, updated, refresh, "--register-permalinks.");
}

function eraNavigation(archive, year) {
  return archive.eras.map((era) => {
    const current = year >= era.start && year <= era.end ? ' aria-current="true"' : "";
    const href = year ? archive.yearUrl(era.start) : directoryUrl + "#era-" + era.start;
    return `<a class="era-link" href="${href}" data-start="${era.start}"${current}>
      ${escape(era.name)}<small class="era-meta"><span>${archive.yearSpan(era.start, era.end)}</span>
      <span class="era-count">${archive.milestoneCount(era.milestones)}</span></small></a>`;
  }).join("\n");
}

function yearCell(archive, year, selected) {
  const count = archive.entries.get(year).length;
  const current = selected ? ' aria-current="date"' : "";
  const className = count ? "year-cell has-record" : "year-cell";
  return `<a class="${className}" href="${archive.yearUrl(year)}" data-year="${year}"${current}>
    <span>${year}</span> <small class="year-cell-count">${count.toLocaleString("en-US")}<span class="visually-hidden"> ${count === 1 ? "milestone" : "milestones"}</span></small></a>`;
}

function stepLink(id, label, symbol, year, archive) {
  const destination = year >= archive.firstYear && year <= archive.lastYear
    ? `href="${archive.yearUrl(year)}"`
    : 'role="link" aria-disabled="true"';
  return `<a id="${id}" class="icon-button" aria-label="${label}" ${destination}>${symbol}</a>`;
}

function hero(archive, year) {
  const { file, alt, source, caption } = archive.yearBackdrop(year ?? archive.lastYear);
  return `
      <div class="page-hero hero-years">
        <img class="hero-photo" src="/assets/` + escape(file) + '" alt="' + escape(alt) + `" fetchpriority="high" decoding="async">
        <div class="wrap hero-content">
          <p class="eyebrow" id="year-range">` + archive.yearSpan(archive.firstYear, archive.lastYear) + `</p>
          <h1 id="year-heading" tabindex="-1">Yearly Index</h1>
          <p>Browse American immigration history one year at a time.</p>
        </div>
        <a class="hero-credit" href="` + escape(source) + '" target="_blank" rel="noopener noreferrer">' + escape(caption) + ` <span aria-hidden="true">↗</span></a>
      </div>`;
}

function renderYearControls(archive, year) {
  const { start, end } = archive.yearWindow(year);
  return `
          <div class="panel year-browser" role="group" aria-label="Year and decade navigation">
            <div class="year-browser-top">
              <div class="field">
                <label for="index-year" id="index-year-label" hidden>Jump to a year</label>
                <div class="year-controls">`
                  + stepLink("previous-year", "Previous year", "←", year - 1, archive)
                  + '<select id="index-year" class="date-select" hidden></select>'
                  + stepLink("next-year", "Next year", "→", year + 1, archive) + `
                  <a class="all-years-link" href="/year/">All years</a>
                </div>
              </div>
              <div class="decade-controls">`
                + stepLink("previous-decade", "Previous decade", "←", start === archive.firstYear ? start - 1 : Math.max(archive.firstYear, start - 10), archive)
                + '<span id="decade-label">' + archive.yearSpan(start, end) + "</span>"
                + stepLink("next-decade", "Next decade", "→", end + 1, archive) + `
              </div>
            </div>
            <p id="year-grid-caption" class="year-grid-caption">Milestones by year</p>
            <nav id="year-grid" class="year-grid" aria-label="Years in this decade">`
              + range(start, end).map((cellYear) => yearCell(archive, cellYear, year === cellYear)).join("\n") + `
            </nav>
          </div>`;
}

function milestoneCard(entry) {
  const { anchor, dateLabel, title, summary, year } = entry;
  const citations = entry.sources.map(({ title, url }) => `<li><a href="${escape(url)}">${escape(title)}</a></li>`).join("");
  const stateLinks = entry.relatedStateRecords.map(({ name, url }) => (
    `<li><a href="${rootPath(url)}">${escape(name)} · ${year} record</a></li>`
  )).join("");
  const related = stateLinks ? `<ul class="entry-state-links" aria-label="Related state records">${stateLinks}</ul>` : "";
  const bookmark = permalink(rootPath(entry.url), title);
  return `<article class="panel entry" id="${anchor}" aria-labelledby="${anchor}-heading">
    <p class="entry-date">${escape(dateLabel)}</p>
    <h3 id="${anchor}-heading">${escape(title)}</h3>
    <p class="entry-summary">${escape(summary)}</p>
    <ul class="entry-sources" aria-label="Sources">${citations}</ul>
    ${related}
    ${bookmark}
  </article>`;
}

function yearRecord(archive, year) {
  const { name } = archive.eras.find(({ start, end }) => year >= start && year <= end);
  const entries = archive.entries.get(year);
  const cards = entries.length ? entries.map(milestoneCard).join("\n")
    : '<article class="panel year-empty"><h3>Research pending</h3><p>The archive has no milestones dated to ' + year + " yet.</p></article>";
  return `
          <section class="year-record" aria-labelledby="year-record-heading">
            <div class="record-heading">
              <div>
                <p id="year-record-era" class="eyebrow">` + escape(name) + `</p>
                <h2 id="year-record-heading">` + year + `</h2>
                <p id="year-record-count" class="year-record-count">` + archive.milestoneCount(entries.length) + `</p>
              </div>
              <div class="year-record-links">
                <a class="arrow-link" id="year-map-link" href="/state/` + year + `/">Open state records <span aria-hidden="true">↗</span></a>
                <a class="year-data-link" id="year-data-link" href="/year/` + year + `/milestones.json">Milestone data (JSON)</a>
              </div>
            </div>
            <div id="year-entries" class="year-entries">` + cards + `</div>
            <div id="year-more" class="year-more" hidden>
              <p id="year-visible-count" role="status"></p>
              <button id="year-more-button" type="button" aria-controls="year-entries"></button>
            </div>
          </section>`;
}

function directory(archive) {
  const groups = archive.eras.map(({ start, end, name, milestones }) => `
            <section class="year-directory-era" id="era-` + start + '" aria-labelledby="era-heading-' + start + `">
              <h3 id="era-heading-` + start + '">' + escape(name) + `</h3>
              <p class="year-grid-caption">` + archive.yearSpan(start, end) + " · " + archive.milestoneCount(milestones) + `</p>
              <ul class="year-grid year-directory-grid">`
                + range(start, end).map((year) => "<li>" + yearCell(archive, year, false) + "</li>").join("\n") + `
              </ul>
            </section>`).join("\n");
  return `
          <section class="panel year-browser year-directory" aria-labelledby="directory-heading">
            <div class="record-heading">
              <h2 id="directory-heading">All years</h2>
              <a class="year-data-link" href="` + directoryDataUrl + `">Year index data (JSON)</a>
            </div>` + groups + `
          </section>`;
}

function yearlySection(archive, year) {
  return '<section id="year-page" aria-labelledby="year-heading"' + (year ? ' data-published-year="' + year + '"' : "") + ">"
    + hero(archive, year) + `
      <div class="wrap content-page index-layout">
        <aside class="era-sidebar" aria-labelledby="era-heading">
          <h2 id="era-heading" class="eyebrow">Browse by era</h2>
          <nav id="era-list" aria-label="Historical eras">` + eraNavigation(archive, year) + `</nav>
        </aside>
        <div class="index-content">`
          + (year ? renderYearControls(archive, year) + yearRecord(archive, year) : directory(archive)) + `
        </div>
      </div>
    </section>`;
}

function schemaFor(archive, canonical, title, description, year) {
  const page = archivePage(canonical, title, description);
  const records = [];
  if (year) {
    const articleNodes = archive.entries.get(year).map((entry) => ({
      "@type": "Article", "@id": entry.url, url: entry.url, headline: entry.title, description: entry.summary,
      identifier: entry.anchor, temporalCoverage: String(year), isPartOf: { "@id": origin + archive.yearUrl(year) },
      citation: entry.sources.map(({ title, url }) => ({ "@type": "CreativeWork", name: title, url })),
      ...(entry.relatedStateRecords.length ? {
        mentions: entry.relatedStateRecords.map(({ name }) => ({ "@type": "Place", name })),
      } : {}),
    }));
    page.mainEntity = {
      "@type": "ItemList", numberOfItems: articleNodes.length,
      itemListElement: articleNodes.map((entry, index) => ({ "@type": "ListItem", position: index + 1, item: { "@id": entry["@id"] } })),
    };
    records.push(...articleNodes);
  } else {
    page.mainEntity = {
      "@type": "ItemList", numberOfItems: archive.entries.size,
      itemListElement: [...archive.entries.keys()].map((indexedYear, index) => ({
        "@type": "ListItem", position: index + 1, name: String(indexedYear), url: origin + archive.yearUrl(indexedYear),
      })),
    };
  }
  return { page, graph: structuredGraph(page, records) };
}

function yearMetadata(archive, path, year) {
  const name = path === "/" ? siteName : year ? year + " | Yearly Index | " + siteName : "All years | Yearly Index | " + siteName;
  const description = year && path !== "/"
    ? "Read the American immigration history milestones for " + year + ", with dates, explanations, and sources."
    : "Explore American immigration history by year, from " + archive.firstYear + " to " + archive.lastYear + ".";
  return schemaFor(archive, path, name, description, year);
}

function renderShell(template, archive, stateIndex, sourceIndex, options) {
  const { view, year, page, graph, listing, sourceBody } = options;
  const navigationYear = year ?? archive.lastYear;
  const stateHome = view === "state" && !year;
  const section = view === "year" ? yearlySection(archive, year) : '<section id="year-page" hidden></section>';
  let html = template
    .replace("<!-- ARCHIVE_METADATA -->", () => metadata(page, graph))
    .replace("<!-- YEARLY_INDEX -->", () => section)
    .replace("<!-- STATE_YEAR_CONTROLS -->", () => stateYearControls(stateIndex, navigationYear))
    .replace("<!-- STATE_VIEW_LINKS -->", () => stateHome ? "" : stateViews(stateIndex, navigationYear))
    .replace("<!-- STATE_CONTENT -->", () => view !== "state" ? "" : year ? stateContent(stateIndex, year) : stateDirectory(stateIndex))
    .replace('href="/state/2026/" data-view="state"', `href="${stateIndex.stateUrl(navigationYear)}" data-view="state"`)
    .replace('href="/year/2026/">Open 2026 in the Yearly Index', `href="${archive.yearUrl(navigationYear)}">Open ${navigationYear} in the Yearly Index`)
    .replace('id="map-caption-year">2026', `id="map-caption-year">${navigationYear}`)
    .replace(/ data-view="(year|state|about|sources)"(?: aria-current="page")?/g, (match, key) =>
      ` data-view="${key}"${view === key ? ' aria-current="page"' : ""}`);

  if (view === "state") {
    const flag = year ? ` data-published-state-year="${year}"` : "";
    html = html.replace('id="state-page" aria-labelledby="state-heading" hidden', `id="state-page" aria-labelledby="state-heading"${flag}`);
    if (stateHome) html = html.replace('id="state-toolbar"', 'id="state-toolbar" hidden');
  }
  if (view === "about") {
    html = html.replace('id="about-page" aria-labelledby="about-heading" hidden', 'id="about-page" aria-labelledby="about-heading"');
  }
  if (view === "sources") {
    html = html.replace('id="sources-page" aria-labelledby="sources-heading" hidden', 'id="sources-page" aria-labelledby="sources-heading"');
  }
  if (listing) {
    const { track, page: pageNumber, start, end, count, entries } = listing;
    const shown = entries.length === 1 ? String(end) : `${start + 1}–${end}`;
    return html
      .replace("<!-- SOURCE_INDEX_ATTRIBUTES -->", `data-source-track="${track}" data-source-page="${pageNumber}"`)
      .replace("<!-- WAVE_COUNT -->", sourceIndex.guides.length + " research leads")
      .replace("<!-- SOURCE_COUNT -->", `Showing ${shown} of ${count} sources`)
      .replace("<!-- SOURCE_CARDS -->", () => entries.map((entry) => sourceCard(entry, sourceIndex)).join("\n"))
      .replace("<!-- SOURCE_PAGINATION -->", () => pageControls(sourceIndex, listing))
      .replaceAll(/<!-- SOURCE_INDEX_(?:START|END) -->/g, "");
  }
  return html.replace(/<!-- SOURCE_INDEX_START -->[\s\S]*?<!-- SOURCE_INDEX_END -->/, () => sourceBody ?? "");
}

function copyPublicFiles(source, output, archive) {
  const rootFiles = ["app.js", "archive-search.js", "manifest.webmanifest", "pwa.js", "record-data.js", "service-worker.js", "sources.js", "styles.css", "year-data.js"];
  const assets = new Set([
    "app-icon-180.png", "app-icon-192.png", "app-icon-512.png", "emblem.svg", "map-license.txt",
    "ellis-inspection.jpg", "ellis-island-1907.jpg", "records.json", "contemporary-milestones.json",
    "contemporary-state-links.json", "source-register.json", "us-states.json", "us-state-labels.json",
    ...Object.values(archive.photographs).map((photo) => photo.file),
  ]);
  mkdirSync(join(output, "assets"), { recursive: true });
  for (const file of rootFiles) copyFileSync(join(source, file), join(output, file));
  for (const file of assets) copyFileSync(join(source, "assets", file), join(output, "assets", file));
  copyFileSync(join(__dirname, "..", "mcp", "walkthrough.webm"), join(output, "assets", "plugin-walkthrough.webm"));
  if (existsSync(join(source, "CNAME"))) copyFileSync(join(source, "CNAME"), join(output, "CNAME"));
  writeFileSync(join(output, ".nojekyll"), "");
}

function build(source, output, archive, stateIndex, sourceIndex) {
  const template = readFileSync(join(source, "index.html"), "utf8");
  const slots = ["ARCHIVE_METADATA", "YEARLY_INDEX", "STATE_CONTENT", "STATE_YEAR_CONTROLS", "STATE_VIEW_LINKS",
    "SOURCE_INDEX_START", "SOURCE_INDEX_END", "SOURCE_INDEX_ATTRIBUTES", "SOURCE_CARDS", "SOURCE_PAGINATION"];
  for (const slot of slots) assert.equal(template.split("<!-- " + slot + " -->").length, 2, "Missing or duplicate template marker " + slot);
  mkdirSync(output, { recursive: true });
  assert.equal(readdirSync(output).length, 0, "Build into an empty directory.");
  copyPublicFiles(source, output, archive);

  const write = (file, contents) => writeFileSync(join(output, file), contents);
  const publicData = {};
  const digest = (text) => createHash("sha256").update(text).digest("hex");
  const writeJson = (file, data) => {
    const contents = JSON.stringify(data, null, 2) + "\n";
    write(file, contents);
    publicData["/" + file] = digest(contents);
  };
  const urls = [];
  const page = (path, view, meta, options = {}) => {
    const folder = path.slice(1);
    mkdirSync(join(output, folder), { recursive: true });
    write(folder + "index.html", renderShell(template, archive, stateIndex, sourceIndex, { view, ...meta, ...options }));
    urls.push(origin + path);
  };

  const indexYears = [];
  page("/", "year", yearMetadata(archive, "/", archive.lastYear), { year: archive.lastYear });
  page(directoryUrl, "year", yearMetadata(archive, directoryUrl));
  for (const [year, milestones] of archive.entries) {
    const path = archive.yearUrl(year);
    const era = archive.eras.find(({ start, end }) => year >= start && year <= end);
    page(path, "year", yearMetadata(archive, path, year), { year });
    writeJson(path.slice(1) + "milestones.json", { year, url: origin + path, era: era.name, milestones });
    indexYears.push({ year, url: origin + path, data: origin + path + "milestones.json", milestones: milestones.length, era: era.name });
  }
  writeJson("year/index.json", { url: origin + directoryUrl, eras: archive.eras, years: indexYears });

  const stateYears = [];
  const coverageByPlace = new Map();
  page("/state/", "state", statePageMetadata(stateIndex, "/state/"));
  for (const [year, collection] of stateIndex.collections) {
    const path = stateIndex.stateUrl(year);
    page(path, "state", statePageMetadata(stateIndex, path, year), { year });
    writeJson(path.slice(1) + "records.json", collection);
    stateYears.push({ year, url: collection.url, data: collection.url + "records.json",
      entries: collection.count, placesWithRecords: collection.placesWithRecords });
    for (const { code, name, count } of collection.records) {
      if (!coverageByPlace.has(code)) coverageByPlace.set(code, { name, yearsWithRecords: [] });
      if (count) coverageByPlace.get(code).yearsWithRecords.push(year);
    }
  }
  writeJson("state/index.json", { url: origin + "/state/", years: stateYears });
  writeJson("state/coverage.json", { places: Object.fromEntries(coverageByPlace) });

  for (const listing of sourceIndex.pages) {
    page(listing.path, "sources", sourcePageMetadata(sourceIndex, listing.path, listing), { listing });
  }
  for (const entry of sourceIndex.entries) {
    const path = sourceIndex.sourceUrl(entry.id);
    page(path, "sources", sourcePageMetadata(sourceIndex, path, null, entry), { sourceBody: sourceDetail(sourceIndex, entry) });
  }
  const guides = "/sources/guides/";
  page(guides, "sources", sourcePageMetadata(sourceIndex, guides), { sourceBody: guideList(sourceIndex) });
  writeJson("sources/index.json", {
    reviewed: sourceIndex.reviewed,
    sources: sourceIndex.entries.map((source) => ({ ...source, recordUrl: origin + sourceIndex.sourceUrl(source.id) })),
    guides: sourceIndex.guides.map((guide) => ({ ...guide, url: origin + guide.url })),
  });
  write("sources/source-register.csv", sourceCsv(sourceIndex));
  const search = writeSearchIndex(output, archive, stateIndex, sourceIndex);
  const release = { format: 1, search, publicData };
  write("archive-release.json", JSON.stringify({ ...release, revision: digest(JSON.stringify(release)) }) + "\n");

  const about = archivePage("/about/", "About the Project | " + siteName,
    "Learn about the scope, research methods, and organization of the American Immigration History archive.", "AboutPage");
  page("/about/", "about", { page: about, graph: structuredGraph(about) });

  const locations = urls.map((url) => "  <url><loc>" + escape(url) + "</loc></url>").join("\n");
  write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + locations + "\n</urlset>\n");
  const existingRobots = existsSync(join(source, "robots.txt")) ? readFileSync(join(source, "robots.txt"), "utf8").trimEnd() : "";
  const sitemap = "Sitemap: " + origin + "/sitemap.xml";
  const robots = existingRobots.split(/\r?\n/).includes(sitemap) ? existingRobots
    : [existingRobots, sitemap].filter(Boolean).join("\n\n");
  write("robots.txt", robots + "\n");

  const totalMilestones = indexYears.reduce((total, year) => total + year.milestones, 0);
  const totalState = stateYears.reduce((total, year) => total + year.entries, 0);
  console.log(`Built ${urls.length} archive pages with ${totalMilestones} milestones, ${totalState} State Record entries,
${sourceIndex.entries.length} source records, and ${sourceIndex.guides.length} migration guides.`);
}

if (require.main === module) {
  const [sourceArg, outputArg] = process.argv.slice(2);
  assert.ok(sourceArg && outputArg, "Usage: node scripts/build-yearly-index.cjs <public-source> <output-directory|--register-permalinks|--register-state-permalinks|--register-source-permalinks>");
  const source = resolve(sourceArg);
  const base = readJson(join(source, "assets", "records.json"));
  const archive = readArchive(source, base);
  const stateIndex = readStateIndex(source, archive, base.states);
  const sourceIndex = readSources(source);
  const actions = {
    "--register-permalinks": () => checkPermanentIds(archive.entries, true),
    "--register-state-permalinks": () => checkStateIds(stateIndex, true),
    "--register-source-permalinks": () => checkSourceIds(sourceIndex, true),
  };
  if (Object.hasOwn(actions, outputArg)) {
    actions[outputArg]();
  } else {
    checkPermanentIds(archive.entries, false);
    checkStateIds(stateIndex, false);
    checkSourceIds(sourceIndex, false);
    build(source, resolve(outputArg), archive, stateIndex, sourceIndex);
  }
}

module.exports = { readArchive };
