const firstYear = 1521;
const lastYear = 2026;
const siteTitle = document.title;
const eras = [
  { name: "Early Colonial Encounters", start: 1521, end: 1606 },
  { name: "Colonial America", start: 1607, end: 1775 },
  { name: "The Early Republic", start: 1776, end: 1820 },
  { name: "Nineteenth-Century Arrivals", start: 1821, end: 1881 },
  { name: "Restrictions and Arrivals", start: 1882, end: 1923 },
  { name: "The Quota Era", start: 1924, end: 1964 },
  { name: "Immigration Reform", start: 1965, end: 1989 },
  { name: "Contemporary Immigration", start: 1990, end: 2026 },
];

const sections = [
  ["population", "Population and origins"],
  ["arrivals", "Arrivals and communities"],
  ["policy", "Policy and citizenship"],
  ["sources", "Sources for this record"],
];

const byId = (id) => document.getElementById(id);
const navLinks = [...document.querySelectorAll(".site-nav a")];
const views = ["state", "year", "about", "sources"];
const mapYear = byId("map-year");
const indexYear = byId("index-year");
const stateSelect = byId("state-select");
const mapHolder = byId("map-holder");
const yearGrid = byId("year-grid");
const stateSections = new Map();
const mapLinks = new Map();
const places = new Map();
let records;
let recordsFailed = false;
let route;
let currentYear = lastYear;
let currentState = "";
let displayedDecade;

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

function yearUrl(year) {
  return `#year/${year}`;
}

function stateUrl(year, state) {
  return `#state/${year}${state ? `/${state}` : ""}`;
}

function parseRoute() {
  const [view, yearSegment, stateSegment = ""] = window.location.hash.slice(1).split("/");
  const parsedYear = Number(yearSegment);
  const year = /^\d{4}$/.test(yearSegment) && parsedYear >= firstYear && parsedYear <= lastYear ? parsedYear : lastYear;
  if (view === "year") return { view, year };
  if (view === "about" || view === "sources") return { view };
  if (view === "map") return { view: "state", year: lastYear, state: "" };
  const state = stateSegment.toUpperCase();
  if (view === "state") return { view, year, state: places.has(state) ? state : "" };
  return { view: "year", year: lastYear };
}

function setCurrent(element, selected, kind = "true") {
  if (selected) element.setAttribute("aria-current", kind);
  else element.removeAttribute("aria-current");
}

function setArrowLink(link, url, label) {
  link.href = url;
  link.firstChild.nodeValue = `${label} `;
}

function updatePage() {
  route = parseRoute();
  if (route.year) currentYear = route.year;
  if (route.view === "state") currentState = route.state;
  for (const name of views) byId(`${name}-page`).hidden = name !== route.view;
  for (const link of navLinks) setCurrent(link, link.dataset.view === route.view, "page");
  navLinks[0].href = yearUrl(currentYear);
  navLinks[1].href = stateUrl(currentYear, currentState);

  if (route.view === "state") updateStatePage();
  if (route.view === "year") updateYearPage();

  const pageName = navLinks.find((link) => link.dataset.view === route.view).textContent;
  document.title = route.view === "year" && route.year === lastYear
    ? siteTitle
    : `${pageName} | ${siteTitle}`;
}

function yearEntries(year) {
  return records?.years?.[year] ?? [];
}

