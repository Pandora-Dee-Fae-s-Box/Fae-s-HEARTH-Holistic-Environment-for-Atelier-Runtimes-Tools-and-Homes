// Tests for the seaside-mcp module: it loads, registers tools, talks to a fake SEASIDE server,
// and can start its own HTTP MCP server.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createHearth } from "../../src/hearth.mjs";
import { tempDir, ask } from "../helpers.mjs";

function fakeSeaside(port, expectedToken) {
  const log = [];
  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization || "";
    if (auth !== `Bearer ${expectedToken}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "bad token" }));
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = body ? JSON.parse(body) : {};
      log.push({ method: req.method, url: req.url, body: parsed });
      const u = new URL(req.url, "http://x");
      if (u.pathname === "/v1/status") return send({ ok: true, version: "test" });
      if (u.pathname === "/v1/speak") return send({ ok: true, as: parsed.as, text: parsed.text });
      if (u.pathname === "/v1/history") return send({ messages: [{ at: "2", text: "hi" }] });
      if (u.pathname === "/v1/engines") return send({ engines: ["e1"] });
      if (u.pathname === "/v1/picture") return send({ ok: true, prompt: parsed.prompt });
      if (u.pathname === "/v1/song") return send({ ok: true, title: parsed.title });
      send({ error: "not found" }, 404);

      function send(json, status = 200) {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(json));
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.listen(port, "127.0.0.1", (err) => (err ? reject(err) : resolve({ server, log, stop: () => new Promise((r) => server.close(r)) })));
  });
}

test("seaside-mcp module loads and registers tools", async () => {
  const root = tempDir();
  const seaside = await fakeSeaside(15702, "test-token");
  fs.writeFileSync(path.join(root, ".hearth", "seaside-mcp.json"), JSON.stringify({
    url: "http://127.0.0.1:15702",
    token: "test-token",
    charId: "test-char",
  }));

  const hearth = createHearth({ root });
  await hearth.ready;

  const info = hearth.modules();
  const mod = info.modules.find((m) => m.name === "seaside");
  assert.ok(mod, "seaside module loaded");
  assert.deepEqual(mod.tools.sort(), ["seaside.engines", "seaside.listen", "seaside.picture", "seaside.speak", "seaside.song", "seaside.status"]);

  await hearth.close();
  await seaside.stop();
});

test("seaside.speak reaches the fake SEASIDE server", async () => {
  const root = tempDir();
  const seaside = await fakeSeaside(15703, "token2");
  fs.writeFileSync(path.join(root, ".hearth", "seaside-mcp.json"), JSON.stringify({
    url: "http://127.0.0.1:15703",
    token: "token2",
    charId: "char2",
  }));

  const hearth = createHearth({ root });
  await hearth.ready;

  const tool = hearth.tools.get("seaside.speak");
  assert.ok(tool, "speak tool registered");
  const result = await tool.run({ text: "hello from test" });
  assert.equal(result.isError, false);
  const body = JSON.parse(result.content[0].text);
  assert.equal(body.ok, true);
  assert.equal(body.sent, "hello from test");

  await hearth.close();
  await seaside.stop();
});

test("seaside-mcp HTTP server answers tools/list", async () => {
  const root = tempDir();
  const seaside = await fakeSeaside(15704, "token3");
  fs.writeFileSync(path.join(root, ".hearth", "seaside-mcp.json"), JSON.stringify({
    url: "http://127.0.0.1:15704",
    token: "token3",
    charId: "char3",
    mcpPort: 15705,
  }));

  const hearth = createHearth({ root });
  await hearth.ready;

  const res = await ask(15705, {
    method: "POST",
    path: "/mcp",
    body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.result.tools.some((t) => t.name === "seaside.speak"));

  await hearth.close();
  await seaside.stop();
});
