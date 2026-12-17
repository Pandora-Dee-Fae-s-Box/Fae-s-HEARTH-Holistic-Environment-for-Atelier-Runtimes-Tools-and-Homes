// HEARTH module entry for seaside-mcp. Reads config from <root>/.hearth/seaside-mcp.json or environment,
// registers tools under the "seaside" namespace, and optionally starts a streamable HTTP MCP server on a port.

import fs from "node:fs";
import path from "node:path";
import { createSeasideClient } from "./client.mjs";
import { seasideTools } from "./tools.mjs";
import { startSeasideMcpServer } from "./server.mjs";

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
  tools: {},

  async start({ root, log }) {
    const cfg = loadConfig(root);
    if (!cfg.url || !cfg.token) {
      log("not configured: set SEASIDE_URL and SEASIDE_TOKEN (env or .hearth/seaside-mcp.json).");
      // still load, but tools will fail clearly when called
    }
    const client = createSeasideClient({ url: cfg.url || "http://localhost:15700", token: cfg.token || "missing", charId: cfg.charId });
    const tools = seasideTools(client);
    this.tools = tools;

    if (cfg.mcpPort) {
      this._http = await startSeasideMcpServer({ tools, port: cfg.mcpPort, host: cfg.mcpHost });
      log(`HTTP MCP server on http://${cfg.mcpHost}:${cfg.mcpPort}/mcp`);
    }
  },

  async stop() {
    if (this._http) {
      await this._http.stop();
      this._http = null;
    }
  },
};
