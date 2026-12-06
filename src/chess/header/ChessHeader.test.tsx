// @vitest-environment jsdom
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChessHeader from "./ChessHeader";
import { fetchEngineCapabilities } from "../api/engineCapabilitiesApi";
import {
  ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT,
  ENGINE_RUNTIME_ASSIGNMENTS_CHANGED_EVENT,
} from "../engine/engineRuntimeEvents";

vi.mock("../../i18n/I18nProvider", () => ({
  useI18n: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("../../i18n/LanguageSelector", () => ({ default: () => null }));
vi.mock("./DataMenu", () => ({ default: () => null }));
vi.mock("./RuntimeDiagnosticsDialog", () => ({ default: () => null }));
vi.mock("../api/engineCapabilitiesApi", () => ({
  fetchEngineCapabilities: vi.fn(),
}));

const props = {
  analysisReplayActive: false,
  analysisReplayRunning: false,
  analysisReplayFinished: false,
  debugMode: false,
  uciAnalysisLoaded: true,
  terminatingProgram: false,
  onCancelAnalysis: vi.fn(),
  onOpenAnalysis: vi.fn(),
  onExportAnalysisPgn: vi.fn(),
  onNewGame: vi.fn(),
  onExportCurrentGame: vi.fn(),
  onImportNewGame: vi.fn(),
  onOpenDatabase: vi.fn(),
  onTerminateProgram: vi.fn(),
  onToggleSettings: vi.fn(),
  onOpenBroadcast: vi.fn(),
};

describe("ChessHeader engine availability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchEngineCapabilities).mockResolvedValue({
      whitePlayer: { available: true, configured: true, reason: "AVAILABLE" },
      blackPlayer: { available: true, configured: true, reason: "AVAILABLE" },
      evaluation: { available: true, configured: true, reason: "AVAILABLE" },
      gameAnalysis: { available: true, configured: true, reason: "AVAILABLE" },
    });
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("does not start new engine processes on a timer", async () => {
    const { unmount } = render(<ChessHeader {...props} />);
    await waitFor(() => expect(fetchEngineCapabilities).toHaveBeenCalledTimes(1));
    vi.useFakeTimers();
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(fetchEngineCapabilities).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("probes only after explicit configuration or runtime-profile changes", async () => {
    render(<ChessHeader {...props} />);
    await waitFor(() => expect(fetchEngineCapabilities).toHaveBeenCalledTimes(1));
    act(() => window.dispatchEvent(new Event(ENGINE_CONFIG_OVERVIEW_CHANGED_EVENT)));
    await waitFor(() => expect(fetchEngineCapabilities).toHaveBeenCalledTimes(2));
    act(() => window.dispatchEvent(new Event(ENGINE_RUNTIME_ASSIGNMENTS_CHANGED_EVENT)));
    await waitFor(() => expect(fetchEngineCapabilities).toHaveBeenCalledTimes(3));
  });
});
