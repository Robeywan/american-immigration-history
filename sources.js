let sourceRegisterRequest;

function readSourceRegister() {
  sourceRegisterRequest ??= fetch("/assets/source-register.json").then((response) => {
    if (!response.ok) throw new Error("Source register unavailable");
    return response.json();
  });
  return sourceRegisterRequest;
}

(() => {
  const byId = (id) => document.getElementById(id);
  const search = byId("source-search");
  const trackFilter = byId("source-track");
  const kindFilter = byId("source-kind");
  const resultList = byId("source-results");
  const resultCount = byId("source-count");
  const pagination = byId("source-pagination");
  const pageNumber = byId("source-page-number");
  const previousPage = byId("source-previous");
  const nextPage = byId("source-next");
  const download = byId("download-register");
  const tracks = { colonial: "Colonial chronology", state: "State and national records" };
  const pageSize = 10;
  let sourceEntries = null;
  let pageIndex = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function externalLink(source, className) {
    const link = element("a", className, source.title);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function sourceCard(source) {
    const card = element("article", "panel source-card");
    const heading = element("h3");
    const link = externalLink(source, "source-title");
    const arrow = element("span", "external-icon", "↗");
    arrow.setAttribute("aria-hidden", "true");
    link.append(arrow);
    heading.append(link);

    const use = element("p", "source-use");
    use.append(element("strong", "", "For the archive"), document.createTextNode(source.use));
    card.append(
      element("p", "eyebrow", source.institution),
      heading,
      element("p", "source-period", `${source.kind} · ${source.period}`),
      element("p", "source-geography", source.geography),
      element("p", "source-summary", source.summary),
      use,
    );
    return card;
  }

  function normalize(text) {
    return text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function updateResults() {
    if (!sourceEntries) return;
    const terms = normalize(search.value).split(/\s+/).filter(Boolean);
    const area = trackFilter.value;
    const kind = kindFilter.value;
    const matches = sourceEntries.filter(({ source, keywords }) => (area === "all" || source.tracks.includes(area))
      && (kind === "all" || kind === source.kind)
      && terms.every((term) => keywords.includes(term)));
    const count = matches.length;
    const lastPage = Math.max(0, Math.ceil(count / pageSize) - 1);
    pageIndex = Math.min(Math.max(0, pageIndex), lastPage);
    const start = pageIndex * pageSize;
    const entries = matches.slice(start, start + pageSize);
    resultList.replaceChildren(...entries.map(({ source }) => sourceCard(source)));

    const end = start + entries.length;
    const range = entries.length === 1 ? `${end}` : `${start + 1}–${end}`;
    resultCount.textContent = count === 0
      ? "No sources match. Try a different search or filter."
      : `Showing ${range} of ${count} ${count === 1 ? "source" : "sources"}`;
    pagination.hidden = lastPage === 0;
    pageNumber.textContent = `Page ${pageIndex + 1} of ${lastPage + 1}`;
    previousPage.disabled = pageIndex === 0;
    nextPage.disabled = pageIndex === lastPage;
  }

  function resetResults() {
    pageIndex = 0;
    updateResults();
  }

  function changePage(direction) {
    pageIndex += direction;
    updateResults();
    resultCount.focus({ preventScroll: true });
    resultCount.scrollIntoView({ block: "start" });
  }

  function waveGroup(track, waves, byKey) {
    const group = element("section", "wave-group");
    const list = element("ul", "wave-list");
    for (const wave of waves.filter((lead) => lead.track === track)) {
      const item = element("li", "wave-item");
      const links = element("ul", "wave-links");
      for (const id of wave.sources) {
        const reference = byKey.get(id);
        const linkItem = element("li");
        linkItem.append(externalLink(reference));
        links.append(linkItem);
      }

      item.append(
        element("p", "eyebrow", wave.period),
        element("h4", "", wave.title),
        element("p", "wave-geography", wave.geography),
        element("p", "wave-summary", wave.summary),
        links,
      );
      list.append(item);
    }

    group.append(element("h3", "", tracks[track]), list);
    return group;
  }

  function downloadCsv(sources) {
    const columns = ["Title", "Institution", "Research area", "Type", "Period", "Geography", "Summary", "Use in the archive", "URL"];
    const rows = sources.map((source) => [
      source.title, source.institution, source.tracks.map((track) => tracks[track]).join(" / "),
      source.kind, source.period, source.geography, source.summary, source.use, source.url,
    ]);
    const csv = [columns, ...rows]
      .map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = element("a");
    link.href = url;
    link.download = "immigration-in-america-source-register.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadRegister() {
    try {
      const { sources, waves } = await readSourceRegister();
      const byKey = new Map(sources.map((source) => [source.id, source]));
      sourceEntries = sources.map((source) => ({
        source,
        keywords: normalize([source.title, source.institution, source.kind, source.period, source.geography, source.summary, source.use].join(" ")),
      }));
      const kinds = [...new Set(sources.map((source) => source.kind))].sort();
      for (const kind of kinds) kindFilter.add(new Option(kind, kind));
      byId("wave-count").textContent = `${waves.length} research leads`;
      byId("wave-groups").append(...Object.keys(tracks).map((track) => waveGroup(track, waves, byKey)));
      download.disabled = false;
      download.addEventListener("click", () => downloadCsv(sources));
      updateResults();
    } catch {
      resultCount.textContent = "The source register could not be loaded. Try reloading the page.";
    } finally {
      resultList.removeAttribute("aria-busy");
    }
  }

  search.addEventListener("input", resetResults);
  trackFilter.addEventListener("change", resetResults);
  kindFilter.addEventListener("change", resetResults);
  previousPage.addEventListener("click", () => changePage(-1));
  nextPage.addEventListener("click", () => changePage(1));
  for (const button of document.querySelectorAll("[data-research-track]")) {
    button.addEventListener("click", () => {
      search.value = "";
      trackFilter.value = button.dataset.researchTrack;
      kindFilter.value = "all";
      resetResults();
      byId("register-heading").focus();
    });
  }

  loadRegister();
})();
