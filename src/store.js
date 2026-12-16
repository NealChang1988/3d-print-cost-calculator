/** Device memory. Legacy keys stay in sync with the snapshot. */

const KEY = "3dprint.v1";
const LEGACY = {
  power: "3dprint.power",
  electricity: "3dprint.electricity",
  spoolPrice: "3dprint.spoolPrice",
  bottlePrice: "3dprint.bottlePrice",
  hourlyRate: "3dprint.hourlyRate",
};

function storage() {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readStore() {
  const saved = storage();
  if (!saved) return null;
  try {
    const raw = saved.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === "object") return data;
    }
  } catch {
    /* ignore a broken snapshot */
  }
  const legacy = { legacy: true };
  let any = false;
  for (const [name, key] of Object.entries(LEGACY)) {
    const value = saved.getItem(key);
    if (value) {
      legacy[name] = value;
      any = true;
    }
  }
  return any ? legacy : null;
}

export function writeStore(data) {
  const saved = storage();
  if (!saved) return;
  try {
    saved.setItem(KEY, JSON.stringify(data));
    for (const [name, key] of Object.entries(LEGACY)) {
      const value = data && data[name] ? String(data[name]) : "";
      if (value) saved.setItem(key, value);
      else saved.removeItem(key);
    }
  } catch {
    /* private mode */
  }
}

export function clearStore() {
  const saved = storage();
  if (!saved) return;
  const keys = [];
  for (let i = 0; i < saved.length; i += 1) keys.push(saved.key(i));
  for (const key of keys) {
    if (key && key.startsWith("3dprint.")) saved.removeItem(key);
  }
}
