const {
  firstYear, lastYear, entriesPerPage, eras, photographs, yearSpan, yearWindow,
  milestoneCount, milestoneAnchor, yearUrl, yearBackdrop, mergeYears,
} = yearArchive;
const siteTitle = "American Immigration History";
const publishedTitle = document.title;
const {
  stateSections: sections, stateUrl, placeAnchor, stateEntryAnchor, stateEntryUrl, legacyStateEntryAnchor,
} = recordArchive;

const byId = (id) => document.getElementById(id);
const navLinks = [...document.querySelectorAll(".site-nav a")];
const views = ["state", "year", "about", "sources", "search"];
const mapYear = byId("map-year");
const yearPage = byId("year-page");
const publishedStateYear = Number(byId("state-page").dataset.publishedStateYear);
const indexYear = byId("index-year");
let renderedYear = Number(yearPage.dataset.publishedYear);
const stateSelect = byId("state-select");
const mapHolder = byId("map-holder");
const yearGrid = byId("year-grid");
const yearEntryList = byId("year-entries");
const yearMore = byId("year-more");
const yearMoreButton = byId("year-more-button");
const stateSections = new Map();
const mapLinks = new Map();
const places = new Map();
let records;
let recordsFailed = false;
let recordsRequest;
let mapRequest;
let mapFailed = false;
let route;
let currentYear = lastYear;
let currentState = "";
let displayedDecade;
let entryYear;
let visibleEntries = entriesPerPage;

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function svgElement(tag, attributes, text) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function archiveYear(value) {
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= firstYear && year <= lastYear ? year : lastYear;
}

function parseRoute() {
  const fragment = window.location.hash.slice(1);
  if (fragment === "search" || fragment.startsWith("search/")) {
    return { view: "search", query: archiveSearch.decodeQuery(fragment.slice(7)) };
  }

  const path = window.location.pathname;
  if (/^\/state\/(?:index\.html)?$/.test(path)) return { view: "state", directory: true };
  const stateYear = path.match(/^\/state\/(\d{4})(?:\/(?:index\.html)?)?$/)?.[1];
  if (stateYear) {
    const year = archiveYear(stateYear);
    const stateTarget = /^(?:legacy-)?state-[A-Z]{2}(?:-[a-z0-9-]+)?$/.test(fragment) ? fragment : "";
    const code = stateTarget.match(/state-([A-Z]{2})/)?.[1];
    const state = code && code !== "US" && (places.has(code) || byId(placeAnchor(code))) ? code : "";
    const table = new URLSearchParams(window.location.search).get("view") === "table";
    return { view: "state", year, state, stateTarget, table };
  }
  if (path.startsWith("/sources/")) return { view: "sources" };
  if (/^\/about\/(?:index\.html)?$/.test(path)) return { view: "about" };

  if (/^\/year\/(?:index\.html)?$/.test(path)) return { view: "year", directory: true };
  const year = archiveYear(path.match(/^\/year\/(\d{4})(?:\/(?:index\.html)?)?$/)?.[1]);
  const anchorPrefix = "milestone-" + year + "-";
  return { view: "year", year, milestone: fragment.startsWith(anchorPrefix) ? fragment.slice(anchorPrefix.length) : "" };
}

function redirectOldLink() {
  const [view, yearSegment, stateSegment = "", entry = ""] = window.location.hash.slice(1).split("/");
  const year = archiveYear(yearSegment);
  let target;
  if (view === "year" && yearSegment) {
    target = yearUrl(year, /^[a-z0-9-]+$/.test(stateSegment) ? stateSegment : "");
  } else if (view === "state" || view === "map") {
    const code = /^[a-z]{2}$/i.test(stateSegment) ? stateSegment.toUpperCase() : "";
    const position = entry.match(/^(population|arrivals|policy|sources)-(\d+)$/);
    target = position
      ? stateUrl(year) + "#" + legacyStateEntryAnchor(code, position[1], position[2])
      : stateUrl(year, code);
  } else if (view === "sources" || view === "about") {
    target = "/" + view + "/";
  }
  if (!target) return false;
  window.location.replace(target);
  return true;
}

