export const EXECUTION_COLUMN_GAP = 16;
const MIN_COLUMN_WIDTH = 380;

export const fitsExecutionColumns = (width, count) =>
  count <= 1 || width >= count * MIN_COLUMN_WIDTH + (count - 1) * EXECUTION_COLUMN_GAP;
