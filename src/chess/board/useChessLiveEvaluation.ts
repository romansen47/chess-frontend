import { useEffect, useRef } from "react";
import type { EngineConfigOverview } from "../../engineConfigTypes";
import {
  fetchEngineConfigOverview,
  fetchEngineRuntimeAssignments,
} from "../api/engineConfigApi";
import { useI18n } from "../../i18n/I18nProvider";
import { fetchGameSnapshot } from "../api/gameApi";
import { createLiveEvaluationPosition } from "../evaluation/liveEvaluationPosition";
import { ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT } from "../engine/engineRuntimeEvents";
import { visibleLiveEvaluationError } from "../evaluation/liveEvaluationError";
import type { AnalysisReplaySettings } from "../types";
import type { ChessBoardState } from "./useChessBoardState";
import type { ChessEngineState } from "./useChessEngineState";
import type { ChessGameState } from "./useChessGameState";
import type { Dispatch, SetStateAction } from "react";

interface Options {
  board: ChessBoardState;
  engine: ChessEngineState;
  game: ChessGameState;
  analysisReplayActive: boolean;
  broadcastActive: boolean;
  broadcastSelectedPly: number | null;
  analysisReplayActiveRef: { current: boolean };
  setAnalysisSettings: Dispatch<SetStateAction<AnalysisReplaySettings>>;
}