function milestoneCount(count) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "milestone" : "milestones"}`;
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
  const place = places.get(state);
  const name = place?.name || "United States";
  const record = stateRecord(year, state);
  const available = hasStateRecord(record);
  const district = state === "DC" ? "district" : "state";
  mapYear.value = year;
  stateSelect.value = state;
  updateStepButtons("map", year);
  byId("map-caption-year").textContent = year;
  byId("state-record-year").textContent = `${year} ${state ? `${district} record` : "national record"}`;
  byId("state-record-title").textContent = name;
  byId("state-description").textContent = record?.summary || (place
    ? `Immigration records for ${name} in ${year}.`
    : "Choose a state to open its record for this year.");
  setArrowLink(byId("map-year-link"), yearUrl(year), `Open ${year} in the Yearly Index`);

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
  status.textContent = available ? "Record available" : showPlaces ? "State records available" : pendingMessage("Research pending");
  status.toggleAttribute("data-available", available || showPlaces);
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
      ? entries.map(renderEntry)
      : [make("p", "section-empty", pendingMessage("No sourced entries have been added."))]));
  }
}

function yearSpan(start, end) {
  return `${start}–${end}`;
}

function updateYearPage() {
  const { year } = route;
  const era = eras.find(({ start, end }) => year >= start && year <= end);
  const decade = Math.floor(year / 10) * 10;
  const decadeStart = Math.max(firstYear, decade);
  const decadeEnd = Math.min(lastYear, decade + 9);
  indexYear.value = year;
  updateStepButtons("index", year);
  for (const link of byId("era-list").children) setCurrent(link, Number(link.dataset.start) === era.start);
  byId("decade-label").textContent = yearSpan(decadeStart, decadeEnd);
  byId("previous-decade").disabled = decadeStart === firstYear;
  byId("next-decade").disabled = decadeEnd === lastYear;
  if (displayedDecade !== decade) {
    yearGrid.replaceChildren();
    for (let cellYear = decadeStart; cellYear <= decadeEnd; cellYear += 1) {
      const link = make("a", "year-cell");
      link.href = yearUrl(cellYear);
      link.dataset.year = cellYear;
      link.append(make("span", "", cellYear), make("small", "year-cell-count"));
      yearGrid.append(link);
    }
    displayedDecade = decade;
  }

  for (const link of yearGrid.children) {
    const cellYear = Number(link.dataset.year);
    const count = yearEntries(cellYear).length;
    const countLabel = link.lastElementChild;
    countLabel.hidden = !records;
    countLabel.textContent = count.toLocaleString("en-US");
    link.classList.toggle("has-record", count > 0);
    link.setAttribute("aria-label", records ? `${cellYear}, ${milestoneCount(count)}` : String(cellYear));
    setCurrent(link, cellYear === year, "date");
  }
  byId("year-grid-caption").hidden = !records;

  byId("year-record-era").textContent = era.name;
  byId("year-record-heading").textContent = year;
  const mapLabel = currentState ? `Open ${places.get(currentState).name} state record` : "Open state records";
  setArrowLink(byId("year-map-link"), stateUrl(year, currentState), mapLabel);
  const entries = yearEntries(year);
  const selectedCount = byId("year-record-count");
  selectedCount.hidden = !records;
  selectedCount.textContent = milestoneCount(entries.length);
  const empty = make("article", "panel year-empty");
  const emptyTitle = recordsFailed ? "Records unavailable" : records ? "Research pending" : "Loading records";
  empty.append(make("h3", "", emptyTitle), make("p", "", pendingMessage(`The archive has no milestones dated to ${year} yet.`)));
  byId("year-entries").replaceChildren(...(entries.length ? entries.map(renderEntry) : [empty]));
}

function updateStepButtons(group, year) {
  document.querySelector(`[data-${group}-step="-1"]`).disabled = year === firstYear;
  document.querySelector(`[data-${group}-step="1"]`).disabled = year === lastYear;
}

function setupYearControls(select, group, getUrl) {
  const options = document.createDocumentFragment();
  for (let year = firstYear; year <= lastYear; year += 1) options.append(new Option(year, year));
  select.replaceChildren(options);
  select.addEventListener("change", () => { window.location.hash = getUrl(Number(select.value)); });
  for (const button of document.querySelectorAll(`[data-${group}-step]`)) {
    button.addEventListener("click", () => {
      const step = Number(button.getAttribute(`data-${group}-step`));
      window.location.hash = getUrl(route.year + step);
    });
  }
}

function setupIndex() {
  setupYearControls(indexYear, "index", yearUrl);
  const eraList = byId("era-list");
  for (const era of eras) {
    const link = make("a", "era-link", era.name);
    link.href = yearUrl(era.start);
    link.dataset.start = era.start;
    const metadata = make("small", "era-meta");
    const count = make("span", "era-count");
    count.id = `era-${era.start}-count`;
    count.hidden = true;
    metadata.append(make("span", "", yearSpan(era.start, era.end)), count);
    link.append(metadata);
    eraList.append(link);
  }

  function stepDecade(step) {
    const target = Math.floor(route.year / 10) * 10 + step * 10;
    window.location.hash = yearUrl(Math.max(firstYear, Math.min(lastYear, target)));
  }

  byId("previous-decade").addEventListener("click", () => stepDecade(-1));
  byId("next-decade").addEventListener("click", () => stepDecade(1));
}

function updateEraCounts() {
  for (const { start, end } of eras) {
    let total = 0;
    for (let year = start; year <= end; year += 1) total += yearEntries(year).length;
    const count = byId(`era-${start}-count`);
    count.textContent = milestoneCount(total);
    count.hidden = false;
  }
}

function setupStateRecords() {
  setupYearControls(mapYear, "map", (year) => stateUrl(year, route.state));
  stateSelect.addEventListener("change", () => { window.location.hash = stateUrl(route.year, stateSelect.value); });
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
    const link = svgElement("a", { class: "map-link", href: stateUrl(currentYear, abbr), "aria-label": name, "data-state": abbr });
    link.append(svgElement("title", {}, name), svgElement("path", { class: "map-shape", d: path }));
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
    paths.append(link);
    mapLinks.set(abbr, link);
  }

  map.append(paths);
  mapHolder.replaceChildren(map);
}

async function readAsset(file) {
  const response = await fetch(`assets/${file}`);
  if (!response.ok) throw new Error(`Could not load ${file}`);
  return response.json();
}

async function loadMap() {
  try {
    const [geometry, labels] = await Promise.all([readAsset("us-states.json"), readAsset("us-state-labels.json")]);
    drawStateMap(geometry, labels);
    updatePage();
  } catch {
    mapHolder.replaceChildren(make("p", "loading-copy", "The state map could not be loaded. Try reloading the page."));
  } finally {
    mapHolder.removeAttribute("aria-busy");
  }
}

async function loadRecords() {
  try {
    records = await readAsset("records.json");
  } catch {
    recordsFailed = true;
  }
  if (records) updateEraCounts();
  updatePage();
}

window.addEventListener("hashchange", () => {
  const previousView = route.view;
  updatePage();
  if (route.view !== previousView) {
    byId(`${route.view}-heading`).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});

document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  byId("main").focus();
});

setupIndex();
setupStateRecords();
updatePage();
loadMap();
loadRecords();
