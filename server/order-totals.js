"use strict";

const DISCOUNT_THRESHOLD_PAISE = 50000;
const DISCOUNT_PAISE = 5000;
const DELIVERY_FEE_PAISE = 2900;
const TAX_RATE = 0.05;

function calculateTotals(items, offer) {
  const subtotalPaise = items.reduce((sum, item) => {
    return sum + (item.pricePaise || item.unitPricePaise) * item.quantity;
  }, 0);
  const automaticDiscountPaise = subtotalPaise >= DISCOUNT_THRESHOLD_PAISE ? DISCOUNT_PAISE : 0;
  let offerDiscountPaise = 0;
  if (offer && offer.discount_type !== "free_delivery") {
    const eligibleSubtotalPaise = items.reduce((sum, item) => {
      if (offer.eligible_category && item.category !== offer.eligible_category) return sum;
      return sum + (item.pricePaise || item.unitPricePaise) * item.quantity;
    }, 0);
    offerDiscountPaise = offer.discount_type === "percent"
      ? Math.min(Math.round(eligibleSubtotalPaise * Number(offer.discount_value) / 100), Number(offer.max_discount_paise))
      : Number(offer.discount_value);
  }
  const discountPaise = Math.min(subtotalPaise, automaticDiscountPaise + offerDiscountPaise);
  const deliveryFeePaise = items.length
    ? offer && offer.discount_type === "free_delivery" ? 0 : DELIVERY_FEE_PAISE
    : 0;
  const taxPaise = Math.round((subtotalPaise - discountPaise) * TAX_RATE);
  return {
    subtotalPaise,
    discountPaise,
    deliveryFeePaise,
    taxPaise,
    totalPaise: subtotalPaise - discountPaise + deliveryFeePaise + taxPaise
  };
}

module.exports = { calculateTotals };
