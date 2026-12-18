# American Immigration History

A static Sites project with a Yearly Index, State Record, About the Project, and Source Index. The site indexes 1521–2026 and maps all 50 states plus the District of Columbia. Geographic shapes show present-day boundaries.

## Adding research

Add verified content to `dist/assets/records.json`. Each entry has a `title`, a `summary`, and a `sources` array of objects with `title` and `url` fields.

- `years[year]` holds an array of milestones for the Yearly Index. An optional `when` label records a sourced day, month, season, or date qualifier.
- `states[year][postalAbbreviation]` holds the State Record for a year and area. Use `US` for a national record and `DC` for the District of Columbia. A record can have a `summary` and arrays of entries under `population`, `arrivals`, `policy`, and `sources`.

Omitted entries appear as research pending. Record the source period, historical jurisdiction, definition, and denominator with quantitative entries where applicable. When extending the index, update the final era and photo range in `dist/year-data.js` and the labels used by the other sections in `dist/index.html`.

The Source Index reads `dist/assets/source-register.json`. Each entry identifies the institution, evidence type, dates, places, and a proposed use. Give each source a stable `id` and assign it to `colonial`, `state`, or both. Migration leads refer to those IDs in their `sources` arrays. The search controls and CSV export read from the same file.

### Milestone URLs

The Yearly Index publishes a complete HTML timeline at `/year/<year>/`. Each milestone has a permanent anchor, and `/year/` links to every year. Today’s approved source data also drives the JSON indexes and XML sitemap.

Keep the existing `id` when editing a milestone. For older records without an explicit `id`, copy the ID from the record’s published URL before changing its title. The ID follows `#milestone-<year>-`. For new milestones or years, run `node scripts/build-yearly-index.cjs dist --register-permalinks` and include the updated `scripts/milestone-ids.json` in the change. The build checks previously published IDs.

### State Records and sources

Every State Record year is listed at `/state/`. The year page offers the interactive map, the table of archive entries by place and category, and the complete record text and citations. Each place and individual table entry has its own permanent link within that year page. The JSON link on each page provides the same public records, date labels, sources, and related milestones.

Preserve the ID portion of State Record entry links when changing titles. Use the part after `#state-<code>-<category>-` as the entry’s explicit `id`. Register new links with `node scripts/build-yearly-index.cjs dist --register-state-permalinks` and include the updated `scripts/state-entry-ids.json`.

The Source Index serves up to ten cards per page. It links to a permanent source page for each source and a permanent anchor for each migration guide. The index offers public JSON and a CSV download. Keep each source’s existing `id`. To rename a migration guide, set its `id` to the existing anchor without the `wave-` prefix. Register new links with `node scripts/build-yearly-index.cjs dist --register-source-permalinks` and include the updated `scripts/source-permalinks.json`.

## Build and preview

Run `node scripts/build-yearly-index.cjs dist <empty-output-directory>` to generate the public site. Run `node scripts/test-yearly-index.cjs dist <output-directory>` to check yearly milestones and `node scripts/test-record-access.cjs dist <output-directory>` to check State Records, sources, and the complete sitemap. Run `node scripts/preview-yearly-index.cjs <output-directory>` to serve it locally. Add `--no-scripts` to read and navigate the preview with JavaScript blocked.

GitHub Actions builds and checks the archive from the repository root before deploying to GitHub Pages. Source credits are in the site’s Source Index and `dist/assets/map-license.txt`.

### Search without JavaScript

The site-wide search form submits to the `immigration-search` Cloudflare Worker when JavaScript is disabled. The Worker renders HTML results, type filters, and pagination. Result links use the archive’s existing permanent URLs. The installed app can also search its cached archive data.

Every Pages build publishes the index under `assets/archive-search/v1/` from the same approved records used for the public pages. The Worker reads one index revision per request. Content releases refresh search automatically. To change the HTML endpoint itself, deploy `scripts/search-worker.mjs` as the Worker’s ES module. Its public route is `https://immigration-search.robeys-atlas.workers.dev/search/`. The Worker has no storage bindings. Its logging configuration redacts request query strings.

The deployment uses the `fetch_redirect_error` compatibility flag so index requests reject redirects. Keep the flag when deploying with a compatibility date before December 22, 2026. [Cloudflare Workers Fetch documentation](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections)

Run `node scripts/test-search.cjs <output-directory>` to verify search coverage, permanent links, type filters, pagination, and errors. GitHub Actions also runs the Chromium and axe checks in `scripts/test-search-browser.cjs` for the full search journey and shared header at 320 and 1280 CSS pixels, including keyboard and touch input, text resizing, text spacing, and forced colors. Review the [WCAG 2.2 guidelines](https://www.w3.org/TR/WCAG22/) when changing these paths. These checks support accessibility review. Screen-reader behavior and usability across browser and assistive-technology combinations require separate human testing.
