import { useEffect, type ChangeEvent } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import { reportBrowserDiagnostic } from "../diagnostics/browserDiagnostics";
import type { ChessDatabaseLoadedGame } from "../database/chessDatabaseTypes";
import { formatPlayerDisplayName, formatTimeControlFromSettings } from "../game/gameFormatters";
import { projectGameState, type GameStateProjectionSource } from "../game/gameStateProjection";
import { sameLiveEvaluationPosition } from "../evaluation/liveEvaluationUtils";
import { transitionBoardPosition, type BoardPositionTransition } from "./pieceTransitions";
import { createNewGame, exportPgn, fetchClock, fetchGameSettings, fetchGameSnapshot, importPgn } from "../api/gameApi";
import { fetchOpenings } from "../api/openingApi";
import { terminateBackend, terminateDevelopmentFrontend } from "../api/programApi";
import type { ClockState, GameAnnotation, GameSettings, UciGameResponse } from "../types";
import type { ChessBoardState } from "./useChessBoardState";
import type { ChessEngineState } from "./useChessEngineState";
import type { ChessGameState } from "./useChessGameState";

interface AnalysisBridge {
  replayActiveRef: { current: boolean };
  restoreAnnotations: (annotations: GameAnnotation[] | null | undefined) => void;
  restoreGameMetadata: (
    tags: Record<string, string> | null | undefined,
    available: boolean,
    standardStartingPosition?: boolean | null,
  ) => void;
  restoreReplayAfterReload: (moves: UciGameResponse["moves"]) => Promise<void>;
  setImportedPlayers: (white: string | null | undefined, black: string | null | undefined, totalPlies: number) => void;
  setShowSettingsDialog: (value: boolean) => void;
  stopEvaluation: () => Promise<void>;
  resetState: () => void;
  resetAnnotations: () => void;
  setWhitePlayerName: (value: string | null) => void;
  setBlackPlayerName: (value: string | null) => void;
}

interface Options {
  board: ChessBoardState;
  engine: ChessEngineState;
  game: ChessGameState;
  analysis: AnalysisBridge;
  whiteComputerEnabled: boolean;
  blackComputerEnabled: boolean;
  disablePlayerEngines: () => Promise<void>;
  requestComputerMoveIfEnabled: (sideToMove: string | null | undefined) => Promise<unknown>;
  stopLiveEvaluation: () => Promise<void>;
  loadEngineConfigs: () => Promise<unknown>;
  synchronizeAfterMoveSequence: () => Promise<void>;
  resetBoardInteraction: () => void;
  loadBoardFromBackend: () => Promise<void>;
  onGameReplacement?: () => void;
}

