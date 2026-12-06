import type { GameSound, UciGameResponse } from "../types";

/**
 * Live feeds often deliver several plies at once. Play one sound for the
 * newest move, never for the initial snapshot, metadata-only updates or
 * switching to another broadcast game.
 */
export function broadcastMoveSound(
  previousPly: number,
  game: UciGameResponse,
  initial: boolean,
): GameSound | null {
  if (initial || game.totalPlies <= previousPly) return null;
  const last = game.moves.find((move) => move.ply === game.totalPlies);
  if (!last?.san) return "move";
  return /[x+#]/.test(last.san) ? "capture" : "move";
}
