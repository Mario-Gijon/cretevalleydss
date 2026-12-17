import mongoose from "mongoose";
import { User } from "../../models/Users.js";
import { IssueModel } from "../../models/IssueModels.js";
import { ExpressionDomain } from "../../models/ExpressionDomain.js";

const uri = process.env.MONGODB_URI;
const database = "cretevalley_ahp01_e2e";
const allowedUris = new Set([
  "mongodb://127.0.0.1:27018/cretevalley_ahp01_e2e?replicaSet=rs0&directConnection=true",
  "mongodb://mongo-ahp01:27017/?replicaSet=rs0",
]);
if (!new Set(["e2e", "production"]).has(process.env.NODE_ENV) ||
    process.env.E2E_AHP01_ISOLATED !== "true" ||
    process.env.MONGODB_DB_NAME !== database || !allowedUris.has(uri)) {
  throw new Error("AHP fixtures require the isolated AHP test database in the approved local stack.");
}

const common = {
  implementationStatus: "ready", publicUsable: true, isMultiCriteria: true,
  supportsConsensus: false, supportsConsensusSimulation: false,
  usesExpertWeights: false, usesFuzzyCriteriaWeights: false, usesCriterionTypes: false,
  parameters: [], manifestSync: { isStale: false },
  smallDescription: "Synthetic AHP validation fixture",
  extendDescription: "Synthetic AHP validation fixture",
};
const saveFixture = async (Model, lookup, values) => {
  const existing = await Model.findOne(lookup);
  if (!existing) return Model.create(values);
  Object.assign(existing, values);
  return existing.save();
};
try {
  await mongoose.connect(uri, { dbName: database });
  await mongoose.connection.dropDatabase();
  for (const [email, password] of [
    ["auth.smoke@example.test", "E2eAuthSmoke123"],
    ["issue.expert@example.test", "E2eIssueExpert123"],
    ["issue.expert2@example.test", "E2eIssueExpert234"],
  ]) {
    await User.create({
      name: "Synthetic AHP user", university: "E2E", email, password, accountConfirm: true,
    });
  }
  await saveFixture(IssueModel, { apiModelKey: "ahp01_test_issue" }, {
    ...common, name: "AHP01 weighted matrix", apiModelKey: "ahp01_test_issue",
    modelKind: "issue", visibleInIssueCreation: true, visibleInCriteriaWeighting: false,
    apiEndpoint: { method: "POST", path: "/topsis" }, evaluationStructureKey: "alternativeCriteriaMatrix",
    supportsCreatorCriteriaWeighting: false, supportsExpertCriteriaWeighting: false,
    usesCriteriaWeights: true, supportedExpressionDomains: [{ typeKey: "numericDiscrete", constraints: {} }],
  });
  await saveFixture(IssueModel, { apiModelKey: "ahp_criteria_weights" }, {
    ...common, name: "AHP Criteria Weights", apiModelKey: "ahp_criteria_weights",
    modelKind: "criteriaWeighting", visibleInIssueCreation: false, visibleInCriteriaWeighting: true,
    apiEndpoint: { method: "POST", path: "/ahp_criteria_weights" }, evaluationStructureKey: "criteriaPairwiseAHP",
    supportsCreatorCriteriaWeighting: true, supportsExpertCriteriaWeighting: true,
    usesCriteriaWeights: false, supportedExpressionDomains: [],
  });
  for (const [key, name, structure] of [
    ["bwm", "BWM", "bestWorstCriteria"],
    ["preference_order_criteria_weights", "Preference Order", "criteriaPreferenceOrder"],
  ]) {
    await saveFixture(IssueModel, { apiModelKey: key }, {
      ...common, name: `${name} Criteria Weights`, apiModelKey: key,
      modelKind: "criteriaWeighting", visibleInIssueCreation: false, visibleInCriteriaWeighting: true,
      apiEndpoint: { method: "POST", path: `/${key}` }, evaluationStructureKey: structure,
      supportsCreatorCriteriaWeighting: true, supportsExpertCriteriaWeighting: true,
      usesCriteriaWeights: false, supportedExpressionDomains: [],
    });
  }
  await saveFixture(ExpressionDomain, { owner: null, name: "AHP01 numeric" }, {
    owner: null, name: "AHP01 numeric", typeKey: "numericDiscrete", definition: { min: 0, max: 10, step: 1 },
  });
  console.log("Isolated AHP01 fixtures ready.");
} finally {
  await mongoose.disconnect();
}
