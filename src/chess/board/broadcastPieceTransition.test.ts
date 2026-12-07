import { describe, expect, it } from "vitest";
import { mapPositionStringToLocalPieces } from "./positionUtils";
import { transitionBoardPosition } from "./pieceTransitions";
import { squareName } from "./boardUtils";

function position(pieces: Record<string, string>): string {
  return Array.from({ length: 64 }, (_, index) => {
    const file = String.fromCharCode("a".charCodeAt(0) + index % 8);
    const rank = 8 - Math.floor(index / 8);
    return pieces[`${file}${rank}`] ?? ".";
  }).join("");
}

describe("broadcast piece transition", () => {
  it("preserves the moving piece identity while gliding one square change", () => {
    const source = position({ e1: "K", e8: "k", e2: "P" });
    const target = position({ e1: "K", e8: "k", e4: "P" });
    const previous = mapPositionStringToLocalPieces(source);
    const pawn = previous.find((piece) => piece.type === "pawn");
    const result = transitionBoardPosition(previous, {
      moveFrom: "e2",
      moveTo: "e4",
      sourcePosition: source,
      targetPosition: target,
      reverse: false,
    });
    expect(result.find((piece) => piece.type === "pawn")?.id).toBe(pawn?.id);
    expect(result.find((piece) => piece.type === "pawn")?.rank).toBe(4);
    expect(result.find((piece) => squareName(piece.file, piece.rank) === "e4")?.id).toBe(pawn?.id);
  });

  it("uses a fresh authoritative position after a missed broadcast move", () => {
    const original = position({ e1: "K", e8: "k", e2: "P" });
    const differentSource = position({ e1: "K", e8: "k", e3: "P" });
    const target = position({ e1: "K", e8: "k", e4: "P" });
    const previous = mapPositionStringToLocalPieces(original);
    const result = transitionBoardPosition(previous, {
      moveFrom: "e3",
      moveTo: "e4",
      sourcePosition: differentSource,
      targetPosition: target,
      reverse: false,
    });
    expect(result.map((piece) => squareName(piece.file, piece.rank))).toContain("e4");
    expect(result.find((piece) => piece.type === "pawn")?.id)
      .not.toBe(previous.find((piece) => piece.type === "pawn")?.id);
  });
});
