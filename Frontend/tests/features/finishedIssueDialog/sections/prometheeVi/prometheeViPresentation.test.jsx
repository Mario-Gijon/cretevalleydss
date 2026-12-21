import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import PrometheeViPathSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/PrometheeViPathSensitivity.jsx";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
vi.mock("react-chartjs-2", () => ({Line:({data}) => <div data-testid="curve" data-series={JSON.stringify(data.datasets)} />}));
function fixture() {
  const scores=[1/3,-1/3], ids=["a","b"];
  return {key:"base",modelApiKey:"promethee_vi",requestSnapshot:{apiModelKey:"promethee_vi"},
    ranking:ids.map((id,i) => ({id,name:id,position:i+1,score:scores[i]})),
    rawOutput:{prometheeViRanking:{version:1,variant:"dss-diagonal-midpoint-net-flow-v1",alternativeIds:ids,
      criterionIds:["x","y"],matrix:[[1,0],[0,1]],parameters:{lower:[2,1],upper:[3,2]},
      referenceWeights:[2/3,1/3],scores,ranks:[1,2],order:[0,1],status:"ranked",leaderIds:["a"],lastIds:["b"]},
      prometheeViFlows:{version:1,criterionFlows:[[1,-1],[-1,1]],
        pathSamples:Array.from({length:21},(_,i) => ({t:i/20,scores,ranks:[1,2]}))}}};
}
describe("PROMETHEE VI presentation",() => {
  it("decorates only verified ranks and renders the bounded path directly",() => {
    const execution=fixture();
    expect(selectRankingDecoration({},execution,execution.ranking)).toEqual({allTied:false,leaderIds:["a"],lastIds:["b"]});
    render(<PrometheeViPathSensitivity execution={execution} />);
    expect(screen.getByTestId("curve")).toBeInTheDocument();
    expect(screen.queryByText(/does not cover other combinations/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Weight path sensitivity" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent(/does not cover other combinations/i);
    const old=fixture(); delete old.rawOutput.prometheeViRanking;
    expect(selectRankingDecoration({},old,old.ranking).neutral).toBe(true);
  });
  it("explains fixed weights without an unnecessary curve",() => {
    const execution=fixture();
    execution.rawOutput.prometheeViRanking.parameters.upper=[2,1];
    render(<PrometheeViPathSensitivity execution={execution} />);
    expect(screen.getByText("Fixed weights")).toBeInTheDocument();
    expect(screen.queryByTestId("curve")).not.toBeInTheDocument();
  });
  it("keeps different weight configurations on independent comparison scales",() => {
    const a=fixture(), b=fixture(); b.rawOutput.prometheeViRanking.parameters.upper=[3,1];
    const visualization={key:"promethee-vi-criterion-flows",type:"heatmap"};
    expect(compareVisualizationScales({executions:[a,a],entries:[{visualization},{visualization}]}).warning).toBeNull();
    expect(compareVisualizationScales({executions:[a,b],entries:[{visualization},{visualization}]}).warning).toMatch(/independently/);
  });
});
