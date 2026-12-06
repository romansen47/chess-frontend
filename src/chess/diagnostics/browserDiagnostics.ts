/**
 * Crash-survivable browser breadcrumbs. One initial probe keeps logging
 * disabled in normal runs; debug-mode events are persisted in the backend TSV.
 * No PGNs, URLs, engine paths or user-entered content are transmitted.
 */
let debugEnabled: Promise<boolean> | null = null;

function isDebugEnabled(): Promise<boolean> {
  if (debugEnabled === null) {
    debugEnabled = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2_000);
      try {
        const response = await fetch("/api/program/diagnostics", {
          signal: controller.signal,
          cache: "no-store",
        });
        return response.ok;
      } catch {
        return false;
      } finally {
        clearTimeout(timeout);
      }
    })();
  }
  return debugEnabled;
}

/** Never await diagnostics on the user-facing event path. */
export function reportBrowserDiagnostic(kind: string, detail: string): void {
  void isDebugEnabled().then((enabled) => {
    if (!enabled) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2_000);
    void fetch("/api/program/diagnostics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, detail: detail.slice(0, 300) }),
      signal: controller.signal,
      keepalive: true,
    }).catch(() => undefined).finally(() => clearTimeout(timeout));
  });
}
