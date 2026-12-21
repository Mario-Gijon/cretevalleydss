import AnalysisChartHeading from "../../../../../components/analyticalGraphs/components/AnalysisChartHeading.jsx";
import { Box } from "@mui/material";
import { resultsChartCardSx } from "../resultsChart.styles.js";

export default function ResultsChartCard({ children, title, description, info, ...props }) {
  return <Box sx={resultsChartCardSx} {...props}>{title && <AnalysisChartHeading title={title} description={description} info={info} />}{children}</Box>;
}
