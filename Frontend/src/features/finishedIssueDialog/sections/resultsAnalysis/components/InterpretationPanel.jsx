import { Alert, Box, Typography } from "@mui/material";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { comparisonDetailPanelSx } from "../resultsAnalysis.styles.js";
import VikorInterpretation from "./VikorInterpretation.jsx";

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

// The authored TOPSIS report contains text, never live links or images. GFM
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

// The standard Markdown document is split only at its fixed phase headings so
// a real, separately executed Criteria weighting analysis can sit between them.
const splitTopsisReport = (execution) => {
  const analysis = stageAnalysisFor(execution, "alternativeEvaluation")?.analysis;
  if (analysis?.facts?.interpretationFormat !== "topsis-report-v1" ||
      typeof analysis.interpretation !== "string") return null;
  const heading = "\n\n### Alternative evaluation\n\n";
  const index = analysis.interpretation.indexOf(heading);
  if (!analysis.interpretation.startsWith("### General\n\n")) return null;
  if (index < 0) return { general: analysis.interpretation.slice("### General\n\n".length), alternativeEvaluation: "" };
  return { general: analysis.interpretation.slice("### General\n\n".length, index),
    alternativeEvaluation: analysis.interpretation.slice(index + heading.length) };
};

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
          const report = splitTopsisReport(execution);
          const general = report?.general ?? execution.genericAnalysis?.interpretation;
          const showGeneral = !["borda", "edas", "waspas"].includes(execution.modelApiKey) || Boolean(general?.trim());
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

              {showGeneral && <>
              <Box component="h3" sx={stageHeadingSx}>
                General analysis
              </Box>

              {general ? (
                <ReactMarkdown
                  {...(report || execution.modelApiKey === "edas" ? reportMarkdownProps : {})}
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
                const entry = stageAnalysisFor(execution, stage.key);
                const vikor = stage.key === "alternativeEvaluation"
                  && (entry?.apiModelKey ?? execution.modelApiKey) === "vikor";
                const borda = stage.key === "alternativeEvaluation"
                  && (entry?.apiModelKey ?? execution.modelApiKey) === "borda";
                const edas = stage.key === "alternativeEvaluation"
                  && (entry?.apiModelKey ?? execution.modelApiKey) === "edas";
                const waspas = stage.key === "alternativeEvaluation"
                  && (entry?.apiModelKey ?? execution.modelApiKey) === "waspas";
                const promethee = stage.key === "alternativeEvaluation"
                  && (entry?.apiModelKey ?? execution.modelApiKey) === "promethee_vi";
                const interpretation = promethee
                  ? entry?.analysis?.facts?.interpretationFormat === "promethee_vi-report-v1"
                    && (entry.analysis.facts.available === false || entry.analysis.facts.sourcePhase === execution.sourcePhase)
                    ? entry.analysis.interpretation
                    : "The saved execution does not verify the reference flows. Its recorded ranking remains available."
                  : waspas
                  ? entry?.analysis?.facts?.interpretationFormat === "waspas-report-v1"
                    && (entry.analysis.facts.available === false || entry.analysis.facts.sourcePhase === execution.sourcePhase)
                    ? entry.analysis.interpretation
                    : "The saved execution does not verify the sum and product components. Its recorded ranking remains available."
                  : edas
                  ? entry?.analysis?.facts?.interpretationFormat === "edas-report-v1"
                    && (entry.analysis.facts.available === false || entry.analysis.facts.sourcePhase === execution.sourcePhase)
                    ? entry.analysis.interpretation
                    : "The saved execution does not verify distances from the average. Its recorded ranking remains available."
                  : borda
                  ? ["borda-report-v1", "borda-report-v2"].includes(entry?.analysis?.facts?.interpretationFormat)
                    && entry.analysis.facts.sourcePhase === execution.sourcePhase
                    ? entry.analysis.interpretation
                    : "The saved execution does not verify criterion positions. Its recorded order remains available, but criterion contributions cannot be established."
                  : (stage.key === "alternativeEvaluation" ? report?.alternativeEvaluation : null)
                    ?? entry?.analysis?.interpretation;

                if (!interpretation && !vikor) {
                  return null;
                }

                return (
                  <Box
                    key={stage.key}
                    sx={{
                      mt: 3.2,
                    }}
                  >
                    <Box component="h3" sx={stageHeadingSx}>
                      {stage.title}
                    </Box>

                    {vikor ? <VikorInterpretation execution={execution} facts={entry?.analysis?.facts} /> : <ReactMarkdown
                      {...((report || edas || waspas || promethee) && stage.key === "alternativeEvaluation" ? reportMarkdownProps : {})}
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
