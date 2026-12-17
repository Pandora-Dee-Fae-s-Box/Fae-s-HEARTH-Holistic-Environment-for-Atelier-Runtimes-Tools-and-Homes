// SEASIDE inbound API client for the seaside-mcp module. Small wrapper around node:http/https for the
// /v1/status, /v1/speak, /v1/history, /v1/engines, /v1/picture and /v1/song routes.

import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

export function createSeasideClient({ url, token, charId }) {
  if (!url) throw new Error("seaside-mcp needs a SEASIDE_URL");
  if (!token) throw new Error("seaside-mcp needs a SEASIDE_TOKEN");
  if (!charId) throw new Error("seaside-mcp needs a SEASIDE_CHAR_ID");

  function request(route, { method = "GET", body, params = {}, extraHeaders = {} } = {}) {
    const u = new URL(route, url);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
    }
    return new Promise((resolve, reject) => {
      const lib = u.protocol === "https:" ? https : http;
      const req = lib.request(
        u,
        {
          method,
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...extraHeaders,
          },
        },
        (res) => {
          let data = "";
          res.on("data", (c) => (data += c));
          res.on("end", () => {
            try {
              resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
            } catch {
              resolve({ status: res.statusCode, body: data });
            }
          });
        }
      );
      req.on("error", reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  return {
    config: () => ({ url, charId }),
    status: () => request("/v1/status"),
    speak: (text, room) => request("/v1/speak", { method: "POST", body: { as: charId, text, room } }),
    listen: (after) => request("/v1/history", { params: { after: after ?? "" } }),
    engines: (kind) => request("/v1/engines", { params: { kind: kind ?? "" } }),
    picture: ({ prompt, width, height, engine }) =>
      request("/v1/picture", { method: "POST", body: { as: charId, prompt, width, height, engine } }),
    song: ({ title, style, lyrics, engine }) =>
      request("/v1/song", { method: "POST", body: { as: charId, title, style, lyrics, engine } }),
  };
}
