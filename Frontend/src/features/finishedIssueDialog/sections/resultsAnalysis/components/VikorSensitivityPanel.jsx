import { useContext, useMemo, useState } from "react";
import { AuthContext } from "../../../../../context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import VikorScenarioPreview from "./VikorScenarioPreview.jsx";
import { Alert, Box, Button, Slider, Stack, TextField, Typography, useTheme } from "@mui/material";
import { Line } from "react-chartjs-2";
import { Chart as ChartJS, LinearScale, LineController, LineElement, PointElement, Legend, Tooltip } from "chart.js";
import { buildCartesianChartOptions } from "../../../../../components/analyticalGraphs/chartTheme.js";
import { buildSensitivitySeries } from "../logic/sensitivitySeries.js";
import { evaluateVikorAt, readVikorSensitivity, vikorCrossings } from "../logic/vikorSensitivity.js";
import ResultsChartCard from "./ResultsChartCard.jsx";

ChartJS.register(LinearScale, LineController, LineElement, PointElement, Legend, Tooltip);
const format = (n) => Number(n.toPrecision(8)).toString();

function VikorExplorer({ execution, saveContext }) {
  const contract = useMemo(() => readVikorSensitivity(execution), [execution]);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [v, setV] = useState(contract?.v ?? .5);
  const [input, setInput] = useState(String(contract?.v ?? .5));
  const theme = useTheme();
  const crossings = useMemo(() => vikorCrossings(contract), [contract]);
  const chart = useMemo(() => {
    if (!contract) return null;
    const ids = contract.lines.map((x) => x.id), names = contract.lines.map((x) => x.name);
    const entries = [0, 1].map((value) => ({ weights: [value],
      scores: contract.lines.map((x) => value * x.s + (1 - value) * x.r) }));
    return { datasets: buildSensitivitySeries({ alternativeIds: ids, alternatives: names }, entries, 0) };
  }, [contract]);
  if (!contract || !chart) return <Alert severity="info">Verified VIKOR sensitivity is unavailable.</Alert>;
  const options = buildCartesianChartOptions({ xAxis: { label: "Strategy coefficient (v)" },
    yAxis: { label: "VIKOR index (Q)", min: 0, max: 1 },
    tooltipLabel: (c) => `${c.dataset.label} · v ${format(c.raw.x)} · Q ${format(c.raw.y)}` });
  options.scales.x = { ...options.scales.x, type: "linear", min: 0, max: 1 };
  for (const axis of Object.values(options.scales)) {
    axis.ticks = { ...axis.ticks, color: theme.palette.text.secondary };
    axis.title = { ...axis.title, color: theme.palette.text.primary };
    axis.grid = { ...axis.grid, color: theme.palette.divider };
  }
  options.plugins.legend.labels.color = theme.palette.text.primary;
  options.animation = false;
  const result = preview ? evaluateVikorAt(contract, v) : null;
  const setValue = (value) => { setV(value); setInput(String(value)); };
  const name = (id) => contract.lines.find((x) => x.id === id)?.name || id;
  return <Stack spacing={2} sx={{ minWidth: 0 }}>
    <Typography variant="body2">Each line is Q as an affine function of v with the recorded S, R and weights fixed. Lower Q is preferred. Crossings are calculated from the line equations using floating-point precision.</Typography>
    <Box sx={{ width: "100%", height: { xs: 300, sm: 360 }, minWidth: 0 }}>
      <Line data={chart} options={options} role="img" aria-label="VIKOR Q by strategy coefficient" />
    </Box>
    <Box component="details"><Box component="summary" sx={{ cursor: "pointer" }}>Calculated crossings and advantage boundaries ({crossings.length})</Box>
      <Box sx={{ maxHeight: 240, overflowY: "auto" }}>
        {crossings.length ? crossings.map((r, i) => <Typography key={`${r.kind}-${r.ids.join("-")}-${i}`} variant="body2" sx={{ overflowWrap: "anywhere" }}>
          {r.kind === "order" ? "Order crossing" : "Advantage boundary"} · v = {format(r.v)} · {r.ids.map(name).join(" / ")}
        </Typography>) : <Typography variant="body2">No interior crossings or boundaries were found.</Typography>}
      </Box>
    </Box>
    <Button variant="outlined" onClick={() => setPreview(!preview)} disabled={saving} aria-expanded={preview} sx={{ alignSelf: "flex-start" }}>
      {preview ? "Close experimental preview" : "Open experimental VIKOR Lab"}
    </Button>
    {preview && <Stack spacing={1.5}>
      <Alert severity="info">Experimental preview. The official execution remains unchanged.</Alert>
      <TextField color="experimentalLab" label="Strategy coefficient (v)" type="number" size="small" value={input}
        inputProps={{ min: 0, max: 1, step: "any" }} disabled={saving} sx={{ maxWidth: 260 }}
        onChange={(event) => { const raw = event.target.value; setInput(raw); const n = Number(raw);
          if (raw !== "" && Number.isFinite(n) && n >= 0 && n <= 1) setV(n); }}
        onBlur={() => setInput(String(v))} />
      <Slider color="experimentalLab" aria-label="Adjust strategy coefficient" min={0} max={1} step={.01} value={v} disabled={saving} onChange={(_, n) => setValue(n)} />
      <Button color="experimentalLab" onClick={() => setValue(contract.v)} disabled={saving} sx={{ alignSelf: "flex-start" }}>Reset to official v</Button>
      {saveContext ? <VikorScenarioPreview issueId={saveContext.issueId} attemptId={contract.attemptId}
        v={v} valid={input.trim() !== "" && Number(input) === v && v >= 0 && v <= 1}
        refreshPayload={saveContext.refreshPayload} showSnackbarAlert={saveContext.showSnackbarAlert}
        onSavingChange={setSaving} /> : <Box aria-live="polite" sx={{ minWidth: 0 }}>
        {result?.status === "no-discrimination" ? <Alert severity="info">No active term distinguishes the alternatives at this v.</Alert> : <>
          {result?.status === "shared-lead" && <Alert severity="info">The leading values are equal within display precision.</Alert>}
          {result?.flat && <Alert severity="info">The DSS flat-term extension applies. No normative compromise is certified.</Alert>}
          <Box sx={{ overflowX: "auto" }}><Box component="table" aria-label="Experimental VIKOR values" sx={{ width: "100%", textAlign: "left" }}>
            <thead><tr><th scope="col">Position</th><th scope="col">Alternative</th><th scope="col">Q</th></tr></thead>
            <tbody>{result?.groups?.flatMap((group, i) => group.map((row) => <tr key={row.id}>
              <td>{i + 1}</td><th scope="row">{row.name}</th><td>{format(row.q)}</td>
            </tr>))}</tbody>
          </Box></Box>
          {result?.compromise ? <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
            Reference conditions in this preview · C1 {result.compromise.c1 ? "passes" : "fails"}, C2 {result.compromise.c2 ? "passes" : "fails"}. Set: {result.compromise.ids.map(name).join(", ")}.
          </Typography> : <Typography variant="body2">A compromise set is not certified for this preview.</Typography>}
        </>}
      </Box>}
    </Stack>}
  </Stack>;
}

