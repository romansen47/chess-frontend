import { describe, expect, it } from "vitest";
import type { UciGameResponse } from "../types";
import { broadcastMoveSound } from "./broadcastMoveSound";

function game(totalPlies: number, san: string): UciGameResponse {
  return {
    totalPlies,
    sideToMove: "white",
    position: "",
    moves: [{ ply: totalPlies, uci: "e2e4", san, position: "" }],
    whitePlayerName: "White",
    blackPlayerName: "Black",
  };
}

describe("broadcastMoveSound", () => {
  it("does not play on initial load or unchanged snapshots", () => {
    expect(broadcastMoveSound(0, game(10, "e4"), true)).toBeNull();
    expect(broadcastMoveSound(10, game(10, "e4"), false)).toBeNull();
    expect(broadcastMoveSound(11, game(10, "e4"), false)).toBeNull();
  });

  it("plays the established sounds for moves and captures", () => {
    expect(broadcastMoveSound(10, game(11, "Nf3"), false)).toBe("move");
    expect(broadcastMoveSound(10, game(12, "Bxc4"), false)).toBe("capture");
    expect(broadcastMoveSound(10, game(12, "Qh7#"), false)).toBe("capture");
  });

  it("plays one sound when multiple moves arrive together", () => {
    expect(broadcastMoveSound(10, game(14, "Rd8"), false)).toBe("move");
  });
});
