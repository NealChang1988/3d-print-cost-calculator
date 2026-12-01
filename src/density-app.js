import { parseLooseNumber } from "./calc.js";
import { DENSITY_ROWS, GRAMS_PER_LB, GRAMS_PER_OZ, convertDensity, densityPlainText, round2 } from "./density.js";

const $ = (id) => document.getElementById(id);

let syncing = false;
let direction = null;
let densitySide = "g";
let latest = null;
let latestDetail = null;

function trimDisplay(n) {
  if (!Number.isFinite(n)) return "";
  const s = n.toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
}

function selectedRow() {
  const radio = document.querySelector('input[name="density-row"]:checked');
  if (!radio) return null;
  return DENSITY_ROWS.find((row) => row.id === radio.value) || null;
}

function markRows() {
  for (const row of document.querySelectorAll("#density-table tr[data-density-id]")) {
    const radio = row.querySelector('input[name="density-row"]');
    row.classList.toggle("is-selected", Boolean(radio && radio.checked));
  }
}

function readDensity() {
  if ($("source-custom").checked) {
    const raw = densitySide === "kg" ? $("density-kgm3").value : $("density-gcm3").value;
    if (String(raw).trim() === "") {
      return { error: "Enter my own density, a number from 0.1 to 5 g/cm³, or choose Use the selected row and pick a row." };
    }
    const parsed = parseLooseNumber(raw);
    if (!parsed.ok || parsed.value <= 0) {
      return { error: "Density must be greater than 0. Enter a number from 0.1 to 5 g/cm³." };
    }
    const value = densitySide === "kg" ? parsed.value / 1000 : parsed.value;
    if (value < 0.1 || value > 5) {
      return { error: "Density must be from 0.1 to 5 g/cm³ (100 to 5,000 kg/m³). Enter a number in that range." };
    }
    return { value, product: "", display: trimDisplay(value) };
  }
  const row = selectedRow();
  if (!row) {
    return { error: "Pick a row in the table below, or choose Enter my own density and type the number." };
  }
  return { value: row.density, product: row.product, display: row.densityDisplay };
}

function applySource() {
  $("custom-density").hidden = !$("source-custom").checked;
}

function formatWeight(result) {
  const unit = $("weight-unit").value;
  if (unit === "kg") return trimDisplay(result.weightG / 1000);
  if (unit === "oz") return trimDisplay(round2(result.weightG / GRAMS_PER_OZ));
  if (unit === "lb") return trimDisplay(round2(result.weightG / GRAMS_PER_LB));
  return trimDisplay(result.weightG);
}

function formatVolume(result) {
  if ($("volume-unit").value === "mm3") return trimDisplay(result.volumeMm3);
  return trimDisplay(result.volumeCm3);
}

function clearOpposite() {
  syncing = true;
  if (direction === "toWeight") $("weight").value = "";
  if (direction === "toVolume") $("volume").value = "";
  syncing = false;
}

function showMessage(message, alert) {
  const body = $("result-body");
  body.replaceChildren();
  const node = document.createElement("p");
  node.textContent = message;
  if (alert) {
    node.className = "errors";
    node.setAttribute("role", "alert");
  } else {
    node.className = "hint";
  }
  body.append(node);
  latest = null;
  latestDetail = null;
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = true;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = true;
}

function showResult(result, detail) {
  latest = result;
  latestDetail = detail;
  syncing = true;
  if (direction === "toWeight") $("weight").value = formatWeight(result);
  if (direction === "toVolume") $("volume").value = formatVolume(result);
  syncing = false;
  const body = $("result-body");
  body.replaceChildren();
  const title = document.createElement("p");
  title.className = "part";
  title.textContent = detail.product ? detail.product : "Entered density";
  const formula = document.createElement("p");
  formula.className = "formula";
  formula.textContent = result.formula;
  const weight = document.createElement("p");
  weight.className = "line price";
  const weightStrong = document.createElement("strong");
  weightStrong.id = "density-weight";
  const weightUnit = $("weight-unit").value;
  weightStrong.textContent = weightUnit === "g"
    ? `${trimDisplay(result.weightG)} g`
    : `${trimDisplay(result.weightG)} g = ${formatWeight(result)} ${weightUnit}`;
  weight.append(weightStrong);
  const volume = document.createElement("p");
  volume.id = "density-volume";
  volume.textContent = `${trimDisplay(result.volumeCm3)} cm³ (${Number(result.volumeMm3).toLocaleString("en-US")} mm³)`;
  const density = document.createElement("p");
  density.id = "density-kg";
  density.textContent = `${detail.display} g/cm³ = ${Number(result.kgPerM3).toLocaleString("en-US")} kg/m³`;
  body.append(title, weight, formula, volume, density);
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = false;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = false;
  for (const id of ["density-gcm3", "density-kgm3", "volume", "weight"]) {
    $(id).closest(".field").classList.remove("is-error");
  }
}

function markError(reason) {
  $("density-gcm3").closest(".field").classList.toggle("is-error", reason === "density" && $("source-custom").checked);
  $("density-kgm3").closest(".field").classList.toggle("is-error", reason === "density" && $("source-custom").checked);
  $("volume").closest(".field").classList.toggle("is-error", reason === "volume");
  $("weight").closest(".field").classList.toggle("is-error", reason === "weight");
}