function setCurrent(element, selected, kind = "true") {
  if (selected) element.setAttribute("aria-current", kind);
  else element.removeAttribute("aria-current");
}

function setArrowLink(link, url, label) {
  link.href = url;
  link.firstChild.nodeValue = `${label} `;
}

function setBackdrop(view, photo) {
  const hero = byId(`${view}-page`).querySelector(".page-hero");
  const image = hero.querySelector(".hero-photo");
  const asset = `/assets/${photo.file}`;
  if (image.getAttribute("src") === asset) return;

  image.alt = photo.alt;
  image.src = asset;
  setArrowLink(hero.querySelector(".hero-credit"), photo.source, photo.caption);
}

function stateBackdrop(state, year) {
  if (state === "NY") return year < 1892 ? photographs.castleGarden : photographs.ellis;
  if (state === "NM") return photographs.santaFe;
  if (state === "FL") return year < 1821 ? photographs.fortCaroline : photographs.mariel;
  if (state === "CA" && year < 1950) return year < 1910 ? photographs.summitTunnel : photographs.angelIsland;
  return photographs.campPendleton;
}

function updatePage() {
  route = parseRoute();
  if (route.year) currentYear = route.year;
  if (route.view === "state") currentState = route.state ?? "";
  for (const name of views) byId(name + "-page").hidden = name !== route.view;
  for (const link of navLinks) setCurrent(link, link.dataset.view === route.view, "page");
  navLinks[0].href = route.view === "year" && route.directory ? "/year/" : yearUrl(currentYear);
  navLinks[1].href = route.view === "state" && route.directory ? "/state/" : stateUrl(currentYear, currentState);

  if (route.view === "state" && !route.directory) updateStatePage();
  if (route.view === "year" && !route.directory) updateYearPage();
  if (route.view === "search") archiveSearch.show(route.query, records, places, recordsFailed);

  if (route.view === "year") {
    document.title = route.directory ? `All years | Yearly Index | ${siteTitle}`
      : window.location.pathname === "/" && route.year === lastYear ? siteTitle
      : `${route.year} | Yearly Index | ${siteTitle}`;
  } else if (route.view === "state") {
    document.title = `${route.directory ? "All years" : route.year} | State Record | ${siteTitle}`;
  } else {
    document.title = route.view === "search" ? `Search | ${siteTitle}` : publishedTitle;
  }

  const showMap = route.view === "state" && !route.directory && !byId("state-map").hidden;
  if (showMap || route.view === "search") mapRequest ??= loadMap();
  if (showMap || route.view === "search" || (route.view === "year" && route.year && renderedYear !== route.year)) {
    recordsRequest ??= loadRecords();
  }
}

function yearEntries(year) {
  return records?.years?.[year] ?? [];
}

function stateRecord(year, state) {
  return records?.states[year]?.[state || "US"];
}

function hasStateRecord(record) {
  return sections.some(([key]) => record?.[key]?.length);
}

function renderSourceLinks(sources, className) {
  const links = make("ul", className);
  for (const source of sources) {
    const row = make("li");
    const link = make("a", "", source.title);
    link.href = source.url;
    row.append(link);
    links.append(row);
  }
  return links;
}

function renderEntry(entry) {
  const item = make("article", "panel entry");
  if (entry.when) item.append(make("p", "entry-date", entry.when));
  item.append(make("h3", "", entry.title), make("p", "", entry.summary));
  if (entry.sources?.length) item.append(renderSourceLinks(entry.sources));
  return item;
}

function renderYearEntry(entry) {
  const { year } = route;
  const item = renderEntry({ ...entry, when: entry.when || String(year) });
  item.id = milestoneAnchor(year, entry.id);
  const heading = item.querySelector("h3");
  heading.id = `${item.id}-heading`;
  item.setAttribute("aria-labelledby", heading.id);
  const sources = item.querySelector("ul");
  sources?.setAttribute("aria-label", "Sources");
  if (entry.states?.length) {
    const related = make("ul", "entry-state-links");
    related.setAttribute("aria-label", "Related state records");
    for (const code of entry.states) {
      const row = make("li");
      const link = make("a", "", `${places.get(code)?.name || code} · ${year} record`);
      link.href = stateUrl(year, code);
      row.append(link);
      related.append(row);
    }
    item.append(related);
  }
  const permalink = make("a", "", "Permanent link");
  permalink.href = yearUrl(year, entry.id);
  permalink.rel = "bookmark";
  permalink.setAttribute("aria-label", `Permanent link to ${entry.title}`);
  const citation = make("p", "entry-permalink");
  citation.append(permalink);
  item.append(citation);
  return item;
}

