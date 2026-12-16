export const buildRows = ({
  alternatives,
  criteria,
  evaluation,
}) =>
  alternatives.map((alternative) => {
    const row = {
      id: alternative.id,
      alternativeLabel: alternative.name,
    };

    criteria.forEach((criterion) => {
      row[criterion.id] = criterion.evaluationMode === "objective"
        ? criterion.gisObjective?.values?.find((item) => item.alternativeId === alternative.id)?.evaluationValue
        : evaluation[alternative.id]?.[criterion.id] ?? "";
    });

    return row;
  });
