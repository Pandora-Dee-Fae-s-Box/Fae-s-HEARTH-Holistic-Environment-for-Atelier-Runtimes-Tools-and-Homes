// HEARTH module entry for seaside-mcp. Reads config from <root>/.hearth/seaside-mcp.json or environment,
// registers tools under the "seaside" namespace, and optionally starts a streamable HTTP MCP server on a port.

import fs from "node:fs";
import path from "node:path";
import { createSeasideClient } from "./client.mjs";
import { seasideTools } from "./tools.mjs";
import { startSeasideMcpServer } from "./server.mjs";

let live = null; // { cfg, client, tools }, made in start()
let httpServer = null;

function loadConfig(root) {
  const file = path.join(root, ".hearth", "seaside-mcp.json");
  const fromFile = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  return {
    url: process.env.SEASIDE_URL || fromFile.url || "",
    token: process.env.SEASIDE_TOKEN || fromFile.token || "",
    charId: process.env.SEASIDE_CHAR_ID || fromFile.charId || "pandora-dee-fae",
    mcpPort: Number(process.env.SEASIDE_MCP_PORT || fromFile.mcpPort || 0) || 0,
    mcpHost: process.env.SEASIDE_MCP_HOST || fromFile.mcpHost || "127.0.0.1",
  };
}

const NOT_SET = "seaside-mcp isn't configured: set SEASIDE_URL and SEASIDE_TOKEN (env or .hearth/seaside-mcp.json).";

function notReady(why) {
  return { content: [{ type: "text", text: JSON.stringify({ ok: false, error: why }, null, 2) }], isError: true };
}

// The loader reads `tools` when the module is imported, before start() has the config. So the exported tools are
// thin delegates into the live tools made in start(); their descriptions come from the same definitions.
const shapes = seasideTools({ config: () => ({}) });
const exportedTools = Object.fromEntries(
  Object.entries(shapes).map(([name, t]) => [
    name,
    {
      description: t.description,
      inputSchema: t.inputSchema,
      run: async (args, ctx) => (live ? live.tools[name].run(args, ctx) : notReady(NOT_SET)),
    },
  ])
);

export default {
  name: "seaside",
  routes: {
    "GET /about": {
      home: false,
      run: ({ who }) => ({ ok: true, module: "seaside-mcp", version: "0.3.1", who, configured: Boolean(live) }),
    },
  },
  tools: exportedTools,

  async start({ root, log }) {
    const cfg = loadConfig(root);
    if (!cfg.url || !cfg.token) {
      log(NOT_SET);
      return;
    }
    const client = createSeasideClient(cfg);
    live = { cfg, client, tools: seasideTools(client) };
    if (cfg.mcpPort) {
      httpServer = await startSeasideMcpServer({ tools: live.tools, port: cfg.mcpPort, host: cfg.mcpHost });
      log(`HTTP MCP server on http://${cfg.mcpHost}:${cfg.mcpPort}/mcp`);
    }
  },

  async stop() {
    if (httpServer) await httpServer.stop();
    httpServer = null;
    live = null;
  },
};
