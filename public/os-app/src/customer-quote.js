const string = (value) => typeof value === "string" ? value : "";
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value) => `${value.toLocaleString("ko-KR")}원`;

export const QUOTE_DISCOUNT_LABEL = "할인금액";
export const isQuoteDiscountLine = item => item?.name === QUOTE_DISCOUNT_LABEL && number(item.amount) < 0;

export function separateQuoteDiscount(quote) {
  if (!Array.isArray(quote?.groups)) return quote;
  const groups = [], discounts = [];
  for (const group of quote.groups) {
    const items = Array.isArray(group.items) ? group.items : [];
    const removed = items.filter(isQuoteDiscountLine);
    if (!removed.length) { groups.push(group); continue; }
    discounts.push(...removed);
    const work = items.filter(item => !isQuoteDiscountLine(item));
    const total = number(group.total) - removed.reduce((sum, item) => sum + number(item.amount), 0);
    if (work.length || total !== 0) groups.push({ ...group, items: work, total, totalText: money(total) });
  }
  if (!discounts.length) return quote;
  const total = discounts.reduce((sum, item) => sum + number(item.amount), 0);
  groups.push({ label: QUOTE_DISCOUNT_LABEL, items: discounts, total, totalText: money(total) });
  return { ...quote, groups };
}

// Legacy customer quotes may contain nested private fields. Construct a whitelist.
export function customerQuoteProjection(quote = {}) {
  return {
    projectName: string(quote.projectName), clientName: string(quote.clientName), phone: string(quote.phone),
    areaPyeong: number(quote.areaPyeong), savedAt: string(quote.savedAt), status: string(quote.status),
    total: number(quote.total), totalText: string(quote.totalText),
    groups: (Array.isArray(quote.groups) ? quote.groups : []).map((group) => ({
      label: string(group.label), total: number(group.total), totalText: string(group.totalText),
      items: (Array.isArray(group.items) ? group.items : []).map((item) => ({
        name: string(item.name), amount: number(item.amount), amountText: string(item.amountText),
      })),
    })),
  };
}
