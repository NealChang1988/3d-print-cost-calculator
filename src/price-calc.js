// @ts-nocheck
/**
 * Selling price from a known cost, or from calc.js calculate().
 * Both markup and margin are always computed. calc.js is not copied.
 */

import { CURRENCIES, calculate, formatMoney, parseLooseNumber, toCents } from "./calc.js";
import { DISCLAIMER } from "./copy.js";

const REASON_ORDER = ["cost", "markup", "margin", "fee", "quantity"];

function trimNum(n) {
  if (!Number.isFinite(n)) return "";
  const cents = toCents(n);
  const value = cents == null ? n : cents / 100;
  const s = value.toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
}

function moneyPlain(cents, currency) {
  return formatMoney(cents, currency);
}

function blank(raw) {
  return raw == null || String(raw).trim() === "";
}

function pickReason(reasons) {
  return REASON_ORDER.find((reason) => reasons.has(reason)) || "cost";
}

function readPercent(raw, { label, max, zeroDivide }) {
  if (blank(raw)) return { error: `Enter ${label}.` };
  const parsed = parseLooseNumber(raw);
  if (!parsed.ok) return { error: `${label} is not a number. Enter a percent from 0 to ${max}.` };
  if (parsed.value < 0 || parsed.value > max) {
    if (zeroDivide && parsed.value === 100) {
      return {
        error: `${label} must be from 0 to ${max}. 100 is not allowed, because the price would be divided by zero. Enter a lower percent.`,
      };
    }
    if (label === "Fee percent" && parsed.value === 100) {
      return {
        error: `${label} must be from 0 to ${max}. 100 is not allowed. Enter a lower percent, or clear ${label}.`,
      };
    }
    return { error: `${label} must be from 0 to ${max}. Enter a percent in that range.` };
  }
  return { value: parsed.value };
}

function readQuantity(raw) {
  if (blank(raw)) return { value: 1 };
  const parsed = parseLooseNumber(raw);
  if (!parsed.ok || !Number.isInteger(parsed.value) || parsed.value < 1 || parsed.value > 10000) {
    return { error: "Number of parts must be a whole number from 1 to 10,000. Enter a number in that range." };
  }
  return { value: parsed.value };
}

function quoteMethod(costCents, percent, kind, currency, feePercent) {
  const cost = costCents / 100;
  const raw = kind === "markup" ? cost * (1 + percent / 100) : cost / (1 - percent / 100);
  const priceCents = toCents(raw);
  if (priceCents == null) return { error: "This number is too large to calculate. Enter a smaller one." };
  const profitCents = priceCents - costCents;
  const shareCents = priceCents === 0 ? null : toCents((profitCents / priceCents) * 100);
  const formula = kind === "markup"
    ? `${moneyPlain(costCents, currency)} × (1 + ${trimNum(percent)}/100) = ${moneyPlain(priceCents, currency)}`
    : `${moneyPlain(costCents, currency)} ÷ (1 − ${trimNum(percent)}/100) = ${moneyPlain(priceCents, currency)}`;
  const out = {
    priceCents,
    price: formatMoney(priceCents, currency),
    profitCents,
    profit: formatMoney(profitCents, currency),
    profitSharePercent: shareCents == null ? null : shareCents / 100,
    formula,
  };
  if (feePercent != null) {
    const feeCents = toCents((priceCents / 100) * (feePercent / 100));
    if (feeCents == null) return { error: "This number is too large to calculate. Enter a smaller one." };
    const leftCents = priceCents - feeCents;
    const leftMinusCostCents = leftCents - costCents;
    out.feeCents = feeCents;
    out.fee = formatMoney(feeCents, currency);
    out.leftCents = leftCents;
    out.left = formatMoney(leftCents, currency);
    out.leftMinusCostCents = leftMinusCostCents;
    out.leftMinusCost = formatMoney(leftMinusCostCents, currency);
    out.feeFormula = `${moneyPlain(priceCents, currency)} × (${trimNum(feePercent)}/100) = ${moneyPlain(feeCents, currency)}`;
    out.leftFormula = `${moneyPlain(priceCents, currency)} − ${moneyPlain(feeCents, currency)} = ${moneyPlain(leftCents, currency)}`;
    out.leftMinusCostFormula = `${moneyPlain(leftCents, currency)} − ${moneyPlain(costCents, currency)} = ${moneyPlain(leftMinusCostCents, currency)}`;
  }
  return out;
}

