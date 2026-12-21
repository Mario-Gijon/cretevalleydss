import { Alert, Box, Typography } from "@mui/material";
import { hasVerifiedExecutionReport, interpretationPresentation, showGeneralInterpretation, useGeneralReportStyle, splitLegacyMarkdownReport } from "../logic/legacyInterpretationAdapters.js";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { comparisonDetailPanelSx } from "../resultsAnalysis.styles.js";
import { resolveLegacyInterpretationRenderer } from "../logic/legacyInterpretationRenderers.jsx";

const stageHeadingSx = {
  m: 0,
  mb: 0.8,
  pb: 0.6,
  fontSize: "24px",
  fontWeight: 950,
  lineHeight: 1.2,
  color: "text.primary",
  borderBottom: "1px solid",
  borderColor: "divider",
};

const markdownComponents = {
  h3: ({ children }) => (
    <Box
      component="h3"
      sx={{
        mt: 2.1,
        mb: 0.85,
        fontSize: "20px",
        fontWeight: 900,
        lineHeight: 1.25,
        color: "text.primary",
      }}
    >
      {children}
    </Box>
  ),

  h4: ({ children }) => (
    <Box
      component="h4"
      sx={{
        mt: 1.45,
        mb: 0.6,
        fontSize: "17px",
        fontWeight: 850,
        lineHeight: 1.3,
        color: "text.primary",
      }}
    >
      {children}
    </Box>
  ),

  p: ({ children }) => (
    <Typography
      component="p"
      sx={{
        mt: 0,
        mb: 0.9,
        color: "text.secondary",
        fontSize: "15px",
        lineHeight: 1.65,
        overflowWrap: "anywhere",
      }}
    >
      {children}
    </Typography>
  ),

  strong: ({ children }) => (
    <Box
      component="strong"
      sx={{
        color: "text.primary",
        fontWeight: 850,
      }}
    >
      {children}
    </Box>
  ),

  ul: ({ children }) => (
    <Box
      component="ul"
      sx={{
        mt: 0,
        mb: 1,
        pl: 2.5,
        color: "text.secondary",
        fontSize: "15px",
        lineHeight: 1.6,
      }}
    >
      {children}
    </Box>
  ),

  ol: ({ children }) => (
    <Box
      component="ol"
      sx={{
        mt: 0,
        mb: 1,
        pl: 2.5,
        color: "text.secondary",
        fontSize: "15px",
        lineHeight: 1.6,
      }}
    >
      {children}
    </Box>
  ),

  li: ({ children }) => (
    <Typography
      component="li"
      sx={{
        mb: 0.45,
        fontSize: "15px",
        lineHeight: 1.6,
      }}
    >
      {children}
    </Typography>
  ),

  table: ({ children }) => (
    <Box
      sx={{
        my: 0.9,
        overflowX: "auto",
        width: "100%",
      }}
    >
      <Box
        component="table"
        sx={{
          borderCollapse: "collapse",
          minWidth: 480,
          width: "100%",
          "& th, & td": {
            border: "1px solid rgba(83,198,214,0.2)",
            px: 1.2,
            py: 0.85,
            textAlign: "left",
            fontSize: "14px",
          },
          "& th": {
            color: "text.primary",
            bgcolor: "rgba(83,198,214,0.08)",
            fontWeight: 800,
          },
          "& td": {
            color: "text.secondary",
          },
        }}
      >
        {children}
      </Box>
    </Box>
  ),
};

// Authored reports contain text, never live links or images. GFM
// can autolink after parsing escapes, so enforce this at the rendering boundary.
const reportMarkdownProps = {
  skipHtml: true,
  allowedElements: ["h1", "h2", "h3", "h4", "h5", "h6", "p", "strong", "em",
    "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td"],
  unwrapDisallowed: true,
};

const MODEL_ANALYSIS_STAGES = [
  {
    key: "criteriaWeighting",
    title: "Criteria weighting",
  },
  {
    key: "alternativeEvaluation",
    title: "Alternative evaluation",
  },
];

const stageAnalysisFor = (execution, stage) =>
  execution?.stageAnalyses?.[stage] ??
  (stage === "alternativeEvaluation"
    ? execution?.alternativeEvaluationAnalysis
    : null);

const InterpretationPanel = ({ executions = [] }) => {
  const multiple = executions.length > 1;

  return (
    <Box
      sx={{
        overflowX: multiple ? "auto" : "visible",
        maxWidth: "100%",
      }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: multiple
            ? {
              xs: "1fr",
              md: `repeat(${executions.length}, minmax(360px, 1fr))`,
            }
            : "minmax(0, 1fr)",
          gap: 1.4,
          minWidth: multiple
            ? {
              md: executions.length * 360,
            }
            : 0,
          alignItems: "start",
        }}
      >
        {executions.map((execution) => {
          const evaluationEntry = stageAnalysisFor(execution, "alternativeEvaluation");
          const fullReport = hasVerifiedExecutionReport(execution, evaluationEntry);
          const report = splitLegacyMarkdownReport(evaluationEntry?.analysis);
          const general = report?.general ?? execution.genericAnalysis?.interpretation;
          const showGeneral = showGeneralInterpretation(execution, general);
          return (
            <Box
              key={execution.key}
              sx={[
                { ...comparisonDetailPanelSx, height: "auto", overflowX: "hidden",
                  ...(report ? { "& p": { lineHeight: 1.75, mb: 1.45 } } : {}) },
                (theme) => report ? theme.applyStyles("light", {
                  background: (theme.vars ?? theme).palette.background.paper,
                  borderColor: (theme.vars ?? theme).palette.divider,
                }) : {},
              ]}
            >
              {multiple ? (
                <Box
                  component="h2"
                  sx={{
                    m: 0,
                    fontSize: "28px",
                    fontWeight: 950,
                    lineHeight: 1.15,
                    color: "text.primary",
                  }}
                >
                  {execution.displayLabel}
                </Box>
              ) : null}

              {showGeneral && !fullReport && <>
              <Box component="h3" sx={stageHeadingSx}>
                General analysis
              </Box>

              {general ? (
                <ReactMarkdown
                  {...(useGeneralReportStyle(execution, report) ? reportMarkdownProps : {})}
                  remarkPlugins={[remarkGfm]}
                  components={markdownComponents}
                >
                  {general}
                </ReactMarkdown>
              ) : (
                <Alert severity="info">
                  General analysis is not available for this execution. Reload
                  Analysis to generate it.
                </Alert>
              )}</>}

              {MODEL_ANALYSIS_STAGES.map((stage) => {
                if (fullReport && stage.key !== "alternativeEvaluation") return null;
                const entry = stageAnalysisFor(execution, stage.key);
                const { interpretation, renderer, reportStyle } = interpretationPresentation(execution, stage.key, entry, report);
                const LegacyRenderer = resolveLegacyInterpretationRenderer(renderer);

                if (!interpretation && !LegacyRenderer) {
                  return null;
                }

                return (
                  <Box
                    key={stage.key}
                    sx={{
                      mt: 3.2,
                    }}
                  >
                    {!fullReport && <Box component="h3" sx={stageHeadingSx}>
                      {stage.title}
                    </Box>}

                    {LegacyRenderer ? <LegacyRenderer execution={execution} facts={entry?.analysis?.facts} /> : <ReactMarkdown
                      {...(reportStyle ? reportMarkdownProps : {})}
                      remarkPlugins={[remarkGfm]}
                      components={markdownComponents}
                    >
                      {interpretation}
                    </ReactMarkdown>}
                  </Box>
                );
              })}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

export default InterpretationPanel;