export default function VikorSensitivityPanel({ execution }) {
  const [open, setOpen] = useState(false);
  const account = useContext(AuthContext)?.value;
  const dialog = useContext(FinishedIssueDialogContext);
  const issue = dialog?.dialog?.payload?.issue;
  const saveContext = execution?.key === "base" && issue?.id && account?.id === issue.owner?.id
    ? { issueId: issue.id, refreshPayload: dialog?.lab?.refreshPayload, showSnackbarAlert: dialog?.lab?.showSnackbarAlert } : null;
  const stage = execution?.stageAnalyses?.alternativeEvaluation ?? execution?.alternativeEvaluationAnalysis;
  const facts = stage?.analysis?.facts;
  if (execution?.modelApiKey !== "vikor" || stage?.apiModelKey !== "vikor" || !facts?.available
    || facts.sourcePhase !== execution.sourcePhase) return null;
  return <ResultsChartCard component="section" aria-label="VIKOR sensitivity">
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">VIKOR sensitivity</Typography>
      {(execution.fullLabel || execution.label || execution.name) && <Typography variant="caption" color="text.secondary">
        {execution.fullLabel || execution.label || execution.name}
      </Typography>}
      <Button variant="outlined" aria-expanded={open} onClick={() => setOpen(!open)} sx={{ alignSelf: "flex-start" }}>
        {open ? "Close v sensitivity" : "Explore v sensitivity"}
      </Button>
      {open && <VikorExplorer key={`${execution.key}:${facts.attemptId}:${facts.sourcePhase}:${facts.v}`} execution={execution} saveContext={saveContext} />}
    </Stack>
  </ResultsChartCard>;
}
