import { useEffect, useState } from "react";
import LanguageSelector from "../../i18n/LanguageSelector";
import { useI18n } from "../../i18n/I18nProvider";
import { fetchEngineCapabilities } from "../api/engineCapabilitiesApi";
import { ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT, ENGINE_RUNTIME_ASSIGNMENTS_CHANGED_EVENT } from "../engine/engineRuntimeEvents";
import DataMenu from "./DataMenu";
import RuntimeDiagnosticsDialog from "./RuntimeDiagnosticsDialog";

interface ChessHeaderProps {
  analysisReplayActive: boolean;
  analysisReplayRunning: boolean;
  analysisReplayFinished: boolean;
  debugMode: boolean;
  uciAnalysisLoaded: boolean;
  terminatingProgram: boolean;
  onCancelAnalysis: () => void;
  onOpenAnalysis: () => void;
  onExportAnalysisPgn: () => void;
  onNewGame: () => void;
  onExportCurrentGame: () => void;
  onImportNewGame: () => void;
  onOpenDatabase: () => void;
  onTerminateProgram: () => void;
  onToggleSettings: () => void;
  onOpenBroadcast: () => void;
}

export default function ChessHeader({
  analysisReplayActive,
  analysisReplayRunning,
  analysisReplayFinished,
  debugMode,
  uciAnalysisLoaded,
  terminatingProgram,
  onCancelAnalysis,
  onOpenAnalysis,
  onExportAnalysisPgn,
  onNewGame,
  onExportCurrentGame,
  onImportNewGame,
  onOpenDatabase,
  onTerminateProgram,
  onToggleSettings,
  onOpenBroadcast,
}: ChessHeaderProps) {
  const { language, t } = useI18n();
  const analysisBusy = analysisReplayActive && !analysisReplayFinished;
  const [gameAnalysisAvailable, setGameAnalysisAvailable] = useState<boolean | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      document.title = "ChessAnalysisTool";
    });
    return () => window.cancelAnimationFrame(frame);
  }, [language]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const capabilities = await fetchEngineCapabilities();
        if (!cancelled) setGameAnalysisAvailable(capabilities.gameAnalysis.available);
      } catch {
        if (!cancelled) setGameAnalysisAvailable(false);
      }
    };
    // A native UCI capability probe starts engine executables. Never poll it:
    // only check on initial mount and when a profile/configuration changes.
    void refresh();
    window.addEventListener(ENGINE_RUNTIME_ASSIGNMENTS_CHANGED_EVENT, refresh);
    window.addEventListener(ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(ENGINE_RUNTIME_ASSIGNMENTS_CHANGED_EVENT, refresh);
      window.removeEventListener(ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT, refresh);
    };
  }, []);

  const analysisDisabled = gameAnalysisAvailable === false;
  const analysisUnavailableTitle = "Keine funktionsbereite native Engine für die Analyse verfügbar.";

  return (
    <>
    <header className="app-header">
      <h1 className="app-title" translate="no" aria-label="ChessAnalysisTool">
        <img className="app-title-logo" src="/favicon.png" alt="" aria-hidden="true" />
        <span className="app-title-name" aria-hidden="true">
          <span className="app-title-initial">C</span><span className="app-title-rest">hess</span>
          <span className="app-title-initial">A</span><span className="app-title-rest">nalysis</span>
          <span className="app-title-initial">T</span><span className="app-title-rest">ool</span>
        </span>
      </h1>

      <div className="top-engine-controls">
        {analysisReplayActive && analysisReplayRunning && (
          <button
            className="top-engine-button analysis-repeat"
            onClick={onCancelAnalysis}
            title={t("analysis.cancelRunningTitle")}
          >
            {t("analysis.cancelRunning")}
          </button>
        )}

        {analysisReplayActive && analysisReplayFinished && (
          <>
            <button
              className="top-engine-button analysis-repeat"
              onClick={onOpenAnalysis}
              title={analysisDisabled ? analysisUnavailableTitle : t("analysis.analyzeAgainTitle")}
              disabled={analysisDisabled}
            >
              {t("analysis.analyzeAgain")}
            </button>
            {debugMode && (
              <button
                className="top-engine-button analysis-export"
                onClick={onExportAnalysisPgn}
                title={t("analysis.exportPgnTitle")}
              >
                {t("analysis.exportPgn")}
              </button>
            )}
          </>
        )}

        {!analysisReplayActive && uciAnalysisLoaded && (
          <button
            className="top-engine-button analysis-repeat"
            onClick={onOpenAnalysis}
            title={analysisDisabled ? analysisUnavailableTitle : t("analysis.analyzeTitle")}
            disabled={analysisDisabled}
          >
            {t("analysis.analyze")}
          </button>
        )}

        <DataMenu
          disabled={terminatingProgram}
          actionsDisabled={analysisBusy}
          terminating={terminatingProgram}
          showAnalysisExport={analysisReplayActive && analysisReplayFinished && debugMode}
          onNewGame={onNewGame}
          onExportCurrentGame={onExportCurrentGame}
          onImportNewGame={onImportNewGame}
          onOpenDatabase={onOpenDatabase}
          onExportAnalysisPgn={onExportAnalysisPgn}
          onTerminateProgram={onTerminateProgram}
        />

        <button
          type="button"
          className="top-engine-button"
          onClick={onOpenBroadcast}
          disabled={terminatingProgram || analysisBusy}
          title="Open a Lichess or public PGN broadcast"
        >
          Live Broadcast
        </button>

        <button className="top-engine-button engine-settings" onClick={onToggleSettings} title={t("settings.title")}>
          {t("settings.title")}
        </button>

        {debugMode && <button className="top-engine-button" type="button"
          onClick={() => setShowDiagnostics(true)}>Diagnose</button>}

        <LanguageSelector />
      </div>
    </header>
    {showDiagnostics && <RuntimeDiagnosticsDialog onClose={() => setShowDiagnostics(false)} />}
  </>);
}
