import { useMemo } from "react";
import { DataGrid } from "@mui/x-data-grid";
import { Alert, Box, useTheme } from "@mui/material";

import { buildEvaluationMatrixDataGridSx } from "../../shared/styles/evaluationMatrixTable.styles";
import { isPlainObject } from "../../../../../utils/common/objects";
import { alternativeCriteriaMatrixViewSx } from "./styles/AlternativeCriteriaMatrixView.styles";
import Cell from "./components/Cell";
import { buildColumns } from "./operations/buildColumns";
import { buildRows } from "./operations/buildRows";
import { resolveCollective } from "./operations/resolveCollective";
import { updateValue } from "./operations/updateValue";
import { validateValue } from "./operations/validateValue";

const AlternativeCriteriaMatrixView = ({
  decisionContext,
  evaluation,
  setEvaluation,
  collectiveEvaluation,
  readOnly,
}) => {
  const theme = useTheme();
  const alternatives = decisionContext.alternatives;
  const criteria = decisionContext.leafCriteria;
  const hasEvaluation = isPlainObject(evaluation);
  const permitEdit = readOnly !== true;

  const matrixRows = useMemo(
    () =>
      hasEvaluation
        ? buildRows({
            alternatives,
            criteria,
            evaluation,
          })
        : [],
    [alternatives, criteria, evaluation, hasEvaluation]
  );
  const collectiveResolution = useMemo(() => {
    try {
      return {
        payload: resolveCollective({
          alternatives,
          criteria,
          collectiveEvaluation,
        }),
        message: "",
      };
    } catch (error) {
      return {
        payload: null,
        message:
          error instanceof Error ? error.message : "Collective payload is invalid.",
      };
    }
  }, [alternatives, collectiveEvaluation, criteria]);
  const gisCriteria = criteria.filter((criterion) => criterion.gisObjective);
  const versionedCriteria = criteria.some((criterion) => Boolean(criterion.evaluationMode));
  const objectiveNames = gisCriteria.filter((criterion) => criterion.evaluationMode === "objective").map((criterion) => criterion.name);
  const referenceNames = gisCriteria.filter((criterion) => criterion.evaluationMode === "expert").map((criterion) => criterion.name);
  const gisCellCounts = gisCriteria.reduce((counts, criterion) => {
    for (const alternative of alternatives) {
      const source = criterion.gisObjective.values?.find((item) => item.alternativeId === alternative.id);
      if (source?.status !== "available" || typeof source.value !== "number" || !Number.isFinite(source.value)) continue;
      counts.available += 1;
      if (typeof source.autoEvaluation === "boolean" ? source.autoEvaluation : criterion.gisObjective.autoEvaluation === true) {
        counts.automatic += 1;
      }
    }
    return counts;
  }, { available: 0, automatic: 0 });

  if (!hasEvaluation) {
    return <Alert severity="error">Evaluation payload is invalid.</Alert>;
  }

  const handleValueChange = ({ alternativeId, criterionId, nextValue }) => {
    const nextEvaluation = updateValue({
      evaluation,
      alternativeId,
      criterionId,
      nextValue,
    });

    setEvaluation(nextEvaluation);
  };

  const columns = buildColumns({
    criteria,
    renderCell: ({ rowId, alternativeName, criterion, value }) => {
      const objective = criterion.evaluationMode === "objective";
      const validationMessage = objective ? "" : validateValue({
        value,
        expressionDomain: criterion.expressionDomain,
      });
      const gisSourceCell = criterion.gisObjective?.values?.find((item) => item.alternativeId === rowId);
      const hasVerifiedGisValue = gisSourceCell?.status === "available"
        && typeof gisSourceCell.value === "number"
        && Number.isFinite(gisSourceCell.value);
      const cellAutoEvaluation = typeof gisSourceCell?.autoEvaluation === "boolean"
        ? gisSourceCell.autoEvaluation
        : criterion.gisObjective?.autoEvaluation === true;
      const gisObjectiveCell = hasVerifiedGisValue ? {
        sourceName: criterion.gisObjective.sourceName,
        unit: gisSourceCell.unit || criterion.gisObjective.unit,
        value: gisSourceCell.value,
        autoEvaluation: cellAutoEvaluation,
        reason: gisSourceCell.reason || null,
      } : null;

      return (
        <Cell
          alternativeName={alternativeName}
          criterionName={criterion.name}
          expressionDomain={criterion.expressionDomain}
          objective={objective}
          value={value}
          collectiveValue={collectiveResolution.payload?.[rowId]?.[criterion.id]}
          permitEdit={permitEdit && gisObjectiveCell?.autoEvaluation !== true}
          gisObjective={gisObjectiveCell}
          error={validationMessage}
          onChange={(nextValue) =>
            handleValueChange({
              alternativeId: rowId,
              criterionId: criterion.id,
              nextValue,
            })
          }
        />
      );
    },
  });

  return (
    <Box sx={alternativeCriteriaMatrixViewSx}>
      {collectiveResolution.message ? (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {collectiveResolution.message}
        </Alert>
      ) : null}
      {gisCriteria.length > 0 ? (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {versionedCriteria ? (
            <>
              {objectiveNames.length > 0 ? `Verified GIS measurements are read-only for ${objectiveNames.join(", ")}. ` : ""}
              {referenceNames.length > 0 ? `GIS references for ${referenceNames.join(", ")} are informational.` : ""}
            </>
          ) : (
            <>{gisCriteria.map((criterion) => criterion.name).join(", ")}: {gisCellCounts.automatic} verified GIS {gisCellCounts.automatic === 1 ? "cell is" : "cells are"} filled and locked. {gisCellCounts.available - gisCellCounts.automatic} available {gisCellCounts.available - gisCellCounts.automatic === 1 ? "value remains" : "values remain"} reference data; missing cells are editable.</>
          )}
        </Alert>
      ) : null}
      <DataGrid
        autoHeight
        disableColumnMenu
        disableColumnFilter
        disableColumnSorting
        disableColumnSelector
        disableRowSelectionOnClick
        hideFooter
        density="compact"
        rows={matrixRows}
        columns={columns}
        getRowId={(row) => row.id}
        sx={buildEvaluationMatrixDataGridSx(theme)}
      />
    </Box>
  );
};

export default AlternativeCriteriaMatrixView;
