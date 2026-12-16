import { Alternative } from "../../../models/Alternatives.js";
import { Criterion } from "../../../models/Criteria.js";

export const createIssueAlternatives = async ({
  issueId,
  normalizedAlternatives,
  session,
}) => {
  return Alternative.insertMany(
    normalizedAlternatives.map((alternative, index) => ({
      issue: issueId,
      name: alternative.name,
      description: alternative.description,
      position: index,
    })),
    { session, ordered: true }
  );
};

export const createCriteriaRecursively = async ({
  issueId,
  nodes,
  leafCriteria,
  criterionByDraftId = new Map(),
  session,
  parentCriterionId = null,
}) => {
  for (const [index, node] of nodes.entries()) {
    const children = node.children;
    const isLeaf = children.length === 0;

    const criterion = new Criterion({
      issue: issueId,
      parentCriterion: parentCriterionId,
      name: node.name,
      description: node.description,
      type: node.type,
      ...(isLeaf && node.evaluationMode ? { evaluationMode: node.evaluationMode } : {}),
      isLeaf,
      position: index,
    });

    await criterion.save({ session });
    if (node.id) criterionByDraftId.set(node.id, criterion._id);

    if (isLeaf) {
      leafCriteria.push(criterion);
      continue;
    }

    await createCriteriaRecursively({
      issueId,
      nodes: children,
      leafCriteria,
      criterionByDraftId,
      session,
      parentCriterionId: criterion._id,
    });
  }
};