function reasonMessage(reason) {
  if (reason === "density") return "Enter a density from 0.1 to 5 g/cm³. Zero, a blank, and a negative number are not used.";
  if (reason === "volume") return "Enter Volume from 0.01 to 500,000 cm³, or the same amount in mm³. Zero is not a finished answer.";
  if (reason === "weight") return "Enter Weight from 0.01 g to 500,000 g. Zero is not a finished answer.";
  return "Enter Volume to see Weight, or enter Weight to see Volume.";
}

function recalc() {
  applySource();
  markRows();
  const density = readDensity();
  if (!direction) {
    markError("");
    showMessage(density.error || "Enter Volume to see Weight, or enter Weight to see Volume.", Boolean(density.error && $("source-custom").checked && $("density-gcm3").value.trim()));
    return;
  }
  const sourceValue = direction === "toWeight" ? $("volume").value : $("weight").value;
  if (String(sourceValue).trim() === "") {
    clearOpposite();
    markError("");
    showMessage(density.error || "Enter Volume to see Weight, or enter Weight to see Volume.", false);
    return;
  }
  if (density.error) {
    clearOpposite();
    markError("density");
    showMessage(density.error, true);
    return;
  }
  const result = convertDensity({
    density: density.value,
    volume: $("volume").value,
    volumeUnit: $("volume-unit").value,
    weight: $("weight").value,
    weightUnit: $("weight-unit").value,
    direction,
  });
  if (!result.ok) {
    clearOpposite();
    markError(result.reason);
    showMessage(reasonMessage(result.reason), true);
    return;
  }
  showResult(result, density);
}

function onDensityG() {
  if (syncing) return;
  densitySide = "g";
  const parsed = parseLooseNumber($("density-gcm3").value);
  syncing = true;
  $("density-kgm3").value = parsed.ok ? trimDisplay(parsed.value * 1000) : "";
  syncing = false;
}

function onDensityKg() {
  if (syncing) return;
  densitySide = "kg";
  const parsed = parseLooseNumber($("density-kgm3").value);
  syncing = true;
  $("density-gcm3").value = parsed.ok ? trimDisplay(parsed.value / 1000) : "";
  syncing = false;
}

function onEdit(event) {
  const target = event.target;
  if (syncing) return;
  if (target.id === "density-gcm3") onDensityG();
  if (target.id === "density-kgm3") onDensityKg();
  if (target.id === "volume") direction = "toWeight";
  if (target.id === "weight") direction = "toVolume";
  if (target.name === "density-source") applySource();
  if (target.name === "density-row") {
    $("source-row").checked = true;
    applySource();
  }
  recalc();
}

async function withBusy(button, busyLabel, fn) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.dataset.busy = "1";
  button.disabled = true;
  button.textContent = busyLabel;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  try {
    await fn();
  } finally {
    button.dataset.busy = "0";
    button.textContent = label;
    button.disabled = button.id === "reset" ? false : !latest;
  }
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

function clearJob() {
  direction = null;
  densitySide = "g";
  $("source-row").checked = true;
  $("source-custom").checked = false;
  for (const id of ["density-gcm3", "density-kgm3", "volume", "weight"]) $(id).value = "";
  $("volume-unit").value = "cm3";
  $("weight-unit").value = "g";
  for (const radio of document.querySelectorAll('input[name="density-row"]')) {
    radio.checked = radio.value === "prusament_pla";
  }
  applySource();
  recalc();
}

$("calculator").addEventListener("input", onEdit);
$("calculator").addEventListener("change", onEdit);
$("density-table").addEventListener("click", (event) => {
  if (event.target.closest("a")) return;
  const row = event.target.closest("tr[data-density-id]");
  if (!row) return;
  const radio = row.querySelector('input[name="density-row"]');
  if (!radio) return;
  radio.checked = true;
  $("source-row").checked = true;
  applySource();
  recalc();
});
$("density-table").addEventListener("change", (event) => {
  if (event.target.name !== "density-row") return;
  $("source-row").checked = true;
  applySource();
  recalc();
});

$("copy-result").addEventListener("click", () => {
  if (!latest) return;
  const text = densityPlainText(latest, latestDetail);
  withBusy($("copy-result"), "Copying…", async () => {
    try {
      await copyText(text);
    } catch {
      const note = document.createElement("p");
      note.className = "errors";
      note.textContent = "Copy did not work. Select the result and copy it yourself.";
      $("result-body").append(note);
    }
  });
});

$("print-page").addEventListener("click", () => {
  if (!latest) return;
  withBusy($("print-page"), "Printing…", async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
  });
});

$("reset").addEventListener("click", () => {
  withBusy($("reset"), "Resetting…", async () => {
    clearJob();
  });
});

document.addEventListener("focusin", (event) => {
  if (event.target.matches("input, select, textarea")) document.body.classList.add("is-typing");
});
document.addEventListener("focusout", () => {
  document.body.classList.remove("is-typing");
});

recalc();
