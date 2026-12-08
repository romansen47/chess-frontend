import type { EngineEvaluation } from "../types";
import { createEvaluationArrow, type BoardArrowSpec } from "../board/boardArrows";

/** Do not draw stale variations from another broadcast move. */
export function broadcastEvaluationArrows(
  evaluation: EngineEvaluation | null,
  evaluationPly: number | null,
  displayedPly: number,
  enabled: boolean,
): BoardArrowSpec[] {
  if (!enabled || evaluationPly !== displayedPly) return [];
  return (evaluation?.lines ?? []).slice(0, 3).flatMap((line, rank) => {
    const arrow = createEvaluationArrow(line.moveArrows?.[0], rank);
    return arrow ? [arrow] : [];
  });
}
