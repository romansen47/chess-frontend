import { useEffect, useState } from "react";
import { historicalClock, type HistoricalClock } from "../analysis/historicalClock";
import type { GameAnnotation } from "../types";

/**
 * Estimates a broadcast clock between PGN snapshots.
 *
 * A %clk annotation is the mover's time *after* their move. Since the PGN
 * does not contain the exact time at which it was played, we anchor to the
 * moment CAT first sees that ply. The running side is the opponent.
 * Historical review always uses unmodified, non-running %clk values.
 */
export function projectBroadcastClock(
  snapshot: HistoricalClock | null,
  elapsedSeconds: number,
  running: boolean,
): HistoricalClock | null {
  if (!snapshot) return null;
  const whiteRunning = running && snapshot.sideToMove === "white" && snapshot.whiteTime != null;
  const blackRunning = running && snapshot.sideToMove === "black" && snapshot.blackTime != null;
  return {
    ...snapshot,
    whiteTime: whiteRunning ? Math.max(0, snapshot.whiteTime! - elapsedSeconds) : snapshot.whiteTime,
    blackTime: blackRunning ? Math.max(0, snapshot.blackTime! - elapsedSeconds) : snapshot.blackTime,
    whiteRunning,
    blackRunning,
  };
}

interface Options {
  active: boolean;
  following: boolean;
  selectedPly: number | null;
  latestPly: number;
  annotations: Record<number, GameAnnotation>;
  result: string | null;
}

export function useBroadcastClock({
  active, following, selectedPly, latestPly, annotations, result,
}: Options): HistoricalClock | null {
  const [now, setNow] = useState(() => Date.now());
  const [anchor, setAnchor] = useState(() => Date.now());
  const live = historicalClock(annotations, latestPly);
  const review = historicalClock(annotations, selectedPly ?? latestPly);

  // Re-anchor only when the actual PGN clock or ply changes, not for each
  // polling response or React render.
  const whiteTime = live?.whiteTime;
  const blackTime = live?.blackTime;
  useEffect(() => {
    const timestamp = Date.now();
    setAnchor(timestamp);
    setNow(timestamp);
  }, [latestPly, whiteTime, blackTime, active]);

  const finished = result != null && result !== "" && result !== "*";
  useEffect(() => {
    if (!active || !following || finished) return;
    const intervalId = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(intervalId);
  }, [active, following, finished]);

  if (!active) return null;
  if (!following) return review;
  return projectBroadcastClock(live, Math.max(0, (now - anchor) / 1000), !finished);
}
