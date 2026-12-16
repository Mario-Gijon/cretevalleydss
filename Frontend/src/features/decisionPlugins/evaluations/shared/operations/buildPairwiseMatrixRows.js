export const buildPairwiseMatrixRows = ({ items, labelField, getRowValues }) =>
  items.map((item) => ({
    id: item.id,
    [labelField]: item.name,
    ...getRowValues?.(item.id),
  }));