function recordSources(record) {
  const sources = new Map();
  for (const [key] of sections) {
    for (const entry of record?.[key] ?? []) {
      for (const source of entry.sources ?? []) sources.set(source.url, source);
    }
  }
  return [...sources.values()];
}

function pendingMessage(fallback) {
  if (recordsFailed) return "Records could not be loaded. Try reloading the page.";
  return records ? fallback : "Checking the archive…";
}

function updateStatePage() {
  const { year, state } = route;
  const table = byId("state-table");
  const tableMode = Boolean(route.table && table);
  byId("state-map").hidden = tableMode;
  byId("state-map-note").hidden = tableMode;
  byId("state-location-control").hidden = tableMode;
  if (table) table.hidden = !tableMode && !mapFailed;

  const showMap = byId("state-map-link");
  const showTable = byId("state-table-link");
  showMap.href = stateUrl(year, state) + (state ? "" : "#state-map");
  showMap.hidden = false;
  showTable.href = stateUrl(year, "", true);
  showTable.hidden = !table;
  setCurrent(showMap, !tableMode);
  setCurrent(showTable, tableMode);
  byId("state-year-data").hidden = !table;
  byId("state-year-data").href = stateUrl(year) + "records.json";
  byId("map-year-label").hidden = false;
  mapYear.hidden = false;
  mapYear.value = year;
  setStateStep("map-previous", year - 1, state, tableMode);
  setStateStep("map-next", year + 1, state, tableMode);
  setArrowLink(byId("map-year-link"), yearUrl(year), `Open ${year} in the Yearly Index`);
  if (tableMode) return;

  setBackdrop("state", stateBackdrop(state, year));
  const place = places.get(state);
  const name = place?.name || "United States";
  const record = stateRecord(year, state);
  const available = hasStateRecord(record);
  const district = state === "DC" ? "district" : "state";
  stateSelect.value = state;
  byId("map-caption-year").textContent = year;
  byId("state-record-year").textContent = `${year} ${state ? `${district} record` : "national record"}`;
  byId("state-record-title").textContent = name;
  const bookmark = byId("state-map-bookmark");
  bookmark.href = stateUrl(year, state || "US");
  bookmark.setAttribute("aria-label", `Permanent link to ${name} in ${year}`);
  byId("state-description").textContent = record?.summary || (place
    ? `Immigration records for ${name} in ${year}.`
    : "Choose a state to open its record for this year.");

  const relatedMilestones = state ? yearEntries(year).filter((entry) => entry.states?.includes(state)) : [];
  byId("state-milestones").hidden = !relatedMilestones.length;
  byId("state-milestones-title").textContent = `Yearly Index milestones (${relatedMilestones.length})`;
  const milestoneList = byId("state-milestones-list");
  milestoneList.replaceChildren();
  for (const entry of relatedMilestones) {
    const item = make("li");
    const link = make("a", "", entry.title);
    link.href = yearUrl(year, entry.id);
    item.append(link);
    milestoneList.append(item);
  }

  const availablePlaces = [];
  for (const [code, link] of mapLinks) {
    const hasData = hasStateRecord(stateRecord(year, code));
    if (hasData) availablePlaces.push(places.get(code));
    link.setAttribute("href", stateUrl(year, code));
    setCurrent(link, state === code, "location");
    link.classList.toggle("has-record", hasData);
  }
  byId("key-available").hidden = availablePlaces.length === 0;
  const showPlaces = !state && availablePlaces.length > 0;
  const status = byId("state-status");
  const hasMilestones = relatedMilestones.length > 0;
  status.textContent = available ? "Record available" : showPlaces ? "State records available" : hasMilestones ? "Yearly Index milestones available" : pendingMessage("Research pending");
  status.toggleAttribute("data-available", available || showPlaces || hasMilestones);
  const coverage = byId("state-coverage");
  coverage.hidden = !showPlaces;
  const coverageList = byId("state-coverage-links");
  coverageList.replaceChildren();
  if (showPlaces) {
    const count = availablePlaces.length;
    byId("state-coverage-title").textContent = `${count} ${count === 1 ? "place" : "places"} with records`;
    for (const {abbr, name} of availablePlaces) {
      const item = make("li");
      const link = make("a", "", name);
      link.href = stateUrl(year, abbr);
      item.append(link);
      coverageList.append(item);
    }
  }

  for (const [key, {label, summary, content}] of stateSections) {
    const entries = record?.[key] ?? [];
    const sources = key === "sources" && !entries.length ? recordSources(record) : [];
    summary.textContent = `${label} (${sources.length || entries.length})`;
    if (sources.length) {
      content.replaceChildren(renderSourceLinks(sources, "record-links"));
      continue;
    }
    content.replaceChildren(...(entries.length
      ? entries.map((entry, index) => {
        const item = renderEntry(entry);
        const anchor = stateEntryAnchor(state, key, entry);
        item.id = publishedStateYear === year ? "map-" + anchor : anchor;
        item.classList.add("search-target");
        if (publishedStateYear !== year) {
          const alias = make("span", "legacy-entry-anchor");
          alias.id = legacyStateEntryAnchor(state, key, index + 1);
          item.prepend(alias);
        }
        item.append(stateBookmark(stateEntryUrl(year, state, key, entry), entry.title));
        return item;
      })
      : [make("p", "section-empty", pendingMessage("No sourced entries have been added."))]));
  }
}

