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

const photographs = {
  fortCaroline: {
    file: "fort-caroline.jpg",
    alt: "The wooden fort model at Fort Caroline National Memorial on Florida’s St. Johns River",
    caption: "Fort Caroline National Memorial · National Park Service",
    source: "https://www.nps.gov/places/foca.htm",
  },
  santaFe: {
    file: "palace-governors.jpg",
    alt: "The Palace of the Governors in Santa Fe, New Mexico",
    caption: "Palace of the Governors, Santa Fe · Library of Congress",
    source: "https://www.loc.gov/item/nm0109/",
  },
  castleGarden: {
    file: "castle-garden.jpg",
    alt: "Castle Garden and the Battery at the southern tip of Manhattan",
    caption: "Castle Garden, c. 1895–1910 · Library of Congress",
    source: "https://www.loc.gov/item/2016807309/",
  },
  summitTunnel: {
    file: "summit-tunnel.jpg",
    alt: "Railroad laborers near the opening of Summit Tunnel in the Sierra Nevada",
    caption: "Central Pacific’s Summit Tunnel, c. 1865–1867 · Library of Congress",
    source: "https://www.loc.gov/item/2005682913/",
  },
  ellis: {
    file: "ellis-arrivals.jpg",
    alt: "Passengers arriving at Ellis Island",
    caption: "Arriving at Ellis Island, c. 1915–1920 · Library of Congress",
    source: "https://www.loc.gov/pictures/item/2014710704/",
  },
  angelIsland: {
    file: "angel-island.jpg",
    alt: "A desk and chalkboard inside the former immigration station on Angel Island, California",
    caption: "Angel Island Immigration Station, 2013 · Library of Congress",
    source: "https://www.loc.gov/item/2013634669/",
  },
  campPendleton: {
    file: "camp-pendleton-1975.jpg",
    alt: "Rows of tents at Camp Pendleton, California, where Vietnamese refugees were housed in 1975",
    caption: "Camp Pendleton, 1975 · U.S. Navy",
    source: "https://commons.wikimedia.org/wiki/File:Tent_city_for_Vietnamese_refugees_at_Camp_Pendleton.jpg",
  },
  mariel: {
    file: "mariel-boatlift.jpg",
    alt: "A boat carrying Cuban refugees arrives in Key West during the 1980 Mariel Boatlift",
    caption: "Mariel Boatlift, 1980 · U.S. Coast Guard",
    source: "https://commons.wikimedia.org/wiki/File:Mariel_Refugees.jpg",
  },
  militaryCeremony: {
    file: "military-naturalization-2004.jpg",
    alt: "Immigration officials and California’s governor attend a naturalization ceremony for U.S. service members",
    caption: "Military naturalization ceremony, 2004 · USCIS",
    source: "https://commons.wikimedia.org/wiki/File:Aguirre_and_Schwarzenegger_welcome_new_citizens_2004-01-30.jpg",
  },
  constitutionDay: {
    file: "constitution-day.jpg",
    alt: "A group of new U.S. citizens poses after a Constitution Day naturalization ceremony",
    caption: "Constitution Day naturalization, 2012 · National Archives",
    source: "https://commons.wikimedia.org/wiki/File:Constitution_Day_Naturalization_Ceremony_(7996948236).jpg",
  },
  mcclellan: {
    file: "citizenship-ceremony.jpg",
    alt: "New citizens wave small American flags after their naturalization ceremony at McClellan Park, California",
    caption: "Naturalization ceremony, 2020 · U.S. Air Force",
    source: "https://www.dvidshub.net/image/6123534/195th-airmans-journey-citizenship",
  },
};

const yearPhotographs = [
  [1606, photographs.fortCaroline],
  [1775, photographs.santaFe],
  [1820, photographs.castleGarden],
  [1881, photographs.summitTunnel],
  [1923, photographs.ellis],
  [1964, photographs.angelIsland],
  [1979, photographs.campPendleton],
  [1989, photographs.mariel],
  [2009, photographs.militaryCeremony],
  [2019, photographs.constitutionDay],
  [2025, photographs.mcclellan],
  [2026, photographs.ellis],
];

const sections = [
  ["population", "Population and origins"],
  ["arrivals", "Arrivals and communities"],
  ["policy", "Policy and citizenship"],
  ["sources", "Sources for this record"],
];