function totalsFor(costCents, markup, margin, quantity, currency) {
  const markupPriceCents = markup.priceCents * quantity;
  const marginPriceCents = margin.priceCents * quantity;
  const markupProfitCents = markup.profitCents * quantity;
  const marginProfitCents = margin.profitCents * quantity;
  const costTotal = costCents * quantity;
  return {
    costCents: costTotal,
    cost: formatMoney(costTotal, currency),
    markupPriceCents,
    markupPrice: formatMoney(markupPriceCents, currency),
    markupProfitCents,
    markupProfit: formatMoney(markupProfitCents, currency),
    marginPriceCents,
    marginPrice: formatMoney(marginPriceCents, currency),
    marginProfitCents,
    marginProfit: formatMoney(marginProfitCents, currency),
  };
}

export function sellingPrices(input) {
  const errors = [];
  const reasons = new Set();
  const fail = (reason, message) => {
    reasons.add(reason);
    errors.push(message);
  };

  const quantityRead = readQuantity(input && input.quantity);
  if (quantityRead.error) fail("quantity", quantityRead.error);

  const markupRead = readPercent(input && input.markupPercent, { label: "Markup percent", max: 1000 });
  if (markupRead.error) fail("markup", markupRead.error);

  const marginRead = readPercent(input && input.marginPercent, {
    label: "Margin percent",
    max: 90,
    zeroDivide: true,
  });
  if (marginRead.error) fail("margin", marginRead.error);

  let feePercent = null;
  if (!blank(input && input.feePercent)) {
    const feeRead = readPercent(input.feePercent, { label: "Fee percent", max: 90 });
    if (feeRead.error) fail("fee", feeRead.error);
    else feePercent = feeRead.value;
  }

  let costCents = null;
  let currency = "USD";
  const extra = {};

  if (!input || (input.source !== "known" && input.source !== "calculate")) {
    fail("cost", "Choose I already know the cost or Calculate the cost first.");
  } else if (input.source === "calculate") {
    const base = input.calculateInput && typeof input.calculateInput === "object" ? input.calculateInput : {};
    // A valid dummy price method lets calculate() return cost lines.
    // Both selling prices are computed afterwards from successCents.
    const calculated = calculate({
      ...base,
      priceMethod: "markup",
      pricePercent: "0",
    });
    if (!calculated.ok) {
      for (const message of calculated.errors) fail("cost", message);
    } else {
      costCents = calculated.successCents;
      currency = calculated.currency;
      extra.lines = Object.fromEntries(calculated.lines.map((line) => [line.id, line.cents]));
      extra.lineItems = calculated.lines;
      extra.subtotalCents = calculated.subtotalCents;
      extra.successCents = calculated.successCents;
      extra.failureShareCents = calculated.failureShareCents ?? 0;
      extra.showSubtotal = calculated.showSubtotal;
      extra.subtotalFormula = calculated.subtotalFormula;
      extra.successFormula = calculated.successFormula;
      extra.failureFormula = calculated.failureFormula;
      extra.readAs = calculated.readAs;
      extra.partName = calculated.partName;
    }
  } else {
    if (!Object.prototype.hasOwnProperty.call(CURRENCIES, input.currency)) {
      fail("cost", "Choose a currency. Amounts are not converted.");
    } else {
      currency = input.currency;
    }
    const parsed = parseLooseNumber(input.knownCost);
    if (!parsed.ok) {
      fail("cost", parsed.reason === "empty"
        ? "Enter Cost. Use a number greater than 0, such as 7.11."
        : "Cost is not a number. Enter a number greater than 0, such as 7.11 or $7.11.");
    } else if (parsed.value < 0) {
      fail("cost", "Cost cannot be negative. Enter a cost greater than 0.");
    } else if (parsed.value === 0) {
      fail("cost", "Cost must be greater than 0. Enter the cost of one part.");
    } else {
      const cents = toCents(parsed.value);
      if (cents == null || cents <= 0) fail("cost", "Cost must be greater than 0. Enter a cost of at least 0.01.");
      else costCents = cents;
    }
    extra.partName = String(input.partName || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 80);
    if (costCents != null) {
      extra.successCents = costCents;
      extra.subtotalCents = costCents;
      extra.failureShareCents = 0;
    }
  }

  if (reasons.size) return { ok: false, errors, reason: pickReason(reasons) };
  if (costCents == null) return { ok: false, errors: ["Enter Cost. Use a number greater than 0, such as 7.11."], reason: "cost" };

  const markup = quoteMethod(costCents, markupRead.value, "markup", currency, feePercent);
  const margin = quoteMethod(costCents, marginRead.value, "margin", currency, feePercent);
  if (markup.error || margin.error) {
    return { ok: false, errors: [markup.error || margin.error], reason: markup.error ? "markup" : "margin" };
  }

  const quantity = quantityRead.value;
  const result = {
    ok: true,
    errors: [],
    currency,
    costCents,
    cost: formatMoney(costCents, currency),
    quantity,
    markup,
    margin,
    ...extra,
  };
  if (quantity > 1) result.totals = totalsFor(costCents, markup, margin, quantity, currency);
  return result;
}

