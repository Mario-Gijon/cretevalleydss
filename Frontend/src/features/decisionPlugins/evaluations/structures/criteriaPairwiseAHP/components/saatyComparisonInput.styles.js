export const saatyComparisonInputSx = {
  trigger: {
    width: "100%", minWidth: 0, minHeight: 34, px: 1.75, justifyContent: "space-between",
    color: "text.primary", textAlign: "left",
    "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "info.main", outlineOffset: -2 },
  },
  paper: {
    width: 480, maxWidth: "calc(100vw - 24px)", p: 2,
    border: 1, borderColor: "divider", bgcolor: "background.paper", backgroundImage: "none",
  },
  names: { overflowWrap: "anywhere" },
  values: {
    display: "grid", gridTemplateColumns: "repeat(8, minmax(0, 1fr))", gap: 0.5,
    "@media (max-width: 500px)": { gridTemplateColumns: "repeat(4, minmax(0, 1fr))" },
  },
  value: { minWidth: 0, px: 0.5, textTransform: "none" },
  equal: { alignSelf: "center", textTransform: "none" },
  clear: { alignSelf: "flex-end", textTransform: "none", color: "text.secondary" },
};
