# American Immigration History

A static website with a Yearly Index, State Record, About the Project, and Source Index. The site indexes 1521–2026 and maps all 50 states plus the District of Columbia. Geographic shapes show present-day boundaries.

## Adding research

Add verified content to `assets/records.json`. Each entry has a `title`, a `summary`, and a `sources` array of objects with `title` and `url` fields.

- `years[year]` holds an array of milestones for the Yearly Index. An optional `when` label records a sourced day, month, season, or date qualifier.
- `states[year][postalAbbreviation]` holds the State Record for a year and area. Use `US` for a national record and `DC` for the District of Columbia. A record can have a `summary` and arrays of entries under `population`, `arrivals`, `policy`, and `sources`.

Omitted entries appear as research pending. Record the source period, historical jurisdiction, definition, and denominator with quantitative entries where applicable. When extending the index, update the final era and photo range in `year-data.js` and the labels used by the other sections in `index.html`.

The Source Index reads `assets/source-register.json`. Each entry identifies the institution, evidence type, dates, places, and a proposed use. Give each source a stable `id` and assign it to `colonial`, `state`, or both. Migration leads refer to those IDs in their `sources` arrays. The search controls and CSV export read from the same file.

### Milestone URLs

The Yearly Index publishes a complete HTML timeline at `/year/<year>/`. Each milestone has a permanent anchor, and `/year/` links to every year. Today’s approved source data also drives the JSON indexes and XML sitemap.

Keep the existing `id` when editing a milestone. For older records without an explicit `id`, copy the ID from the record’s published URL before changing its title. The ID follows `#milestone-<year>-`. For new milestones or years, run `node scripts/build-yearly-index.cjs . --register-permalinks` and include the updated `scripts/milestone-ids.json` in the change. The build checks previously published IDs.

### State Records and sources

Every State Record year is listed at `/state/`. The year page offers the interactive map, the table of archive entries by place and category, and the complete record text and citations. Each place and individual table entry has its own permanent link within that year page. The JSON link on each page provides the same public records, date labels, sources, and related milestones.

Preserve the ID portion of State Record entry links when changing titles. Use the part after `#state-<code>-<category>-` as the entry’s explicit `id`. Register new links with `node scripts/build-yearly-index.cjs . --register-state-permalinks` and include the updated `scripts/state-entry-ids.json`.

The Source Index serves up to ten cards per page. It links to a permanent source page for each source and a permanent anchor for each migration guide. The index offers public JSON and a CSV download. Keep each source’s existing `id`. To rename a migration guide, set its `id` to the existing anchor without the `wave-` prefix. Register new links with `node scripts/build-yearly-index.cjs . --register-source-permalinks` and include the updated `scripts/source-permalinks.json`.

## Build and preview

Run `node scripts/build-yearly-index.cjs . <empty-output-directory>` to generate the public site, then `node scripts/test-yearly-index.cjs . <output-directory>` to check the yearly milestones. Run `node scripts/test-record-access.cjs . <output-directory>` to check State Records, sources, and the complete sitemap. Run `node scripts/preview-yearly-index.cjs <output-directory>` to serve it locally. Add `--no-scripts` to the preview command to read and navigate the archive with JavaScript blocked.

GitHub Actions builds and checks the archive from the repository root before deploying to GitHub Pages. Source credits are in the site’s Source Index and `assets/map-license.txt`.
