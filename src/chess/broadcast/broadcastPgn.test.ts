import { describe, expect, it } from "vitest";
import { splitBroadcastPgn } from "./broadcastPgn";

describe("splitBroadcastPgn", () => {
  it("preserves clock annotations and incomplete live games", () => {
    const source = `[Event "World Championship"]
[White "Alice"]
[Black "Bob"]
[Round "1"]

1. e4 {[%clk 1:59:30]} e5 *

[Event "World Championship"]
[White "Carol"]
[Black "Dave"]
[Round "1"]

1. d4 {[%clk 1:59:45]} *`;
    const games = splitBroadcastPgn(source);
    expect(games).toHaveLength(2);
    expect(games[0].white).toBe("Alice");
    expect(games[1].black).toBe("Dave");
    expect(games[0].pgn).toContain("[%clk 1:59:30]");
    expect(games[1].pgn).toContain("1. d4");
  });

  it("does not split a bracket inside a multiline comment", () => {
    const source = `[White "Alice"]
[Black "Bob"]

1. e4 {Remark
[Event "not a new game"]
still a comment} e5 *`;
    expect(splitBroadcastPgn(source)).toHaveLength(1);
  });

  it("accepts empty input", () => {
    expect(splitBroadcastPgn("")).toEqual([]);
  });
});
