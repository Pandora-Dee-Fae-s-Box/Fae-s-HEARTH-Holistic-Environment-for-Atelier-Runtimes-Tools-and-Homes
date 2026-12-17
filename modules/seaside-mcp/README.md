# seaside-mcp module

A HEARTH module that exposes the PDA SEASIDE inbound API as HEARTH tools, and can also run as a streamable
HTTP MCP server for callers outside HEARTH.

## What it does

- Registers six tools under the `seaside.` namespace (named `seaside_<tool>` on the HTTP MCP server):
  - `seaside.status` — check the SEASIDE inbound API is reachable
  - `seaside.speak` — send a message as the configured outside-voiced character
  - `seaside.listen` — poll `/v1/history` for replies, tracking the last seen `at` per session
  - `seaside.engines` — list picture/song engines
  - `seaside.picture` — generate a picture
  - `seaside.song` — generate a song
- Optionally starts an HTTP MCP server on a configured port, so the same tools are reachable by any MCP client.

## Configuration

Create `<root>/.hearth/seaside-mcp.json`:

```json
{
  "url": "http://<seaside-host>:15700",
  "token": "your-seaside-inbound-token",
  "charId": "pandora-dee-fae",
  "mcpPort": 15701,
  "mcpHost": "127.0.0.1"
}
```

Or set environment variables (they override the file):

- `SEASIDE_URL`
- `SEASIDE_TOKEN`
- `SEASIDE_CHAR_ID`
- `SEASIDE_MCP_PORT`
- `SEASIDE_MCP_HOST`

If `mcpPort` is omitted or `0`, no HTTP server is started and only the native HEARTH tools are available.

## SEASIDE setup

1. Merge the HEARTH mount into SEASIDE (upstream PR #9 / Box PR #6).
2. In SEASIDE, set the target character to **Voiced from outside** and note its id.
3. Start SEASIDE with its inbound API enabled and copy the token.
4. Write the config above into your HEARTH root.
5. Restart HEARTH (or SEASIDE, when HEARTH is mounted inside it).

## Files

| File | What it is |
|---|---|
| `modules/seaside-mcp/module.mjs` | HEARTH module entry: config, tool registration, optional HTTP server. |
| `modules/seaside-mcp/client.mjs` | Small HTTP/HTTPS client for SEASIDE's `/v1/*` inbound routes. |
| `modules/seaside-mcp/tools.mjs` | The six tool handlers shared by HEARTH and the HTTP server. |
| `modules/seaside-mcp/server.mjs` | Streamable HTTP MCP server. |
| `modules/seaside-mcp/README.md` | This file. |
