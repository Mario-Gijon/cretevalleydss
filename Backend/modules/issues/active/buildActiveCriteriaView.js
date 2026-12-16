import { orderCriteriaDocsByTreePosition } from "../shared/ordering.js";
import {
  buildIssueCriteriaTree,
} from "../shared/criteriaTree.js";
import {
  buildExpressionDomainConfigFromLeafCriteriaOrThrow,
} from "../../expressionDomains/buildIssueDomainConfig.js";

export const buildActiveCriteriaView = ({ issue, issueCriteriaDocs }) => {
  const { criteriaTree, orderedLeafCriteria } = buildIssueCriteriaTree(
    issueCriteriaDocs
  );
  const orderedLeafCriteriaWithDomain = orderCriteriaDocsByTreePosition(
    issueCriteriaDocs,
    { issueId: issue._id }
  );
  const preferenceCriteria = issue.inputContractVersion === 2
    ? orderedLeafCriteriaWithDomain.filter((criterion) => criterion.evaluationMode !== "objective")
    : orderedLeafCriteriaWithDomain;
  const expressionDomainConfig = preferenceCriteria.length || issue.inputContractVersion !== 2
    ? buildExpressionDomainConfigFromLeafCriteriaOrThrow({
      leafCriteria: preferenceCriteria,
      field: "expressionDomain",
    }) : null;

  return {
    criteriaTree,
    orderedLeafCriteria,
    expressionDomainConfig,
  };
};
