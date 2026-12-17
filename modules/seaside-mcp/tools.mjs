// Tool definitions for the seaside-mcp module: each calls SEASIDE's inbound API through the client and returns an
// MCP-style result ({ content: [{ type: "text", text }], isError }). Shared by HEARTH's tools and the HTTP server.

function asText(obj, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }], isError };
}
const good = (res) => res.status >= 200 && res.status < 300;
const str = (description) => ({ type: "string", description });

export function seasideTools(client, state = { last: new Map() }) {
  // every tool: the same try/catch and result shape around one call
  const tool = (description, inputSchema, call) => ({
    description,
    inputSchema: { type: "object", ...inputSchema },
    run: async (args = {}, ctx) => {
      try {
        const out = await call(args, ctx);
        if (out.missing) return asText({ ok: false, error: out.missing }, true);
        return asText(out, !out.ok);
      } catch (err) {
        return asText({ ok: false, error: err.message, seaside_url: client.config().url }, true);
      }
    },
  });

  return {
    status: tool("Check the SEASIDE inbound API is reachable and which character we speak as.", { properties: {} }, async () => {
      const res = await client.status();
      return { ok: good(res), status: res.status, seaside_url: client.config().url, as: client.config().charId, response: res.body };
    }),

    speak: tool(
      "Say something in SEASIDE's open room as the configured outside-voiced character. Answers come later: use listen.",
      { properties: { text: str("What to say") }, required: ["text"] },
      async ({ text }) => {
        if (!text) return { missing: "text is required" };
        const res = await client.speak(text);
        return { ok: good(res), status: res.status, sent: text, response: res.body };
      }
    ),

    listen: tool(
      "Read what was said in SEASIDE after a moment (milliseconds). Without one, it carries on from the last listen.",
      { properties: { after: { type: "number", description: "Milliseconds, as a message's `at` gives it" }, session: str("A chat id") } },
      async ({ after, session }, ctx) => {
        const key = session || ctx?.session || "default";
        const since = Number(after || state.last.get(key) || 0);
        const res = await client.history({ after: since || undefined, session });
        const messages = Array.isArray(res.body?.messages) ? res.body.messages : [];
        const latest = messages.reduce((m, x) => (Number(x.at) > m ? Number(x.at) : m), since);
        if (latest) state.last.set(key, latest);
        return { ok: good(res), status: res.status, since, latest, messages };
      }
    ),

    engines: tool("List SEASIDE's picture and song engines (names and kinds).", { properties: {} }, async () => {
      const res = await client.engines();
      return { ok: good(res), status: res.status, response: res.body };
    }),

    picture: tool(
      "Ask SEASIDE to make a picture. It lands in SEASIDE's albums; data: true also sends it back as base64.",
      {
        properties: {
          prompt: str("What the picture shows"),
          size: str("square, portrait, landscape or wide"),
          album: str("Album name"),
          negative: str("What to leave out"),
          data: { type: "boolean", description: "Send the picture back too" },
        },
        required: ["prompt"],
      },
      async (a) => {
        if (!a.prompt) return { missing: "prompt is required" };
        const res = await client.picture(a);
        return { ok: good(res), status: res.status, prompt: a.prompt, response: res.body };
      }
    ),

    song: tool(
      "Ask SEASIDE to start a song. It lands in SEASIDE's music library when the engine finishes.",
      {
        properties: { title: str("Song title"), style: str("Style or genre"), lyrics: str("Lyrics"), seconds: { type: "number" } },
        required: ["title", "style"],
      },
      async (a) => {
        if (!a.title || !a.style) return { missing: "title and style are required" };
        const res = await client.song(a);
        return { ok: good(res), status: res.status, title: a.title, response: res.body };
      }
    ),
  };
}