export function useChessLiveEvaluation(options: Options) {
  const { board, engine, game } = options;
  const { t } = useI18n();
  // The controller subscribes once; event handlers must read the latest
  // selected broadcast ply, not the value captured on its first render.
  const broadcastViewRef = useRef({ active: options.broadcastActive, ply: options.broadcastSelectedPly });
  broadcastViewRef.current = { active: options.broadcastActive, ply: options.broadcastSelectedPly };

  async function ensureLiveEvaluationPosition() {
    if (board.liveEvaluationPositionRef.current) return board.liveEvaluationPositionRef.current;
    try {
      const snapshot = await fetchGameSnapshot();
      const position = createLiveEvaluationPosition(
        snapshot.game.moves ?? [],
        snapshot.game.initialFen,
        snapshot.game.startingPositionId ?? 518,
      );
      board.liveEvaluationPositionRef.current = position;
      return snapshot.importedAnalysisGame && !options.broadcastActive ? null : position;
    } catch (error) {
      console.warn("[ensureLiveEvaluationPosition] could not load authoritative position", error);
      engine.setEvalError(t("evaluation.failed"));
      return null;
    }
  }

  async function stopLiveEvaluation() {
    try {
      await engine.liveEvaluationControllerRef.current?.stop();
    } catch (error) {
      console.warn("[stopLiveEvaluation] evaluation stop failed", error);
    }
  }

  function toggleEngineAutoUpdate() {
    const nextValue = !engine.engineAutoUpdateRef.current;
    engine.setEngineAutoUpdate(nextValue);
    engine.setLiveEvaluationBar(null);
    if (!nextValue) {
      engine.setEngineEval(null);
      engine.setEngineEvaluationPly(null);
      engine.setEvalError(null);
      engine.setIsLoadingEval(false);
      void stopLiveEvaluation();
    }
  }

  async function loadEngineConfigs() {
    try {
      const data = await fetchEngineConfigOverview();
      engine.setEngineConfigOverview(data);
      engine.setEngineConfigLoadError(null);
      try {
        engine.setEngineRuntimeAssignments(await fetchEngineRuntimeAssignments());
      } catch (error) {
        console.warn("[loadEngineConfigs] could not load runtime profile assignments", error);
        engine.setEngineRuntimeAssignments(null);
      }
      return data;
    } catch (error) {
      console.error("[loadEngineConfigs] error", error);
      engine.setEngineConfigLoadError(t("settings.loadFailed"));
      return null;
    }
  }

  function handleEngineConfigOverviewChange(data: EngineConfigOverview) {
    engine.setEngineConfigOverview(data);
    window.dispatchEvent(new Event(ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT));
    engine.setEngineConfigLoadError(null);
    options.setAnalysisSettings((previous) => {
      if (data.profiles.some((profile) => profile.id === previous.engineProfileId)) return previous;
      const preferred = data.profiles.find((profile) => profile.id === data.defaults.gameAnalysisProfileId);
      return { ...previous, engineProfileId: preferred?.id ?? data.profiles[0]?.id ?? null };
    });
    engine.setEngineEval(null);
    engine.resetEngineEvaluationHistory();
    engine.setLiveEvaluationBar(null);
    if (engine.engineAutoUpdateRef.current) {
      void ensureLiveEvaluationPosition().then((position) => {
        if (position && engine.engineAutoUpdateRef.current) {
          void engine.liveEvaluationControllerRef.current?.reselect(position);
        }
      });
    }
  }

  useEffect(() => {
    const controller = engine.liveEvaluationControllerRef.current;
    if (!controller) return;
    return controller.subscribe((event) => {
      switch (event.type) {
        case "evaluation": {
          const ply = broadcastViewRef.current.active
            ? (broadcastViewRef.current.ply ?? board.latestMovePlyRef.current)
            : (board.liveEvaluationPositionRef.current?.uciMoves.length
              ?? board.latestMovePlyRef.current);
          engine.recordEngineEvaluation(ply, event.evaluation);
          break;
        }
        case "bar": engine.setLiveEvaluationBar(event.bar); break;
        case "loading": engine.setIsLoadingEval(event.loading); break;
        case "error":
          if (event.error === null) engine.setEvalError(null);
          else {
            console.error("[loadEvaluation] error", event.error);
            engine.setEvalError(visibleLiveEvaluationError(
              t("evaluation.failed"),
              game.gameEndStateRef.current ?? game.clock?.gameState,
            ));
          }
          break;
      }
    });
  }, [t]);

  useEffect(() => {
    const controller = engine.liveEvaluationControllerRef.current;
    if (!controller) return;
    if (engine.engineAutoUpdate && !options.analysisReplayActive && (!board.uciAnalysisLoaded || options.broadcastActive) && !game.clock?.gameState) {
      // The broadcast's authoritative move list stays at the live tip. Selecting
      // an older move evaluates just its prefix, without altering the PGN feed.
      const selectedPly = options.broadcastActive ? options.broadcastSelectedPly : null;
      if (options.broadcastActive) {
        engine.setEngineEval(null);
        engine.setEngineEvaluationPly(null);
        engine.setLiveEvaluationBar(null);
      }
      void ensureLiveEvaluationPosition().then((position) => {
        if (!position || !engine.engineAutoUpdateRef.current || options.analysisReplayActiveRef.current
          || (board.uciAnalysisLoadedRef.current && !options.broadcastActive) || game.gameEndStateRef.current) return;
        const target = selectedPly === null ? position : {
          ...position,
          uciMoves: position.uciMoves.slice(0, Math.min(selectedPly, position.uciMoves.length)),
        };
        void controller.start(target);
      });
    } else {
      controller.suspend();
      engine.setLiveEvaluationBar(null);
      if (game.clock?.gameState) {
        engine.setEvalError(null);
        engine.setIsLoadingEval(false);
      }
    }
    return () => controller.suspend();
  }, [engine.engineAutoUpdate, options.analysisReplayActive, board.uciAnalysisLoaded, options.broadcastActive, options.broadcastSelectedPly, game.clock?.gameState]);

  useEffect(() => {
    const controller = engine.liveEvaluationControllerRef.current;
    return () => { controller?.dispose(); };
  }, []);

  return {
    ensureLiveEvaluationPosition,
    stopLiveEvaluation,
    toggleEngineAutoUpdate,
    loadEngineConfigs,
    handleEngineConfigOverviewChange,
  };
}

export type ChessLiveEvaluation = ReturnType<typeof useChessLiveEvaluation>;
