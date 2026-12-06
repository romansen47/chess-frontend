/**
 * Splits conventional multi-game broadcast PGNs at a tag block that follows
 * movetext. Keeps the original PGN for importing annotations including %clk.
 * Broadcasts are usually tiny; no chess move parsing is performed here.
 */
export interface BroadcastGame {
  pgn: string;
  white: string;
  black: string;
  round: string;
  result: string;
}

const TAG = /^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/;
function readTag(pgn: string, name: string): string {
  const line = pgn.split("\n").find((candidate) => {
    const match = TAG.exec(candidate.trim());
    return match?.[1].toLowerCase() === name.toLowerCase();
  });
  return line ? TAG.exec(line.trim())?.[2] ?? "" : "";
}

export function splitBroadcastPgn(source: string): BroadcastGame[] {
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const groups: string[] = [];
  let current: string[] = [];
  let sawMovetext = false;
  let inComment = false;

  function finish() {
    const text = current.join("\n").trim();
    if (text) groups.push(text);
    current = [];
    sawMovetext = false;
  }

  for (const line of lines) {
    const trimmed = line.trim();
    const isTag = !inComment && TAG.test(trimmed);
    if (isTag && sawMovetext) finish();
    current.push(line);
    if (isTag || !trimmed || trimmed.startsWith(";") || trimmed.startsWith("%")) continue;
    // PGN comments can span lines and contain bracketed text.
    let outside = "";
    for (const char of line) {
      if (char === "{") inComment = true;
      else if (char === "}") inComment = false;
      else if (!inComment) outside += char;
    }
    if (outside.trim()) sawMovetext = true;
  }
  finish();

  return groups
    .filter((pgn) => /^\[[A-Za-z0-9_]+\s+"/m.test(pgn))
    .map((pgn) => ({
      pgn,
      white: readTag(pgn, "White") || "White",
      black: readTag(pgn, "Black") || "Black",
      round: readTag(pgn, "Round"),
      result: readTag(pgn, "Result") || "*",
    }));
}