export function pricePlainText(result, toolName) {
  if (!result || !result.ok) return (result && result.errors ? result.errors : ["Enter Cost."]).join("\n");
  const lines = [];
  lines.push(toolName);
  if (result.partName) lines.push(`Part: ${result.partName}`);
  if (result.readAs) lines.push(`Read as: ${result.readAs}`);
  lines.push("");
  if (result.lineItems) {
    for (const item of result.lineItems) {
      lines.push(`${item.label}: ${formatMoney(item.cents, result.currency)}`);
      lines.push(item.formula);
    }
    if (result.showSubtotal) {
      lines.push(`Subtotal: ${formatMoney(result.subtotalCents, result.currency)}`);
      lines.push(result.subtotalFormula);
      lines.push(`Failure share: ${formatMoney(result.failureShareCents, result.currency)}`);
      lines.push(result.failureFormula);
    }
  }
  lines.push(`Cost per part: ${result.cost}`);
  if (result.successFormula && result.lineItems) lines.push(result.successFormula);
  lines.push(`Markup: ${result.markup.price}`);
  lines.push(`Price = cost × (1 + markup% / 100). ${result.markup.formula}`);
  lines.push(`Markup price minus cost: ${result.markup.profit}`);
  lines.push(`Share of the price: ${result.markup.profitSharePercent}%`);
  lines.push(`Margin: ${result.margin.price}`);
  lines.push(`Price = cost ÷ (1 − margin% / 100). ${result.margin.formula}`);
  lines.push(`Margin price minus cost: ${result.margin.profit}`);
  lines.push(`Share of the price: ${result.margin.profitSharePercent}%`);
  if (result.markup.feeCents != null) {
    lines.push(`Markup fee (this percent of the price): ${result.markup.fee}`);
    lines.push(result.markup.feeFormula);
    lines.push(`Markup: what is left after subtracting that amount: ${result.markup.left}`);
    lines.push(result.markup.leftFormula);
    lines.push(`Markup: what is left minus cost: ${result.markup.leftMinusCost}`);
    lines.push(result.markup.leftMinusCostFormula);
    lines.push(`Margin fee (this percent of the price): ${result.margin.fee}`);
    lines.push(result.margin.feeFormula);
    lines.push(`Margin: what is left after subtracting that amount: ${result.margin.left}`);
    lines.push(result.margin.leftFormula);
    lines.push(`Margin: what is left minus cost: ${result.margin.leftMinusCost}`);
    lines.push(result.margin.leftMinusCostFormula);
  }
  if (result.quantity > 1 && result.totals) {
    lines.push(`Number of parts: ${result.quantity}`);
    lines.push(`Total cost: ${result.totals.cost}`);
    lines.push(`Total markup selling price: ${result.totals.markupPrice}`);
    lines.push(`Total markup price minus cost: ${result.totals.markupProfit}`);
    lines.push(`Total margin selling price: ${result.totals.marginPrice}`);
    lines.push(`Total margin price minus cost: ${result.totals.marginProfit}`);
  }
  lines.push("");
  lines.push(DISCLAIMER);
  return lines.join("\n");
}