function setYearStep(id, year) {
  setStepLink(id, year, yearUrl(year));
}

function setStateStep(id, year, state, table) {
  setStepLink(id, year, stateUrl(year, state, table));
}

function setStepLink(id, year, href) {
  const link = byId(id);
  const available = year >= firstYear && year <= lastYear;
  if (available) {
    link.href = href;
    link.removeAttribute("aria-disabled");
    link.removeAttribute("role");
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.setAttribute("role", "link");
  }
}

function renderOfflineYear(year) {
  const era = eras.find(({ start, end }) => year >= start && year <= end);
  const { start, end } = yearWindow(year);
  setBackdrop("year", yearBackdrop(year));
  for (const link of byId("era-list").children) setCurrent(link, Number(link.dataset.start) === era.start);
  setYearStep("previous-year", year - 1);
  setYearStep("next-year", year + 1);
  setYearStep("previous-decade", start === firstYear ? start - 1 : Math.max(firstYear, start - 10));
  setYearStep("next-decade", end + 1);
  byId("decade-label").textContent = yearSpan(start, end);
  if (displayedDecade !== start || yearGrid.dataset.loaded !== String(Boolean(records))) {
    const links = [];
    for (let cellYear = start; cellYear <= end; cellYear += 1) {
      const link = make("a", "year-cell");
      link.href = yearUrl(cellYear);
      link.dataset.year = cellYear;
      const count = yearEntries(cellYear).length;
      const countLabel = make("small", "year-cell-count", count.toLocaleString("en-US"));
      countLabel.append(make("span", "visually-hidden", count === 1 ? " milestone" : " milestones"));
      countLabel.hidden = !records;
      link.classList.toggle("has-record", count > 0);
      link.append(make("span", "", cellYear), " ", countLabel);
      links.push(link);
    }
    yearGrid.replaceChildren(...links);
    yearGrid.dataset.loaded = String(Boolean(records));
    displayedDecade = start;
  }
  for (const link of yearGrid.children) setCurrent(link, Number(link.dataset.year) === year, "date");
  byId("year-grid-caption").hidden = !records;
  byId("year-record-era").textContent = era.name;
  byId("year-record-heading").textContent = year;
  const entries = yearEntries(year);
  const count = byId("year-record-count");
  count.hidden = !records;
  count.textContent = milestoneCount(entries.length);
  byId("year-data-link").href = yearUrl(year) + "milestones.json";
  if (entries.length) {
    yearEntryList.replaceChildren(...entries.map(renderYearEntry));
  } else {
    const empty = make("article", "panel year-empty");
    const emptyTitle = recordsFailed ? "Records unavailable" : records ? "Research pending" : "Loading records";
    empty.append(make("h3", "", emptyTitle), make("p", "", pendingMessage(`The archive has no milestones dated to ${year} yet.`)));
    yearEntryList.replaceChildren(empty);
  }
  if (records) renderedYear = year;
}

