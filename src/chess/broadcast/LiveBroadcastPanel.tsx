import { useEffect, useRef, useState } from "react";
import { fetchBroadcastPgn, selectBroadcastGame } from "./broadcastApi";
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
}

export default function LiveBroadcastPanel({ onGame, onActiveChange, stopSignal, following, onFollowingChange }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [games, setGames] = useState<BroadcastGame[]>([]);
  const [gameIndex, setGameIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastImportedRef = useRef<{ index: number; pgn: string } | null>(null);
  const onGameRef = useRef(onGame);
  onGameRef.current = onGame;

  function stop() {
    setUrl(null);
    setGames([]);
    setError(null);
    setBusy(false);
    setDialogOpen(false);
    lastImportedRef.current = null;
    onActiveChange(false);
  }

  useEffect(() => {
    // Switching to a new local game, PGN or deep analysis ends the subscription.
    if (stopSignal > 0) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSignal]);

  function begin() {
    if (!urlInput.trim()) return;
    lastImportedRef.current = null;
    setGames([]);
    setGameIndex(0);
    setError(null);
    setLastUpdated(null);
    onFollowingChange(true);
    setUrl(urlInput.trim());
    setDialogOpen(false);
  }

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let timeout: number | undefined;
    async function refresh() {
      let delay = POLL_INTERVAL_MS;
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
        if (selected && following && (
          lastImportedRef.current?.index !== gameIndex
          || lastImportedRef.current?.pgn !== selected.pgn
        )) {
          const initial = lastImportedRef.current?.index !== gameIndex;
          const imported = await selectBroadcastGame(selected.pgn, !initial);
          if (cancelled) return;
          await onGameRef.current(imported, initial);
          if (cancelled) return;
          lastImportedRef.current = { index: gameIndex, pgn: selected.pgn };
          onActiveChange(true);
        }
      } catch (caught) {
        if (cancelled) return;
        const message = caught instanceof Error ? caught.message : "Broadcast refresh failed.";
        setError(message);
        if (message.includes("429")) delay = RATE_LIMIT_INTERVAL_MS;
      } finally {
        if (!cancelled) {
          setBusy(false);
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
    <div className="broadcast-toolbar">
      <button type="button" onClick={() => setDialogOpen(true)}>Live Broadcast</button>
      {url && <>
        <strong>LIVE PGN</strong>
        <select aria-label="Broadcast game" value={gameIndex} onChange={(event) => {
          setGameIndex(Number(event.target.value));
        }}>
          {games.map((game, index) => <option key={index} value={index}>
            {game.round ? `R${game.round}: ` : ""}{game.white} – {game.black} ({game.result})
          </option>)}
        </select>
        <button type="button" onClick={() => {
          if (!following) lastImportedRef.current = null;
          onFollowingChange(!following);
        }}>
          {following ? "Pause updates" : "Follow live"}
        </button>
        <button type="button" onClick={stop}>Stop</button>
        <small>{busy ? "Updating…" : lastUpdated ? `Updated ${lastUpdated}` : "Connecting…"}</small>
      </>}
      {error && <span className="broadcast-error" role="alert">{error}</span>}
    </div>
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
        <div className="broadcast-actions">
          <button type="button" onClick={() => setDialogOpen(false)}>Cancel</button>
          <button type="submit">Open broadcast</button>
        </div>
      </form>
    </div>}
  </>;
}
