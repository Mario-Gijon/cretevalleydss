import { Checkbox, FormControlLabel, Stack, Typography } from "@mui/material";

import { supportsExperimentalLab } from "../../hooks/useExperimentalLabSelection";

export const ExperimentalLabOption = ({ model, enabled, onChange }) => {
  if (!supportsExperimentalLab(model)) return null;
  return (
    <Stack>
      <FormControlLabel control={<Checkbox checked={enabled === true}
        onChange={(event) => onChange(event.target.checked)} />} label="Enable Experimental Lab" />
      <Typography variant="caption" color="text.secondary">
        Preparing the experimental lab may make resolution slower.
      </Typography>
    </Stack>
  );
};
