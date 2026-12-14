import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  cancelGisHandoff,
  confirmGisPublication,
  getGisPublicationPreview,
} from "../../../services/gisIntegration.service";
import { buildCreateIssueAlternativeId } from "../logic/createIssueAlternativeIds";
import { normalizeGisAlternativeName, validateGisAlternativeImportNames } from "../logic/gisAlternativeImport";
import { CreateIssueInfoNote } from "../components/CreateIssueInfoNote";

const formatValue = (value, unit, status) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    const formatted = `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)}${unit ? ` ${unit}` : ""}`;
    return status === "partial_data" ? `Partial · ${formatted}` : formatted;
  }
  if (status === "pending" || status === "running") return "Pending";
  if (status === "error") return "Error";
  return "No data";
};

export function GisPublicationReturnDialog() {
  const { alternatives, setAlternatives, gisDraftContextId, persistDraftNow } = useCreateIssueContext();
  const [returnState, setReturnState] = useState(null);
  const [publicationId, setPublicationId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [selectedGeometryIds, setSelectedGeometryIds] = useState([]);
  const [names, setNames] = useState({});
  const [phase, setPhase] = useState("idle");
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const initializedRef = useRef(false);

  const loadPreview = useCallback(async (state, draftId, id) => {
    setPhase("loading");
    setError("");
    try {
      const result = await getGisPublicationPreview(state, draftId, id);
      setPreview(result);
      setNames(Object.fromEntries(result.alternatives.map((item) => [item.geometryId, item.name])));
      const alreadyImported = new Set(alternatives.map((item) => item.gisSource?.geometryId).filter(Boolean));
      setSelectedGeometryIds(result.alternatives.filter((item) => !alreadyImported.has(item.geometryId)).map((item) => item.geometryId));
      setPhase("ready");
    } catch (requestError) {
      setError(requestError?.message || "The GIS publication could not be loaded.");
      setPhase("error");
    }
  }, [alternatives]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const url = new URL(window.location.href);
    const state = url.searchParams.get("gis_state");
    const id = url.searchParams.get("gis_publication");
    const cancelled = url.searchParams.get("gis_cancelled") === "1";
    if (!state && !id && !cancelled) return;

    url.searchParams.delete("gis_state");
    url.searchParams.delete("gis_publication");
    url.searchParams.delete("gis_cancelled");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);

    if (!state) {
      setNotice({ severity: "error", text: "The GIS return did not include a valid handoff context." });
      return;
    }
    setReturnState(state);
    if (cancelled) {
      setPhase("canceling");
      void cancelGisHandoff(state, gisDraftContextId).then(() => {
        setPhase("idle");
        setReturnState(null);
        setNotice({ severity: "info", text: "Returned from GIS without importing alternatives. Your draft is unchanged." });
      }).catch((requestError) => {
        setPhase("idle");
        setReturnState(null);
        setNotice({ severity: "warning", text: requestError?.message || "The cancelled GIS handoff could not be confirmed." });
      });
      return;
    }
    if (!id) {
      setPhase("canceling");
      void cancelGisHandoff(state, gisDraftContextId).catch(() => null).finally(() => {
        setPhase("idle");
        setReturnState(null);
        setNotice({ severity: "warning", text: "No GIS publication was selected. Your draft is unchanged." });
      });
      return;
    }
    setPublicationId(id);
    void loadPreview(state, gisDraftContextId, id);
  }, [gisDraftContextId, loadPreview]);

  const existingGeometryIds = useMemo(
    () => new Set(alternatives.map((item) => item.gisSource?.geometryId).filter(Boolean)),
    [alternatives],
  );

  const validationErrors = useMemo(() => validateGisAlternativeImportNames({
    alternatives: preview?.alternatives || [],
    selectedGeometryIds,
    names,
    existingAlternatives: alternatives,
  }), [alternatives, names, preview, selectedGeometryIds]);

  const canImport = phase === "ready" && selectedGeometryIds.length > 0
    && selectedGeometryIds.every((id) => !validationErrors[id]);

  const handleCancel = async () => {
    if (!returnState) {
      setPhase("idle");
      setPreview(null);
      return;
    }
    setPhase("canceling");
    setError("");
    try {
      await cancelGisHandoff(returnState, gisDraftContextId);
    } catch (requestError) {
      setError(requestError?.message || "Could not close the GIS handoff.");
    }
    setPhase("idle");
    setReturnState(null);
    setPreview(null);
    setNotice({ severity: "info", text: "Import cancelled. Your draft is unchanged." });
  };

  const handleConfirmImport = async () => {
    if (!returnState || !publicationId || !canImport) return;
    setPhase("confirming");
    setError("");
    try {
      const confirmed = await confirmGisPublication(returnState, gisDraftContextId, publicationId);
      const selected = new Set(selectedGeometryIds);
      const confirmedById = new Map(confirmed.alternatives.map((item) => [item.geometryId, item]));
      const imported = preview.alternatives.filter((item) => selected.has(item.geometryId)).map((item) => {
        const authoritative = confirmedById.get(item.geometryId) || item;
        return {
          id: buildCreateIssueAlternativeId(),
          name: normalizeGisAlternativeName(names[item.geometryId] ?? item.name),
          description: "",
          gisSource: {
            provider: "cretevalley-gis",
            publicationId: confirmed.id,
            geometryId: authoritative.geometryId,
            originalName: authoritative.name,
            criterionValues: authoritative.criteria.map((cell) => {
              const definition = confirmed.criteria.find((item) => item.id === cell.criterionId);
              return {
                ...cell,
                name: definition?.name || cell.criterionId,
                description: definition?.description || "",
                definitionAvailable: definition?.definitionAvailable !== false,
              };
            }),
          },
        };
      });
      const nextAlternatives = [...alternatives, ...imported];
      setAlternatives(nextAlternatives);
      await persistDraftNow({ alternatives: nextAlternatives });
      setReturnState(null);
      setPreview(null);
      setPhase("idle");
      setNotice({ severity: "success", text: `Added ${imported.length} geographical ${imported.length === 1 ? "alternative" : "alternatives"}. Objective values are retained as reference data only.` });
    } catch (requestError) {
      setError(requestError?.message || "The publication could not be confirmed.");
      setPhase("error");
    }
  };

  const dialogOpen = Boolean(returnState) && phase !== "idle";

  return <>
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)} sx={{ mb: 1 }}>{notice.text}</Alert>}
    <Dialog open={dialogOpen} onClose={phase === "loading" || phase === "confirming" || phase === "canceling" ? undefined : handleCancel} fullWidth maxWidth="md" aria-labelledby="gis-publication-review-title">
      <DialogTitle id="gis-publication-review-title">Review GIS publication</DialogTitle>
      <DialogContent dividers>
        {phase === "loading" || phase === "canceling" ? <Stack direction="row" gap={1} alignItems="center" sx={{ py: 3 }}><CircularProgress size={20} /><Typography>Loading the returned publication…</Typography></Stack> : null}
        {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
        {preview && <Stack spacing={1.25}>
          <Typography variant="body2" color="text.secondary">Select the geographical alternatives to add. You can rename them to resolve conflicts with existing alternatives. Publication: {preview.id}</Typography>
          {preview.alternatives.map((item, index) => {
            const alreadyImported = existingGeometryIds.has(item.geometryId);
            const chosen = selectedGeometryIds.includes(item.geometryId);
            return <Stack key={item.geometryId} spacing={0.4} sx={{ p: 1, border: 1, borderColor: "divider", borderRadius: 1.5 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                <FormControlLabel
                  sx={{ minWidth: { sm: 128 }, mr: 0 }}
                  control={<Checkbox checked={chosen} disabled={alreadyImported || phase !== "ready"} onChange={(event) => setSelectedGeometryIds((current) => event.target.checked ? [...current, item.geometryId] : current.filter((id) => id !== item.geometryId))} />}
                  label={alreadyImported ? `Already added · ${index + 1}` : `Alternative ${index + 1}`}
                />
                <TextField
                  label="Alternative name"
                  size="small"
                  fullWidth
                  value={names[item.geometryId] ?? item.name}
                  disabled={alreadyImported || phase !== "ready"}
                  onChange={(event) => setNames((current) => ({ ...current, [item.geometryId]: event.target.value }))}
                  error={Boolean(validationErrors[item.geometryId])}
                  helperText={validationErrors[item.geometryId] || `${normalizeGisAlternativeName(names[item.geometryId] ?? item.name).length} / 60`}
                />
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ pl: { sm: "140px" } }}>
                {item.geometryType || "Area"} · {item.criteria.map((cell) => {
                  const criterionName = preview.criteria.find((criterion) => criterion.id === cell.criterionId)?.name || cell.criterionId;
                  return `${criterionName}: ${formatValue(cell.value, cell.unit, cell.status)}`;
                }).join(" · ") || "No objective values"}
              </Typography>
            </Stack>;
          })}
          {selectedGeometryIds.length + alternatives.length < 2 && <CreateIssueInfoNote>The draft needs at least two alternatives before an Issue can be created.</CreateIssueInfoNote>}
        </Stack>}
        {!preview && phase === "error" && <Typography variant="body2">Retry the request or close the handoff without changing the draft.</Typography>}
      </DialogContent>
      <DialogActions>
        {phase === "error" && returnState && publicationId && <Button onClick={() => void loadPreview(returnState, gisDraftContextId, publicationId)}>Retry</Button>}
        <Button onClick={handleCancel} disabled={phase === "confirming" || phase === "canceling"}>Cancel import</Button>
        <Button onClick={handleConfirmImport} variant="contained" disabled={!canImport || phase === "confirming"}>
          {phase === "confirming" ? "Confirming…" : "Add selected alternatives"}
        </Button>
      </DialogActions>
    </Dialog>
  </>;
}