const byId = (id) => document.getElementById(id);
const navLinks = [...document.querySelectorAll(".site-nav a")];
const views = ["state", "year", "about", "sources", "search"];
const mapYear = byId("map-year");
const indexYear = byId("index-year");
const stateSelect = byId("state-select");
const mapHolder = byId("map-holder");
const yearGrid = byId("year-grid");
const yearEntryList = byId("year-entries");
const yearMore = byId("year-more");
const yearMoreButton = byId("year-more-button");
const entriesPerPage = 25;
const monthNames = "january february march april may june july august september october november december".split(" ");
const seasonOrder = { winter: 16, spring: 112, summer: 208, autumn: 304, fall: 304 };
const stateSections = new Map();
const mapLinks = new Map();
const places = new Map();
let records;
let recordsFailed = false;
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

function yearUrl(year, milestone = "") {
  return `#year/${year}${milestone ? `/${milestone}` : ""}`;
}

function stateUrl(year, state, entry = "") {
  const place = state || (entry ? "US" : "");
  return `#state/${year}${place ? `/${place}` : ""}${entry ? `/${entry}` : ""}`;
}

function parseRoute() {
  const fragment = window.location.hash.slice(1);
  const [view, yearSegment, stateSegment = "", stateEntry = ""] = fragment.split("/");
  if (view === "search") return { view, query: archiveSearch.decodeQuery(fragment.slice(7)) };
  const parsedYear = Number(yearSegment);
  const year = /^\d{4}$/.test(yearSegment) && parsedYear >= firstYear && parsedYear <= lastYear ? parsedYear : lastYear;
  if (view === "year") return { view, year, milestone: stateSegment };
  if (view === "about" || view === "sources") return { view };
  if (view === "map") return { view: "state", year: lastYear, state: "" };
  const state = stateSegment.toUpperCase();
  if (view === "state") return { view, year, state: places.has(state) ? state : "", stateEntry };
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

function setBackdrop(view, photo) {
  const hero = byId(`${view}-page`).querySelector(".page-hero");
  const image = hero.querySelector(".hero-photo");
  const asset = `assets/${photo.file}`;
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
  if (route.view === "state") currentState = route.state;
  for (const name of views) byId(`${name}-page`).hidden = name !== route.view;
  for (const link of navLinks) setCurrent(link, link.dataset.view === route.view, "page");
  navLinks[0].href = yearUrl(currentYear);
  navLinks[1].href = stateUrl(currentYear, currentState);

  if (route.view === "state") updateStatePage();
  if (route.view === "year") updateYearPage();
  if (route.view === "search") archiveSearch.show(route.query, records, places, recordsFailed);

  const pageName = navLinks.find((link) => link.dataset.view === route.view)?.textContent ?? "Search";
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

function milestoneDateOrder(entry) {
  const label = entry.when?.toLowerCase() ?? "";
  const tokens = label.match(/[a-z]+|\d+/g) ?? [];
  const month = tokens.findIndex((token) => monthNames.includes(token));
  if (month >= 0) {
    const day = Number(tokens[month + 1]);
    return monthNames.indexOf(tokens[month]) * 32 + (day >= 1 && day <= 31 ? day : 16);
  }
  if (/^(fiscal year|fy)\b/.test(label)) return 8 * 32 + 30;
  return seasonOrder[tokens.find((token) => Object.hasOwn(seasonOrder, token))] ?? 400;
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
  const item = renderEntry(entry);
  if (entry.id) item.id = `milestone-${year}-${entry.id}`;
  if (entry.states?.length) {
    const related = make("ul", "entry-state-links");
    related.setAttribute("aria-label", "Related state records");
    for (const code of entry.states) {
      const row = make("li");
      const name = places.get(code)?.name || code;
      const link = make("a", "", `${name} · ${year} record`);
      link.href = stateUrl(year, code);
      row.append(link);
      related.append(row);
    }
    if (entry.states.length > 5) {
      const disclosure = make("details", "entry-state-disclosure");
      disclosure.append(make("summary", "", `State records (${entry.states.length})`), related);
      item.append(disclosure);
    } else {
      item.append(related);
    }
  }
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
  setBackdrop("state", stateBackdrop(state, year));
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
        item.id = `state-entry-${key}-${index + 1}`;
        item.classList.add("search-target");
        return item;
      })
      : [make("p", "section-empty", pendingMessage("No sourced entries have been added."))]));
  }
}

function yearSpan(start, end) {
  return `${start}–${end}`;
}

