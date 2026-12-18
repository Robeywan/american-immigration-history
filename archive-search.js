const archiveSearch = (() => {
  const form = document.getElementById("archive-search-form");
  const input = document.getElementById("archive-query");
  const kind = document.getElementById("archive-search-kind");
  const filter = document.getElementById("archive-search-filter");
  const status = document.getElementById("archive-search-status");
  const results = document.getElementById("archive-search-results");
  const more = document.getElementById("archive-search-more");
  const pageSize = 15;
  const stateSections = recordArchive.stateSections.map(([key]) => key);
  let activeQuery;
  let request = 0;
  let recordsIndexed;
  let placeCount = 0;
  let archiveEntries = [];
  let sourceEntries = [];
  let sourcesIndexed;
  let matches = [];
  let visibleCount = pageSize;
  let unavailable = [];

  function normalize(text) {
    return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/\b(u\.s|d\.c)\.?(?![a-z])/g, (abbreviation) => abbreviation.replaceAll(".", ""))
      .replace(/\b([a-z]{1,3})[-‑–]([0-9][a-z0-9]*)\b/g, "$1$2")
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function decodeQuery(fragment) {
    try {
      return decodeURIComponent(fragment).trim().slice(0, input.maxLength);
    } catch {
      return "";
    }
  }

  function index(entry) {
    const title = normalize(entry.title);
    const context = normalize(entry.context ?? "");
    const searchable = ` ${normalize([entry.title, entry.label, entry.description, entry.context].join(" "))} `;
    return { ...entry, titleText: title, contextText: context, searchable };
  }

  function archiveIndex(records, places) {
    const entries = [];
    for (const [year, milestones] of Object.entries(records.years)) {
      for (const milestone of milestones) {
        const locations = (milestone.states ?? []).flatMap((code) => [code, places.get(code)?.name]);
        const date = milestone.when || year;
        entries.push(index({
          kind: "year",
          year: Number(year),
          title: milestone.title,
          label: `Milestone · ${date}`,
          description: milestone.summary,
          context: [year, ...locations, ...(milestone.sources ?? []).map((source) => source.title)].join(" "),
          href: yearUrl(year, milestone.id),
        }));
      }
    }

    for (const [year, yearRecords] of Object.entries(records.states)) {
      for (const [code, record] of Object.entries(yearRecords)) {
        const place = code === "US" ? "United States" : places.get(code)?.name || code;
        const group = `${year}/${code}`;
        for (const section of stateSections) {
          for (const entry of record[section] ?? []) {
            const date = entry.when || year;
            entries.push(index({
              kind: "state",
              group,
              year: Number(year),
              title: entry.title,
              label: `State Record · ${place} · ${date}`,
              description: entry.summary,
              context: [place, code, year, ...(entry.sources ?? []).map((source) => source.title)].join(" "),
              href: recordArchive.stateEntryUrl(year, code, section, entry),
            }));
          }
        }
      }
    }
    return entries;
  }

  function registerIndex({ sources, waves }) {
    const citations = sources.map((source) => index({
      kind: "source",
      year: 0,
      title: source.title,
      label: `Source · ${source.institution} · ${source.period}`,
      description: source.summary,
      context: [source.kind, source.geography, source.use].join(" "),
      href: recordArchive.sourceUrl(source.id),
      originalUrl: source.url,
    }));
    const guides = waves.map((wave) => index({
      kind: "source",
      year: 0,
      title: wave.title,
      label: `Migration guide · ${wave.period}`,
      description: wave.summary,
      context: wave.geography,
      href: recordArchive.waveUrl(wave),
    }));
    return [...citations, ...guides];
  }

  function rank(entries, query) {
    const terms = [...new Set(query.split(" "))];
    const candidates = [];
    for (const entry of entries) {
      if (!terms.every((term) => entry.searchable.includes(term.length < 3 ? ` ${term} ` : term))) continue;
      const titleMatch = terms.filter((term) => entry.titleText.includes(term)).length;
      const contextMatch = terms.filter((term) => entry.contextText.includes(term)).length;
      const phrase = entry.titleText === query ? 40 : entry.titleText.includes(query) ? 16 : 0;
      const score = phrase + titleMatch * 7 + contextMatch * 2 + Number(entry.searchable.includes(` ${query} `)) * 3;
      candidates.push({ entry, score });
    }
    candidates.sort((a, b) => b.score - a.score || b.entry.year - a.entry.year || a.entry.title.localeCompare(b.entry.title));
    const shownGroups = new Set();
    return candidates.map(({ entry }) => entry).filter((entry) => {
      if (!entry.group) return true;
      if (shownGroups.has(entry.group)) return false;
      shownGroups.add(entry.group);
      return true;
    });
  }

  function card(entry) {
    const article = document.createElement("article");
    article.className = "panel archive-search-card";
    const label = document.createElement("p");
    label.className = "eyebrow";
    label.textContent = entry.label;
    const heading = document.createElement("h2");
    const link = document.createElement("a");
    link.href = entry.href;
    link.textContent = entry.title;
    heading.append(link);
    article.append(label, heading);
    if (entry.description) {
      const description = document.createElement("p");
      description.textContent = entry.description;
      article.append(description);
    }
    if (entry.originalUrl) {
      const original = document.createElement("a");
      original.className = "year-data-link";
      original.href = entry.originalUrl;
      original.textContent = "Open original source";
      original.target = "_blank";
      original.rel = "noopener noreferrer";
      article.append(original);
    }
    return article;
  }

  function showResults(append = false) {
    const entries = matches.filter((entry) => kind.value === "all" || entry.kind === kind.value);
    const start = append ? results.children.length : 0;
    const visible = entries.slice(start, visibleCount);
    if (append) results.append(...visible.map(card));
    else results.replaceChildren(...visible.map(card));
    const total = entries.length.toLocaleString("en-US");
    const shown = Math.min(entries.length, visibleCount).toLocaleString("en-US");
    const count = entries.length === 0
      ? `No results for “${activeQuery}”.`
      : `Showing ${shown} of ${total} ${entries.length === 1 ? "result" : "results"} for “${activeQuery}”.`;
    status.textContent = [count, ...unavailable].join(" ");
    more.hidden = entries.length <= visibleCount;
    if (append) results.children[start]?.querySelector("a")?.focus();
  }

  async function show(query, records, places, recordsFailed) {
    const currentRequest = ++request;
    if (query !== activeQuery) {
      activeQuery = query;
      input.value = query;
      kind.value = "all";
      visibleCount = pageSize;
    }
    const search = normalize(query);
    filter.hidden = true;
    more.hidden = true;
    results.replaceChildren();
    if (!search) {
      status.textContent = "Enter a person, place, event, or year.";
      return;
    }
    status.textContent = "Searching the archive…";
    if (!records && !recordsFailed) return;

    const register = await readSourceRegister().catch(() => null);
    if (currentRequest !== request) return;
    if (records && (records !== recordsIndexed || places.size !== placeCount)) {
      archiveEntries = archiveIndex(records, places);
      recordsIndexed = records;
      placeCount = places.size;
    }
    if (register && register !== sourcesIndexed) {
      sourceEntries = registerIndex(register);
      sourcesIndexed = register;
    }
    unavailable = [];
    if (!records) unavailable.push("Milestones and State Records are unavailable.");
    if (!register) unavailable.push("The Source Index is unavailable.");
    matches = rank(archiveEntries.concat(sourceEntries), search);
    filter.hidden = matches.length === 0;
    showResults();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!normalize(query)) {
      input.focus();
      return;
    }
    const target = `#search/${encodeURIComponent(query)}`;
    if (window.location.hash === target) document.getElementById("search-heading").focus();
    else window.location.hash = target;
  });

  kind.addEventListener("change", () => {
    visibleCount = pageSize;
    showResults();
  });
  more.addEventListener("click", () => {
    visibleCount += pageSize;
    showResults(true);
  });

  form.hidden = false;
  return { decodeQuery, show };
})();
