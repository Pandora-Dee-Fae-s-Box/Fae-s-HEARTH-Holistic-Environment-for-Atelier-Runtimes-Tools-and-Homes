// Tool definitions for the seaside-mcp module. Each tool calls the SEASIDE inbound API through the client
// and returns a HEARTH-friendly result object.

function asText(obj, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }], isError };
}

export function seasideTools(client) {
  return {
    status: {
      description: "Check the SEASIDE inbound API is reachable and which character we speak as.",
      run: async () => {
        try {
          const res = await client.status();
          return asText({
            ok: res.status === 200,
            status: res.status,
            seaside_url: client.config().url,
            configured_as: client.config().charId,
            response: res.body,
          });
        } catch (err) {
          return asText({ ok: false, error: err.message, seaside_url: client.config().url }, true);
        }
      },
    },

    speak: {
      description: "Send a message to SEASIDE as the configured outside-voiced character.",
      run: async ({ text, room }) => {
        if (!text) return asText({ ok: false, error: "text is required" }, true);
        try {
          const res = await client.speak(text, room);
          return asText({ ok: res.status === 200, status: res.status, sent: text, room, response: res.body });
        } catch (err) {
          return asText({ ok: false, error: err.message, sent: text }, true);
        }
      },
    },

    listen: {
      description: "Poll SEASIDE /v1/history for replies after a given timestamp. Tracks last seen 'at' per session.",
      run: async ({ after }, ctx) => {
        const session = ctx?.session || "default";
        const since = after || listen.last.get(session) || "";
        try {
          const res = await client.listen(since);
          const messages = Array.isArray(res.body?.messages) ? res.body.messages : [];
          const latest = messages.reduce((m, x) => (x.at && x.at > m ? x.at : m), since);
          if (latest) listen.last.set(session, latest);
          return asText({ ok: res.status === 200, status: res.status, since, messages });
        } catch (err) {
          return asText({ ok: false, error: err.message }, true);
        }
      },
    },

    engines: {
      description: "List available picture or song engines on SEASIDE.",
      run: async ({ kind }) => {
        try {
          const res = await client.engines(kind);
          return asText({ ok: res.status === 200, status: res.status, kind, response: res.body });
        } catch (err) {
          return asText({ ok: false, error: err.message }, true);
        }
      },
    },

    picture: {
      description: "Ask SEASIDE to generate a picture.",
      run: async ({ prompt, width, height, engine }) => {
        if (!prompt) return asText({ ok: false, error: "prompt is required" }, true);
        try {
          const res = await client.picture({ prompt, width, height, engine });
          return asText({ ok: res.status === 200, status: res.status, prompt, response: res.body });
        } catch (err) {
          return asText({ ok: false, error: err.message, prompt }, true);
        }
      },
    },

    song: {
      description: "Ask SEASIDE to generate a song.",
      run: async ({ title, style, lyrics, engine }) => {
        if (!title) return asText({ ok: false, error: "title is required" }, true);
        try {
          const res = await client.song({ title, style, lyrics, engine });
          return asText({ ok: res.status === 200, status: res.status, title, response: res.body });
        } catch (err) {
          return asText({ ok: false, error: err.message, title }, true);
        }
      },
    },
  };
}

// Map of last seen `at` per session, shared across tool calls.
listen.last = new Map();
