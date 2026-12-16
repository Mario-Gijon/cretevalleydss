import { Box, Chip, Stack } from "@mui/material";
import { pairwiseMatrixCellSx as sx } from "../styles/pairwiseMatrixCell.styles.js";

const PairwiseMatrixCell = ({ diagonal, diagonalLabel = "Neutral", collectivePresentation, children }) => {
  if (diagonal) return <Box sx={sx.diagonal}>{diagonalLabel}</Box>;
  return (
    <Stack direction="row" alignItems="center" sx={sx.container}>
      <Box sx={sx.value}>
        <Box sx={sx.inputBoundary} onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}>
          {children}
        </Box>
      </Box>
      {collectivePresentation ? (
        <Chip label={collectivePresentation.label} title={collectivePresentation.title}
          variant="outlined" color="info" size="small" sx={sx.chip} />
      ) : null}
    </Stack>
  );
};

export default PairwiseMatrixCell;
