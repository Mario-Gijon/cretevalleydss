import { useLayoutEffect, useRef } from "react";
import { Box, Typography, useTheme } from "@mui/material";
import {
  rankingViewportSx, rankingHeaderSx, rankingRowSx, firstRankingRowSx, rankingMarkerSx,
  rankingBarTrackSx, rankingBarSx, rankingBarCellSx,
} from "../dashboard.styles.js";

const safeToShowScoreBars = (ranking) => ranking.length >= 2
  && ranking.every((entry) => Number.isFinite(entry.score) && entry.score >= 0)
  && ranking[0].score > 0
  && ranking.every((entry, index) => index === 0 || ranking[index - 1].score >= entry.score);

// The summary retains its existing presentation. Experimental TOPSIS uses the
// same rows with a fixed C scale and the full calculated score.
export default function FinalResultRanking({ ranking, scale = "leader", label = "Final ranking", decoration = null, animate = false }) {
  const theme = useTheme();
  const fixed = scale === "unit";
  const animateRows = fixed || animate;
  const rows = useRef(new Map());
  const previous = useRef(new Map());
  useLayoutEffect(() => {
    if (!animateRows) return;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)")?.matches === true;
    const next = new Map();
    rows.current.forEach((element, id) => {
      const top = element.getBoundingClientRect().top;
      next.set(id, top);
      const old = previous.current.get(id);
      if (!reduced && old != null && old !== top && typeof element.animate === "function") {
        element.animate([{ transform: `translateY(${old - top}px)` }, { transform: "translateY(0)" }],
          { duration: 180, easing: "ease-out" });
      }
    });
    previous.current = next;
  }, [ranking, animateRows]);
  const showBars = fixed
    ? ranking.length > 0 && ranking.every((entry) => Number.isFinite(entry.score) && entry.score >= 0 && entry.score <= 1)
    : safeToShowScoreBars(ranking);
  const leader = showBars && !fixed ? ranking[0].score : null;
  const barCell = fixed ? { ...rankingBarCellSx, display: "flex" } : rankingBarCellSx;
  const rowSx = fixed ? {
    display: "grid", gridTemplateColumns: "2rem minmax(0, 1fr) minmax(3rem, .8fr) minmax(3rem, auto)",
    gap: 1, px: 1, py: 0.9, alignItems: "center", borderBottom: "1px solid rgba(255,255,255,.07)",
  } : null;
  const headerSx = fixed ? { ...rowSx, position: "sticky", top: 0, zIndex: 1, bgcolor: "background.paper" } : null;
  const decorated = !fixed && decoration != null;
  const tone = (entry) => !decorated ? null : decoration.allTied ? "blue"
    : decoration.leaderIds.includes(entry.id) ? "green" : decoration.lastIds.includes(entry.id) ? "red" : "blue";
  const color = (value) => value === "green" ? "success.main" : value === "red" ? "error.main"
    : theme.palette.mode === "dark" ? "#64b5f6" : "#1565c0";
  return <>
    <Box sx={fixed ? { ...rankingViewportSx, maxHeight: "none", overflow: "visible" } : rankingViewportSx} role="table" aria-label={label}>
    <Box role="row" sx={fixed ? headerSx : rankingHeaderSx(showBars)}>
      <Typography role="columnheader" variant="caption" color="text.secondary">{fixed ? "Rank" : "#"}</Typography>
      <Typography role="columnheader" variant="caption" color="text.secondary">Alternative</Typography>
      {showBars && <Box role="columnheader" aria-label={fixed ? "C scale from 0 to 1" : "Score visualization"} sx={barCell} />}
      <Typography role="columnheader" variant="caption" color="text.secondary" textAlign="right">{fixed ? "C" : "Score"}</Typography>
    </Box>
    {ranking.map((entry, index) => <Box key={entry.id} role="row" data-ranking-tone={decorated ? tone(entry) : undefined}
      aria-label={decorated ? `${entry.name}, rank ${entry.position}, ${decoration.allTied ? "tied group" : tone(entry) === "green" ? "leading group" : tone(entry) === "red" ? "last group" : "intermediate group"}` : undefined}
      ref={animateRows ? (element) => { if (element) rows.current.set(entry.id, element); else rows.current.delete(entry.id); } : undefined}
      sx={fixed ? rowSx : [rankingRowSx(showBars), !decorated && index === 0 && firstRankingRowSx,
        decorated && { borderLeft: "3px solid", borderLeftColor: color(tone(entry)) },
        animate && { "@media (prefers-reduced-motion: reduce)": { "& *": { transition: "none !important" } } }]}>
      <Box role="cell" sx={[rankingMarkerSx(fixed ? entry.position - 1 : index),
        decorated && { color: color(tone(entry)), bgcolor: "transparent" },
        fixed && { bgcolor: "experimentalLab.main", color: "experimentalLab.contrastText", borderColor: "experimentalLab.main" }]}>{entry.position}</Box>
      <Typography role="cell" variant="body2" title={entry.name} sx={{ minWidth: 0, ...(fixed && { overflowWrap: "anywhere" }),
        ...(!fixed && { overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }) }}>{entry.name}</Typography>
      {showBars && <Box role="cell" sx={barCell} aria-hidden="true"><Box sx={rankingBarTrackSx}>
        <Box sx={[rankingBarSx(fixed ? entry.position - 1 : index, fixed ? entry.score * 100 : entry.score / leader * 100),
          decorated && { bgcolor: color(tone(entry)) }, fixed && { background: "none", bgcolor: "experimentalLab.main" }]} />
      </Box></Box>}
      <Typography role="cell" variant="body2" textAlign="right"
        title={decorated && Number.isFinite(entry.score) ? String(entry.score) : undefined}
        aria-label={decorated && Number.isFinite(entry.score) ? `Score ${String(entry.score)}` : undefined} sx={{ ...(fixed ? { overflowWrap: "anywhere" } : { whiteSpace: "nowrap" }), fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>
        {fixed ? String(entry.score) : entry.formattedScore || "—"}
      </Typography>
    </Box>)}
  </Box></>;
}