function updateYearPage() {
  const { year, milestone } = route;
  if (entryYear !== year) {
    entryYear = year;
    visibleEntries = entriesPerPage;
  }
  if (renderedYear !== year) renderOfflineYear(year);
  indexYear.value = year;
  const state = places.get(currentState);
  const mapLabel = state ? `Open ${state.name} state record` : "Open state records";
  setArrowLink(byId("year-map-link"), stateUrl(year, state?.abbr), mapLabel);
  if (milestone) {
    const target = byId(milestoneAnchor(year, milestone));
    const index = Array.from(yearEntryList.children).indexOf(target);
    if (index >= visibleEntries) visibleEntries = Math.ceil((index + 1) / entriesPerPage) * entriesPerPage;
  }
  showYearEntries();
}

function showYearEntries() {
  const entries = [...yearEntryList.getElementsByClassName("entry")];
  for (const [index, entry] of entries.entries()) entry.hidden = index >= visibleEntries;
  const total = entries.length;
  const shown = Math.min(visibleEntries, total);
  const more = Math.min(entriesPerPage, total - shown);
  yearMore.hidden = total <= entriesPerPage;
  yearMoreButton.hidden = more === 0;
  yearMoreButton.textContent = `Show ${more.toLocaleString("en-US")} more milestones`;
  byId("year-visible-count").textContent = `Showing ${shown.toLocaleString("en-US")} of ${milestoneCount(total)}`;
}

function focusRecordEntry() {
  let item;
  if (route.view === "year" && route.milestone) item = byId(milestoneAnchor(route.year, route.milestone));
  if (route.view === "state" && route.stateTarget) {
    item = byId(route.stateTarget);
    if (item?.classList.contains("legacy-entry-anchor")) item = item.closest("tr, article");
  }
  const heading = item?.querySelector("h3, h5");
  if (!heading) return false;

  const disclosure = item.closest("details");
  if (disclosure) disclosure.open = true;
  heading.tabIndex = -1;
  heading.focus({preventScroll: true});
  item.scrollIntoView({block: "start"});
  return true;
}

function stateBookmark(href, title) {
  const link = make("a", "", "Permanent link");
  link.href = href;
  link.rel = "bookmark";
  link.setAttribute("aria-label", "Permanent link to " + title);
  const paragraph = make("p", "entry-permalink");
  paragraph.append(link);
  return paragraph;
}

function selectState(code) {
  const href = stateUrl(route.year, code);
  if (href !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.pushState(null, "", href);
    updatePage();
  }
}

function setupIndex() {
  if (!indexYear) return;
  const options = document.createDocumentFragment();
  for (let year = firstYear; year <= lastYear; year += 1) options.append(new Option(year, year));
  indexYear.replaceChildren(options);
  indexYear.addEventListener("change", () => { window.location.assign(yearUrl(Number(indexYear.value))); });
  indexYear.hidden = false;
  byId("index-year-label").hidden = false;

  yearMoreButton.addEventListener("click", () => {
    const firstNew = visibleEntries;
    visibleEntries += entriesPerPage;
    showYearEntries();
    const heading = yearEntryList.children[firstNew]?.querySelector("h3");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  });
}

function setupStateRecords() {
  const options = document.createDocumentFragment();
  for (let year = firstYear; year <= lastYear; year += 1) options.append(new Option(year, year));
  mapYear.replaceChildren(options);
  mapYear.addEventListener("change", () => {
    window.location.assign(stateUrl(Number(mapYear.value), route.state, route.table));
  });
  stateSelect.addEventListener("change", () => selectState(stateSelect.value));
  for (const [key, label] of sections) {
    const details = make("details");
    const summary = make("summary", "", label);
    const content = make("div");
    details.append(summary, content);
    byId("state-sections").append(details);
    stateSections.set(key, {label, summary, content});
  }
}

