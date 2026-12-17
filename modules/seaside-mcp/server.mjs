// A small streamable HTTP MCP server for the seaside-mcp module. Re-uses the same tool handlers so the
// module's native tools and the HTTP endpoint behave identically.

import http from "node:http";

function respond(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(body);
}

async function handleRequest(req, tools) {
  if (req.method === "initialize") {
    return {
      protocolVersion: "2025-06-18",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "seaside-mcp", version: "0.3.0" },
    };
  }
  if (req.method === "notifications/initialized") return null;
  if (req.method === "tools/list") {
    return {
      tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description })),
    };
  }
  if (req.method === "tools/call") {
    const { name, arguments: args } = req.params || {};
    if (!tools[name]) return { error: { code: -32601, message: `Unknown tool: ${name}` } };
    try {
      return await tools[name].run(args || {}, { session: "http" });
    } catch (err) {
      return { error: { code: -32603, message: err.message } };
    }
  }
  return { error: { code: -32600, message: `Unknown method: ${req.method}` } };
}

export function startSeasideMcpServer({ tools, port = 15701, host = "127.0.0.1" }) {
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      return res.end();
    }
    const path = new URL(req.url, `http://${req.headers.host}`).pathname;
    if (req.method !== "POST" || path !== "/mcp") {
      return respond(res, 404, { error: "Not found. POST /mcp for MCP requests." });
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        return respond(res, 400, { error: "Invalid JSON" });
      }
      try {
        const result = await handleRequest(parsed, tools);
        respond(res, 200, result ?? {});
      } catch (err) {
        respond(res, 500, { error: err.message });
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.listen(port, host, (err) => {
      if (err) return reject(err);
      console.log(`seaside-mcp HTTP server listening on http://${host}:${port}/mcp`);
      resolve({
        server,
        stop: () => new Promise((res) => server.close(res)),
      });
    });
  });
}
