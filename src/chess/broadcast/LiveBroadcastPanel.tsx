import { useEffect, useRef, useState } from "react";
import { fetchBroadcastPgn, selectBroadcastGame } from "./broadcastApi";
import { fetchLichessBroadcastCatalog, type LichessBroadcast } from "./broadcastCatalog";
import { reportBrowserDiagnostic } from "../diagnostics/browserDiagnostics";
import { splitBroadcastPgn, type BroadcastGame } from "./broadcastPgn";
import type { UciGameResponse } from "../types";
import "./LiveBroadcastPanel.css";

const POLL_INTERVAL_MS = 15_000;
const RATE_LIMIT_INTERVAL_MS = 60_000;

interface Props {
  onGame: (game: UciGameResponse, initial: boolean) => Promise<void>;
  onActiveChange: (active: boolean) => void;
  stopSignal: number;
  following: boolean;
  onFollowingChange: (following: boolean) => void;
  dialogOpen: boolean;
  onDialogClose: () => void;
}

export default function LiveBroadcastPanel({ onGame, onActiveChange, stopSignal, following, onFollowingChange, dialogOpen, onDialogClose }: Props) {
  const [urlInput, setUrlInput] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [games, setGames] = useState<BroadcastGame[]>([]);
  const [gameIndex, setGameIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState<LichessBroadcast[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogReload, setCatalogReload] = useState(0);
  const lastImportedRef = useRef<{ index: number; pgn: string } | null>(null);
  const onGameRef = useRef(onGame);
  onGameRef.current = onGame;

  function stop() {
    setUrl(null);
    setGames([]);
    setError(null);
    setBusy(false);
    onDialogClose();
    lastImportedRef.current = null;
    onActiveChange(false);
  }

  useEffect(() => {
    // Switching to a new local game, PGN or deep analysis ends the subscription.
    if (stopSignal > 0) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSignal]);

  function begin(source = urlInput.trim()) {
    if (!source) return;
    lastImportedRef.current = null;
    setGames([]);
    setGameIndex(0);
    setError(null);
    setLastUpdated(null);
    onFollowingChange(true);
    setUrl(source);
    onDialogClose();
  }

  useEffect(() => {
    if (!dialogOpen) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) { setCatalogLoading(true); setCatalogError(null); } });
    void fetchLichessBroadcastCatalog().then(
      (items) => {
        if (cancelled) return;
        setCatalog(items);
        setCatalogError(null);
        setCatalogLoading(false);
      },
      (error: unknown) => {
        if (cancelled) return;
        setCatalogError(error instanceof Error ? error.message : "Broadcast directory unavailable");
        setCatalogLoading(false);
      },
    );
    return () => { cancelled = true; };
  }, [dialogOpen, catalogReload]);

  const visibleBroadcasts = catalog.filter((item) =>
    item.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())
    || item.rounds.some((round) =>
      round.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())));
  
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let timeout: number | undefined;
    async function refresh() {
      let delay = POLL_INTERVAL_MS;
      const started = Date.now();
      reportBrowserDiagnostic("BROADCAST_POLL_START", `gameIndex=${gameIndex} following=${following}`);
      setBusy(true);
      try {
        const pgn = await fetchBroadcastPgn(url!);
        if (cancelled) return;
        const entries = splitBroadcastPgn(pgn);
        if (entries.length === 0) throw new Error("The source does not contain a PGN game.");
        setGames(entries);
        setError(null);
        setLastUpdated(new Date().toLocaleTimeString());
        const selected = entries[gameIndex];
        reportBrowserDiagnostic("BROADCAST_POLL_OK",
          `games=${entries.length} elapsedMs=${Date.now() - started} changed=${Boolean(selected && following && (lastImportedRef.current?.index !== gameIndex || lastImportedRef.current?.pgn !== selected.pgn))}`);
        if (selected && following && (
          lastImportedRef.current?.index !== gameIndex
          || lastImportedRef.current?.pgn !== selected.pgn
        )) {
          const initial = lastImportedRef.current?.index !== gameIndex;
          const importStarted = Date.now();
          reportBrowserDiagnostic("BROADCAST_IMPORT_START",
            `gameIndex=${gameIndex} initial=${initial} pgnBytes=${selected.pgn.length}`);
          const imported = await selectBroadcastGame(selected.pgn, !initial);
          if (cancelled) return;
          reportBrowserDiagnostic("BROADCAST_IMPORT_OK",
            `plies=${imported.totalPlies} elapsedMs=${Date.now() - importStarted}`);

          // The next poll must not depend on React rendering, engine workers or
          // their stop/start promises. Mark this PGN before applying it, so a
          // stalled callback does not repeatedly reimport the same snapshot.
          lastImportedRef.current = { index: gameIndex, pgn: selected.pgn };
          const applicationStarted = Date.now();
          reportBrowserDiagnostic("BROADCAST_APPLY_START",
            `plies=${imported.totalPlies} initial=${initial}`);
          try {
            const application = onGameRef.current(imported, initial);
            const slowTimer = window.setTimeout(() => {
              reportBrowserDiagnostic("BROADCAST_APPLY_SLOW",
                `plies=${imported.totalPlies} elapsedMs=${Date.now() - applicationStarted}`);
            }, 8_000);
            void application.then(
              () => {
                window.clearTimeout(slowTimer);
                reportBrowserDiagnostic("BROADCAST_APPLY_OK",
                  `plies=${imported.totalPlies} elapsedMs=${Date.now() - applicationStarted}`);
                if (!cancelled) onActiveChange(true);
              },
              (error: unknown) => {
                window.clearTimeout(slowTimer);
                reportBrowserDiagnostic("BROADCAST_APPLY_ERROR",
                  `plies=${imported.totalPlies} type=${error instanceof Error ? error.name : "unknown"}`);
                if (cancelled) return;
                if (lastImportedRef.current?.index === gameIndex
                    && lastImportedRef.current?.pgn === selected.pgn) lastImportedRef.current = null;
                setError(error instanceof Error ? error.message : "Could not apply broadcast game.");
              },
            );
          } catch (error) {
            reportBrowserDiagnostic("BROADCAST_APPLY_ERROR",
              `plies=${imported.totalPlies} type=${error instanceof Error ? error.name : "unknown"}`);
            lastImportedRef.current = null;
            throw error;
          }
        }
      } catch (caught) {
        if (cancelled) return;
        const message = caught instanceof Error ? caught.message : "Broadcast refresh failed.";
        reportBrowserDiagnostic("BROADCAST_POLL_ERROR",
          `elapsedMs=${Date.now() - started} type=${caught instanceof Error ? caught.name : "unknown"}`);
        setError(message);
        if (message.includes("429")) delay = RATE_LIMIT_INTERVAL_MS;
      } finally {
        if (!cancelled) {
          setBusy(false);
          reportBrowserDiagnostic("BROADCAST_POLL_SCHEDULED", `delayMs=${delay}`);
          timeout = window.setTimeout(() => { void refresh(); }, delay);
        }
      }
    }
    void refresh();
    return () => {
      cancelled = true;
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [url, gameIndex, following]);

  return <>
    {url && <div className="broadcast-toolbar">
        <strong>LIVE PGN</strong>
        <select aria-label="Broadcast game" value={gameIndex} onChange={(event) => {
          setGameIndex(Number(event.target.value));
        }}>
          {games.map((game, index) => <option key={index} value={index}>
            {game.round ? `R${game.round}: ` : ""}{game.white} – {game.black} ({game.result})
          </option>)}
        </select>
        <button className="top-engine-button" type="button" onClick={() => {
          if (!following) lastImportedRef.current = null;
          onFollowingChange(!following);
        }}>
          {following ? "Pause updates" : "Follow live"}
        </button>
        <button className="top-engine-button" type="button" onClick={stop}>Stop</button>
        <small>{busy ? "Updating…" : lastUpdated ? `Updated ${lastUpdated}` : "Connecting…"}</small>
      {error && <span className="broadcast-error" role="alert">{error}</span>}
    </div>}
    {dialogOpen && <div className="broadcast-dialog-backdrop">
      <form className="broadcast-dialog" role="dialog" aria-modal="true"
        aria-label="Open live broadcast" onSubmit={(event) => { event.preventDefault(); begin(); }}>
        <h2>Live Broadcast</h2>
        <label htmlFor="broadcast-url">Lichess broadcast or public HTTPS PGN URL</label>
        <input id="broadcast-url" type="url" required autoFocus
          placeholder="https://lichess.org/broadcast/…"
          value={urlInput} onChange={(event) => setUrlInput(event.target.value)} />
        <p>Checks for new moves every 15 seconds. An optional Lichess token can be
          configured on the backend using CAT_BROADCAST_LICHESS_TOKEN.</p>
        <section className="broadcast-catalog" aria-label="Lichess broadcast directory">
          <div className="broadcast-catalog-heading">
            <strong>Browse Lichess broadcasts</strong>
            <button type="button" onClick={() => setCatalogReload((count) => count + 1)}>
              Refresh list
            </button>
          </div>
          <input type="search" aria-label="Search Lichess broadcasts"
            placeholder="Search tournaments or rounds"
            value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} />
          {catalogLoading && <p>Loading Lichess broadcasts…</p>}
          {catalogError && <p role="alert">Could not load Lichess broadcasts: {catalogError}</p>}
          {!catalogLoading && !catalogError && visibleBroadcasts.length === 0 &&
            <p>No matching listed broadcasts. You can still paste a URL above.</p>}
          <div className="broadcast-catalog-results">
            {visibleBroadcasts.map((broadcast) => (
              <details key={broadcast.url || broadcast.name}>
                <summary>{broadcast.name}
                  {broadcast.rounds.some((round) => round.ongoing) ? " · LIVE" : ""}
                </summary>
                <div className="broadcast-catalog-rounds">
                  {broadcast.rounds.map((round) => (
                    <button key={round.id} type="button"
                      disabled={round.startsAt > Date.now()}
                      title={round.startsAt > Date.now()
                        ? `Scheduled: ${new Date(round.startsAt).toLocaleString()}`
                        : undefined}
                      onClick={() => begin(round.pgnUrl)}>
                      {round.name}{round.ongoing ? " · LIVE" : round.startsAt > Date.now() ? " · Upcoming" : ""}
                    </button>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
        <div className="broadcast-actions">
          <button type="button" onClick={onDialogClose}>Cancel</button>
          <button type="submit">Open broadcast</button>
        </div>
      </form>
    </div>}
  </>;
}
