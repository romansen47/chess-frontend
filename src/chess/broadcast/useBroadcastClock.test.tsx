// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameAnnotation } from "../types";
import { projectBroadcastClock, useBroadcastClock } from "./useBroadcastClock";

const clock = {
  whiteTime: 299,
  blackTime: 295,
  sideToMove: "white",
  whiteRunning: false,
  blackRunning: false,
};

const annotations: Record<number, GameAnnotation> = {
  1: { ply: 1, clockMillis: 299000, nag: null, comment: null, evaluation: null, variations: [] },
  2: { ply: 2, clockMillis: 295000, nag: null, comment: null, evaluation: null, variations: [] },
  3: { ply: 3, clockMillis: 290000, nag: null, comment: null, evaluation: null, variations: [] },
};

describe("broadcast clock projection", () => {
  it("decrements only the side to move", () => {
    expect(projectBroadcastClock(clock, 1.5, true)).toEqual({
      ...clock, whiteTime: 297.5, whiteRunning: true,
    });
  });
  it("clamps at zero and stops when the game finishes", () => {
    expect(projectBroadcastClock(clock, 999, true)?.whiteTime).toBe(0);
    expect(projectBroadcastClock(clock, 3, false)).toEqual(clock);
  });
  it("does not invent a running clock without a %clk value", () => {
    expect(projectBroadcastClock({ ...clock, whiteTime: null }, 5, true)?.whiteRunning).toBe(false);
  });
});

describe("useBroadcastClock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ticks between moves and resets when a new ply arrives", () => {
    const { result, rerender } = renderHook(
      (latestPly: number) => useBroadcastClock({
        active: true, following: true, selectedPly: null,
        latestPly, annotations, result: "*",
      }),
      { initialProps: 2 },
    );
    expect(result.current?.whiteTime).toBe(299);
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current?.whiteTime).toBeCloseTo(297, 1);
    rerender(3);
    expect(result.current?.whiteTime).toBe(290);
    expect(result.current?.blackTime).toBe(295);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current?.blackTime).toBeCloseTo(294, 1);
  });

  it("freezes historical review and stops at a final result", () => {
    const { result, rerender } = renderHook(
      ({ following, gameResult }: { following: boolean; gameResult: string }) =>
        useBroadcastClock({
          active: true, following, selectedPly: 2,
          latestPly: 3, annotations, result: gameResult,
        }),
      { initialProps: { following: false, gameResult: "*" } },
    );
    act(() => vi.advanceTimersByTime(2500));
    expect(result.current?.whiteTime).toBe(299);
    expect(result.current?.blackTime).toBe(295);
    rerender({ following: true, gameResult: "1-0" });
    act(() => vi.advanceTimersByTime(2500));
    expect(result.current?.blackTime).toBe(295);
    expect(result.current?.blackRunning).toBe(false);
  });
});
