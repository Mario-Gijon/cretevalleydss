import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import native from "./fixtures/nativeRankingEvidence.json";
import FinalResultRanking from "../../../../../src/features/finishedIssueDialog/sections/dashboard/components/FinalResultRanking.jsx";
import { makeRankingDecoration, selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";

function fixture(ranks = [1, 1, 3, 4], scores = [.9, .9, .5, .1]) {
  const ids = ranks.map((_, i) => String.fromCharCode(97 + i));
  const order = ids.map((_, i) => i);
  const ranking = ids.map((id, i) => ({ id, name: id.toUpperCase(), position: ranks[i], score: scores[i], formattedScore: String(scores[i]) }));
  const rawOutput = { collective_ranking: order, collective_scores: scores, ranks, discriminates: ranks.at(-1) !== 1,
    numericEvidence: { version: 1, base: { alternativeIds: ids }, ranking: order, ranks, scores, discriminates: ranks.at(-1) !== 1 } };
  return { payload: { issue: { inputContractVersion: 2 } }, execution: { model: { technical: { apiModelKey: "topsis" } }, rawOutput }, ranking };
}

describe("shared final result decoration", () => {
  it("rounds visible scores without losing the exact accessible value", () => {
    render(<FinalResultRanking ranking={[
      { id: "a", name: "A very long alternative name", position: 1, score: .123456789, formattedScore: "0.123456789" },
      { id: "b", name: "B", position: 2, score: .0000004 },
    ]} scale="unit" />);
    const score = screen.getByRole("cell", { name: "Score 0.123456789" });
    expect(score).toHaveTextContent("0.123");
    expect(score).toHaveAttribute("title", "0.123456789");
    expect(screen.getByRole("cell", { name: "Score 4e-7" })).toHaveTextContent("0");
  });
  it.each([
    [[1, 1, 3, 4], [.9, .9, .5, .1], ["green", "green", "blue", "red"]],
    [[1, 2, 3, 3], [.9, .5, .1, .1], ["green", "blue", "red", "red"]],
    [[1, 1, 1], [.5, .5, .5], ["blue", "blue", "blue"]],
    [[1, 2, 3], [.90000001, .9, .1], ["green", "blue", "red"]],
  ])("uses official numeric TOPSIS ranks, without display-based ties", (ranks, scores, tones) => {
    const { payload, execution, ranking } = fixture(ranks, scores);
    const decoration = selectRankingDecoration(payload, execution, ranking);
    expect(decoration).not.toBeNull();
    render(<FinalResultRanking ranking={ranking} decoration={decoration} />);
    const table = screen.getByRole("table", { name: "Final ranking" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.getAttribute("data-ranking-tone"))).toEqual(tones);
    expect(rows[0]).toHaveAccessibleName(/rank 1/);
    expect(within(rows[0]).getByRole("cell", { name: `Score ${scores[0]}` })).toBeInTheDocument();
    expect(table).not.toHaveTextContent(/share the leading|no unique leader|same Q/i);
  });
  it("animates reordered rows only when motion is allowed", () => {
    const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
    const originalMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    const animate = vi.fn();
    let reduced = false;
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
    Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: reduced }) });
    const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
      return { top: Array.from(this.parentElement?.children || []).indexOf(this) * 30 };
    });
    try {
      const first = [{ id: "a", name: "A", position: 1, score: .9 }, { id: "b", name: "B", position: 2, score: .1 }];
      const reversed = [{ ...first[1], position: 1, score: .9 }, { ...first[0], position: 2, score: .1 }];
      const { rerender } = render(<FinalResultRanking ranking={first} animate />);
      rerender(<FinalResultRanking ranking={reversed} animate />);
      expect(animate).toHaveBeenCalledTimes(2);
      reduced = true;
      rerender(<FinalResultRanking ranking={first} animate />);
      expect(animate).toHaveBeenCalledTimes(2);
    } finally {
      bounds.mockRestore();
      if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
      else delete HTMLElement.prototype.animate;
      if (originalMedia) Object.defineProperty(window, "matchMedia", originalMedia);
      else delete window.matchMedia;
    }
  });
  it("retargets an interrupted row move from its current visual position", () => {
    const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
    const originalMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    const originalStyle = window.getComputedStyle;
    let moving = false;
    const moves = [];
    const animate = vi.fn((frames) => {
      const move = { cancel: vi.fn(), frames }; moves.push(move); return move;
    });
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
    Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false }) });
    const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
      const index = Array.from(this.parentElement?.children || []).indexOf(this);
      return { top: index * 30 + (moving && this.getAttribute("role") === "row" ? -12 : 0) };
    });
    const style = vi.spyOn(window, "getComputedStyle").mockImplementation((element, ...args) =>
      moving && element?.getAttribute("role") === "row" ? { transform: "matrix(1, 0, 0, 1, 0, -12)" } : originalStyle(element, ...args));
    try {
      const a = { id: "a", name: "A", position: 1, score: .9 };
      const b = { id: "b", name: "B", position: 2, score: .1 };
      const { rerender } = render(<FinalResultRanking ranking={[a, b]} scale="unit" />);
      rerender(<FinalResultRanking ranking={[{ ...b, position: 1 }, { ...a, position: 2 }]} scale="unit" />);
      expect(moves).toHaveLength(2);
      moving = true;
      rerender(<FinalResultRanking ranking={[a, b]} scale="unit" />);
      expect(moves[0].cancel).toHaveBeenCalledOnce();
      expect(moves[1].cancel).toHaveBeenCalledOnce();
      expect(moves.slice(2).map((m) => m.frames[0].transform)).toEqual([
        "translateY(18px)", "translateY(-42px)",
      ]);
    } finally {
      style.mockRestore(); bounds.mockRestore();
      if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
      else delete HTMLElement.prototype.animate;
      if (originalMedia) Object.defineProperty(window, "matchMedia", originalMedia);
      else delete window.matchMedia;
    }
  });
  it("checks native solver evidence for VIKOR and both TOPSIS contracts", () => {
    const topsis = (entry) => ({ model: { technical: { apiModelKey: "topsis" } }, rawOutput: entry.raw });
    expect(selectRankingDecoration({ issue: { inputContractVersion: 2 } }, topsis(native.topsisV2), native.topsisV2.ranking))
      .toEqual({ allTied: false, leaderIds: ["a", "b"], lastIds: ["c"] });
    expect(selectRankingDecoration({}, topsis(native.topsisLegacy), native.topsisLegacy.ranking)).toBeNull();
    const vikor = { model: { technical: { apiModelKey: "vikor" } }, rawOutput: native.vikor.raw };
    expect(selectRankingDecoration({}, vikor, native.vikor.ranking))
      .toEqual({ allTied: false, leaderIds: ["a", "b"], lastIds: ["c"] });
  });
  it("decorates unversioned native TOPSIS only when both contracts prove distinct ranks", () => {
    const distinct = fixture([1, 2, 3], [.9, .5, .1]);
    expect(selectRankingDecoration({}, distinct.execution, distinct.ranking))
      .toEqual({ allTied: false, leaderIds: ["a"], lastIds: ["c"] });
    const tied = fixture([1, 2, 3], [.9, .9, .1]);
    expect(selectRankingDecoration({}, tied.execution, tied.ranking)).toBeNull();
    const close = fixture([1, 2, 3], [.9, .9 - 1e-14, .1]);
    expect(selectRankingDecoration({}, close.execution, close.ranking)).toBeNull();
  });
  it("keeps ordinal, missing, inconsistent, unordered and classification evidence undecorated", () => {
    const { payload, execution, ranking } = fixture();
    expect(selectRankingDecoration({ issue: { inputContractVersion: 1 } }, execution, ranking)).toBeNull();
    expect(selectRankingDecoration(payload, { ...execution, rawOutput: {} }, ranking)).toBeNull();
    expect(selectRankingDecoration(payload, execution, [...ranking].reverse())).toBeNull();
    expect(selectRankingDecoration(payload, { ...execution, model: { technical: { apiModelKey: "sorting" } } }, ranking)).toBeNull();
    expect(selectRankingDecoration(payload, { ...execution, model: { technical: { apiModelKey: "consensus" } } }, ranking)).toBeNull();
    const wrong = fixture(); wrong.execution.rawOutput.numericEvidence = { ...wrong.execution.rawOutput.numericEvidence, ranks: [1, 2, 3, 4] };
    expect(selectRankingDecoration(wrong.payload, wrong.execution, wrong.ranking)).toBeNull();
    expect(makeRankingDecoration(ranking, [1, 1, 2, 4])).toBeNull();
    render(<FinalResultRanking ranking={ranking} />);
    expect(screen.getByRole("table")).not.toHaveTextContent(/share the leading|no unique leader/i);
  });
});
