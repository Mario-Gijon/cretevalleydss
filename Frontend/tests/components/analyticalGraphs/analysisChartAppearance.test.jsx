import { describe, expect, it } from "vitest";
import { withLightChartText } from "../../../src/components/analyticalGraphs/AnalysisChartAppearance.jsx";
import { buildCartesianChartOptions, buildRadialChartOptions } from "../../../src/components/analyticalGraphs/chartTheme.js";

describe("Analysis chart text", () => {
  it("preserves the default chart appearance outside light Analysis", () => {
    const options = buildCartesianChartOptions();
    expect(withLightChartText(options, false)).toBe(options);
  });

  it("uses dark axis and legend text on light surfaces without changing tooltips", () => {
    const options = buildCartesianChartOptions({ xAxis: { label: "Alternative" } });
    const light = withLightChartText(options, true);
    expect(light.scales.x.ticks.color).toBe("#545454");
    expect(light.scales.x.title.color).toBe("#545454");
    expect(light.plugins.legend.labels.color).toBe("#545454");
    expect(light.plugins.tooltip).toEqual(options.plugins.tooltip);
    expect(options.scales.x.ticks.color).not.toBe("#545454");
    expect(withLightChartText(buildRadialChartOptions(), true).scales.r.pointLabels.color).toBe("#545454");
  });
});
