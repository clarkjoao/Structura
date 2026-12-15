/**
 * What the reader sees of a reply while it streams on the JSON-envelope path (a connection with no
 * tool use). The model answers with an envelope of actions, sometimes after a sentence or inside a
 * code fence; none of that is for reading, so the text is cut where the structure starts and the
 * bubble shows the sentence (or the "working" skeleton while there is none). The finished reply
 * replaces it with the parsed summary.
 */
export function visibleStreamText(raw: string): string {
  const starts = [
    // a fence that opens JSON, however much of it has arrived
    raw.search(/```[ \t]*(?:json)?[ \t]*(?:\r?\n)?[ \t]*[{[]/i),
    // an object on its own line, or at the very start
    raw.search(/(?:^|\n)[ \t]*\{/),
  ].filter((index) => index >= 0);
  const cut = starts.length > 0 ? Math.min(...starts) : raw.length;
  const visible = raw.slice(0, cut);
  // A fence still being typed ("`", "``", "```js") is not text either; a closed one is.
  const fences = (visible.match(/```/g) ?? []).length;
  const typing = fences % 2 === 0 ? /(?<!`)`{1,2}$/ : /`{1,3}[a-z]*$/i;
  return visible.replace(typing, "").trim();
}
