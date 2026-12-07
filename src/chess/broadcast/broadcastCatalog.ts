import { requestJson } from "../api/httpClient";

export interface LichessBroadcastRound {
  id: string;
  name: string;
  ongoing: boolean;
  startsAt: number;
  pgnUrl: string;
}

export interface LichessBroadcast {
  name: string;
  url: string;
  defaultRoundId: string;
  rounds: LichessBroadcastRound[];
}

export function fetchLichessBroadcastCatalog(): Promise<LichessBroadcast[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  return requestJson<LichessBroadcast[]>("/api/broadcast/catalog", {
    signal: controller.signal,
    cache: "no-store",
  }).finally(() => clearTimeout(timeout));
}
