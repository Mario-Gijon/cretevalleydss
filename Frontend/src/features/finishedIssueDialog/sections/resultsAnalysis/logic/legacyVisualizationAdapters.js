// This legacy chart uses alternative scope for its series, not for separate panes.
export const acceptsEntityScope = visualization => visualization?.descriptorVersion === 1
  || visualization?.key !== "topsis-numeric-closeness";
export const isLegacySeparateVisualization = visualization => !acceptsEntityScope(visualization);
export const isLegacyFullWidthVisualization = visualization => visualization?.descriptorVersion !== 1
  && visualization?.key === "topsis-collective-performance-profile";
// Older TOPSIS descriptors predate the versioned scale contract.
export const supportsLegacySharedScale = execution => execution.modelApiKey === "topsis";
