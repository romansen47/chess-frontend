import { useEffect, useState } from "react";
import "./RuntimeDiagnosticsDialog.css";

interface DiagnosticStatus {
  file: string;
  lastSample: string;
  lastSampleEpochMillis: number;
  recentEvents?: string[];
}

/** Debug-mode-only inspector; the durable log itself lives on the server. */
export default function RuntimeDiagnosticsDialog({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<DiagnosticStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function read() {
      try {
        const response = await fetch("/api/program/diagnostics", { cache: "no-store" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const snapshot = await response.json() as DiagnosticStatus;
        if (!cancelled) {
          setStatus(snapshot);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Diagnostics unavailable");
        }
      }
    }
    void read();
    const timer = window.setInterval(() => { void read(); }, 2_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  return <div className="runtime-diagnostics-backdrop">
    <section className="runtime-diagnostics-dialog" role="dialog" aria-modal="true" aria-label="CAT runtime diagnostics">
      <h2>CAT-Diagnose (DebugMode)</h2>
      <p>Die Messungen werden alle zwei Sekunden auf dem Server gespeichert und bleiben bei Verbindungsverlust erhalten.</p>
      <p><strong>Protokoll:</strong> <code>{status?.file ?? "Noch nicht verfügbar"}</code></p>
      <p><strong>Letzte Messung:</strong> {status?.lastSampleEpochMillis
        ? new Date(status.lastSampleEpochMillis).toLocaleString()
        : "–"}</p>
      <pre>{status?.lastSample ?? "Lese Diagnosedaten…"}</pre>
      <h3>Letzte Ereignisse (Server und Browser)</h3>
      <pre>{status?.recentEvents?.slice(-30).join("\\n") || "Noch keine Ereignisse"}</pre>
      {error && <p role="alert">Server nicht erreichbar: {error}. Die letzte Messung bleibt angezeigt.</p>}
      <p>Bei einem vollständigen Rechnerstillstand zusätzlich <code>scripts/monitor-cat.ps1</code> auf dem Server starten.</p>
      <button className="top-engine-button" type="button" onClick={onClose}>Schließen</button>
    </section>
  </div>;
}
