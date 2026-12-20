export const EXECUTION_COLUMN_GAP = 16;
const MIN_COLUMN_WIDTH = 660;

export const fitsExecutionColumns = (width, count) =>
  count <= 1 || width >= count * MIN_COLUMN_WIDTH + (count - 1) * (2 * EXECUTION_COLUMN_GAP + 1);
