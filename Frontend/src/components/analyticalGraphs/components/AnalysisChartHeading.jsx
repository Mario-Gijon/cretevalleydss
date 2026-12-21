import { Box, Stack, Typography } from "@mui/material";
import ColorScaleInfo from "./ColorScaleInfo.jsx";

// One reading guide per display; optional details share the same Info as the scale.
export default function AnalysisChartHeading({ title, description, info, icon, component = "h3", variant = "h6" }) {
  return <Stack data-analysis-chart-heading spacing={0.4} sx={{ mb: 1.25, minWidth: 0 }}>
    <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1}>
      <Stack direction="row" alignItems="flex-start" gap={1} sx={{ minWidth: 0 }}>
        {icon}
        <Typography component={component} variant={variant} color="text.primary"
          sx={{ overflowWrap: "anywhere", ...(variant === "subtitle1" && { fontWeight: 800 }) }}>{title}</Typography>
      </Stack>
      {info && <Box sx={{ flexShrink: 0 }}><ColorScaleInfo label={`About ${title}`} {...info} /></Box>}
    </Stack>
    {description && <Typography component="p" variant="body2" color="text.secondary"
      data-testid="visualization-reading-guide">{description}</Typography>}
  </Stack>;
}
