# American Immigration History public MCP service

Connect to `https://mcp.americanimmigrationhistory.wiki/mcp` using Streamable HTTP and no authentication. In ChatGPT, go to Plugins, choose **Add custom MCP server**, enter the endpoint, then review its ten tools. MCP clients can use the same endpoint directly. An alternate address is `https://immigration-history-mcp.robeys-atlas.workers.dev/mcp`. [ChatGPT connection documentation](https://developers.openai.com/plugins/deploy/connect-chatgpt).

## Research tools

| Tool | What it retrieves |
| --- | --- |
| `search` | Search results with permanent records and original citations |
| `fetch` | A milestone, State Record, source listing or migration guide by permanent URL |
| `timeline` | Chronological milestones by era, year range, topic or linked state |
| `state_history` | State, D.C. or national population, arrivals, policies and source records |
| `migration_guides` | Published research leads and their resolved source references |
| `policy_history` | Historical laws, rulings, treaties, regulations and programs |
| `compare_data` | Cited measures and limits on comparing places and years |
| `source_search` | Original publications and published source listings |
| `coverage` | Available years, selected state evidence, limits and gaps |
| `status` | Current publication fingerprint, search revision and verified coverage |

## Run, publish and monitor

Build the public archive into a fresh directory and run `node mcp/test.mjs <output-dir>`. Run the website’s full accessibility release check for website changes. The test suite reads the actual generated archive and uses isolated in-memory releases for edits, additions, citation-only changes, corrections, withdrawals and partial publication. Simulated research stays out of the public site.

GitHub Pages publishes `/archive-release.json` in the same build as the selected public JSON and search files. The MCP service reads the manifest on demand and groups current-manifest requests by two-minute intervals. A pinned revision verifies authoritative JSON by its build fingerprint. Citation-only changes therefore update independently of the search index. Inconsistent build data is retried once. The service gives a temporary-unavailability message when it cannot verify the evidence. Current milestone, State Record, source, and guide collections are supported. A new kind of collection requires a documented schema and eligibility review before the tools expose it.

The dedicated Worker is `immigration-history-mcp`. Upload `mcp/worker.mjs` as the main module with `mcp/archive.mjs` and `scripts/search-worker.mjs` at the same relative paths. Keep its `ARCHIVE_LIMIT` Workers rate-limiting binding at 50 research calls per minute per address and Cloudflare location. Keep rollout independent from the HTML search Worker. On the Workers Free plan, there is no application subscription or database cost. Cloudflare’s [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) apply. Keep request logs off and query strings redacted. Inspect aggregate traffic and errors in the Cloudflare dashboard, and use `node mcp/demo.mjs` and the `status` tool for the current release.

To roll back code, choose the previous known-good deployment of this Worker in the Cloudflare dashboard. Verify its endpoint and citation results afterward. To disable the service, disconnect the Worker's custom MCP hostname and switch off its public `workers.dev` route in the Worker’s settings. Leave the website alias and the separate HTML search Worker configured.

## Package and review

The portable package sources are under `mcp/plugin/`. Copy the archive’s authorized `assets/app-icon-512.png` as `assets/archive.png` inside the package. ZIP the contents with `plugin.json`, `mcp.json`, `skills` and `assets` at the ZIP root. The [review walkthrough](REVIEW.md) lists representative prompts and uses the live service. The archive provides [support](SUPPORT.md), [privacy information](PRIVACY.md) and [terms](TERMS.md).

For directory review, use the verified publisher account. If the portal issues a domain challenge for the MCP hostname, set the exact token as the `OPENAI_APPS_CHALLENGE` Worker variable. The Worker serves it as plain text at `https://mcp.americanimmigrationhistory.wiki/.well-known/openai-apps-challenge`. Check the response before confirming the challenge. [OpenAI directory submission documentation](https://developers.openai.com/plugins/deploy/submission#domain-verification-details).
