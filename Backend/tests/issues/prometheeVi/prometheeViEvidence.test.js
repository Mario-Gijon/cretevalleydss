import { describe, expect, it } from "vitest";
import { isValidPrometheeViRankingEvidence } from "../../../modules/issues/modelExecution/validatePrometheeViRankingEvidence.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";

function fixture() {
  const scores=[1/3,-1/3], ids=["a","b"];
  return { rankedAlternatives: ids.map((id,i) => ({alternativeId:id,name:id,score:scores[i],rank:i+1})),
    collectiveEvaluations:{a:{x:1,y:0},b:{x:0,y:1}},plotsGraphic:{},consensusMeasure:null,
    rawOutput:{collective_matrix:[[1,0],[0,1]],matrix_used:[[1,0],[0,1]],
      prometheeViRanking:{version:1,variant:"dss-diagonal-midpoint-net-flow-v1",alternativeIds:ids,
        criterionIds:["x","y"],matrix:[[1,0],[0,1]],parameters:{q:[0,0],p:[1,1],s:[1,1],f:["t1","t1"],
        lower:[2,1],upper:[2,1],iterations:100},referenceWeights:[2/3,1/3],scores,ranks:[1,2],order:[0,1],
        status:"ranked",leaderIds:["a"],lastIds:["b"]},
      prometheeViFlows:{version:1,criterionFlows:[[1,-1],[-1,1]],preferenceMatrices:[[[0,1],[0,0]],[[0,0],[1,0]]],
        referencePreferences:[[0,2/3],[1/3,0]],omitted:{preferenceMatrices:false,referencePreferences:false},
        pathSamples:Array.from({length:21},(_,i) => ({t:i/20,scores,ranks:[1,2]}))}}};
}
const build=(result) => buildIssueModelExecutionResult({issue:{apiModelKey:"promethee_vi",inputContractVersion:1,
  apiEndpoint:{path:"/promethee_vi"}},result,structureKey:"alternativeCriteriaMatrix"});
describe("PROMETHEE VI evidence",() => {
  it("accepts signed flows and rejects altered evidence",() => {
    const result=fixture();
    expect(isValidPrometheeViRankingEvidence(result)).toBe(true);
    expect(build(result).rankedAlternatives).toEqual(result.rankedAlternatives);
    for (const change of [(r) => {r.rawOutput.prometheeViFlows.criterionFlows[0][0]=0;},
      (r) => {r.rawOutput.prometheeViRanking.referenceWeights=[.5,.5];},
      (r) => {r.rawOutput.prometheeViFlows.pathSamples[0].scores=[0,0];},
      (r) => {r.rawOutput.prometheeViRanking.version=2;}]) {
      const bad=fixture(); change(bad);
      expect(isValidPrometheeViRankingEvidence(bad)).toBe(false);
      expect(() => build(bad)).toThrow(/Invalid PROMETHEE VI/);
    }
    delete result.rawOutput.prometheeViRanking;
    expect(build(result).rankedAlternatives).toEqual(result.rankedAlternatives);
  });
});