const northeastCallouts = new Map([
  ["VT", 126], ["NH", 151], ["MA", 176], ["RI", 201], ["CT", 226],
  ["NJ", 251], ["DE", 276], ["MD", 301], ["DC", 326],
]);

function drawStateMap(geometry, labelData) {
  const labels = new Map(labelData.map((label) => [label.abbr, label]));
  const map = svgElement("svg", { class: "us-map", viewBox: "-8 -6 1025 622", role: "group", "aria-label": "United States map with selectable states and districts" });
  const paths = svgElement("g", {});
  for (const state of [...geometry].sort((a, b) => a.name.localeCompare(b.name))) {
    const { abbr, name, path } = state;
    places.set(abbr, state);
    stateSelect.add(new Option(name, abbr));
    const link = svgElement("a", { class: "map-link", href: stateUrl(currentYear, abbr), "aria-label": abbr + " · " + name, "data-state": abbr });
    link.append(svgElement("path", { class: "map-shape", d: path }));
    const { x, y } = labels.get(abbr);
    const calloutY = northeastCallouts.get(abbr);
    if (calloutY) {
      link.append(
        svgElement("path", { class: "callout-line", d: `M${x},${y} L${Math.max(x + 9, 913)},${calloutY} H980`, "aria-hidden": "true" }),
        svgElement("rect", { class: "callout-hit", x: 980, y: calloutY - 11, width: 32, height: 22, rx: 3, "aria-hidden": "true" }),
        svgElement("text", { class: "map-text callout-text", x: 996, y: calloutY, "text-anchor": "middle", "dominant-baseline": "central", "aria-hidden": "true" }, abbr),
      );
    } else {
      link.append(svgElement("text", { class: "map-text", x, y, "text-anchor": "middle", "dominant-baseline": "central", "aria-hidden": "true" }, abbr));
    }
    const region = svgElement("g", {});
    region.append(svgElement("title", {}, name), link);
    paths.append(region);
    mapLinks.set(abbr, link);
  }

  map.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-state]");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectState(link.dataset.state);
  });
  map.append(paths);
  mapHolder.replaceChildren(map);
}

async function readAsset(file) {
  const response = await fetch(`/assets/${file}`);
  if (!response.ok) throw new Error(`Could not load ${file}`);
  return response.json();
}

async function loadMap() {
  try {
    const [geometry, labels] = await Promise.all([readAsset("us-states.json"), readAsset("us-state-labels.json")]);
    drawStateMap(geometry, labels);
    updatePage();
  } catch {
    mapFailed = true;
    if (byId("state-table") && route.view === "state") byId("state-table").hidden = false;
    mapHolder.replaceChildren(make("p", "loading-copy", "The state map could not be loaded. Try reloading the page."));
  } finally {
    mapHolder.removeAttribute("aria-busy");
  }
}

async function loadRecords() {
  try {
    const [base, additions, stateLinks] = await Promise.all([
      readAsset("records.json"),
      readAsset("contemporary-milestones.json").catch(() => ({})),
      readAsset("contemporary-state-links.json").catch(() => ({})),
    ]);
    base.years = mergeYears(base.years, additions, stateLinks);
    records = base;
  } catch {
    recordsFailed = true;
  }
  updatePage();
  if (route.view === "year" || (route.view === "state" && publishedStateYear !== route.year)) focusRecordEntry();
}

window.addEventListener("hashchange", () => {
  if (redirectOldLink()) return;
  const previous = route;
  updatePage();
  if (!focusRecordEntry() && (route.view !== previous.view || (route.view === "search" && route.query !== previous.query))) {
    byId(`${route.view}-heading`).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});

document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  byId("main").focus();
});

if (!redirectOldLink()) {
  setupIndex();
  setupStateRecords();
  updatePage();
  focusRecordEntry();
}
