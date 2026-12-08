import { useState } from "react";
import type { UciGameResponse } from "./chess/types";
import { broadcastMoveSound } from "./chess/broadcast/broadcastMoveSound";
import { useComputerMoves } from "./chess/game/useComputerMoves";
import { useAnalysisController } from "./chess/analysis/useAnalysisController";
import { useBoardInteraction } from "./chess/board/useBoardInteraction";
import { useChessBoardState } from "./chess/board/useChessBoardState";
import { mapPositionStringToLocalPieces } from "./chess/board/positionUtils";
import { useChessEngineState } from "./chess/board/useChessEngineState";
import { useChessGameState } from "./chess/board/useChessGameState";
import { useChessLiveEvaluation } from "./chess/board/useChessLiveEvaluation";
import { useChessMoveFlow } from "./chess/board/useChessMoveFlow";
import { useChessGameLifecycle } from "./chess/board/useChessGameLifecycle";
import { useChessRuntimeBridges } from "./chess/board/useChessRuntimeBridges";
import ChessBoardContainer from "./chess/board/ChessBoardContainer";
import type { UiPreferencesController } from "./chess/settings/useUiPreferences";

interface ChessBoardProps {
  uiPreferences: UiPreferencesController;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({ uiPreferences }) => {
  const [broadcastActive, setBroadcastActive] = useState(false);
  const [broadcastDialogOpen, setBroadcastDialogOpen] = useState(false);
  const [broadcastFollowing, setBroadcastFollowing] = useState(true);
  const [broadcastSelectedPly, setBroadcastSelectedPly] = useState<number | null>(null);
  const [broadcastStopSignal, setBroadcastStopSignal] = useState(0);
  function stopBroadcast() {
    setBroadcastActive(false);
    setBroadcastDialogOpen(false);
    setBroadcastSelectedPly(null);
    setBroadcastStopSignal((value) => value + 1);
  }
  const board = useChessBoardState();
  const engine = useChessEngineState(
    uiPreferences.preferences.liveEvaluationSource,
  );
  const game = useChessGameState();

  const {
    moveRuntimeRef,
    liveRuntimeRef,
    lifecycleRuntimeRef,
    analysisInteractionRef,
  } = useChessRuntimeBridges();

  const computer = useComputerMoves({
    currentSideToMove: game.clock?.sideToMove,
    onMove: (data) => moveRuntimeRef.current.handleComputerMove(data),
    onGameEnd: (state) => moveRuntimeRef.current.handleGameEndState(state),
    onRefreshClock: async () => { await lifecycleRuntimeRef.current.loadClock(); },
    onSynchronize: () => moveRuntimeRef.current.synchronizeAfterMoveSequence(),
    onError: board.setLoadError,
    onRecoverAfterSequenceError: async () => {
      await moveRuntimeRef.current.loadBoardFromBackend();
      await lifecycleRuntimeRef.current.loadClock();
    },
  });

  const interaction = useBoardInteraction({
    pieces: board.pieces,
    boardOrientation: board.boardOrientation,
    clock: game.clock,
    uciAnalysisLoaded: board.uciAnalysisLoaded,
    isLoadingMoves: board.isLoadingMoves,
    isComputerThinking: computer.isComputerThinking,
    isSideComputerControlled: computer.isSideComputerControlled,
    getAnalysisContext: () => analysisInteractionRef.current,
    loadPossibleMoves: (from) => moveRuntimeRef.current.loadPossibleMoves(from),
    performBoardMove: (from, to, promotion) => moveRuntimeRef.current.performBoardMove(from, to, promotion),
    performMove: (from, to, promotion, options) => moveRuntimeRef.current.performMove(from, to, promotion, options),
    animateMoveLocally: (from, to, promotion, position) => moveRuntimeRef.current.animateMoveLocally(from, to, promotion, position),
    loadBoardFromBackend: () => moveRuntimeRef.current.loadBoardFromBackend(),
  });

  const analysis = useAnalysisController({
    engineConfigOverview: engine.engineConfigOverview,
    engineRuntimeAssignments: engine.engineRuntimeAssignments,
    engineEval: engine.engineEval,
    debugMode: engine.debugMode,
    setEngineEval: engine.setEngineEval,
    setPieces: board.setPieces,
    setLastMove: board.setLastMove,
    moves: board.moves,
    clock: game.clock,
    uciAnalysisLoaded: board.uciAnalysisLoaded,
    whiteComputerEnabled: computer.whiteComputerEnabled,
    blackComputerEnabled: computer.blackComputerEnabled,
    disablePlayerEngines: computer.disablePlayerEngines,
    stopLiveEvaluation: () => liveRuntimeRef.current.stopLiveEvaluation(),
    setEngineAutoUpdate: engine.setEngineAutoUpdate,
    setLiveEvaluationBar: engine.setLiveEvaluationBar,
    setShowGameEndDialog: game.setShowGameEndDialog,
    setShowSettings: engine.setShowSettings,
    showGameSettingsDialog: game.showGameSettingsDialog,
    showSettings: engine.showSettings,
    showChessDatabaseDialog: engine.showChessDatabaseDialog,
    setSelectedSquare: interaction.setSelectedSquare,
    updatePossibleTargets: interaction.updatePossibleTargets,
    resetBoardInteraction: interaction.resetBoardInteraction,
    setHoverPreview: board.setHoverPreview,
    setPromotionContext: interaction.setPromotionContext,
    promotionContext: interaction.promotionContext,
    setIsLoadingMoves: board.setIsLoadingMoves,
    setLoadError: board.setLoadError,
    animateMoveLocally: (from, to, promotion, position) => moveRuntimeRef.current.animateMoveLocally(from, to, promotion, position),
    playGameSound: (sound) => moveRuntimeRef.current.playGameSound(sound),
  });

  analysisInteractionRef.current = {
    replayActive: analysis.analysisReplayActive,
    replayActiveCurrent: analysis.analysisReplayActiveRef.current,
    replayFinished: analysis.analysisReplayFinished,
    selectedPosition: analysis.analysisSelectedPosition,
    variationMoveCount: analysis.analysisVariationMovesRef.current.length,
    variationGameState: analysis.analysisVariationGameState,
    replayRunning: analysis.isAnalysisReplayRunning,
  };

  const live = useChessLiveEvaluation({
    board,
    engine,
    game,
    analysisReplayActive: analysis.analysisReplayActive,
    broadcastActive,
    broadcastSelectedPly,
    analysisReplayActiveRef: analysis.analysisReplayActiveRef,
    setAnalysisSettings: analysis.setAnalysisSettings,
  });
  liveRuntimeRef.current = live;

  const move = useChessMoveFlow({
    board,
    engine,
    game,
    analysis: {
      replayActiveRef: analysis.analysisReplayActiveRef,
      replayFinished: analysis.analysisReplayFinished,
      selectedPosition: analysis.analysisSelectedPosition,
      variationMovesRef: analysis.analysisVariationMovesRef,
      performVariationMove: analysis.performAnalysisVariationMove,
      restoreAnnotations: analysis.restoreAnnotations,
    },
    requestComputerMoveIfEnabled: computer.requestComputerMoveIfEnabled,
    loadClock: () => lifecycleRuntimeRef.current.loadClock(),
    setSelectedSquare: interaction.setSelectedSquare,
    updatePossibleTargets: interaction.updatePossibleTargets,
    stopLiveEvaluation: live.stopLiveEvaluation,
  });
  moveRuntimeRef.current = move;

  const lifecycle = useChessGameLifecycle({
    board,
    engine,
    game,
    analysis: {
      replayActiveRef: analysis.analysisReplayActiveRef,
      restoreAnnotations: analysis.restoreAnnotations,
      restoreGameMetadata: analysis.restoreGameMetadata,
      restoreReplayAfterReload: analysis.restoreAnalysisReplayAfterReload,
      setImportedPlayers: analysis.setImportedPlayers,
      setShowSettingsDialog: analysis.setShowAnalysisSettingsDialog,
      stopEvaluation: analysis.stopAnalysisEvaluation,
      resetState: analysis.resetAnalysisState,
      resetAnnotations: analysis.resetAnnotations,
      setWhitePlayerName: analysis.setAnalysisWhitePlayerName,
      setBlackPlayerName: analysis.setAnalysisBlackPlayerName,
    },
    whiteComputerEnabled: computer.whiteComputerEnabled,
    blackComputerEnabled: computer.blackComputerEnabled,
    disablePlayerEngines: computer.disablePlayerEngines,
    requestComputerMoveIfEnabled: computer.requestComputerMoveIfEnabled,
    stopLiveEvaluation: live.stopLiveEvaluation,
    loadEngineConfigs: live.loadEngineConfigs,
    synchronizeAfterMoveSequence: move.synchronizeAfterMoveSequence,
    resetBoardInteraction: interaction.resetBoardInteraction,
    loadBoardFromBackend: move.loadBoardFromBackend,
    onGameReplacement: stopBroadcast,
  });
  lifecycleRuntimeRef.current = lifecycle;

  function flipBoardOrientation() {
    board.setBoardOrientation((current) => current === "white" ? "black" : "white");
    interaction.resetBoardInteraction();
    board.setHoverPreview(null);
    board.setHoverAnnotationText(null);
  }

  return <ChessBoardContainer
    board={board}
    engine={engine}
    game={game}
    analysis={analysis}
    interaction={interaction}
    live={live}
    move={move}
    lifecycle={lifecycle}
    computer={computer}
    uiPreferences={uiPreferences}
    flipBoardOrientation={flipBoardOrientation}
    broadcast={{
      active: broadcastActive,
      dialogOpen: broadcastDialogOpen,
      openDialog: () => setBroadcastDialogOpen(true),
      closeDialog: () => setBroadcastDialogOpen(false),
      following: broadcastFollowing,
      selectedPly: broadcastSelectedPly,
      setSelectedPly: setBroadcastSelectedPly,
      onFollowingChange: (follow: boolean) => {
        setBroadcastFollowing(follow);
        if (follow) {
          setBroadcastSelectedPly(null);
          // Resume the latest cached broadcast board immediately. The next
          // network poll must not be required to restore the visible position.
          const latestRow = board.moves.at(-1);
          const lastIsWhite = !latestRow?.blackUci;
          const position = lastIsWhite ? latestRow?.whitePosition : latestRow?.blackPosition;
          const uci = lastIsWhite ? latestRow?.whiteUci : latestRow?.blackUci;
          if (position?.length === 64) board.setPieces(mapPositionStringToLocalPieces(position));
          board.setLastMove(uci && uci.length >= 4 ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null);
        }
        // Pausing the broadcast must not switch off the evaluation engine.
      },
      stopSignal: broadcastStopSignal,
      onActiveChange: setBroadcastActive,
      onGame: async (imported: UciGameResponse, initial: boolean) => {
        const sound = broadcastMoveSound(board.latestMovePlyRef.current, imported, initial);
        await lifecycle.applyBroadcastGame(imported, initial);
        setBroadcastSelectedPly(null);
        if (sound) void move.playGameSound(sound);
      },
      stop: stopBroadcast,
    }}
  />;
};
