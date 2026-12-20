import { Box } from "@mui/material";
import { resultsChartCardSx } from "../resultsChart.styles.js";

export default function ResultsChartCard({ children, ...props }) {
  return <Box sx={resultsChartCardSx} {...props}>{children}</Box>;
}
