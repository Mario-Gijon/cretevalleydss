const side = ([x, y]) => y - x;

// Clip a data-space rectangle against either side of the balance line.
export function referenceRegions(xMin, xMax, yMin, yMax) {
  const rectangle = [[xMin, yMin], [xMax, yMin], [xMax, yMax], [xMin, yMax]];
  const clip = (sign) => {
    const result = [];
    for (let i = 0; i < rectangle.length; i++) {
      const a = rectangle[i], b = rectangle[(i + 1) % rectangle.length];
      const da = sign * side(a), db = sign * side(b);
      if (da >= 0) result.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return result;
  };
  return [clip(1), clip(-1)];
}

export const topsisReferenceRegions = {
  id: "topsisReferenceRegions",
  beforeDatasetsDraw(chart, _args, options) {
    const { ctx, chartArea, scales: { x, y } } = chart;
    if (!chartArea || !x || !y) return;
    const { left, top, right, bottom } = chartArea;
    const pixel = ([a, b]) => [x.getPixelForValue(a), y.getPixelForValue(b)];
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    referenceRegions(x.min, x.max, y.min, y.max).forEach((polygon, index) => {
      if (!polygon.length) return;
      ctx.beginPath();
      polygon.map(pixel).forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b));
      ctx.closePath();
      ctx.fillStyle = index ? options.less : options.more;
      ctx.fill();
    });
    const low = Math.max(x.min, y.min), high = Math.min(x.max, y.max);
    if (low < high) {
      const [a, b] = pixel([low, low]), [c, d] = pixel([high, high]);
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.strokeStyle = options.line;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
    }
    ctx.restore();
  },
};
