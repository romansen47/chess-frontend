// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchBroadcastPgn, selectBroadcastGame } from "./broadcastApi";
import { fetchLichessBroadcastCatalog } from "./broadcastCatalog";
import LiveBroadcastPanel from "./LiveBroadcastPanel";

vi.mock("./broadcastApi", () => ({
  fetchBroadcastPgn: vi.fn(),
  selectBroadcastGame: vi.fn(),
}));
vi.mock("./broadcastCatalog", () => ({ fetchLichessBroadcastCatalog: vi.fn() }));
vi.mock("../diagnostics/browserDiagnostics", () => ({
  reportBrowserDiagnostic: vi.fn(),
}));

const firstPgn = `[Event "Live"]
[White "Alice"]
[Black "Bob"]

1. e4 *`;
const secondPgn = `[Event "Live"]
[White "Alice"]
[Black "Bob"]

1. e4 e5 *`;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("LiveBroadcastPanel polling", () => {
  it("selects a Lichess round without requiring a pasted URL", async () => {
    vi.mocked(fetchLichessBroadcastCatalog).mockResolvedValue([{ name: "Knight Invitational", url: "https://lichess.org/broadcast/knight-invitational/z0ySxJ2n", defaultRoundId: "ymK2ujEG", rounds: [{ id: "ymK2ujEG", name: "Round 1", ongoing: true, startsAt: 0, pgnUrl: "https://lichess.org/api/broadcast/round/ymK2ujEG.pgn" }] }]);
    vi.mocked(fetchBroadcastPgn).mockResolvedValue(firstPgn);
    vi.mocked(selectBroadcastGame).mockResolvedValue({ totalPlies: 1, sideToMove: "black", position: "", moves: [{ ply: 1, uci: "e2e4", san: "e4", position: "" }], whitePlayerName: "Alice", blackPlayerName: "Bob" });
    render(<LiveBroadcastPanel onGame={vi.fn().mockResolvedValue(undefined)} onActiveChange={vi.fn()} stopSignal={0} following={true} onFollowingChange={vi.fn()} dialogOpen={true} onDialogClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Search Lichess broadcasts"), { target: { value: "Knight" } });
    const title = await screen.findByText(/Knight Invitational/);
    fireEvent.click(title);
    fireEvent.click(screen.getByRole("button", { name: /Round 1/ }));
    await vi.waitFor(() => expect(fetchBroadcastPgn).toHaveBeenCalledWith("https://lichess.org/api/broadcast/round/ymK2ujEG.pgn"));
  });
  it("marks not-yet-started rounds as upcoming rather than importing an empty game", async () => {
    vi.mocked(fetchLichessBroadcastCatalog).mockResolvedValue([{ name: "Prague International Chess Festival 2027", url: "https://lichess.org/broadcast/prague/Ab12Cd34", defaultRoundId: "Bc12Cd34", rounds: [{ id: "Bc12Cd34", name: "Round 1", ongoing: false, startsAt: Date.now() + 86_400_000, pgnUrl: "https://lichess.org/api/broadcast/round/Bc12Cd34.pgn" }] }]);
    render(<LiveBroadcastPanel onGame={vi.fn()} onActiveChange={vi.fn()} stopSignal={0} following={true} onFollowingChange={vi.fn()} dialogOpen={true} onDialogClose={vi.fn()} />);
    fireEvent.click(await screen.findByText("Prague International Chess Festival 2027"));
    const round = screen.getByRole("button", { name: /Round 1 · Upcoming/ });
    expect(round.hasAttribute("disabled")).toBe(true);
    fireEvent.click(round);
    expect(fetchBroadcastPgn).not.toHaveBeenCalled();
  });

  it("continues polling if the UI/engine application promise never resolves", async () => {
    vi.mocked(fetchLichessBroadcastCatalog).mockResolvedValue([]);
    vi.useFakeTimers();
    vi.mocked(fetchBroadcastPgn)
      .mockResolvedValueOnce(firstPgn)
      .mockResolvedValueOnce(secondPgn);
    vi.mocked(selectBroadcastGame).mockResolvedValue({
      totalPlies: 1, sideToMove: "black", position: "",
      moves: [{ ply: 1, uci: "e2e4", san: "e4", position: "" }],
      whitePlayerName: "Alice", blackPlayerName: "Bob",
    });
    const onGame = vi.fn(() => new Promise<void>(() => undefined));
    render(<LiveBroadcastPanel
      onGame={onGame}
      onActiveChange={vi.fn()}
      stopSignal={0}
      following={true}
      onFollowingChange={vi.fn()}
      dialogOpen={true}
      onDialogClose={vi.fn()}
    />);

    fireEvent.change(screen.getByLabelText("Lichess broadcast or public HTTPS PGN URL"), {
      target: { value: "https://lichess.org/broadcast/abcdefgh" },
    });
    fireEvent.click(screen.getByText("Open broadcast"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });

    expect(fetchBroadcastPgn).toHaveBeenCalledTimes(1);
    expect(onGame).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(fetchBroadcastPgn).toHaveBeenCalledTimes(2);
    expect(selectBroadcastGame).toHaveBeenCalledTimes(2);
    expect(onGame).toHaveBeenCalledTimes(2);
  });
});
