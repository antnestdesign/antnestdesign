import { KHANSTONE_PRODUCTS } from "../../../../../../public/os-app/src/khanstone-products.js";
import { khanstonePriceKey, managedPrice } from "../managed-trade-prices.js";

export function khanstonePrice(product, thickness, policy) {
  return Object.hasOwn(KHANSTONE_PRODUCTS, product) ? managedPrice(policy,khanstonePriceKey(product,thickness)) : undefined;
}

export function countertopProductLabel(material, baseLabel, product) {
  return material === "khanstone" && Object.hasOwn(KHANSTONE_PRODUCTS, product)
    ? `${baseLabel} ${KHANSTONE_PRODUCTS[product]}`
    : baseLabel;
}
