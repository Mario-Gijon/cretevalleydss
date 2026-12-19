import { removeAccents } from "../../../../utils/text.utils";

export const normalizeAdminExpertText = (value) => {
  return removeAccents(String(value ?? "").toLowerCase().trim());
};

export const filterAdminExperts = ({ experts, search, statusFilter }) => {
  const terms = normalizeAdminExpertText(search).split(/\s+/).filter(Boolean);
  const list = Array.isArray(experts) ? experts : [];

  return list.filter((expert) => {
    const searchableFields = [
      expert?.name,
      expert?.email,
      expert?.university,
      expert?.role,
      expert?.accountCreation,
    ].map(normalizeAdminExpertText);
    const matchesSearch = terms.every((term) =>
      searchableFields.some((field) => field.includes(term))
    );

    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "active"
          ? Boolean(expert?.accountConfirm)
          : !expert?.accountConfirm;

    return matchesSearch && matchesStatus;
  });
};
