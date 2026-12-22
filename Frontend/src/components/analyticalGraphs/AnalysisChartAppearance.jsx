import { createContext, useContext } from "react";

export const AnalysisChartAppearance = createContext(false);
export const useLightAnalysisCharts = () => useContext(AnalysisChartAppearance);

export function withLightChartText(options, light) {
  if (!light) return options;
  const text = "#545454";
  const grid = "rgba(29,29,27,0.14)";
  const legend = options.plugins?.legend;
  return {
    ...options,
    plugins: {
      ...options.plugins,
      ...(legend && { legend: { ...legend, labels: { ...legend.labels, color: text } } }),
    },
    ...(options.scales && { scales: Object.fromEntries(Object.entries(options.scales).map(([key, axis]) => [key, {
      ...axis,
      ...(axis.ticks && { ticks: { ...axis.ticks, color: text } }),
      ...(axis.title && { title: { ...axis.title, color: text } }),
      ...(axis.pointLabels && { pointLabels: { ...axis.pointLabels, color: text } }),
      ...(axis.grid && { grid: { ...axis.grid, color: grid } }),
      ...(axis.angleLines && { angleLines: { ...axis.angleLines, color: grid } }),
    }])) }),
  };
}
