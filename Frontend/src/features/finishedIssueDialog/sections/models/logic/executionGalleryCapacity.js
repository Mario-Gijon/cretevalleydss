export const EXECUTION_CARD_GAP = 10;
const MIN_READABLE_WIDTH = 345;
export const capacityForExecutionGallery = (width) =>
  width > 0
    ? Math.max(1, Math.min(3, Math.floor((width + EXECUTION_CARD_GAP) / (MIN_READABLE_WIDTH + EXECUTION_CARD_GAP))))
    : 3;
