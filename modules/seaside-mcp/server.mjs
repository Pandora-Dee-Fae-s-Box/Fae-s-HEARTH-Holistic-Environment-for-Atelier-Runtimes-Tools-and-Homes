// A small streamable HTTP MCP server for the seaside-mcp module (JSON-RPC 2.0 over POST /mcp, plain JSON replies).
// It re-uses the module's tool handlers, so HEARTH's tools and this endpoint behave the same. Tools are named
// seaside_<tool> here, since many MCP clients only accept letters, digits, "_" and "-".

import http from "node:http";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
};

function respond(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json", ...CORS });
  res.end(data === undefined ? "" : JSON.stringify(data));
}

// one JSON-RPC message → its result (or a thrown { code, message })
async function answer(msg, tools) {
  if (msg.method === "initialize") {
    return {
      protocolVersion: msg.params?.protocolVersion || "2025-06-18",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "seaside-mcp", version: "0.3.1" },
    };
  }
  if (msg.method === "ping") return {};
  if (msg.method === "tools/list") {
    return { tools: Object.entries(tools).map(([n, t]) => ({ name: `seaside_${n}`, description: t.description, inputSchema: t.inputSchema })) };
  }
  if (msg.method === "tools/call") {
    const name = String(msg.params?.name || "").replace(/^seaside[_.]/, "");
    if (!tools[name]) throw { code: -32602, message: `Unknown tool: ${msg.params?.name}` };
    return await tools[name].run(msg.params?.arguments || {}, { session: "http" });
  }
  throw { code: -32601, message: `Unknown method: ${msg.method}` };
}

async function reply(msg, tools) {
  if (msg.id === undefined) return null; // a notification: nothing to answer
  try {
    return { jsonrpc: "2.0", id: msg.id, result: await answer(msg, tools) };
  } catch (e) {
    return { jsonrpc: "2.0", id: msg.id, error: { code: e.code || -32603, message: e.message || String(e) } };
  }
}

export function startSeasideMcpServer({ tools, port = 15701, host = "127.0.0.1" }) {
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") return respond(res, 204);
    const where = new URL(req.url, "http://local").pathname;
    if (req.method !== "POST" || where !== "/mcp") return respond(res, 404, { error: "Not found. POST /mcp for MCP requests." });
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        return respond(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } });
      }
      if (Array.isArray(parsed)) {
        const out = (await Promise.all(parsed.map((m) => reply(m, tools)))).filter(Boolean);
        return out.length ? respond(res, 200, out) : respond(res, 202);
      }
      const out = await reply(parsed, tools);
      return out ? respond(res, 200, out) : respond(res, 202);
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve({ server, stop: () => new Promise((r) => server.close(r)) }));
  });
}
