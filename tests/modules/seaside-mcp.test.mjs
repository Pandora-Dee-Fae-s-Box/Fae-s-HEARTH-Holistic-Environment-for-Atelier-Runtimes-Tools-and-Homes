// Tests for the seaside-mcp module: it loads, registers tools, talks to a fake SEASIDE inbound API (GET only, query
// parameters, Bearer token, like the real one), and can start its own HTTP MCP server.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createHearth } from "../../src/hearth.mjs";
import { tempDir, ask } from "../helpers.mjs";

// SEASIDE's inbound API as it is: GET only, the token as a Bearer header or ?token=, parameters in the query
function fakeSeaside(token) {
  const log = [];
  const server = http.createServer((req, res) => {
    const send = (json, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(json));
    };
    if (req.method !== "GET") return send({ ok: false, error: { code: "method" } }, 405);
    if (req.headers.authorization !== `Bearer ${token}`) return send({ ok: false, error: { code: "token" } }, 401);
    const u = new URL(req.url, "http://x");
    const p = Object.fromEntries(u.searchParams);
    log.push({ route: u.pathname, p });
    if (u.pathname === "/v1/status") return send({ ok: true, version: "test" });
    if (u.pathname === "/v1/speak") return send({ ok: true, sent: true, character: p.as, at: 1000 });
    if (u.pathname === "/v1/history") {
      const all = [{ id: "a", at: 900, text: "old" }, { id: "b", at: 2000, text: "hi" }];
      return send({ ok: true, now: 3000, messages: all.filter((m) => !p.after || m.at > Number(p.after)) });
    }
    if (u.pathname === "/v1/engines") return send({ ok: true, pictures: [{ name: "dt", kind: "drawthings" }], songs: [] });
    if (u.pathname === "/v1/picture") return send({ ok: true, path: "Pictures/made/x.png", engine: "dt" });
    if (u.pathname === "/v1/song") return send({ ok: true, started: true }, 202);
    send({ ok: false }, 404);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, log, stop: () => new Promise((r) => server.close(r)) }));
  });
}

async function hearthWith(seaside, extra = {}) {
  const root = tempDir();
  fs.mkdirSync(path.join(root, ".hearth"), { recursive: true });
  const cfg = { url: `http://127.0.0.1:${seaside.port}`, token: "test-token", charId: "test-char", ...extra };
  fs.writeFileSync(path.join(root, ".hearth", "seaside-mcp.json"), JSON.stringify(cfg));
  const hearth = createHearth({ root });
  await hearth.ready;
  return hearth;
}
const parse = (result) => JSON.parse(result.content[0].text);

test("seaside-mcp module loads and registers tools", async () => {
  const seaside = await fakeSeaside("test-token");
  const hearth = await hearthWith(seaside);
  const mod = hearth.modules().modules.find((m) => m.name === "seaside");
  assert.ok(mod, "seaside module loaded");
  const want = ["seaside.engines", "seaside.listen", "seaside.picture", "seaside.song", "seaside.speak", "seaside.status"];
  assert.deepEqual(mod.tools.sort(), want);
  await hearth.close();
  await seaside.stop();
});

test("speak, listen, picture and song reach SEASIDE as GET requests with its own parameter names", async () => {
  const seaside = await fakeSeaside("test-token");
  const hearth = await hearthWith(seaside);
  const run = (name, args) => hearth.tools.get(`seaside.${name}`).run(args, { session: "t" });

  const said = await run("speak", { text: "hello from test" });
  assert.equal(said.isError, false);
  assert.deepEqual(seaside.log.at(-1), { route: "/v1/speak", p: { as: "test-char", message: "hello from test" } });

  const heard = parse(await run("listen", {}));
  assert.deepEqual(heard.messages.map((m) => m.id), ["a", "b"]);
  const again = parse(await run("listen", {}));
  assert.equal(again.since, 2000, "the next listen carries on after the last message");
  assert.deepEqual(again.messages, []);

  const pic = await run("picture", { prompt: "a lantern", size: "wide" });
  assert.equal(pic.isError, false);
  assert.deepEqual(seaside.log.at(-1).p, { as: "test-char", prompt: "a lantern", size: "wide" });

  const song = parse(await run("song", { title: "Tide", style: "lofi" }));
  assert.equal(song.ok, true, "202 (started) counts as ok");

  const missing = await run("song", { title: "Tide" });
  assert.equal(missing.isError, true, "a song needs a style");
  await hearth.close();
  await seaside.stop();
});

test("unconfigured, the tools say so instead of failing to load", async () => {
  const root = tempDir();
  const hearth = createHearth({ root });
  await hearth.ready;
  const res = await hearth.tools.get("seaside.status").run({});
  assert.equal(res.isError, true);
  assert.match(parse(res).error, /SEASIDE_TOKEN/);
  await hearth.close();
});

test("seaside-mcp HTTP server speaks JSON-RPC: initialize, tools/list, tools/call", async () => {
  const seaside = await fakeSeaside("test-token");
  const probe = http.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => probe.once("listening", r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const hearth = await hearthWith(seaside, { mcpPort: port });
  const rpc = (id, method, params) => ask(port, { method: "POST", path: "/mcp", body: { jsonrpc: "2.0", id, method, params } });

  const init = await rpc(1, "initialize", { protocolVersion: "2025-06-18" });
  assert.equal(init.body.result.serverInfo.name, "seaside-mcp");
  const list = await rpc(2, "tools/list");
  assert.equal(list.body.id, 2);
  const speak = list.body.result.tools.find((t) => t.name === "seaside_speak");
  assert.ok(speak && speak.inputSchema.required.includes("text"));
  const call = await rpc(3, "tools/call", { name: "seaside_status", arguments: {} });
  assert.equal(call.body.result.isError, false);
  const note = await ask(port, { method: "POST", path: "/mcp", body: { jsonrpc: "2.0", method: "notifications/initialized" } });
  assert.equal(note.status, 202);
  await hearth.close();
  await seaside.stop();
});
