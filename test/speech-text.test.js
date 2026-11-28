import { test } from "node:test";
import assert from "node:assert/strict";
import { plainSpeechText } from "../lib/speech-text.js";

test("plain prose is spoken unchanged", () => {
  assert.equal(
    plainSpeechText("Alles is klaar. De tests slagen."),
    "Alles is klaar. De tests slagen.",
  );
});

test("code blocks are left out, the text around them stays", () => {
  const reply =
    "Ik heb de functie aangepast:\n\n```js\nconst x = 1;\nconsole.log(x);\n```\n\nDaarna draaien de tests weer.";
  assert.equal(
    plainSpeechText(reply),
    "Ik heb de functie aangepast: Daarna draaien de tests weer.",
  );
});

test("an unclosed code block is left out until the end", () => {
  assert.equal(plainSpeechText("Kijk hier.\n\n```\nnever closed\nmore"), "Kijk hier.");
});

test("tables and horizontal rules are left out", () => {
  const reply = "Resultaat:\n\n| Test | Tijd |\n|---|---|\n| a | 1 s |\n\n---\n\nKlaar.";
  assert.equal(plainSpeechText(reply), "Resultaat: Klaar.");
});

test("headings and list items lose their markers and get a pause", () => {
  const reply = "## Wat er veranderde\n\n- de parser\n- de tests\n1. eerst dit\n2) dan dat";
  assert.equal(
    plainSpeechText(reply),
    "Wat er veranderde. de parser. de tests. eerst dit. dan dat.",
  );
});

test("emphasis, inline code and strikethrough keep their words", () => {
  assert.equal(
    plainSpeechText("Dit is **belangrijk**, _echt_ en *nu*: draai `npm test` en ~~niet~~ meer."),
    "Dit is belangrijk, echt en nu: draai npm test en niet meer.",
  );
});

test("identifiers with underscores and multiplication are not mangled", () => {
  assert.equal(plainSpeechText("Zet my_var_name op 2 * 3."), "Zet my_var_name op 2 * 3.");
});

test("links keep their text, bare URLs and images go", () => {
  assert.equal(
    plainSpeechText(
      "Zie [de docs](https://x.dev/docs) of https://x.dev en ![logo](a.png) <https://y.dev>.",
    ),
    "Zie de docs of en.",
  );
});

test("quotes and HTML tags are dropped, lines of a paragraph join", () => {
  assert.equal(plainSpeechText("> Let op\n> dit is lastig<br>echt"), "Let op dit is lastig echt.");
});

test("a reply that is only code gives nothing to say", () => {
  assert.equal(plainSpeechText("```\nls -la\n```"), "");
  assert.equal(plainSpeechText(""), "");
  assert.equal(plainSpeechText(undefined), "");
});

test("Windows line endings work", () => {
  assert.equal(
    plainSpeechText("Regel een\r\nregel twee\r\n\r\n- punt"),
    "Regel een regel twee. punt.",
  );
});
