import { createInternalError } from "../../../utils/common/errors.js";

// Resolve only the six criterion maps after the criteria have been persisted.
export function remapPrometheeViParameters(parameters, leafCriteria, criterionIdByDraftId) {
  const keys=["q","p","s","f","w_lower","w_upper"];
  const drafts=leafCriteria.map((c) => c.id);
  const persisted=drafts.map((id) => criterionIdByDraftId.get(id));
  if (drafts.some((id) => !id) || new Set(drafts).size!==drafts.length
    || persisted.some((id) => !id) || new Set(persisted.map(String)).size!==drafts.length) {
    throw createInternalError("PROMETHEE VI criterion references could not be linked", {field:"modelParameters"});
  }
  const result={...parameters};
  for (const key of keys) {
    const values=parameters?.[key];
    if (!values || typeof values!=="object" || Array.isArray(values)
      || Object.keys(values).length!==drafts.length || drafts.some((id) => !Object.hasOwn(values,id))) {
      throw createInternalError("PROMETHEE VI criterion parameters could not be linked", {field:`modelParameters.${key}`});
    }
    result[key]=Object.fromEntries(drafts.map((id,i) => [String(persisted[i]),values[id]]));
  }
  return result;
}
