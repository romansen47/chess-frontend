import { describe, expect, it } from "vitest";
import { broadcastEvaluationArrows } from "./broadcastEvaluationArrows";

const evaluation = {
  eval: 0.3,
  bar: 0.54,
  lines: [
    { eval: 0.3, depth: 19, moves: "Nf3", moveArrows: [{ from: "g1", to: "f3" }] },
    { eval: 0.2, depth: 19, moves: "d4", moveArrows: [{ from: "d2", to: "d4" }] },
    { eval: 0.1, depth: 19, moves: "c4", moveArrows: [{ from: "c2", to: "c4" }] },
    { eval: 0, depth: 19, moves: "Nc3", moveArrows: [{ from: "b1", to: "c3" }] },
  ],
};

describe("broadcast evaluation arrows", () => {
  it("draws exactly the best three ranked moves", () => {
    const arrows = broadcastEvaluationArrows(evaluation, 12, 12, true);
    expect(arrows.map(({ from, to }) => [from, to])).toEqual([
      ["g1", "f3"], ["d2", "d4"], ["c2", "c4"],
    ]);
    expect(new Set(arrows.map(({ color }) => color)).size).toBe(3);
  });

  it("rejects stale engine lines after changing the selected move", () => {
    expect(broadcastEvaluationArrows(evaluation, 13, 12, true)).toEqual([]);
    expect(broadcastEvaluationArrows(evaluation, null, 12, true)).toEqual([]);
    expect(broadcastEvaluationArrows(evaluation, 12, 12, false)).toEqual([]);
  });
});
