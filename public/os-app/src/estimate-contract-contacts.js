export const ESTIMATE_CONTACT_INPUT_SCHEMA = {
  clientAddress: { type: "text", value: "", maxLength: 200 },
  constructionManagerName: { type: "text", value: "", maxLength: 80 },
  constructionManagerTitle: { type: "text", value: "", maxLength: 80 },
  constructionManagerPhone: { type: "tel", value: "", maxLength: 30 },
};

export const CONTRACT_PHONE_PATTERN = /^[0-9+\-()\s.]{0,30}$/;

export function estimateContractContacts(inputs, legacyAddress = "") {
  const text = value => typeof value === "string" ? value.trim() : "";
  return {
    customerAddress: text(inputs?.clientAddress ?? legacyAddress),
    managerName: text(inputs?.constructionManagerName),
    managerTitle: text(inputs?.constructionManagerTitle),
    managerPhone: text(inputs?.constructionManagerPhone),
  };
}
