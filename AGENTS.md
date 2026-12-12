# ALM development guidance

## Local architecture graph (optional)
- Graphify is a development aid only; see [docs/GRAPHIFY.md](docs/GRAPHIFY.md).
- Where the pinned CLI is available, refresh with `node scripts/graphify-local.cjs build` at the start of a code review and after source edits or branch changes. Use `query`, `affected`, `path`, `explain` or `cycles` through the same wrapper for scoped exploration.
- Each agent (consistency, security, performance, cleanup and independent reviewer) must confirm results in the actual source and relevant tests. Distinguish extracted, inferred and missing edges. Never remove a symbol solely because the graph has no incoming edge; check IPC, DOM events, dynamic imports, SQL, scheduled jobs and tests.
- Graphify is optional: if no current graph or CLI is available, inspect source directly. Do not install cloud/MCP services, hooks, global agent configuration, or send ALM code or user data to any semantic backend as part of this integration.
- Keep generated graph files in the ignored `.release-work/graphify/` directory, out of releases, manifests and commits. Do not commit generated reports or logs.
- Do not change runtime dependencies or release versions just to update the graph. Use ALM's existing verification and source manifest controls before merging any code changes.

- Use `scripts/graphify-questions.json` for bounded, reproducible investigation queries. The PR workflow compares graph evidence against the exact VM-validated application baseline; inspect `ALM_GRAPH_IMPACT` and `ALM_GRAPH_QUERY` in its logs. Connected files and candidate tests are review leads only. Revalidate each change with actual sources, fixtures and measured performance; never infer complete coverage from the graph.
