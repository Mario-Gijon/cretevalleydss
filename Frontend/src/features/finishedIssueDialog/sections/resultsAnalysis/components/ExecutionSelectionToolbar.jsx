import { useState } from "react";
import { Box, Button, Checkbox, Chip, ListItemText, Menu, MenuItem, Stack, Tooltip, Typography } from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import CompareArrowsRoundedIcon from "@mui/icons-material/CompareArrowsRounded";

import { analysisToolbarLightSx, executionSelectionToolbarSx } from "../resultsAnalysis.styles.js";

const ExecutionSelectionToolbar = ({ data, selectedExecutionKeys, onToggleExecution, onRemoveExecution, onSelectBase, reload }) => {
  const [anchorEl, setAnchorEl] = useState(null);
  const selectedSet = new Set(selectedExecutionKeys);

  return <Box sx={[executionSelectionToolbarSx, analysisToolbarLightSx]}>
    <Stack direction="row" spacing={0.8} alignItems="center">
      <CompareArrowsRoundedIcon sx={{ color: "secondary.light" }} />
      <Typography variant="body2" sx={{ fontWeight: "fontWeightBold" }}>{data.selection.label}</Typography>
      <Typography variant="caption" color="text.secondary">({data.selectableOptions.filter((option) => option.selectable).length} available)</Typography>
    </Stack>
    {!selectedSet.has("base") && <Button size="small" color="secondary" onClick={onSelectBase}>View base</Button>}
    <Stack direction ="row" spacing={0.7} useFlexGap flexWrap="wrap" sx={{ minWidth: 0, flex: 1 }}>
      {data.selected.length > 1 ? data.selected.map((execution) => <Chip key={execution.key} label={execution.displayLabel} title={execution.fullLabel} onDelete={() => onRemoveExecution(execution.key)} variant="outlined" sx={{ maxWidth: 260, borderColor: execution.color, color: "text.primary", "& .MuiChip-label": { overflow: "hidden", textOverflow: "ellipsis" } }} />) : null}
    </Stack>
    <Button size="small" color="secondary" variant="outlined" startIcon={<RefreshRoundedIcon />} disabled={reload?.loading} onClick={() => reload?.reload(selectedExecutionKeys)}>{reload?.loading ? "Reloading…" : "Reload analysis"}</Button>
    <Tooltip describeChild title={data.selection.canAddMore ? "Select executions" : "Remove an execution to select another"}>
      <Button size="small" color="secondary" variant="outlined" startIcon={<AddRoundedIcon />} onClick={(event) => setAnchorEl(event.currentTarget)}>Executions</Button>
    </Tooltip>
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)} slotProps={{ paper: { sx: { maxHeight: 360, minWidth: 300 } } }}>
      {data.selectableOptions.map((option) => {
        const selected = selectedSet.has(option.key);
        const disabled = !option.selectable || (!selected && !data.selection.canAddMore) || (selected && selectedExecutionKeys.length === 1);
        return <MenuItem key={option.key} disabled={disabled} onClick={() => onToggleExecution(option.key)}>
          <Checkbox color="secondary" checked={selected} disabled={disabled} />
          <ListItemText primary={option.displayLabel} secondary={option.selectable ? null : option.unavailableReason || "Ranking unavailable"} />
        </MenuItem>;
      })}
    </Menu>
  </Box>;
};

export default ExecutionSelectionToolbar;
