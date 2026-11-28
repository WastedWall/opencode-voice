// Markdown to plain text that can be read aloud as-is, without an LLM. Used when
// `ttsNormalize: false`: the reply is spoken word for word, only the markup that
// a TTS engine would read out as symbols is removed. Code blocks and tables are
// left out entirely, since reading them aloud is noise.

const FENCED_CODE = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm;
const TABLE_ROW = /^\s*\|.*\|?\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
const HEADING = /^\s{0,3}#{1,6}\s+/;
const QUOTE = /^\s{0,3}>\s?/;
const SENTENCE_END = /[.!?:;…]["')\]]*$/;

export function plainSpeechText(markdown) {
  if (!markdown) return "";
  const withoutCode = markdown.replace(/\r\n?/g, "\n").replace(FENCED_CODE, "\n");

  const lines = [];
  for (const raw of withoutCode.split("\n")) {
    if (TABLE_ROW.test(raw) || RULE.test(raw)) {
      lines.push("");
      continue;
    }
    // A heading or list item has no full stop of its own; add one so the
    // speech pauses instead of running it into the next line.
    const block = HEADING.test(raw) || LIST_MARKER.test(raw);
    let line = inline(raw.replace(HEADING, "").replace(QUOTE, "").replace(LIST_MARKER, "")).trim();
    if (line && block && !SENTENCE_END.test(line)) line += ".";
    lines.push(line);
  }

  // Lines of one paragraph form one text; a paragraph that ends without
  // punctuation gets a full stop so it does not run into the next one.
  const paragraphs = lines
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .map((p) => (SENTENCE_END.test(p) ? p : `${p}.`));
  // Removed URLs and images can leave a space before punctuation behind.
  return paragraphs
    .join(" ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function inline(text) {
  return (
    text
      // Images go, links keep their text.
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<https?:\/\/[^>]+>/g, "")
      .replace(/\bhttps?:\/\/\S+/g, "")
      // Inline code keeps its text, without the backticks.
      .replace(/`+([^`]+)`+/g, "$1")
      // Emphasis and strikethrough keep their text.
      .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, "$2")
      .replace(/(^|[^\w*])\*(\S(?:.*?\S)?)\*(?!\w)/g, "$1$2")
      .replace(/(^|[^\w])_(\S(?:.*?\S)?)_(?!\w)/g, "$1$2")
      .replace(/~~(.+?)~~/g, "$1")
      // HTML tags such as <br> or <details>.
      .replace(/<\/?[a-z][^>]*>/gi, " ")
  );
}
