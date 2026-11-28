// Spoken summaries: while spoken replies are on, the session shown in this TUI
// gets an instruction entry that asks the model to end its reply with a short
// summary in a fenced `tts` code block. Auto mode speaks only that block, and
// the TUI renders it hidden. OpenCode adds an entry to the conversation as a
// system note at the point it changes, so turning it on or off does not
// invalidate the model's prompt cache.

export const SUMMARY_KEY = "opencode-voice.spoken-summary";
export const SUMMARY_LANGUAGE = "tts";

export const SUMMARY_INSTRUCTION = `The user hears your replies through text-to-speech. End every reply with a fenced code block with the language "${SUMMARY_LANGUAGE}" that holds a spoken summary: two to four short sentences in the language of your reply, saying what you did or found and what the user needs to do next, if anything. The block is hidden on screen and only read aloud, so write it to be heard (plain words, no code, file paths, URLs, markdown or lists) and do not mention it in the rest of the reply. Only your final message of a turn needs it, not the messages before tool calls. Shape:

\`\`\`${SUMMARY_LANGUAGE}
<the spoken summary>
\`\`\``;

// A fenced block whose info string is exactly the summary language; an
// unclosed block runs to the end of the text.
const SUMMARY_BLOCK = new RegExp(
  `^ {0,3}(\`{3,}|~{3,})[ \\t]*${SUMMARY_LANGUAGE}[ \\t]*\\n([\\s\\S]*?)(?:^ {0,3}\\1[\`~]*[ \\t]*$|(?![\\s\\S]))`,
  "gim",
);

// The text of the last summary block, or null when the reply has none.
export function spokenSummary(text) {
  if (!text) return null;
  let summary = null;
  for (const match of text.replace(/\r\n?/g, "\n").matchAll(SUMMARY_BLOCK)) summary = match[2];
  return summary?.trim() || null;
}

// Markdown code-block renderer for the summary language: the TUI's own
// rendering of the block, made invisible (display none). Returning nothing
// would make the TUI fall back to showing the block.
export function hiddenSummaryBlock(_token, context) {
  const renderable = context.defaultRender();
  if (renderable) renderable.visible = false;
  return renderable;
}

// Keeps the summary entry of a session in line with whether spoken replies
// are on. The first sync of a session lists its entries, because an entry
// can be left over from an earlier OpenCode run that had spoken replies on,
// or hold an older instruction text; after that the known value saves the
// round trip. Syncs of one session run one after another, so a quick on/off
// cannot end in the wrong state.
export function createSummaryInstruction(client, logger) {
  const entries = client?.experimental?.session?.instructions?.entry;
  // sessionID -> the entry's value, or null when the session has none.
  const known = new Map();
  const queue = new Map();

  async function apply(sessionID, wanted) {
    if (!known.has(sessionID)) {
      const list = await entries.list({ sessionID });
      const entry = (list ?? []).find((item) => item.key === SUMMARY_KEY);
      known.set(sessionID, entry ? entry.value : null);
    }
    const value = known.get(sessionID);
    if (wanted && value !== SUMMARY_INSTRUCTION) {
      await entries.put({ sessionID, key: SUMMARY_KEY, value: SUMMARY_INSTRUCTION });
      known.set(sessionID, SUMMARY_INSTRUCTION);
    } else if (!wanted && value !== null) {
      await entries.remove({ sessionID, key: SUMMARY_KEY });
      known.set(sessionID, null);
    } else {
      return;
    }
    logger?.log?.("TTS", `Spoken summary ${wanted ? "on" : "off"} for ${sessionID}`, "debug");
  }

  return {
    sync(sessionID, wanted) {
      if (!sessionID || !entries) return Promise.resolve();
      const next = (queue.get(sessionID) ?? Promise.resolve())
        .then(() => apply(sessionID, wanted))
        .catch((err) => {
          // Unknown again, so the next sync starts from the server's state.
          known.delete(sessionID);
          logger?.log?.("TTS", `Spoken summary entry failed: ${err?.message ?? err}`, "warn");
        });
      queue.set(sessionID, next);
      return next;
    },
    // Removes the entry from every session this TUI put it in, also the ones
    // no longer shown, so turning spoken replies off ends the summaries there.
    clear() {
      const sessions = [...known]
        .filter(([, value]) => value !== null)
        .map(([sessionID]) => sessionID);
      return Promise.all(sessions.map((sessionID) => this.sync(sessionID, false)));
    },
  };
}
