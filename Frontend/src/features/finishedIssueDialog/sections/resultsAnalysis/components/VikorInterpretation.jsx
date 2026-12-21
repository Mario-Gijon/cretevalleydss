import { Stack, Typography } from "@mui/material";
import { describeVikorResult, describeVikorStrategy, describeVikorCompromiseForDecision } from "../logic/vikorPresentation.js";

export default function VikorInterpretation({ execution, facts }) {
  const description = describeVikorResult(facts, execution);
  const change = description && describeVikorStrategy(execution?.stageAnalyses?.alternativeEvaluation, execution, true);
  const paragraphs = description ? [
    description.tradeoff,
    describeVikorCompromiseForDecision(facts, description),
    change,
  ].filter(Boolean) : ["The saved VIKOR analysis does not contain enough verified detail to explain the trade-offs or establish a compromise set."];
  return <Stack spacing={1.4}>
    {paragraphs.map((paragraph) => <Typography key={paragraph} component="p" color="text.secondary"
      sx={{ fontSize: "15px", lineHeight: 1.75, overflowWrap: "anywhere", m: 0 }}>{paragraph}</Typography>)}
  </Stack>;
}
