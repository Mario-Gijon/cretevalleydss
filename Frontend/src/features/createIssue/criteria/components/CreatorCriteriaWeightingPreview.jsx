import { useRef, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { previewCriteriaWeighting } from "../../../../services/issue.service";
import { buildCreatorWeightingPreviewSignature } from "../../logic/createIssueCriteriaWeightingInitialization";

const CreatorCriteriaWeightingPreview = ({ config, criteria, onApply, ResultDetails }) => {
  const signature = buildCreatorWeightingPreviewSignature({ config, criteria });
  const currentSignature = useRef(signature);
  currentSignature.current = signature;
  const [preview, setPreview] = useState(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const applied = config?.creatorWeightingApplication?.signature === signature
    ? config.creatorWeightingApplication.result : null;
  const result = preview?.signature === signature ? preview.result : applied;
  const error = failure?.signature === signature ? failure.message : null;

  const compute = async () => {
    const requestedSignature = signature;
    setPending(true);
    setFailure(null);
    setPreview(null);
    try {
      const response = await previewCriteriaWeighting({
        criteria: criteria.map(({ id, name, type }) => ({ id, name, type })),
        config: {
          criteriaWeightingModelKey: config.criteriaWeightingModelKey,
          criteriaWeightingParameters: config.criteriaWeightingParameters ?? {},
          payload: config.payload,
        },
      });
      if (currentSignature.current !== requestedSignature) return;
      if (!response.success || !response.data?.weightsByCriterion) {
        setFailure({ signature: requestedSignature, message: response.message || "Unable to compute criterion weights." });
      } else {
        setPreview({ signature: requestedSignature, result: response.data });
      }
    } catch {
      if (currentSignature.current === requestedSignature) {
        setFailure({ signature: requestedSignature, message: "Unable to compute criterion weights." });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Button color="info" variant="outlined" onClick={compute} disabled={pending || !criteria.length} sx={{ alignSelf: "flex-start" }}>
        {pending ? "Computing…" : "Compute weights"}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      {result && (
        <Stack spacing={0.75} aria-label="Computed criterion weights">
          <Typography variant="subtitle2">Computed criterion weights</Typography>
          {criteria.map(({ id, name }) => (
            <Typography key={id} variant="body2">{name} · {(result.weightsByCriterion[id] * 100).toFixed(2)}%</Typography>
          ))}
          {ResultDetails && <ResultDetails result={result} />}
          <Button color="info" variant="contained" disabled={Boolean(applied)} sx={{ alignSelf: "flex-start" }}
            onClick={() => onApply({ signature, result })}>
            {applied ? "Weights applied" : "Apply weights"}
          </Button>
        </Stack>
      )}
    </Stack>
  );
};

export default CreatorCriteriaWeightingPreview;
