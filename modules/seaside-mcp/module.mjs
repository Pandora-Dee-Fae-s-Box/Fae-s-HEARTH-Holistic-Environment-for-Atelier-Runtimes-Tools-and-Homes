// HEARTH module entry for seaside-mcp. Reads config from <root>/.hearth/seaside-mcp.json or environment,
// registers tools under the "seaside" namespace, and optionally starts a streamable HTTP MCP server on a port.

import fs from "node:fs";
import path from "node:path";
import { createSeasideClient } from "./client.mjs";
import { seasideTools } from "./tools.mjs";
import { startSeasideMcpServer } from "./server.mjs";

let live = null;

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

function notReady() {
  return { content: [{ type: "text", text: JSON.stringify({ ok: false, error: "seaside-mcp not started yet" }, null, 2) }], isError: true };
}

// The loader checks tools at module load time, so we export delegates that call into the live tools object
// created during start(). This keeps the heavy client setup in start() while satisfying the loader contract.
const exportedTools = {
  status: { description: "Check the SEASIDE inbound API is reachable.", run: async (args, ctx) => (live ? live.tools.status.run(args, ctx) : notReady()) },
  speak: { description: "Send a message to SEASIDE as the configured outside-voiced character.", run: async (args, ctx) => (live ? live.tools.speak.run(args, ctx) : notReady()) },
  listen: { description: "Poll SEASIDE /v1/history for replies.", run: async (args, ctx) => (live ? live.tools.listen.run(args, ctx) : notReady()) },
  engines: { description: "List available picture or song engines on SEASIDE.", run: async (args, ctx) => (live ? live.tools.engines.run(args, ctx) : notReady()) },
  picture: { description: "Ask SEASIDE to generate a picture.", run: async (args, ctx) => (live ? live.tools.picture.run(args, ctx) : notReady()) },
  song: { description: "Ask SEASIDE to generate a song.", run: async (args, ctx) => (live ? live.tools.song.run(args, ctx) : notReady()) },
};

export default {
  name: "seaside",
  routes: {
    "GET /about": {
      home: false,
      run: ({ who }) => ({
        ok: true,
        module: "seaside-mcp",
        version: "0.3.0",
        who,
        note: "Tools are exposed through HEARTH's tool system; see GET /hearth/modules.",
      }),
    },
  },
  tools: exportedTools,

  async start({ root, log }) {
    const cfg = loadConfig(root);
    if (!cfg.url || !cfg.token) {
      log("not configured: set SEASIDE_URL and SEASIDE_TOKEN (env or .hearth/seaside-mcp.json).");
    }
    const client = createSeasideClient({ url: cfg.url || "http://localhost:15700", token: cfg.token || "missing", charId: cfg.charId });
    live = { cfg, client, tools: seasideTools(client) };

    if (cfg.mcpPort) {
      this._http = await startSeasideMcpServer({ tools: live.tools, port: cfg.mcpPort, host: cfg.mcpHost });
      log(`HTTP MCP server on http://${cfg.mcpHost}:${cfg.mcpPort}/mcp`);
    }
  },

  async stop() {
    if (this._http) {
      await this._http.stop();
      this._http = null;
    }
    live = null;
  },
};
