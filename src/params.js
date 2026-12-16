/**
 * Result-link query names. A bad value is omitted; it never becomes NaN.
 * sys us|metric, mode filament|resin, cur currency,
 * price material price, pkg/pkgu/pkgb package amount, unit, exact grams or ml,
 * use/useu/useb print amount, waste/wasteb extra waste,
 * time print time, w watts, kwh electricity, labor minutes, rate hourly,
 * wear 1|0, machine price, hours expected print hours, other costs,
 * fail percent, method markup|margin, pct percent, part name,
 * src known|calc, cost known cost, mu markup, mg margin, qty parts, fee percent,
 * row density id, custom 1|0, dens g/cm³, vol/volu/volb, wt/wtu/wtb, dir toWeight|toVolume.
 */

import { parseLooseNumber, parseQuantity, parseTime } from "./calc.js";

const CURRENCIES = new Set(["USD", "EUR", "GBP", "CAD", "TWD", "AUD"]);
const UNITS = new Set(["g", "kg", "oz", "lb", "ml", "L", "floz", "gal", "cm3", "mm3", "in3"]);

const COST_KEYS = [
  "sys", "mode", "cur", "price", "pkg", "pkgu", "pkgb", "use", "useu", "useb",
  "waste", "wasteb", "time", "w", "kwh", "labor", "rate", "wear", "machine",
  "hours", "other", "fail", "method", "pct", "part",
];
const PRICE_KEYS = [...COST_KEYS, "src", "cost", "mu", "mg", "qty", "fee"];
const DENSITY_KEYS = ["sys", "cur", "row", "custom", "dens", "vol", "volu", "volb", "wt", "wtu", "wtb", "dir"];

function paramsOf(search) {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(raw);
}

export function hasResultParams(search, kind) {
  const params = paramsOf(search || "");
  const keys = kind === "density" ? DENSITY_KEYS : kind === "price" ? PRICE_KEYS : COST_KEYS;
  return keys.some((key) => params.has(key));
}

function cleanText(value, max) {
  if (value == null) return undefined;
  const text = String(value).replace(/[\r\n\t]+/g, " ").trim();
  if (!text || text.length > max) return undefined;
  return text;
}

function cleanNumber(value) {
  const text = cleanText(value, 40);
  if (text == null) return undefined;
  const n = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(n)) return undefined;
  return text;
}

/** Keep text the calculator already accepts, including "$22.99" and "3 oz". */
function cleanAmount(value) {
  const text = cleanText(value, 40);
  if (text == null) return undefined;
  if (parseLooseNumber(text).ok) return text;
  if (parseQuantity(text, "weight").ok || parseQuantity(text, "volume").ok) return text;
  return undefined;
}

function cleanUnit(value) {
  const text = cleanText(value, 8);
  if (!text || !UNITS.has(text)) return undefined;
  return text;
}

function cleanChoice(value, allowed) {
  const text = cleanText(value, 20);
  if (!text || !allowed.has(text)) return undefined;
  return text;
}

export function parseResultParams(search, kind) {
  const params = paramsOf(search || "");
  const out = {};
  const sys = params.get("sys");
  if (sys === "us" || sys === "metric") out.sys = sys;
  const mode = params.get("mode");
  if (mode === "filament" || mode === "resin") out.mode = mode;
  const cur = cleanChoice(params.get("cur"), CURRENCIES);
  if (cur) out.cur = cur;
  /** @type {[string, number][]} */
  const pairs = [
    ["price", 40],
    ["w", 40],
    ["kwh", 40],
    ["labor", 40],
    ["rate", 40],
    ["machine", 40],
    ["hours", 40],
    ["other", 40],
    ["fail", 40],
    ["pct", 40],
    ["cost", 40],
    ["mu", 40],
    ["mg", 40],
    ["qty", 40],
    ["fee", 40],
    ["dens", 40],
  ];
  for (const [key] of pairs) {
    if (!params.has(key)) continue;
    const amount = cleanAmount(params.get(key));
    if (amount != null) out[key] = amount;
  }
  for (const key of ["pkg", "use", "waste", "vol", "wt"]) {
    if (!params.has(key)) continue;
    const amount = cleanAmount(params.get(key));
    if (amount != null) out[key] = amount;
  }
  for (const key of ["pkgb", "useb", "wasteb", "volb", "wtb"]) {
    if (!params.has(key)) continue;
    const amount = cleanNumber(params.get(key));
    if (amount != null) out[key] = amount;
  }
  for (const key of ["pkgu", "useu", "volu", "wtu"]) {
    if (!params.has(key)) continue;
    const unit = cleanUnit(params.get(key));
    if (unit) out[key] = unit;
  }
  if (params.has("time")) {
    const time = cleanText(params.get("time"), 40);
    if (time && parseTime(time).ok) out.time = time;
  }
  const wear = params.get("wear");
  if (wear === "0" || wear === "1") out.wear = wear;
  const custom = params.get("custom");
  if (custom === "0" || custom === "1") out.custom = custom;
  const method = params.get("method");
  if (method === "markup" || method === "margin") out.method = method;
  const src = params.get("src");
  if (src === "known" || src === "calc") out.src = src;
  const dir = params.get("dir");
  if (dir === "toWeight" || dir === "toVolume") out.dir = dir;
  const part = params.has("part") ? cleanText(params.get("part"), 80) : undefined;
  if (part) out.part = part;
  const row = params.has("row") ? cleanText(params.get("row"), 40) : undefined;
  if (row && /^[a-z0-9_]+$/.test(row)) out.row = row;
  const other = params.has("other") ? cleanText(params.get("other"), 40) : undefined;
  if (other != null && cleanAmount(other) != null) out.other = other;
  return out;
}

export function buildQuery(fields) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value == null || value === "") continue;
    params.set(key, String(value));
  }
  return params.toString();
}
