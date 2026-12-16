import { Box, useTheme } from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import { buildPairwiseMatrixSx, pairwiseMatrixSx } from "../styles/pairwiseMatrix.styles.js";

const PairwiseMatrix = ({ rows, columns, itemCount, labelField }) => {
  const theme = useTheme();
  return (
    <Box sx={pairwiseMatrixSx.container}>
      <DataGrid
        autoHeight
        rows={rows}
        columns={columns}
        density="compact"
        hideFooter
        disableColumnMenu
        disableColumnFilter
        disableColumnSorting
        disableColumnSelector
        disableRowSelectionOnClick
        getRowId={(row) => row.id}
        getCellClassName={(params) => {
          if (params.field === labelField) return "first-column";
          return params.row.id === params.field ? "diagonal-cell" : "pairwise-grid-cell";
        }}
        sx={buildPairwiseMatrixSx({ theme, itemCount })}
      />
    </Box>
  );
};

export default PairwiseMatrix;
