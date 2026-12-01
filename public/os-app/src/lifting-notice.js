export const COUNTERTOP_LIFTING_NOTICE = "자재 크기에 따라 ev사용 불가 시 양중비 별도";

export function normalizeLiftingNotice(value) {
  // Match standalone notices without rewriting surrounding contract terms.
  return typeof value === "string"
    ? value.replace(/^([ \t]*(?:※[ \t]*)?)양중비(?:용)?[ \t]*별도([ \t]*\.?[ \t]*)$/gm, `$1${COUNTERTOP_LIFTING_NOTICE}$2`)
    : value;
}
