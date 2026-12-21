import { Alert, Box, Typography } from "@mui/material";

import { resolveAnalyticalGraphRenderer } from "./analyticalGraphRegistry.js";
import { finishedIssueScrollbarSx } from "../../features/finishedIssueDialog/sections/resultsAnalysis/resultsAnalysis.styles.js";
import { getAnalysisChartGuide, getVisualizationReadingGuide } from "../../features/finishedIssueDialog/sections/resultsAnalysis/logic/visualizationReadingGuides.js";
import VisualizationReadingGuide from "../../features/finishedIssueDialog/sections/resultsAnalysis/components/VisualizationReadingGuide.jsx";
import AnalysisChartHeading from "./components/AnalysisChartHeading.jsx";
import { heatmapScaleInfo } from "./components/heatmapColors.js";
import GraphDataTable from "./components/GraphDataTable.jsx";

const graphFrameSx = (chartHeight) => ({ height: chartHeight || { xs: 300, sm: 360 }, minHeight: 0, width: "100%" });
const HORIZONTAL_SCROLLBAR_GUTTER = 12;
const graphViewportSx = {
  ...finishedIssueScrollbarSx,
  boxSizing: "border-box",
  width: "100%",
  height: "100%",
  pb: `${HORIZONTAL_SCROLLBAR_GUTTER}px`,
  overflowX: "auto",
  overflowY: "hidden",
};
const graphContentSx = (chartMinWidth) => ({ height: "100%", minWidth: chartMinWidth || 0, width: "100%" });

const AnalyticalGraph = ({ visualization, chartHeight, chartMinWidth, titleVariant = "h6", dataView = "disclosure" }) => {
  if (!visualization || typeof visualization !== "object") {
    return <Alert severity="info">This visualization is unavailable.</Alert>;
  }

  const Renderer = resolveAnalyticalGraphRenderer(visualization.type);
  if (!Renderer) {
    return <Alert severity="info">This visualization type is not supported.</Alert>;
  }

  const readingGuide = getVisualizationReadingGuide(visualization);
  const title = typeof visualization.title === "string" && visualization.title.trim()
    ? visualization.title.trim()
    : readingGuide.title;

  const accessible = dataView === "accessible" || dataView === "analysis";
  const scaleInfo = dataView === "analysis" && visualization.type === "heatmap" ? heatmapScaleInfo(visualization) : null;
  const table = accessible && visualization.type === "heatmap";
  const graph = <Box sx={table ? { ...finishedIssueScrollbarSx, width: "100%", overflowX: "auto" } : graphFrameSx(chartHeight)}>
    <Box data-testid="analytical-graph-viewport" sx={table ? { minWidth: 0 } : visualization.type === "heatmap" ? { ...graphViewportSx, overflowY: "auto" } : graphViewportSx}>
      <Box sx={table ? { width: "100%" } : graphContentSx(chartMinWidth)}><Renderer visualization={visualization} accessible={table} /></Box>
    </Box>
  </Box>;

  const guide = dataView === "analysis" ? getAnalysisChartGuide(visualization) : null;
  const bordaPoints = visualization.key === "borda-criterion-points";
  return <Box data-testid={`analytical-graph-${visualization.type}`} sx={bordaPoints ? { color: "text.primary" } : undefined}>
    {guide ? <AnalysisChartHeading title={title} variant={titleVariant} description={guide.description}
      info={(scaleInfo || guide.details) ? { ...scaleInfo, details: guide.details } : null} /> : <>
      <Typography component="h3" variant={titleVariant} color={bordaPoints ? "text.primary" : undefined} sx={titleVariant === "subtitle1" ? { fontWeight: 800 } : undefined}>{title}</Typography>
      <VisualizationReadingGuide>{readingGuide.text}</VisualizationReadingGuide>
      {visualization.type === "heatmap" && chartMinWidth && !["topsis-collective-performance-profile", "waspas-normalized-profile"].includes(visualization.key) ? <Typography variant="caption" color="text.secondary">
        Scroll the table to see all columns when needed.
      </Typography> : null}
    </>}
    {dataView === "analysis" ? <>{graph}{!table && <GraphDataTable visualization={visualization} accessible analysis />}</> : accessible && !table && visualization.type !== "image" ? <Box className="chart-data-focus" tabIndex={0} role="group"
      aria-label={`${title} chart and data`} onPointerDown={(event) => {
        if (event.pointerType === "touch") event.currentTarget.focus({ preventScroll: true });
      }}>
      {graph}
      <Typography variant="caption" color="text.secondary">Focus or tap the chart to show its data table.</Typography>
      <GraphDataTable visualization={visualization} accessible />
    </Box> : <>{graph}{!accessible && <GraphDataTable visualization={visualization} />}</>}
  </Box>;
};

export default AnalyticalGraph;
