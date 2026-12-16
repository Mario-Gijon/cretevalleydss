import { MenuItem, TextField } from "@mui/material";
import PairwiseMatrixCell from "../../../shared/components/PairwiseMatrixCell.jsx";

const CriteriaPairwiseCell = ({ row, column, value, diagonal, readOnly, options, onChange, ComparisonInput, tabIndex }) => {
  const selected = options?.find((option) => value !== null && Math.abs(option.value - value) <= 1e-12);
  const label = `${row.name} compared with ${column.name}`;
  return (
    <PairwiseMatrixCell diagonal={diagonal} diagonalLabel="1 — Neutral">
      {ComparisonInput ? (
        <ComparisonInput row={row} column={column} value={value} options={options} readOnly={readOnly}
          label={label} tabIndex={tabIndex} onChange={onChange} />
      ) : options ? (
        <TextField select color="info" fullWidth disabled={readOnly}
          value={selected ? String(selected.value) : ""}
          onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))}
          SelectProps={{
            displayEmpty: true,
            inputProps: { "aria-label": label },
            renderValue: (value) => options.find((option) => String(option.value) === value)?.label ?? "",
          }}>
          <MenuItem value="">Clear comparison</MenuItem>
          {options.map((option) => <MenuItem key={option.value} value={String(option.value)}>{option.label}</MenuItem>)}
        </TextField>
      ) : (
        <TextField type="number" color="info" fullWidth disabled={readOnly} value={value ?? ""}
          inputProps={{ "aria-label": label, min: 0, step: "any" }}
          onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))} />
      )}
    </PairwiseMatrixCell>
  );
};

export default CriteriaPairwiseCell;
