const yearArchive = (() => {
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

  const firstYear = eras[0].start;
  const lastYear = eras.at(-1).end;
  const entriesPerPage = 25;
  const monthNames = "january february march april may june july august september october november december".split(" ");
  const seasonOrder = { winter: 16, spring: 112, summer: 208, autumn: 304, fall: 304 };

  function yearSpan(start, end) {
    return `${start}–${end}`;
  }

  function milestoneSlug(title) {
    return title.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "milestone";
  }

  function milestoneAnchor(year, id) {
    return `milestone-${year}-${id}`;
  }

  function yearUrl(year, id = "") {
    return `/year/${year}/${id ? `#${milestoneAnchor(year, id)}` : ""}`;
  }

  function yearBackdrop(year) {
    return yearPhotographs.find(([end]) => year <= end)[1];
  }

  function yearWindow(year) {
    const decade = Math.floor(year / 10) * 10;
    return { start: Math.max(firstYear, decade), end: Math.min(lastYear, decade + 9) };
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

  function assignMilestoneIds(years) {
    for (const entries of Object.values(years)) {
      const usedIds = new Set(entries.map((entry) => entry.id).filter(Boolean));
      for (const entry of entries) {
        if (entry.id) continue;
        const slug = milestoneSlug(entry.title);
        let id = slug;
        for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${slug}-${suffix}`;
        usedIds.add(id);
        entry.id = id;
      }
    }
  }

  function mergeYears(baseYears, additions, stateLinks) {
    const years = {};
    for (let year = firstYear; year <= lastYear; year += 1) {
      const entries = [...(baseYears[year] ?? []), ...(additions[year] ?? [])].map((entry) => ({ ...entry }));
      if (Object.hasOwn(additions, year)) {
        entries.sort((left, right) => milestoneDateOrder(left) - milestoneDateOrder(right));
      }

      const links = stateLinks[year] ?? {};
      for (const entry of entries) {
        if (!Object.hasOwn(links, entry.title)) continue;
        const linked = links[entry.title];
        entry.id ||= linked.id;
        entry.states = [...new Set([...(entry.states ?? []), ...linked.states])];
      }
      years[year] = entries;
    }
    assignMilestoneIds(years);
    return years;
  }

  return {
    firstYear, lastYear, entriesPerPage, eras, photographs,
    yearSpan, yearWindow, milestoneCount, milestoneAnchor, yearUrl, yearBackdrop, mergeYears,
  };
})();

if (typeof module !== "undefined") module.exports = yearArchive;
