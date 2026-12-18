const recordArchive = (() => {
  const stateSections = [
    ["population", "Population and origins"],
    ["arrivals", "Arrivals and communities"],
    ["policy", "Policy and citizenship"],
    ["sources", "Sources for this record"],
  ];
  const sourceTracks = { colonial: "Colonial chronology", state: "State and national records" };
  const sourcesPerPage = 10;

  function slug(title) {
    return title.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "record";
  }

  function placeAnchor(code) {
    return `state-${code || "US"}`;
  }

  function stateUrl(year, code = "", table = false) {
    const view = table ? "?view=table" : "";
    const fragment = code ? `#${placeAnchor(code)}` : table ? "#state-table" : "";
    return `/state/${year}/${view}${fragment}`;
  }

  function stateEntryId(entry) {
    return entry.id || slug(entry.title);
  }

  function stateEntryAnchor(code, section, entry) {
    return `${placeAnchor(code)}-${section}-${stateEntryId(entry)}`;
  }

  function stateEntryUrl(year, code, section, entry) {
    return `${stateUrl(year)}#${stateEntryAnchor(code, section, entry)}`;
  }

  function legacyStateEntryAnchor(code, section, position) {
    return `legacy-${placeAnchor(code)}-${section}-${position}`;
  }

  function sourceIndexUrl(track = "all", page = 1) {
    const base = track === "all" ? "/sources/" : `/sources/${track}/`;
    return page > 1 ? `${base}page/${page}/` : base;
  }

  function sourceUrl(id) {
    return `/sources/record/${id}/`;
  }

  function waveAnchor(wave) {
    return `wave-${wave.id || `${wave.track}-${slug(wave.title)}`}`;
  }

  function waveUrl(wave) {
    return `/sources/guides/#${waveAnchor(wave)}`;
  }

  return {
    stateSections, sourceTracks, sourcesPerPage, stateUrl, placeAnchor,
    stateEntryId, stateEntryAnchor, stateEntryUrl, legacyStateEntryAnchor,
    sourceIndexUrl, sourceUrl, waveAnchor, waveUrl,
  };
})();

if (typeof module !== "undefined") module.exports = recordArchive;