function updateYearPage() {
  const { year } = route;
  const [, photograph] = yearPhotographs.find(([end]) => year <= end);
  setBackdrop("year", photograph);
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
  if (entryYear !== year) {
    entryYear = year;
    visibleEntries = entriesPerPage;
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
  if (route.milestone) {
    const matchingEntry = entries.findIndex((entry) => entry.id === route.milestone);
    if (matchingEntry >= visibleEntries) {
      visibleEntries = Math.ceil((matchingEntry + 1) / entriesPerPage) * entriesPerPage;
    }
  }
  const selectedCount = byId("year-record-count");
  selectedCount.hidden = !records;
  selectedCount.textContent = milestoneCount(entries.length);
  if (entries.length) {
    yearEntryList.replaceChildren(...entries.slice(0, visibleEntries).map(renderYearEntry));
  } else {
    const empty = make("article", "panel year-empty");
    const emptyTitle = recordsFailed ? "Records unavailable" : records ? "Research pending" : "Loading records";
    empty.append(make("h3", "", emptyTitle), make("p", "", pendingMessage(`The archive has no milestones dated to ${year} yet.`)));
    yearEntryList.replaceChildren(empty);
  }
  updateYearMore(entries.length);
}

function updateYearMore(total) {
  const shown = Math.min(visibleEntries, total);
  const more = Math.min(entriesPerPage, total - shown);
  yearMore.hidden = total <= entriesPerPage;
  yearMoreButton.hidden = more === 0;
  yearMoreButton.textContent = `Show ${more.toLocaleString("en-US")} more milestones`;
  byId("year-visible-count").textContent = `Showing ${shown.toLocaleString("en-US")} of ${milestoneCount(total)}`;
}

function focusRecordEntry() {
  let item;
  if (route.view === "year" && route.milestone) item = byId(`milestone-${route.year}-${route.milestone}`);
  if (route.view === "state" && route.stateEntry) item = byId(`state-entry-${route.stateEntry}`);
  const heading = item?.querySelector("h3");
  if (!heading) return false;

  const disclosure = item.closest("details");
  if (disclosure) disclosure.open = true;
  heading.tabIndex = -1;
  heading.focus({preventScroll: true});
  item.scrollIntoView({block: "start"});
  return true;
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
  yearMoreButton.addEventListener("click", () => {
    const entries = yearEntries(route.year);
    const firstNew = visibleEntries;
    visibleEntries += entriesPerPage;
    yearEntryList.append(...entries.slice(firstNew, visibleEntries).map(renderYearEntry));
    updateYearMore(entries.length);
    const heading = yearEntryList.children[firstNew]?.querySelector("h3");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  });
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
    focusRecordEntry();
  } catch {
    mapHolder.replaceChildren(make("p", "loading-copy", "The state map could not be loaded. Try reloading the page."));
  } finally {
    mapHolder.removeAttribute("aria-busy");
  }
}

function assignMilestoneIds(years) {
  for (const entries of Object.values(years)) {
    const usedIds = new Set(entries.map((entry) => entry.id).filter(Boolean));
    for (const entry of entries) {
      if (entry.id) continue;
      const slug = entry.title.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "milestone";
      let id = slug;
      for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${slug}-${suffix}`;
      usedIds.add(id);
      entry.id = id;
    }
  }
}

async function loadRecords() {
  try {
    const [base, additions, stateLinks] = await Promise.all([
      readAsset("records.json"),
      readAsset("contemporary-milestones.json").catch(() => ({})),
      readAsset("contemporary-state-links.json").catch(() => ({})),
    ]);
    for (const [year, entries] of Object.entries(additions)) {
      base.years[year] = [...(base.years[year] ?? []), ...entries]
        .sort((left, right) => milestoneDateOrder(left) - milestoneDateOrder(right));
    }
    for (const [year, links] of Object.entries(stateLinks)) {
      for (const entry of base.years[year] ?? []) {
        const linked = links[entry.title];
        if (!linked) continue;
        entry.id ||= linked.id;
        entry.states = [...new Set([...(entry.states ?? []), ...linked.states])];
      }
    }
    assignMilestoneIds(base.years);
    records = base;
  } catch {
    recordsFailed = true;
  }
  if (records) updateEraCounts();
  updatePage();
  focusRecordEntry();
}

window.addEventListener("hashchange", () => {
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

setupIndex();
setupStateRecords();
updatePage();
loadMap();
loadRecords();
