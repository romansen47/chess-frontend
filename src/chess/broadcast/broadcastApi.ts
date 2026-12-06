import type { UciGameResponse } from "../types";
import { requestJson } from "../api/httpClient";

/** Bound stalled browser/backend HTTP calls so one request cannot suppress future polls. */
const REQUEST_TIMEOUT_MS = 12_000;

async function boundedRequest<T>(action: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await action(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** The backend enforces HTTPS/public-host rules and keeps optional tokens server-side. */
export function fetchBroadcastPgn(url: string): Promise<string> {
  return boundedRequest(async (signal) => {
    const response = await fetch(`/api/broadcast/pgn?url=${encodeURIComponent(url)}`, { signal });
    if (!response.ok) {
      throw new Error(`Broadcast download failed (HTTP ${response.status}): ${await response.text()}`);
    }
    return response.text();
  });
}

/** Ephemeral import: no database write for each incoming broadcast move. */
export function selectBroadcastGame(pgn: string, refresh = false): Promise<UciGameResponse> {
  return boundedRequest((signal) => requestJson<UciGameResponse>(
    `/api/broadcast/game?refresh=${refresh}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: pgn,
      signal,
    },
  ));
}
