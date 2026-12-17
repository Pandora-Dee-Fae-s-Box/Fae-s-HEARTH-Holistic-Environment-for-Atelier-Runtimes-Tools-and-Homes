# modules/INDEX.md: this fork's modules

Upstream ships this table empty. A fork lists its own module files here, never in the top `INDEX.md`, so neither
side's index edits collide (`docs/forks.md`). `tests/index.test.mjs` checks that every file under `modules/` is listed.

| File | What it is |
|---|---|
| `modules/seaside-mcp/module.mjs` | HEARTH module entry: config, tool registration, optional HTTP server. |
| `modules/seaside-mcp/client.mjs` | Small HTTP/HTTPS client for SEASIDE's `/v1/*` inbound routes. |
| `modules/seaside-mcp/tools.mjs` | The six tool handlers shared by HEARTH and the HTTP server. |
| `modules/seaside-mcp/server.mjs` | Streamable HTTP MCP server. |
| `modules/seaside-mcp/README.md` | How to configure and use the module. |
