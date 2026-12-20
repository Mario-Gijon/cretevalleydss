import { toIsoOrNull, toRequiredId } from "./serializers.shared.js";
import { hasNumericWeightsLab } from "../../../../decisionPlugins/experimentalLabCapability.js";

const serializeUser = (user, field) => ({
  id: toRequiredId(user, field),
  name: typeof user?.name === "string" ? user.name : null,
  email: typeof user?.email === "string" ? user.email : null,
});

export const serializeIssue = ({ issue }) => ({
  id: toRequiredId(issue, "issue"),
  ...(issue.inputContractVersion === 2 ? { inputContractVersion: 2 } : {}),
  ...(hasNumericWeightsLab(issue.experimentalLabCapability)
    ? { experimentalLabCapability: { ...issue.experimentalLabCapability }, enableExperimentalLab: issue.enableExperimentalLab === true } : {}),
  name: issue.name,
  hasGeographicAlternatives: (issue.gisIntegration?.alternatives || []).length > 0,
  description: issue.description,
  owner: serializeUser(issue.ownerId, "owner"),
  creator: serializeUser(issue.createdBy, "creator"),
});

export const serializeLifecycle = ({ issue }) => ({
  active: issue.active === true,
  currentStage: issue.currentStage,
  creationDate: issue.creationDate ?? null,
  closureDate: issue.closureDate ?? null,
  finishedAt: toIsoOrNull(issue.finishedAt),
  createdAt: toIsoOrNull(issue.createdAt),
  updatedAt: toIsoOrNull(issue.updatedAt),
});
