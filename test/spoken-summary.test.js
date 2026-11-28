import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SUMMARY_INSTRUCTION,
  SUMMARY_KEY,
  createSummaryInstruction,
  hiddenSummaryBlock,
  spokenSummary,
} from "../lib/spoken-summary.js";

const FENCE = "```";
const block = (text, fence = FENCE) => `${fence}tts\n${text}\n${fence}`;

test("the text of the tts block is the summary", () => {
  const reply = `Ik heb de parser aangepast.\n\n${FENCE}js\nx()\n${FENCE}\n\n${block("De parser is klaar.\nDraai de tests.")}`;
  assert.equal(spokenSummary(reply), "De parser is klaar.\nDraai de tests.");
});

test("tilde fences, longer fences, indents and TTS in capitals work", () => {
  assert.equal(spokenSummary(`Uitleg.\n\n${block("Klaar.", "~~~")}`), "Klaar.");
  assert.equal(spokenSummary(`Uitleg.\n\n${block("Klaar.", "````")}`), "Klaar.");
  assert.equal(spokenSummary(`Uitleg.\n\n  ${FENCE}TTS \nKlaar.\n  ${FENCE}`), "Klaar.");
});

test("the last tts block wins", () => {
  assert.equal(
    spokenSummary(`${block("eerste.")}\n\nMeer werk.\n\n${block("tweede.")}`),
    "tweede.",
  );
});

test("an unclosed tts block runs to the end, Windows line endings work", () => {
  assert.equal(spokenSummary(`Uitleg.\n\n${FENCE}tts\nKlaar en`), "Klaar en");
  assert.equal(spokenSummary(`Uitleg.\r\n\r\n${FENCE}tts\r\nKlaar.\r\n${FENCE}`), "Klaar.");
});

test("no block, an empty block or another language gives null", () => {
  assert.equal(spokenSummary("Gewoon een antwoord."), null);
  assert.equal(spokenSummary(`Uitleg.\n\n${block("  ")}`), null);
  assert.equal(spokenSummary(`${FENCE}ttsx\nnee\n${FENCE}`), null);
  assert.equal(spokenSummary(`${FENCE}js\ntts()\n${FENCE}`), null);
  assert.equal(spokenSummary(""), null);
  assert.equal(spokenSummary(undefined), null);
});

test("the instruction shows the block shape it asks for", () => {
  assert.equal(spokenSummary(SUMMARY_INSTRUCTION), "<the spoken summary>");
});

test("the block renderer hides the default rendering", () => {
  const renderable = { visible: true };
  assert.equal(hiddenSummaryBlock({}, { defaultRender: () => renderable }), renderable);
  assert.equal(renderable.visible, false);
  assert.equal(hiddenSummaryBlock({}, { defaultRender: () => null }), null);
});

function fakeClient(initial = []) {
  // Entries per session; `initial` and `stored` are those of session "s1".
  const calls = [];
  const sessions = new Map();
  const of = (sessionID) =>
    sessions.get(sessionID) ?? sessions.set(sessionID, new Map()).get(sessionID);
  const stored = of("s1");
  for (const entry of initial) stored.set(entry.key, entry.value);
  const entry = {
    async list({ sessionID }) {
      calls.push(["list", sessionID]);
      return [...of(sessionID)].map(([key, value]) => ({ key, value }));
    },
    async put({ sessionID, key, value }) {
      calls.push(["put", sessionID, key]);
      of(sessionID).set(key, value);
    },
    async remove({ sessionID, key }) {
      calls.push(["remove", sessionID, key]);
      of(sessionID).delete(key);
    },
  };
  return { calls, stored, client: { experimental: { session: { instructions: { entry } } } } };
}

test("turning on puts the entry once, turning off removes it", async () => {
  const { calls, stored, client } = fakeClient();
  const summary = createSummaryInstruction(client);
  await summary.sync("s1", true);
  await summary.sync("s1", true);
  assert.equal(stored.get(SUMMARY_KEY), SUMMARY_INSTRUCTION);
  await summary.sync("s1", false);
  await summary.sync("s1", false);
  assert.equal(stored.has(SUMMARY_KEY), false);
  assert.deepEqual(calls, [
    ["list", "s1"],
    ["put", "s1", SUMMARY_KEY],
    ["remove", "s1", SUMMARY_KEY],
  ]);
});

test("an entry left over from an earlier run is removed while replies are off", async () => {
  const { calls, stored, client } = fakeClient([{ key: SUMMARY_KEY, value: "old" }]);
  await createSummaryInstruction(client).sync("s1", false);
  assert.equal(stored.has(SUMMARY_KEY), false);
  assert.deepEqual(calls, [
    ["list", "s1"],
    ["remove", "s1", SUMMARY_KEY],
  ]);
});

test("an entry with an older instruction text is replaced", async () => {
  const { calls, stored, client } = fakeClient([{ key: SUMMARY_KEY, value: "old" }]);
  await createSummaryInstruction(client).sync("s1", true);
  assert.equal(stored.get(SUMMARY_KEY), SUMMARY_INSTRUCTION);
  assert.deepEqual(calls, [
    ["list", "s1"],
    ["put", "s1", SUMMARY_KEY],
  ]);
});

test("without a leftover entry, off does nothing after the list", async () => {
  const { calls, client } = fakeClient([{ key: "other", value: "x" }]);
  await createSummaryInstruction(client).sync("s1", false);
  assert.deepEqual(calls, [["list", "s1"]]);
});

test("quick on and off in a row ends in the last state", async () => {
  const { stored, client } = fakeClient();
  const summary = createSummaryInstruction(client);
  void summary.sync("s1", true);
  void summary.sync("s1", false);
  await summary.sync("s1", true);
  assert.equal(stored.get(SUMMARY_KEY), SUMMARY_INSTRUCTION);
});

test("a failed call is logged and the next sync asks the server again", async () => {
  const { calls, client } = fakeClient();
  const entry = client.experimental.session.instructions.entry;
  const put = entry.put;
  entry.put = async () => {
    throw new Error("offline");
  };
  const logs = [];
  const summary = createSummaryInstruction(client, { log: (...args) => logs.push(args) });
  await summary.sync("s1", true);
  assert.equal(logs.at(-1)[2], "warn");
  entry.put = put;
  await summary.sync("s1", true);
  assert.deepEqual(
    calls.map((call) => call[0]),
    ["list", "list", "put"],
  );
});

test("clear removes the entry from every session it was put in", async () => {
  const { calls, client } = fakeClient();
  const summary = createSummaryInstruction(client);
  await summary.sync("s1", true);
  await summary.sync("s2", true);
  await summary.sync("s3", false);
  calls.length = 0;
  await summary.clear();
  assert.deepEqual(calls, [
    ["remove", "s1", SUMMARY_KEY],
    ["remove", "s2", SUMMARY_KEY],
  ]);
});

test("no session or a client without the API does nothing", async () => {
  const { calls, client } = fakeClient();
  await createSummaryInstruction(client).sync(undefined, true);
  await createSummaryInstruction({}).sync("s1", true);
  assert.deepEqual(calls, []);
});
