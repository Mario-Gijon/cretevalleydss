import { useLayoutEffect, useRef } from "react";
import { Box, Typography, useTheme } from "@mui/material";
import {
  rankingViewportSx, rankingHeaderSx, rankingRowSx, firstRankingRowSx, rankingMarkerSx,
  rankingBarTrackSx, rankingBarSx, rankingBarCellSx,
} from "../dashboard.styles.js";

const scoreFormatter = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 3 });
const compactScore = (score, fallback) => Number.isFinite(score) ? scoreFormatter.format(Object.is(score, -0) ? 0 : score) : fallback || "—";

function translateY(element) {
  const transform = window.getComputedStyle(element).transform;
  if (!transform || transform === "none") return 0;
  const values = transform.match(/^matrix(3d)?\((.*)\)$/);
  if (!values) return 0;
  const parts = values[2].split(",").map(Number);
  return parts[values[1] ? 13 : 5] || 0;
}

const safeToShowScoreBars = (ranking) => ranking.length >= 2
  && ranking.every((entry) => Number.isFinite(entry.score) && entry.score >= 0)
  && ranking[0].score > 0
  && ranking.every((entry, index) => index === 0 || ranking[index - 1].score >= entry.score);

// The summary retains its existing presentation. Experimental TOPSIS uses the
// same rows with a fixed C scale and the full calculated score.
export default function FinalResultRanking({ ranking, scale = "leader", label = "Final ranking", decoration = null, animate = false, unitLabel = "C" }) {
  const theme = useTheme();
  const fixed = scale === "unit";
  const animateRows = fixed || animate;
  const viewport = useRef(null);
  const rows = useRef(new Map());
  const previous = useRef(new Map());
  const animations = useRef(new Map());
  useLayoutEffect(() => {
    if (!animateRows) return;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)")?.matches === true;
    const next = new Map();
    const origin = (viewport.current?.getBoundingClientRect().top || 0) - (viewport.current?.scrollTop || 0);
    animations.current.forEach((move, id) => {
      if (!rows.current.has(id)) { move.cancel?.(); animations.current.delete(id); }
    });
    rows.current.forEach((element, id) => {
      const animation = animations.current.get(id);
      const offset = animation ? translateY(element) : 0;
      const top = element.getBoundingClientRect().top - offset - origin;
      next.set(id, top);
      const old = previous.current.get(id);
      if (reduced) {
        animation?.cancel?.(); animations.current.delete(id);
      } else if (old != null && Math.abs(old - top) > 0.5 && typeof element.animate === "function") {
        // Start at the current visual position, including an interrupted move.
        const delta = old + offset - top;
        animation?.cancel?.(); animations.current.delete(id);
        if (Math.abs(delta) > 0.5) {
          const move = element.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
            { duration: 180, easing: "ease-out" });
          if (move) {
            animations.current.set(id, move);
            move.onfinish = () => { if (animations.current.get(id) === move) animations.current.delete(id); };
          }
        }
      }
    });
    previous.current = next;
  }, [ranking, animateRows]);
  useLayoutEffect(() => {
    const running = animations.current;
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const stop = () => { running.forEach((move) => move.cancel?.()); running.clear(); };
    const onChange = () => { if (media?.matches) stop(); };
    media?.addEventListener?.("change", onChange);
    return () => { media?.removeEventListener?.("change", onChange); stop(); };
  }, []);
  const showBars = fixed
    ? ranking.length > 0 && ranking.every((entry) => Number.isFinite(entry.score) && entry.score >= 0 && entry.score <= 1)
    : safeToShowScoreBars(ranking);
  const leader = showBars && !fixed ? ranking[0].score : null;
  const barCell = rankingBarCellSx;
  const rowSx = fixed ? {
    display: "grid", gridTemplateColumns: {
      xs: "1.75rem minmax(0, 1fr) minmax(2rem, .45fr) 6.5ch",
      sm: "2rem minmax(0, 1.3fr) minmax(4rem, .9fr) 6.5ch",
    },
    gap: 1, px: 1, py: 0.9, alignItems: "center", borderBottom: "1px solid rgba(255,255,255,.07)",
  } : null;
  const headerSx = fixed ? { ...rowSx, position: "sticky", top: 0, zIndex: 1, bgcolor: "background.paper" } : null;
  const decorated = decoration != null;
  const tone = (entry) => !decorated ? null : decoration.neutral ? "neutral" : decoration.allTied ? "blue"
    : decoration.leaderIds.includes(entry.id) ? "green" : decoration.lastIds.includes(entry.id) ? "red" : "blue";
  const color = (value) => value === "neutral" ? "text.secondary" : value === "green" ? "success.main" : value === "red" ? "error.main"
    : theme.palette.mode === "dark" ? "#64b5f6" : "#1565c0";
  return <>
    <Box ref={viewport} sx={fixed ? { ...rankingViewportSx, maxHeight: "none", overflow: "visible" } : rankingViewportSx} role="table" aria-label={label}>
    <Box role="row" sx={fixed ? headerSx : rankingHeaderSx(showBars)}>
      <Typography role="columnheader" variant="caption" color="text.secondary">{fixed ? "Rank" : "#"}</Typography>
      <Typography role="columnheader" variant="caption" color="text.secondary">Alternative</Typography>
      {showBars && <Box role="columnheader" aria-label={fixed ? `${unitLabel} scale from 0 to 1` : "Score visualization"} sx={barCell} />}
      <Typography role="columnheader" variant="caption" color="text.secondary" textAlign="right">{fixed ? unitLabel : "Score"}</Typography>
    </Box>
    {ranking.map((entry, index) => <Box key={entry.id} role="row" data-ranking-tone={decorated ? tone(entry) : undefined}
      aria-label={decorated ? `${entry.name}, rank ${entry.position}, ${decoration.neutral ? "recorded position" : decoration.allTied ? "tied group" : tone(entry) === "green" ? "leading group" : tone(entry) === "red" ? "last group" : "intermediate group"}` : undefined}
      ref={animateRows ? (element) => { if (element) rows.current.set(entry.id, element); else rows.current.delete(entry.id); } : undefined}
      sx={fixed ? [rowSx, decorated && !decoration.neutral && { borderLeft: "3px solid", borderLeftColor: color(tone(entry)) },
        { "@media (prefers-reduced-motion: reduce)": { "& *": { transition: "none !important" } } }] : [rankingRowSx(showBars), !decorated && index === 0 && firstRankingRowSx,
        decorated && !decoration.neutral && { borderLeft: "3px solid", borderLeftColor: color(tone(entry)) },
        animate && { "@media (prefers-reduced-motion: reduce)": { "& *": { transition: "none !important" } } }]}>
      <Box role="cell" sx={[rankingMarkerSx(fixed ? entry.position - 1 : index),
        decorated && { color: color(tone(entry)), bgcolor: "transparent",
          ...(decoration.neutral && { borderColor: "divider" }) },
        fixed && !decorated && { bgcolor: "experimentalLab.main", color: "experimentalLab.contrastText", borderColor: "experimentalLab.main" }]}>{entry.position}</Box>
      <Typography role="cell" variant="body2" title={entry.name} sx={{ minWidth: 0, ...(fixed && { overflowWrap: "anywhere" }),
        ...(!fixed && { overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }) }}>{entry.name}</Typography>
      {showBars && <Box role="cell" sx={barCell} aria-hidden="true"><Box sx={rankingBarTrackSx}>
        <Box sx={[rankingBarSx(fixed ? entry.position - 1 : index, fixed ? entry.score * 100 : entry.score / leader * 100),
          decorated && { bgcolor: color(tone(entry)) }, fixed && !decorated && { bgcolor: "experimentalLab.main" }]} />
      </Box></Box>}
      <Typography role="cell" variant="body2" textAlign="right"
        title={Number.isFinite(entry.score) ? String(entry.score) : undefined}
        aria-label={Number.isFinite(entry.score) ? `Score ${String(entry.score)}` : undefined}
        sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>
        {compactScore(entry.score, entry.formattedScore)}
      </Typography>
    </Box>)}
  </Box></>;
}
