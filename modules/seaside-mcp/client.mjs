// SEASIDE inbound API client for the seaside-mcp module: GET requests with query parameters to /v1/status,
// /v1/speak, /v1/history, /v1/engines, /v1/picture and /v1/song (SEASIDE's inbound API takes GET only).

import http from "node:http";
import https from "node:https";

export function createSeasideClient({ url, token, charId }) {
  if (!url) throw new Error("seaside-mcp needs a SEASIDE_URL");
  if (!token) throw new Error("seaside-mcp needs a SEASIDE_TOKEN");
  if (!charId) throw new Error("seaside-mcp needs a SEASIDE_CHAR_ID");

  // the token travels as a Bearer header, never in the address
  function get(route, params = {}) {
    const u = new URL(route, url);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
    }
    return new Promise((resolve, reject) => {
      const lib = u.protocol === "https:" ? https : http;
      const headers = { Accept: "application/json", Authorization: `Bearer ${token}` };
      const req = lib.request(u, { method: "GET", headers, timeout: 120000 }, (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      });
      req.on("timeout", () => req.destroy(new Error("SEASIDE didn't answer in time")));
      req.on("error", reject);
      req.end();
    });
  }

  return {
    config: () => ({ url, charId }),
    status: () => get("/v1/status"),
    // posted in SEASIDE's open room as the outside-voiced character; answers come later through history
    speak: (message) => get("/v1/speak", { as: charId, message }),
    // after: milliseconds, as a message's `at` gives it; session: a chat id (default: SEASIDE's open chat)
    history: ({ after, session, limit } = {}) => get("/v1/history", { after, session, limit }),
    engines: () => get("/v1/engines"),
    // size: square, portrait, landscape or wide; data: true sends the picture back as base64
    picture: ({ prompt, size, album, negative, data }) =>
      get("/v1/picture", { as: charId, prompt, size, album, negative, data: data ? 1 : undefined }),
    song: ({ title, style, lyrics, seconds }) => get("/v1/song", { as: charId, title, style, lyrics, seconds }),
  };
}
