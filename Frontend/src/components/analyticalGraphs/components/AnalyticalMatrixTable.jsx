import { Box, Tooltip } from "@mui/material";

// Data and units belong to the caller. Rows and columns may be different sets;
// renderCell decides which cells are applicable, without mirroring or filling data.
export function AnalyticalMatrixTable({ rows, columns, label, testId, renderCell, renderColumn, cornerSx, sx }) {
  return <Box component="table" aria-label={label} data-testid={testId}
    sx={{ width: "100%", borderCollapse: "separate", borderSpacing: 0.5, tableLayout: "fixed", ...sx }}>
    <thead><tr><Box component="th" scope="col" sx={cornerSx}>Alternative</Box>
      {columns.map((column) => <th scope="col" key={column.key}>
        {renderColumn ? renderColumn(column) : column.label || column.key}
      </th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={row.key}><th scope="row">{row.label || row.key}</th>
      {columns.map((column, j) => <td key={column.key}>{renderCell({ row, column, i, j })}</td>)}
    </tr>)}</tbody>
  </Box>;
}

export function MatrixValue({ description, children, sx }) {
  return <Tooltip title={description}><Box component="span" tabIndex={0} aria-label={description}
    sx={{ display: "block", borderRadius: 1, ...sx }}>{children}</Box></Tooltip>;
}
