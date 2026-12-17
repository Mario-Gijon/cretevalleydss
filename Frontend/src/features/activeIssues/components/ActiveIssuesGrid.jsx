import { Box } from "@mui/material";

import ActiveIssueCard from "./ActiveIssueCard";

/**
 * Grid principal de issues activos.
 *
 * @param {Object} props Props del componente.
 * @param {Array} props.issues Issues visibles.
 * @param {Function} props.onOpenIssue Acción al abrir un issue.
 * @param {Object} props.sx Estilos adicionales del grid.
 * @returns {JSX.Element}
 */
const ActiveIssuesGrid = ({ issues = [], onOpenIssue, sx }) => {
  return (
    <Box sx={{ display: "grid", gap: 1.5, alignItems: "stretch",
      gridTemplateColumns: {
        xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))",
        md: "repeat(3, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))",
      }, ...sx }}>
      {(issues || []).map((issue) => (
        <ActiveIssueCard
          key={issue.id}
          issue={issue}
          onOpenIssue={onOpenIssue}
        />
      ))}
    </Box>
  );
};

export default ActiveIssuesGrid;
