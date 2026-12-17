# American Immigration History

A static website with a Yearly Index, State Record, About the Project, and Source Index. The site indexes 1521–2026 and maps all 50 states plus the District of Columbia. Geographic shapes show present-day boundaries.

## Adding research

Add verified content to `assets/records.json`. Each entry has a `title`, a `summary`, and a `sources` array of objects with `title` and `url` fields.

- `years[year]` holds an array of milestones for the Yearly Index. An optional `when` label records a sourced day, month, season, or date qualifier.
- `states[year][postalAbbreviation]` holds the State Record for a year and area. Use `US` for a national record and `DC` for the District of Columbia. A record can have a `summary` and arrays of entries under `population`, `arrivals`, `policy`, and `sources`.

Omitted entries appear as research pending. Record the source period, historical jurisdiction, definition, and denominator with quantitative entries where applicable. Update `lastYear`, the final era's end, and the visible date range in `index.html` when extending the index.

The Source Index reads `assets/source-register.json`. Each entry identifies the institution, evidence type, dates, places, and a proposed use. Give each source a stable `id` and assign it to `colonial`, `state`, or both. Migration leads refer to those IDs in their `sources` arrays. The search controls and CSV export read from the same file.

Serve this directory over HTTP to preview. There is no build step. Source credits are in the site’s Source Index and `assets/map-license.txt`.
