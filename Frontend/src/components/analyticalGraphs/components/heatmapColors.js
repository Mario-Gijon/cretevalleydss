export const colorFor = (value, minimum, maximum) => {
  const ratio = maximum === minimum ? 0.5 : (value - minimum) / (maximum - minimum);
  return `rgba(83, 198, 214, ${0.15 + Math.max(0, Math.min(1, ratio)) * 0.7})`;
};
export const topsisCell = (value, minimum, maximum) => {
  const ratio = maximum === minimum ? 0.5 : Math.max(0, Math.min(1, (value - minimum) / (maximum - minimum)));
  const rgb = [20, 55, 66].map((channel, i) => Math.round(channel + ([83, 198, 214][i] - channel) * ratio));
  const linear = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return { background: `rgb(${rgb.join(", ")})`, foreground: luminance > 0.179 ? "#000000" : "#ffffff" };
};

const neutralColor = "rgba(255, 255, 255, 0.12)";
export const divergingColorFor = (value, center, magnitude) => {
  const difference = value - center;
  if (!Number.isFinite(difference) || !Number.isFinite(magnitude) || magnitude <= 0 || Math.abs(difference) <= Number.EPSILON * Math.max(1, magnitude)) return neutralColor;
  const intensity = Math.max(0, Math.min(1, Math.abs(difference) / magnitude));
  const opacity = Number((0.18 + intensity * 0.67).toFixed(3));
  return difference < 0
    ? `rgba(232, 137, 181, ${opacity})`
    : `rgba(83, 198, 214, ${opacity})`;
};

export function heatmapScaleInfo(visualization) {
  const values = Array.isArray(visualization?.data?.values) ? visualization.data.values.flat().filter(Number.isFinite) : [];
  if (!values.length) return null;
  const { scale, key } = visualization;
  const minimum = Number.isFinite(scale?.min) ? scale.min : Math.min(...values);
  const maximum = Number.isFinite(scale?.max) ? scale.max : Math.max(...values);
  if (key === "topsis-collective-performance-profile") return {
    minimum, maximum, colors: [topsisCell(minimum, minimum, maximum).background, topsisCell(maximum, minimum, maximum).background],
    guidance: "Lighter cells show higher relative performance.",
  };
  if (scale?.kind === "diverging") {
    const center = Number.isFinite(scale.center) ? scale.center : 0;
    const magnitude = values.reduce((m, value) => Math.max(m, Math.abs(value - center)), 0);
    return { minimum: center - magnitude, maximum: center + magnitude,
      colors: magnitude > 0 ? [divergingColorFor(center - magnitude, center, magnitude), divergingColorFor(center, center, magnitude), divergingColorFor(center + magnitude, center, magnitude)] : [] };
  }
  return { minimum, maximum, colors: [colorFor(minimum, minimum, maximum), colorFor(maximum, minimum, maximum)] };
}
