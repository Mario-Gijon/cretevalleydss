import { useLayoutEffect, useRef, useState } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import { EXECUTION_COLUMN_GAP, fitsExecutionColumns } from "../logic/executionAnalysisLayout.js";

const ExecutionAnalysisContainer = ({ executions, children }) => {
  const viewport = useRef(null);
  const [width, setWidth] = useState(0);
  const [activeKey, setActiveKey] = useState(executions[0]?.key);
  const multiple = executions.length > 1;
  const carousel = multiple && !fitsExecutionColumns(width, executions.length);
  const activeIndex = Math.max(0, executions.findIndex((execution) => execution.key === activeKey));
  const selectionKey = JSON.stringify(executions.map((execution) => execution.key));

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (carousel && element && width > 0) element.scrollLeft = activeIndex * width;
    else if (element && !carousel) element.scrollLeft = 0;
  // Preserve the current slide when the viewport changes.
  // Scroll events must remain free to follow the native gesture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carousel, width, selectionKey]);

  const onScroll = () => {
    if (!carousel || !width) return;
    const index = Math.max(0, Math.min(executions.length - 1, Math.round(viewport.current.scrollLeft / width)));
    setActiveKey(executions[index]?.key);
  };

  const select = (index) => {
    setActiveKey(executions[index].key);
    if (viewport.current) viewport.current.scrollLeft = index * width;
  };

  return <Box data-wide-results-comparison={executions.length === 3 ? "" : undefined} sx={{ minWidth: 0, maxWidth: "100%" }}>
    {carousel && <Stack direction="row" spacing={0.5} flexWrap="wrap" aria-label="Execution navigation" sx={{ mb: 1 }}>
      {executions.map((execution, index) => <Button key={execution.key} size="small"
        variant={index === activeIndex ? "outlined" : "text"} color="secondary"
        title={execution.fullLabel || execution.displayLabel}
        aria-label={`Execution ${index + 1} of ${executions.length}: ${execution.fullLabel || execution.displayLabel}`}
        aria-pressed={index === activeIndex} onClick={() => select(index)}
        sx={{ minWidth: 32, minHeight: 36, overflowWrap: "anywhere", textTransform: "none" }}>
        {index + 1}
      </Button>)}
    </Stack>}
    <Box ref={viewport} onScroll={onScroll} data-testid="execution-analysis-viewport" data-layout={carousel ? "carousel" : "columns"}
      sx={{
        position: "relative",
        display: carousel ? "flex" : "grid",
        gridTemplateColumns: `repeat(${Math.max(1, executions.length)}, minmax(0, 1fr))`,
        alignItems: "start", gap: carousel ? 0 : `${EXECUTION_COLUMN_GAP}px`,
        width: "100%", minWidth: 0, overflowX: carousel ? "auto" : "clip",
        scrollSnapType: carousel ? "x mandatory" : "none",
        scrollbarWidth: carousel ? "none" : "auto",
        "&::-webkit-scrollbar": carousel ? { display: "none" } : {},
        "& [role='region'], & [data-testid='analytical-graph-heatmap'] [data-testid='analytical-graph-viewport'], & [data-testid='analytical-graph-heatmap'] > .MuiBox-root": { overscrollBehaviorX: "contain", touchAction: "pan-x pan-y" },
      }}>
      {executions.map((execution, index) => <Box key={execution.key} data-testid="execution-analysis-panel"
        inert={carousel && index !== activeIndex ? true : undefined}
        sx={{ minWidth: 0, width: carousel ? "100%" : "auto", flex: carousel ? "0 0 100%" : undefined,
          scrollSnapAlign: "start", overflowWrap: "anywhere", containerType: "inline-size",
          "@container (max-width: 700px)": {
            "& [data-testid='semantic-section-pane-row']": { gridTemplateColumns: "minmax(0, 1fr)", rowGap: 1.2 },
            "& [data-testid='semantic-section-pane-divider']": { display: "none" },
            "& [data-testid='ranking-history-charts']": { gridTemplateColumns: "minmax(0, 1fr)", rowGap: 1.2 },
            "& [data-testid='ranking-history-divider']": { display: "none" },
          },
        }}>
        {(multiple || execution.modelName) && <Typography component="h2" variant="h5" sx={{ mb: 0.5, fontWeight: 900, color: execution.color, overflowWrap: "anywhere" }}>
          {execution.displayLabel}
        </Typography>}
        {execution.modelName && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.2, overflowWrap: "anywhere" }}>{execution.modelName}</Typography>}
        {children(execution, index)}
      </Box>)}
    </Box>
  </Box>;
};

export default ExecutionAnalysisContainer;
