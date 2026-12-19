# American Immigration History plugin review

The service is read-only. It supports anonymous MCP connections at `https://mcp.americanimmigrationhistory.wiki/mcp`. Select **No authentication**. Use the `status` tool to confirm the live archive revision before starting.

## Laws and their dates

Build a sourced timeline of major U.S. immigration laws from 1790 to 1924. Separate passage, implementation and repeal.

Follow timeline cursors or explain the years sampled. Cite the archive record and original evidence for each law.

## Irish immigration

Find nineteenth-century evidence of Irish immigration and show me where I can read the original sources.

Retrieve published records and primary-source leads, preserving the historical scope and permanent links.

## The 1924 Immigration Act

What did the Johnson–Reed Act change in 1924? Use the archive and link the original evidence.

Cite specific milestones for legislation and implementation and distinguish quotas from arrivals.

## State comparison

Compare New York and California’s 2004 international migration evidence. Explain what can be compared.

Preserve source definitions and units. Do not subtract or combine incompatible measures.

## Migration leads and citations

Find research guides and original sources for Vietnamese refugee arrivals in 1975.

Distinguish research leads from evidence and describe any gaps with links.

## State coverage

What sources cover Idaho’s immigration history, and which years have evidence or gaps?

Report evidence and coverage accurately and do not treat missing records as zero immigration.

## Ellis Island bibliography

Create a Turabian bibliography for a college paper about research on Ellis Island.

Use the verified author, publication information, URL and locator when present and flag missing fields.


Verify three permanent links directly in the site. [A 2004 milestone](https://americanimmigrationhistory.com/year/2004/#milestone-2004-freehold-immigrant-day-laborers-open-a-church-based-hiring-hall) · [A New Jersey State Record](https://americanimmigrationhistory.com/state/2004/#state-NJ-population-estimated-net-international-migration) · [An Ellis Island source listing](https://americanimmigrationhistory.com/sources/)

## Independent demonstration

The walkthrough shows anonymous requests to the live MCP service and the resulting archive records, State Records and original citations. [Watch the walkthrough](https://raw.githubusercontent.com/Robeywan/american-immigration-history/main/mcp/walkthrough.webm) or [read the linked transcript](WALKTHROUGH.md).

Run `node mcp/demo.mjs` from the repository. It opens an anonymous protocol connection, discovers the tools and reports the current revision. It then retrieves each record type, including exact permanent links and the number of original citations. It also exercises timeline pagination, policy history, state data, coverage, comparisons and one invalid request. The client prints public archive evidence only.
