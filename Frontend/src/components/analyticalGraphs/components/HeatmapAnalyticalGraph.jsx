import { Box, Tooltip, Typography } from "@mui/material";

import GraphUnavailable from "./GraphUnavailable.jsx";

const colorFor = (value, minimum, maximum) => {
  const ratio = maximum === minimum ? 0.5 : (value - minimum) / (maximum - minimum);
  return `rgba(83, 198, 214, ${0.15 + Math.max(0, Math.min(1, ratio)) * 0.7})`;
};
const topsisCell = (value, minimum, maximum) => {
  const ratio = maximum === minimum ? 0.5 : Math.max(0, Math.min(1, (value - minimum) / (maximum - minimum)));
  const rgb = [20, 55, 66].map((channel, i) => Math.round(channel + ([83, 198, 214][i] - channel) * ratio));
  const linear = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return { background: `rgb(${rgb.join(", ")})`, foreground: luminance > 0.179 ? "#000000" : "#ffffff" };
};

const neutralColor = "rgba(255, 255, 255, 0.12)";
const TWO_TUPLE_HEATMAP_KEYS = new Set([
  "two-tuple-collective-profile",
  "two-tuple-alpha-heatmap",
  "collective-beta-heatmap",
  "alpha-heatmap",
]);
const TOPSIS_PROFILE_HEATMAP_KEYS = new Set(["topsis-collective-performance-profile"]);
const ALTERNATIVE_RELATIONSHIPS_HEATMAP_KEYS = new Set(["alternative-relationships"]);
const divergingColorFor = (value, center, magnitude) => {
  const difference = value - center;
  if (!Number.isFinite(difference) || !Number.isFinite(magnitude) || magnitude <= 0 || Math.abs(difference) <= Number.EPSILON * Math.max(1, magnitude)) return neutralColor;
  const intensity = Math.max(0, Math.min(1, Math.abs(difference) / magnitude));
  const opacity = Number((0.18 + intensity * 0.67).toFixed(3));
  return difference < 0
    ? `rgba(232, 137, 181, ${opacity})`
    : `rgba(83, 198, 214, ${opacity})`;
};

const humanizeKey = (key) => String(key).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (character) => character.toUpperCase());
const formatValue = (value, precision = 8) => typeof value === "number" && Number.isFinite(value) ? Number(value.toPrecision(precision)).toString() : String(value);
const valuePrecision = (value) => Number.isInteger(value) && value >= 1 && value <= 15 ? value : 8;

const heatmapTooltipLines = ({ row, column, value, details }) => {
  const precision = valuePrecision(details?.valuePrecision);
  const note = typeof details?.note === "string" ? details.note : null;
  const cellValue = Number.isFinite(value) ? formatValue(value, precision) : note || "Unavailable";
  const lines = [`${row.label || row.key}, ${column.label || column.key}: ${cellValue}`];
  if (!details || typeof details !== "object" || Array.isArray(details)) return lines;
  Object.entries(details).forEach(([key, detail]) => {
    if (key === "note" || key === "valuePrecision") return;
    if (["string", "boolean"].includes(typeof detail) || (typeof detail === "number" && Number.isFinite(detail))) lines.push(`${humanizeKey(key)}: ${formatValue(detail)}`);
  });
  return lines;
};

