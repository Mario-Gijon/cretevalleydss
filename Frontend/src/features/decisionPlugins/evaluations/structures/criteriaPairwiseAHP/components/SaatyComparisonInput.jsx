import { useId, useRef, useState } from "react";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { Box, Button, ButtonBase, Popover, Stack, Typography } from "@mui/material";
import { saatyComparisonInputSx as sx } from "./saatyComparisonInput.styles.js";

const SaatyComparisonInput = ({ row, column, value, options, readOnly, label, tabIndex, onChange }) => {
  const [anchor, setAnchor] = useState(null);
  const dialogId = useId();
  const titleId = useId();
  const focusRef = useRef(null);
  const selected = options.find((option) => value !== null && Math.abs(option.value - value) <= 1e-12);
  const equal = options.find((option) => option.value === 1);

  const choose = (nextValue) => {
    setAnchor(null);
    onChange(nextValue);
  };

  const valueButton = (option) => {
    const active = selected === option;
    return (
      <Button key={option.value} ref={(active || (!selected && option === equal)) ? focusRef : undefined}
        size="small" color="info" variant={active ? "contained" : "outlined"} aria-pressed={active}
        sx={option === equal ? sx.equal : sx.value} onClick={() => choose(option.value)}>
        {option === equal ? "1 — Equal importance" : option.label}
      </Button>
    );
  };

  return (
    <>
      <ButtonBase disabled={readOnly} tabIndex={tabIndex} sx={sx.trigger} aria-label={label}
        aria-description={selected?.label ?? "No comparison selected"} aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)} aria-controls={anchor ? dialogId : undefined}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }}
        onClick={(event) => setAnchor(event.currentTarget)}>
        <Typography variant="body2" component="span">{selected?.label ?? ""}</Typography>
        <ArrowDropDownIcon fontSize="small" aria-hidden="true" />
      </ButtonBase>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }} marginThreshold={12}
        TransitionProps={{ onEntered: () => focusRef.current?.focus() }}
        slotProps={{ paper: {
          id: dialogId, role: "dialog", "aria-modal": true, "aria-labelledby": titleId, sx: sx.paper,
          onKeyDown: (event) => {
            if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", " "].includes(event.key)) {
              event.stopPropagation();
            }
          },
        } }}>
        <Stack spacing={1.25}>
          <Typography id={titleId} variant="subtitle2" sx={sx.names}>
            Row: {row.name} / Column: {column.name}
          </Typography>
          <Box>
            <Typography variant="caption" color="text.secondary">Column criterion is more important</Typography>
            <Box sx={sx.values}>{options.filter(({ value: option }) => option < 1).map(valueButton)}</Box>
          </Box>
          {equal && valueButton(equal)}
          <Box>
            <Typography variant="caption" color="text.secondary">Row criterion is more important</Typography>
            <Box sx={sx.values}>{options.filter(({ value: option }) => option > 1).map(valueButton)}</Box>
          </Box>
          <Button size="small" disabled={!selected} sx={sx.clear} onClick={() => choose(null)}>
            Clear comparison
          </Button>
        </Stack>
      </Popover>
    </>
  );
};

export default SaatyComparisonInput;
