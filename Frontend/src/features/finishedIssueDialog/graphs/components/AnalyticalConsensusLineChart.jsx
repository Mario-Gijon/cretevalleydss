import { useEffect, useRef } from "react";
import { alpha, useTheme } from "@mui/material/styles";
import { Chart } from "chart.js/auto";
import { useLightAnalysisCharts, withLightChartText } from "../../../../components/analyticalGraphs/AnalysisChartAppearance.jsx";

/**
 * Line chart del nivel de consenso por ronda.
 *
 * @param {Object} props Props del componente.
 * @returns {JSX.Element}
 */
export const AnalyticalConsensusLineChart = ({
  data,
  consensusLevelChartRef,
  compact = false,
}) => {
  const theme = useTheme();
  const light = useLightAnalysisCharts();
  const canvasRef = useRef(null);
  const chartInstanceRef = useRef(null);

  useEffect(() => {
    if (!data?.labels || !canvasRef.current) return;

    if (chartInstanceRef.current) chartInstanceRef.current.destroy();

    const chartData = {
      labels: data.labels,
      datasets: [
        ...(Array.isArray(data.series) ? data.series : [{ key: "base", label: "Consensus level", color: theme.palette.secondary.main, data: data.data }]).map((series) => ({
          label: series.label,
          data: series.data,
          borderColor: alpha(series.color || theme.palette.secondary.main, 0.95),
          backgroundColor: alpha(series.color || theme.palette.secondary.main, 0.14),
          tension: 0.2,
          fill: true,
          pointRadius: compact ? 3 : 6,
          pointHoverRadius: compact ? 5 : 9,
        })),
        ...(typeof data.threshold === "number" && Number.isFinite(data.threshold) ? [{ label: `Consensus threshold · ${(data.threshold * 100).toFixed(0)}%`, data: data.labels.map(() => data.threshold), borderColor: alpha(theme.palette.warning.main, 0.95), backgroundColor: "transparent", borderDash: [7, 5], pointRadius: 0, pointHoverRadius: 0, tension: 0 }] : []),
      ],
    };

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: (Array.isArray(data.series) && data.series.length > 1) || (typeof data.threshold === "number" && Number.isFinite(data.threshold)) },
        tooltip: {
          callbacks: {
            label: (ctx) => `Level: ${(ctx.raw * 100).toFixed(1)}%`,
          },
        },
      },
      scales: {
        x: {
          title: {
            display: !compact,
            text: "Round",
            color: alpha("#fff", 0.85),
          },
          ticks: { color: alpha("#fff", 0.85) },
          grid: { color: alpha("#fff", 0.14) },
        },
        y: {
          min: 0,
          max: 1,
          title: {
            display: !compact,
            text: "Consensus level (%)",
            color: alpha("#fff", 0.85),
          },
          ticks: {
            color: alpha("#fff", 0.85),
            stepSize: 0.2,
            callback: (value) => `${(value * 100).toFixed(0)}`,
          },
          grid: { color: alpha("#fff", 0.14) },
        },
      },
    };

    const newChart = new Chart(canvasRef.current, {
      type: "line",
      data: chartData,
      options: withLightChartText(chartOptions, light),
    });

    chartInstanceRef.current = newChart;

    if (consensusLevelChartRef) {
      consensusLevelChartRef.current = {
        resetZoom: () => newChart.resetZoom?.(),
      };
    }

    return () => newChart.destroy();
  }, [compact, data, light, theme.palette.secondary.main, theme.palette.warning.main, consensusLevelChartRef]);

  return <canvas ref={canvasRef} />;
};
