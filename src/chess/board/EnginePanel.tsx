import SettingsManager from "../../SettingsManager";
import { useI18n } from "../../i18n/I18nProvider";
import EngineLineExplorer from "../engine/EngineLineExplorer";
import EvaluationHistoryChart from "../evaluation/EvaluationHistoryChart";
import { activeEvaluationBarValue } from "../evaluation/evaluationBar";
import { visibleLiveEvaluationError } from "../evaluation/liveEvaluationError";
import type { EnginePanelActions, EnginePanelState } from "./chessBoardViewTypes";
import "./EnginePanel.css";

interface EnginePanelProps {
  engine: EnginePanelState;
  actions: EnginePanelActions;
}

export default function EnginePanel({ engine, actions }: EnginePanelProps) {
  const { t } = useI18n();
  const liveBarValue = activeEvaluationBarValue(
    engine.engineAutoUpdate,
    engine.liveEvaluationBar,
  );
  const analysisBarValue = activeEvaluationBarValue(
    engine.analysisEvaluationEnabled,
    engine.analysisEvaluation?.bar,
  );
  const liveDisplayBarValue = liveBarValue ?? 0.5;
  const analysisDisplayBarValue = analysisBarValue ?? 0.5;
  const evalError = visibleLiveEvaluationError(
    engine.evalError,
    engine.clock?.gameState,
  );

  return (
    <section className={`engine-panel${engine.showSettings ? " engine-settings-open" : ""}`}>
      <div className="engine-panel-main">
        {!engine.analysisReplayActive && (!engine.uciAnalysisLoaded || engine.broadcastActive) && (
          <button
            type="button"
            className={[
              "engine-bar-wrapper",
              engine.engineAutoUpdate ? "engine-bar-enabled" : "engine-bar-disabled",
              liveBarValue == null ? "engine-bar-no-result" : "engine-bar-has-result",
              engine.boardOrientation === "black" ? "engine-bar-black-bottom" : "",
            ].filter(Boolean).join(" ")}
            onClick={actions.toggleEngineAutoUpdate}
            aria-pressed={engine.engineAutoUpdate}
            aria-label={engine.engineAutoUpdate
              ? t("game.disableEvaluationEngine")
              : t("game.enableEvaluationEngine")}
            title={engine.engineAutoUpdate
              ? t("game.disableEvaluationEngine")
              : `${t("game.enableEvaluationEngine")} · 0.0`}
          >
            <>
              <div className="engine-bar-white" style={{ height: `${liveDisplayBarValue * 100}%` }} />
              <div className="engine-bar-black" style={{ height: `${(1 - liveDisplayBarValue) * 100}%` }} />
            </>
          </button>
        )}

        {engine.analysisReplayActive && engine.analysisReplayFinished && (
          <button
            type="button"
            className={[
              "engine-bar-wrapper",
              engine.analysisEvaluationEnabled ? "engine-bar-enabled" : "engine-bar-disabled",
              analysisBarValue == null ? "engine-bar-no-result" : "engine-bar-has-result",
              engine.boardOrientation === "black" ? "engine-bar-black-bottom" : "",
            ].filter(Boolean).join(" ")}
            onClick={actions.toggleAnalysisEvaluation}
            aria-pressed={engine.analysisEvaluationEnabled}
            disabled={!engine.analysisSelectedPosition}
            aria-label={engine.analysisEvaluationEnabled
              ? t("game.disableAnalysisEvaluation")
              : t("game.enableAnalysisEvaluation")}
            title={!engine.analysisSelectedPosition
              ? t("game.selectMoveEvaluation")
              : engine.analysisEvaluationEnabled
                ? t("game.disableEvaluationEngine")
                : engine.analysisVariationMoves.length > 0
                  ? t("game.enableEvaluationVariation")
                  : t("game.enableEvaluationSelectedMove")}
          >
            <>
              <div className="engine-bar-white" style={{ height: `${analysisDisplayBarValue * 100}%` }} />
              <div className="engine-bar-black" style={{ height: `${(1 - analysisDisplayBarValue) * 100}%` }} />
            </>
          </button>
        )}

        <div className="engine-content-column">
          {engine.showSettings && <>
            <SettingsManager
              overview={engine.engineConfigOverview}
              uiPreferences={engine.uiPreferences}
              onOverviewChange={actions.onEngineConfigOverviewChange}
              onUiPreferencesChange={actions.updateUiPreferences}
              onClose={actions.closeSettings}
            />
            {engine.engineConfigLoadError && <div className="engine-error">{engine.engineConfigLoadError}</div>}
          </>}

          <div className="engine-primary-content">
          {engine.analysisReplayActive ? engine.analysisContent
            : engine.uciAnalysisLoaded && !engine.broadcastActive ? <div className="engine-placeholder-text">{t("analysis.analyzeTitle")}</div>
              : <>
                {evalError && <div className="engine-error">{t("common.error")}: {evalError}</div>}
                {engine.engineAutoUpdate && !engine.clock?.gameState && (
                  <div className="game-evaluation-content">
                    <EvaluationHistoryChart
                      title={t("evaluation.history")}
                      points={engine.engineEvaluationHistory}
                      totalPlies={engine.gameEvaluationTotalPlies}
                      minimumVisiblePlies={40}
                      resetScale={engine.engineEvaluationHistory.length === 0}
                      ariaLabel={t("evaluation.history")}
                      className="game-evaluation-history"
                    />
                    {engine.engineEval?.lines.length
                      ? <EngineLineExplorer
                          evaluation={engine.engineEval}
                          resetKey={engine.engineEval.lines[0]?.positions?.[0] ?? null}
                          variant="game"
                          orientation={engine.boardOrientation}
                          boardTitle={t("analysis.evaluationContinuation")}
                          linesTitle={t("analysis.variationsInfinite")}
                          engineNameFallback={t("analysis.evaluationEngine")}
                          depthLabel={(depth) => t("analysis.searchDepth", { depth })}
                          boardUnavailableText={t("analysis.evaluationBoardUnavailable")}
                          animateVariations={engine.uiPreferences.animateEngineVariations}
                          animationIntervalMs={
                            engine.uiPreferences.engineVariationAnimationIntervalMs
                          }
                        />
                      : <div className="engine-empty game-evaluation-empty">
                          {t("analysis.noEngineLines")}
                        </div>}
                  </div>
                )}
              </>}
          </div>
        </div>
      </div>
    </section>
  );
}