const HeatmapAnalyticalGraph = ({ visualization, accessible = false }) => {
  const data = visualization?.data;
  if (!Array.isArray(data?.rows) || !Array.isArray(data?.columns) || !Array.isArray(data?.values)) return <GraphUnavailable />;
  const finiteValues = data.values.flat().filter(Number.isFinite);
  const minimum = Number.isFinite(visualization?.scale?.min) ? visualization.scale.min : Math.min(...finiteValues);
  const maximum = Number.isFinite(visualization?.scale?.max) ? visualization.scale.max : Math.max(...finiteValues);
  const diverging = visualization?.scale?.kind === "diverging";
  const truncateLabels = visualization?.truncateLabels === true;
  const mccAdjustmentMap = visualization?.key === "mcc-adjustment-map";
  const twoTupleHeatmap = TWO_TUPLE_HEATMAP_KEYS.has(visualization?.key);
  const topsisProfile = TOPSIS_PROFILE_HEATMAP_KEYS.has(visualization?.key);
  const alternativeRelationships = ALTERNATIVE_RELATIONSHIPS_HEATMAP_KEYS.has(visualization?.key);
  const showColumnTooltips = truncateLabels || mccAdjustmentMap || twoTupleHeatmap || topsisProfile;
  const labelColumn = mccAdjustmentMap
    ? "minmax(180px, 240px)"
    : twoTupleHeatmap || topsisProfile || alternativeRelationships
      ? "240px"
      : truncateLabels
        ? "minmax(90px, 220px)"
        : "minmax(90px, auto)";
  const criterionColumnMinWidth = mccAdjustmentMap || twoTupleHeatmap || topsisProfile ? 150 : 64;
  const columnTemplate = topsisProfile
    ? `240px repeat(${data.columns.length}, 150px)`
    : alternativeRelationships
      ? `240px repeat(${data.columns.length}, 112px)`
      : `${labelColumn} repeat(${data.columns.length}, minmax(${criterionColumnMinWidth}px, 1fr))`;
  const precision = valuePrecision(visualization?.scale?.valuePrecision);
  const center = Number.isFinite(visualization?.scale?.center) ? visualization.scale.center : 0;
  const magnitude = finiteValues.reduce((maximumDeviation, value) => Math.max(maximumDeviation, Math.abs(value - center)), 0);
  if (accessible) return <Box sx={{ width: "100%", overflowX: "auto" }}>
    <Box component="table" data-testid="heatmap-analytical-graph" aria-label={visualization.title || "Heatmap"}
      sx={{ width: "100%", minWidth: Math.max(300, 150 + data.columns.length * 105), tableLayout: "fixed",
        borderCollapse: "separate", borderSpacing: 0.5,
        "& th": { textAlign: "left", overflowWrap: "anywhere", p: 0.75 },
        ...((topsisProfile || alternativeRelationships) && { "& thead th:not(:first-child)": { textAlign: "center" } }),
        "& td": { textAlign: "center", p: 0.25, verticalAlign: "middle" } }}>
      <thead><tr><th scope="col" style={{ width: "min(30%, 220px)" }}>Alternative</th>
        {data.columns.map((column) => <th key={column.key} scope="col">
          {topsisProfile && <Typography component="span" variant="caption" color={column.direction === "max" ? "success.light" : column.direction === "min" ? "error.light" : "text.secondary"}
            sx={{ display: "block", fontWeight: 800 }}>{column.direction === "max" ? "Benefit" : column.direction === "min" ? "Cost" : "Direction unavailable"}</Typography>}
          {column.label || column.key}
        </th>)}</tr></thead>
      <tbody>{data.rows.map((row, i) => <tr key={row.key}><th scope="row">{row.label || row.key}</th>
        {data.columns.map((column, j) => {
          const value = data.values[i]?.[j];
          const details = data.details?.[i]?.[j];
          const description = heatmapTooltipLines({ row, column, value, details }).join("\n");
          const cell = topsisProfile && Number.isFinite(value) ? topsisCell(value, minimum, maximum) : null;
          const background = cell?.background || (Number.isFinite(value)
            ? diverging ? divergingColorFor(value, center, magnitude) : colorFor(value, minimum, maximum) : "action.disabledBackground");
          return <td key={column.key}><Tooltip title={description}><Box component="span" tabIndex={0} aria-label={description}
            sx={{ display: "block", p: 1, borderRadius: 1, bgcolor: background, color: cell?.foreground || "#fff", fontWeight: 700 }}>
            <Box component="span" sx={cell ? {} : { bgcolor: "rgba(0,0,0,.65)", px: 0.5, borderRadius: 0.5 }}>
              {Number.isFinite(value) ? formatValue(value, precision) : "—"}
            </Box>
          </Box></Tooltip></td>;
        })}</tr>)}</tbody>
    </Box>
  </Box>;
  return <Box data-testid="heatmap-analytical-graph" sx={{ display: "grid", width: topsisProfile || alternativeRelationships ? "fit-content" : truncateLabels || mccAdjustmentMap || twoTupleHeatmap ? "100%" : undefined, gridTemplateColumns: columnTemplate, gap: 0.5 }}>
    <Box />
    {data.columns.map((column) => topsisProfile ? <Box key={column.key} data-testid="topsis-criterion-header" data-direction={column.direction} title={column.label || column.key} sx={{ minWidth: 0, textAlign: "center" }}>
      <Typography variant="overline" color={column.direction === "max" ? "success.light" : column.direction === "min" ? "warning.light" : "text.secondary"} sx={{ display: "block", fontSize: 10, lineHeight: 1.1, fontWeight: 800 }}>{column.direction === "max" ? "Benefit" : column.direction === "min" ? "Cost" : "Direction unavailable"}</Typography>
      <Typography variant="caption" sx={{ textAlign: "center", fontWeight: 700, overflowWrap: "anywhere", lineHeight: 1.25 }}>{column.label || column.key}</Typography>
    </Box> : <Typography key={column.key} variant="caption" noWrap={showColumnTooltips && !twoTupleHeatmap} title={showColumnTooltips ? column.label || column.key : undefined} sx={{ textAlign: "center", fontWeight: 700, ...(showColumnTooltips ? { minWidth: 0 } : {}), ...(twoTupleHeatmap ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", overflowWrap: "anywhere", lineHeight: 1.25 } : {}) }}>{column.label || column.key}</Typography>)}
    {data.rows.map((row, rowIndex) => <Box key={row.key} sx={{ display: "contents" }}>
      <Typography variant="caption" noWrap={!topsisProfile && (truncateLabels || twoTupleHeatmap)} title={truncateLabels || mccAdjustmentMap || twoTupleHeatmap ? row.label || row.key : undefined} sx={{ alignSelf: "center", fontWeight: 700, ...(truncateLabels || mccAdjustmentMap || twoTupleHeatmap ? { minWidth: 0 } : {}), ...(mccAdjustmentMap || topsisProfile ? { overflowWrap: "anywhere" } : {}) }}>{row.label || row.key}</Typography>
      {data.columns.map((column, columnIndex) => {
        const value = data.values[rowIndex]?.[columnIndex];
        const details = data.details?.[rowIndex]?.[columnIndex];
        const lines = heatmapTooltipLines({ row, column, value, details });
        const label = lines.join("\n");
        const accessible = topsisProfile && Number.isFinite(value) ? topsisCell(value, minimum, maximum) : null;
        const color = accessible?.background || (Number.isFinite(value) ? (diverging ? divergingColorFor(value, center, magnitude) : colorFor(value, minimum, maximum)) : "action.disabledBackground");
        return <Tooltip key={column.key} title={label}><Box aria-label={label} data-color-scale={diverging ? "diverging" : "sequential"} data-cell-color={color} sx={{ minHeight: 42, display: "grid", placeItems: "center", borderRadius: 1, bgcolor: color, color: accessible?.foreground || "rgba(255,255,255,0.94)", fontWeight: 700 }}>{Number.isFinite(value) ? formatValue(value, precision) : "—"}</Box></Tooltip>;
      })}
    </Box>)}
  </Box>;
};

export default HeatmapAnalyticalGraph;