export function useChessGameLifecycle(options: Options) {
  const { board, engine, game, analysis } = options;
  const { t } = useI18n();

  function applyBoardProjection(source: GameStateProjectionSource, moveTransition?: BoardPositionTransition) {
    const projection = projectGameState(source);
    board.liveEvaluationPositionRef.current = projection.liveEvaluationPosition;
    board.latestMovePlyRef.current = projection.latestPly;
    board.setMoves(projection.moveRows);
    board.setPieces(moveTransition
      ? (pieces) => transitionBoardPosition(pieces, moveTransition)
      : projection.pieces);
    board.setLastMove(projection.lastMove);
    return projection;
  }

  async function stopActiveGameRuntime() {
    await options.disablePlayerEngines();
    await options.stopLiveEvaluation();
    await analysis.stopEvaluation();
  }

  async function loadClock(): Promise<ClockState | null> {
    if (board.uciAnalysisLoadedRef.current) return null;
    try {
      const data = await fetchClock();
      game.setClock(data);
      if (data.gameState) {
        game.setGameEndState(data.gameState);
        if (!analysis.replayActiveRef.current) game.setShowGameEndDialog(true);
      } else game.setGameEndState(null);
      game.setClockError(null);
      return data;
    } catch (error) {
      console.error("[loadClock] error", error);
      game.setClockError(t("game.clockLoadFailed"));
      return null;
    }
  }

  async function loadCurrentGameSnapshot() {
    try {
      const snapshot = await fetchGameSnapshot();
      const gameData = snapshot.game;
      const projection = applyBoardProjection(gameData);
      analysis.restoreAnnotations(gameData.annotations);
      const imported = Boolean(snapshot.importedAnalysisGame);
      analysis.restoreGameMetadata(
        gameData.pgnTags,
        imported,
        imported ? gameData.standardStartingPosition ?? null : null,
      );
      board.setUciAnalysisLoaded(imported);
      if (imported) {
        game.setClock(null);
        engine.setEngineAutoUpdate(false);
        engine.setEngineEval(null);
        engine.resetEngineEvaluationHistory();
        engine.setLiveEvaluationBar(null);
        analysis.setImportedPlayers(
          formatPlayerDisplayName(gameData.whitePlayerName, "White"),
          formatPlayerDisplayName(gameData.blackPlayerName, "Black"),
          gameData.totalPlies ?? projection.moves.length,
        );
      }
      await analysis.restoreReplayAfterReload(projection.moves);
      return snapshot;
    } catch (error) {
      console.error("[loadCurrentGameSnapshot] error", error);
      board.setLoadError(t("game.restoreFailed"));
      await options.loadBoardFromBackend();
      return null;
    }
  }

  async function loadGameSettings() {
    try {
      game.setGameSettings(await fetchGameSettings());
      game.setGameSettingsError(null);
    } catch (error) {
      console.error("[loadGameSettings] error", error);
      game.setGameSettingsError(t("game.settingsLoadFailed"));
    }
  }

  async function loadOpenings() {
    try {
      game.setOpenings(await fetchOpenings());
    } catch (error) {
      console.error("[loadOpenings] error", error);
      game.setGameSettingsError(t("openings.loadFailed"));
    }
  }

  function openGameSettingsDialog() {
    game.setGameSettingsError(null);
    game.setShowGameEndDialog(false);
    void loadOpenings();
    game.setShowGameSettingsDialog(true);
  }

  async function terminateProgram() {
    if (!window.confirm("Terminate Program?\n\nThe chess server and, in development mode, the frontend server will be stopped.")) return;
    engine.setIsTerminatingProgram(true);
    board.setLoadError(null);
    try {
      await terminateBackend();
      if (import.meta.env.DEV) {
        try { await terminateDevelopmentFrontend(); }
        catch (error) { console.warn("[terminateProgram] frontend dev server termination failed", error); }
      }
      window.setTimeout(() => window.location.replace("about:blank"), 100);
    } catch (error) {
      console.error("[terminateProgram] error", error);
      engine.setIsTerminatingProgram(false);
      board.setLoadError(t("program.terminateFailed"));
    }
  }

  async function saveUciGame() {
    try {
      board.setLoadError(null);
      const blob = await exportPgn(options.whiteComputerEnabled, options.blackComputerEnabled);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "game.pgn";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("[saveUciGame] error", error);
      board.setLoadError(t("game.savePgnFailed"));
    }
  }

  function openUciFilePicker() { game.uciFileInputRef.current?.click(); }

  async function applyImportedGame(imported: UciGameResponse | ChessDatabaseLoadedGame, openAnalysisSettings = true) {
    if (openAnalysisSettings) options.onGameReplacement?.();
    board.setIsLoadingMoves(true);
    try {
      board.setLoadError(null);
      game.setShowGameEndDialog(false);
      game.setShowGameSettingsDialog(false);
      analysis.setShowSettingsDialog(false);
      options.resetBoardInteraction();
      board.setHoverPreview(null);
      await stopActiveGameRuntime();
      engine.setEngineAutoUpdate(false);
      engine.setEngineEval(null);
      engine.resetEngineEvaluationHistory();
      engine.setLiveEvaluationBar(null);
      analysis.resetState();
      const projection = applyBoardProjection(imported);
      analysis.restoreAnnotations("annotations" in imported ? imported.annotations : undefined);
      analysis.restoreGameMetadata(
        "pgnTags" in imported ? imported.pgnTags : undefined,
        true,
        imported.standardStartingPosition ?? null,
      );
      board.setUciAnalysisLoaded(true);
      analysis.setImportedPlayers(
        formatPlayerDisplayName(imported.whitePlayerName, "White"),
        formatPlayerDisplayName(imported.blackPlayerName, "Black"),
        imported.totalPlies ?? projection.moves.length,
      );
      game.setGameEndState(null);
      analysis.setShowSettingsDialog(openAnalysisSettings);
    } finally {
      board.setIsLoadingMoves(false);
    }
  }


  /**
   * Keeps broadcast refreshes out of the expensive regular PGN import path.
   * In particular, do not reset analysis state or open analysis settings after
   * each new move. The backend has already selected the ephemeral game.
   */
  async function applyBroadcastGame(imported: UciGameResponse, initial: boolean) {
    if (initial) {
      await applyImportedGame(imported, false);
      engine.setEngineAutoUpdate(true);
      return;
    }
    const previousPosition = board.liveEvaluationPositionRef.current;
    const previousPly = board.latestMovePlyRef.current;
    const latest = imported.moves?.at(-1);
    const previousMove = imported.moves?.at(-2);
    // Animate only one newly received move. Initial loads and missed-move
    // catchups use the authoritative snapshot without a misleading jump.
    const transition: BoardPositionTransition | undefined =
      (imported.totalPlies ?? imported.moves?.length ?? 0) === previousPly + 1
      && latest !== undefined && latest.uci.length >= 4 && latest.position?.length === 64
      && (previousMove?.position?.length === 64 || previousPly === 0)
        ? {
            moveFrom: latest.uci.slice(0, 2),
            moveTo: latest.uci.slice(2, 4),
            targetPosition: latest.position,
            reverse: false,
            sourcePosition: previousMove?.position,
          }
        : undefined;
    const projection = applyBoardProjection(imported, transition);
    analysis.restoreAnnotations(imported.annotations);
    analysis.restoreGameMetadata(imported.pgnTags, true, imported.standardStartingPosition ?? null);
    analysis.setImportedPlayers(
      formatPlayerDisplayName(imported.whitePlayerName, "White"),
      formatPlayerDisplayName(imported.blackPlayerName, "Black"),
      imported.totalPlies ?? projection.moves.length,
    );
    if (engine.engineAutoUpdateRef.current && projection.liveEvaluationPosition
        && !sameLiveEvaluationPosition(previousPosition, projection.liveEvaluationPosition)) {
      // A stalled engine/worker must never block the next broadcast poll.
      const position = projection.liveEvaluationPosition;
      reportBrowserDiagnostic("EVALUATION_POSITION_START", `plies=${position.uciMoves.length}`);
      const started = Date.now();
      try {
        const update = engine.liveEvaluationControllerRef.current?.updatePosition(position);
        if (update) {
          const slowTimer = window.setTimeout(() => {
            reportBrowserDiagnostic("EVALUATION_POSITION_SLOW",
              `plies=${position.uciMoves.length} elapsedMs=${Date.now() - started}`);
          }, 8_000);
          void update.then(
            () => {
              window.clearTimeout(slowTimer);
              reportBrowserDiagnostic("EVALUATION_POSITION_OK",
                `plies=${position.uciMoves.length} elapsedMs=${Date.now() - started}`);
            },
            (error: unknown) => {
              window.clearTimeout(slowTimer);
              console.warn("[applyBroadcastGame] evaluation update failed", error);
              reportBrowserDiagnostic("EVALUATION_POSITION_ERROR",
                `plies=${position.uciMoves.length} elapsedMs=${Date.now() - started} type=${error instanceof Error ? error.name : "unknown"}`);
            },
          );
        }
      } catch (error) {
        console.warn("[applyBroadcastGame] evaluation update failed", error);
        reportBrowserDiagnostic("EVALUATION_POSITION_ERROR",
          `plies=${position.uciMoves.length} type=${error instanceof Error ? error.name : "unknown"}`);
      }
    }
  }

  async function handleUciFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const hadImportedGame = board.uciAnalysisLoadedRef.current;
    event.target.value = "";
    if (!file) return;
    try {
      board.setIsLoadingMoves(true);
      board.setLoadError(null);
      await applyImportedGame(await importPgn(await file.text()));
    } catch (error) {
      console.error("[handleUciFileSelected] error", error);
      board.setUciAnalysisLoaded(hadImportedGame);
      board.setLoadError(error instanceof Error ? error.message : t("game.loadPgnFailed"));
    } finally {
      board.setIsLoadingMoves(false);
    }
  }

  async function startNewGame(settings: GameSettings) {
    options.onGameReplacement?.();
    try {
      board.setIsLoadingMoves(true);
      game.setIsStartingNewGame(true);
      board.setLoadError(null);
      game.setGameSettingsError(null);
      await stopActiveGameRuntime();
      analysis.resetState();
      analysis.setWhitePlayerName(null);
      analysis.setBlackPlayerName(null);
      analysis.resetAnnotations();
      const applied = await createNewGame(settings);
      const freshSnapshot = await fetchGameSnapshot();
      const freshGame = freshSnapshot.game;
      applyBoardProjection({
        ...freshGame,
        startingPositionId:
          freshGame.startingPositionId ?? applied.startingPositionId ?? 518,
      });
      game.setGameSettings(applied);
      board.setUciAnalysisLoaded(false);
      options.resetBoardInteraction();
      board.setHoverPreview(null);
      game.setShowGameEndDialog(false);
      game.setGameEndState(null);
      game.setShowGameSettingsDialog(false);
      engine.setEngineEval(null);
      engine.resetEngineEvaluationHistory();
      engine.setLiveEvaluationBar(null);
      const initialSideToMove = freshGame.sideToMove ?? "white";
      game.setClock({
        whiteTime: applied.timeForEachPlayerSeconds,
        blackTime: applied.timeForEachPlayerSeconds,
        sideToMove: initialSideToMove, whiteRunning: false, blackRunning: false, gameState: null,
        timeControl: formatTimeControlFromSettings(applied),
        whitePlayerName: null, blackPlayerName: null,
        whitePlayerEngineName: null, blackPlayerEngineName: null,
      });
      await options.requestComputerMoveIfEnabled(initialSideToMove);
      await options.synchronizeAfterMoveSequence();
    } catch (error) {
      console.error("[startNewGame] error", error);
      game.setGameSettingsError(t("game.startFailed"));
    } finally {
      game.setIsStartingNewGame(false);
      board.setIsLoadingMoves(false);
    }
  }

  useEffect(() => {
    void options.loadEngineConfigs();
    void loadGameSettings();
    void loadOpenings();
    void loadCurrentGameSnapshot().then((snapshot) => {
      if (!snapshot?.importedAnalysisGame) void loadClock();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (board.uciAnalysisLoaded) return;
    const intervalId = window.setInterval(() => { void loadClock(); }, 500);
    return () => window.clearInterval(intervalId);
  }, [board.uciAnalysisLoaded]);

  return {
    loadClock, openGameSettingsDialog, terminateProgram, saveUciGame, openUciFilePicker,
    applyImportedGame, applyBroadcastGame, handleUciFileSelected, startNewGame,
  };
}

export type ChessGameLifecycle = ReturnType<typeof useChessGameLifecycle>;
