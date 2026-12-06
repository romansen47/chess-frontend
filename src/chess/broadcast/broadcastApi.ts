import type { UciGameResponse } from "../types";
import { requestJson } from "../api/httpClient";

/** The backend enforces HTTPS/public-host rules and keeps optional tokens server-side. */
export async function fetchBroadcastPgn(url: string): Promise<string> {
  const response = await fetch(`/api/broadcast/pgn?url=${encodeURIComponent(url)}`);
  if (!response.ok) {
    throw new Error(`Broadcast download failed (HTTP ${response.status}): ${await response.text()}`);
  }
  return response.text();
}

/** Ephemeral import: no database write for each incoming broadcast move. */
export function selectBroadcastGame(pgn: string, refresh = false): Promise<UciGameResponse> {
  return requestJson<UciGameResponse>(`/api/broadcast/game?refresh=${refresh}`, {
    method: "POST",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: pgn,
  });
}
