// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchBroadcastPgn, selectBroadcastGame } from "./broadcastApi";
import LiveBroadcastPanel from "./LiveBroadcastPanel";

vi.mock("./broadcastApi", () => ({
  fetchBroadcastPgn: vi.fn(),
  selectBroadcastGame: vi.fn(),
}));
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
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("LiveBroadcastPanel polling", () => {
  it("continues polling if the UI/engine application promise never resolves", async () => {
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
