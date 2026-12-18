let sourceRegisterRequest;

function readSourceRegister() {
  sourceRegisterRequest ??= fetch("/assets/source-register.json").then((response) => {
    if (!response.ok) throw new Error("Source register unavailable");
    return response.json();
  });
  return sourceRegisterRequest;
}

(() => {
  const container = document.getElementById("source-index-body");
  if (!container) return;

  const { sourceTracks, sourcesPerPage, sourceIndexUrl, sourceUrl, waveUrl } = recordArchive;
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
  const requested = window.location.pathname.match(/^\/sources\/(?:(colonial|state)\/)?(?:page\/(\d+)\/)?$/);
  const requestedTrack = requested?.[1] ?? container.dataset.sourceTrack;
  const requestedPage = requested ? Number(requested[2] ?? 1) : Number(container.dataset.sourcePage);
  let sourceEntries;
  let dynamic = false;
  let pageIndex = requestedPage - 1;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function referenceLink(title, href) {
    const link = element("a", "", title);
    link.href = href;
    return link;
  }

  function bookmark(title, href) {
    const link = referenceLink("Permanent link", href);
    link.rel = "bookmark";
    link.setAttribute("aria-label", "Permanent link to " + title);
    const paragraph = element("p", "entry-permalink");
    paragraph.append(link);
    return paragraph;
  }

  function sourceCard(source) {
    const card = element("article", "panel source-card");
    const heading = element("h3");
    const link = referenceLink(source.title, source.url);
    link.className = "source-title";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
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
      bookmark(source.title, sourceUrl(source.id)),
    );
    return card;
  }

  function normalize(text) {
    return text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function setPageLink(link, enabled, track, target) {
    if (enabled) {
      link.href = sourceIndexUrl(track, target) + "#register-heading";
      link.removeAttribute("role");
      link.removeAttribute("aria-disabled");
    } else {
      link.removeAttribute("href");
      link.setAttribute("role", "link");
      link.setAttribute("aria-disabled", "true");
    }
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
    const lastPage = Math.max(0, Math.ceil(count / sourcesPerPage) - 1);
    pageIndex = Math.min(Math.max(0, pageIndex), lastPage);
    const start = pageIndex * sourcesPerPage;
    const entries = matches.slice(start, start + sourcesPerPage);
    resultList.replaceChildren(...entries.map(({ source }) => sourceCard(source)));

    const end = start + entries.length;
    const range = entries.length === 1 ? String(end) : `${start + 1}–${end}`;
    resultCount.textContent = count === 0
      ? "No sources match. Try a different search or filter."
      : `Showing ${range} of ${count} ${count === 1 ? "source" : "sources"}`;
    pagination.hidden = lastPage === 0;
    pageNumber.textContent = `Page ${pageIndex + 1} of ${lastPage + 1}`;
    setPageLink(previousPage, pageIndex > 0, area, pageIndex);
    setPageLink(nextPage, pageIndex < lastPage, area, pageIndex + 2);
  }

  function resetResults() {
    pageIndex = 0;
    dynamic = true;
    updateResults();
  }

  function handlePage(event, direction) {
    if (!dynamic || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (event.currentTarget.getAttribute("aria-disabled") === "true") return;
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
      links.setAttribute("aria-label", "Related sources");
      for (const id of wave.sources) {
        const source = byKey.get(id);
        if (!source) continue;
        const linkItem = element("li");
        linkItem.append(referenceLink(source.title, sourceUrl(id)));
        links.append(linkItem);
      }

      item.append(
        element("p", "eyebrow", wave.period),
        element("h4", "", wave.title),
        element("p", "wave-geography", wave.geography),
        element("p", "wave-summary", wave.summary),
        links,
        bookmark(wave.title, waveUrl(wave)),
      );
      list.append(item);
    }
    group.append(element("h3", "", sourceTracks[track]), list);
    return group;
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
      trackFilter.value = requestedTrack;
      byId("source-filters").hidden = false;
      if (requestedPage !== Number(container.dataset.sourcePage) || requestedTrack !== container.dataset.sourceTrack) {
        updateResults();
      }

      const wavePanel = document.querySelector(".wave-guide");
      const populateWaves = () => {
        if (!wavePanel.open || byId("wave-groups").childElementCount) return;
        byId("wave-groups").append(...Object.keys(sourceTracks).map((track) => waveGroup(track, waves, byKey)));
      };
      wavePanel.addEventListener("toggle", populateWaves);
      populateWaves();
    } catch {
      // The published cards, page links, and guide index remain available.
    }
  }

  search.addEventListener("input", resetResults);
  trackFilter.addEventListener("change", resetResults);
  kindFilter.addEventListener("change", resetResults);
  previousPage.addEventListener("click", (event) => handlePage(event, -1));
  nextPage.addEventListener("click", (event) => handlePage(event, 1));
  loadRegister();
})();
