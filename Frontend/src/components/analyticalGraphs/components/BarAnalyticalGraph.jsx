import { Bar } from "react-chartjs-2";
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from "chart.js";

import GraphUnavailable from "./GraphUnavailable.jsx";
import { buildCartesianChartOptions, chartColor } from "../chartTheme.js";
import { alternativeColor } from "../logic/alternativeColors.js";

ChartJS.register(BarElement, CategoryScale, LinearScale, Legend, Tooltip);

const validSeries = (series) => Array.isArray(series) && series.filter((item) => Array.isArray(item?.values));

const BarAnalyticalGraph = ({ visualization }) => {
  const data = visualization?.data;
  const categories = Array.isArray(data?.categories) ? data.categories : null;
  const series = validSeries(data?.series);
  if (!categories?.length || !series.length) return <GraphUnavailable />;
  const horizontal = visualization.orientation === "horizontal";
  const chartOptions = buildCartesianChartOptions({ xAxis: visualization.xAxis, yAxis: visualization.yAxis, horizontal, stacked: Boolean(visualization.stacked) });
  const valueAxis = horizontal ? "x" : "y";
  if (Number.isFinite(visualization.valueAxis?.min)) chartOptions.scales[valueAxis].min = visualization.valueAxis.min;
  if (Number.isFinite(visualization.valueAxis?.max)) chartOptions.scales[valueAxis].max = visualization.valueAxis.max;
  if (visualization.alternativeColors) chartOptions.plugins.legend.display = false;
  const categoryColors = visualization.alternativeColors ? categories.map((_, i) =>
    alternativeColor(data.categoryIds?.length === categories.length ? data.categoryIds[i] : null, visualization.alternativeColors)) : null;
  return <Bar
    data-testid="bar-analytical-graph"
    data={{
      labels: categories,
      datasets: series.map((item, index) => ({
        label: item.label || item.key,
        data: item.values,
        backgroundColor: categoryColors ? categoryColors.map((color) => `${color}b8`) : `${chartColor(index)}b8`,
        borderColor: categoryColors || chartColor(index),
        borderWidth: 1,
        borderRadius: 5,
        borderSkipped: false,
        ...(visualization.stacked ? { stack: "total" } : {}),
      })),
    }}
    options={chartOptions}
  />;
};

export default BarAnalyticalGraph;
