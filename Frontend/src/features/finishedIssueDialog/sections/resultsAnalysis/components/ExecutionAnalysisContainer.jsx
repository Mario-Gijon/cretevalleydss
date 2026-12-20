import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import { Box, Divider, Tab, Tabs, Typography } from "@mui/material";
import { EXECUTION_COLUMN_GAP, fitsExecutionColumns } from "../logic/executionAnalysisLayout.js";

const ExecutionAnalysisContainer = ({ executions, children }) => {
  const viewport = useRef(null);
  const id = useId();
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
    {carousel && <Tabs aria-label="Executions in comparison" variant="fullWidth"
      value={activeIndex} onChange={(_, index) => select(index)} selectionFollowsFocus
      sx={{ mb: 1, "& .MuiTabs-indicator": { display: "none" },
        "& .MuiTab-root": { minWidth: 0, maxWidth: "none", py: 0.8, px: 0.6, textTransform: "none",
          whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.15,
          borderBottom: "3px solid transparent", "&.Mui-selected": { color: "text.primary", borderBottomColor: "var(--execution-color)", bgcolor: "action.selected" },
          "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "text.primary", outlineOffset: -3 } } }}>
      {executions.map((execution, index) => <Tab key={execution.key} id={`${id}-tab-${index}`}
        aria-controls={`${id}-panel-${index}`} label={<>
          <Box aria-hidden="true" sx={{ width: 7, height: 7, mb: 0.5, flexShrink: 0, borderRadius: "50%", bgcolor: "var(--execution-color)" }} />
          {execution.displayLabel}
        </>} sx={{ "--execution-color": execution.color, color: "text.secondary" }} />)}
    </Tabs>}
    <Box ref={viewport} onScroll={onScroll} data-testid="execution-analysis-viewport" data-layout={carousel ? "carousel" : "columns"}
      sx={{
        position: "relative",
        display: carousel ? "flex" : "grid",
        gridTemplateColumns: Array.from({ length: Math.max(1, executions.length) }, () => "minmax(0, 1fr)").join(" 1px "),
        alignItems: "start", gap: carousel ? 0 : `${EXECUTION_COLUMN_GAP}px`,
        width: "100%", minWidth: 0, overflowX: carousel ? "auto" : "clip",
        scrollSnapType: carousel ? "x mandatory" : "none",
        scrollbarWidth: carousel ? "none" : "auto",
        "&::-webkit-scrollbar": carousel ? { display: "none" } : {},
        "& [role='region'], & [data-testid='analytical-graph-heatmap'] [data-testid='analytical-graph-viewport'], & [data-testid='analytical-graph-heatmap'] > .MuiBox-root": { overscrollBehaviorX: "contain", touchAction: "pan-x pan-y" },
      }}>
      {executions.map((execution, index) => <Fragment key={execution.key}>
        {!carousel && index > 0 && <Divider orientation="vertical" aria-hidden="true" sx={{ alignSelf: "stretch", borderColor: "divider" }} />}
        <Box data-testid="execution-analysis-panel"
        {...(carousel && { role: "tabpanel", id: `${id}-panel-${index}`, "aria-labelledby": `${id}-tab-${index}` })}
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
        {(execution.modelName || (!carousel && multiple)) && <Box sx={{
          mb: 1, ...(multiple && !carousel && { position: "sticky", top: 48, zIndex: 2, py: 0.75, px: 1,
            bgcolor: "background.paper", borderBottom: "1px solid", borderColor: "divider", borderRadius: 1 }),
        }}>
          {!carousel && <Typography component="h2" variant={multiple ? "subtitle1" : "h5"} sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>
            {multiple && <Box component="span" aria-hidden="true" sx={{ display: "inline-block", width: 7, height: 7,
              mr: 0.75, verticalAlign: "middle", borderRadius: "50%", bgcolor: execution.color }} />}
            {execution.displayLabel}
          </Typography>}
          {execution.modelName && <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{execution.modelName}</Typography>}
        </Box>}
        {children(execution, index)}
      </Box></Fragment>)}
    </Box>
  </Box>;
};

export default ExecutionAnalysisContainer;
