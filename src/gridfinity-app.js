import { GRIDFINITY_DEFAULTS, costQueryFromReport, exportGridfinityStl, gridfinityReport, validateGridfinity, write3mf } from "./gridfinity.js";
import { createViewer, downloadBytes } from "./viewer3d.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);

function readForm() {
  return {
    type: $("gf-type-base").checked ? "baseplate" : "bin",
    gridX: $("gf-x").value,
    gridY: $("gf-y").value,
    heightU: $("gf-u").value,
    wall: $("gf-wall").value,
    magnets: $("gf-magnets").checked,
    lip: $("gf-lip").checked,
    label: $("gf-label").checked,
    divX: $("gf-divx").value,
    divY: $("gf-divy").value,
    material: $("gf-material").value,
    infill: 15,
  };
}

function setDisabled(disabled) {
  $("gf-stl").disabled = disabled;
  $("gf-3mf").disabled = disabled;
  $("gf-cost").classList.toggle("is-disabled", disabled);
  if (disabled) $("gf-cost").setAttribute("aria-disabled", "true");
  else $("gf-cost").removeAttribute("aria-disabled");
}

function paintBinFields() {
  const bin = $("gf-type-bin").checked;
  $("gf-bin-fields").hidden = !bin;
}

function refresh() {
  paintBinFields();
  const input = readForm();
  const checked = validateGridfinity(input);
  const error = $("gf-error");
  if (!checked.ok) {
    error.hidden = false;
    error.textContent = checked.errors.join(" ");
    $("gf-dims").textContent = "—";
    $("gf-volume").textContent = "—";
    $("gf-weight").textContent = "—";
    setDisabled(true);
    return null;
  }
  error.hidden = true;
  error.textContent = "";
  const report = gridfinityReport(input);
  $("gf-dims").textContent = `${report.widthMm.toFixed(1)} × ${report.depthMm.toFixed(1)} × ${report.heightMm.toFixed(1)} mm`;
  $("gf-volume").textContent = `${report.volumeCm3.toFixed(2)} cm³`;
  $("gf-weight").textContent = `${report.weightG.toFixed(2)} g ${report.params.material}`;
  $("gf-cost").href = costQueryFromReport(report, "gridfinity");
  setDisabled(false);
  viewer.setMesh(report.mesh);
  return report;
}

const viewer = createViewer($("gf-canvas"));

$("gf-form").addEventListener("input", refresh);
$("gf-form").addEventListener("change", refresh);
$("gf-wire").addEventListener("click", () => {
  const on = $("gf-wire").getAttribute("aria-pressed") !== "true";
  $("gf-wire").setAttribute("aria-pressed", on ? "true" : "false");
  viewer.setWireframe(on);
});
$("gf-example").addEventListener("click", () => {
  $("gf-type-bin").checked = true;
  $("gf-type-base").checked = false;
  $("gf-x").value = "2";
  $("gf-y").value = "3";
  $("gf-u").value = "4";
  $("gf-wall").value = "1.2";
  $("gf-magnets").checked = false;
  $("gf-lip").checked = true;
  $("gf-label").checked = false;
  $("gf-divx").value = "0";
  $("gf-divy").value = "0";
  $("gf-material").value = "PLA";
  refresh();
});
$("gf-stl").addEventListener("click", () => {
  const report = refresh();
  if (!report) return;
  downloadBytes("gridfinity-bin.stl", exportGridfinityStl(report.mesh), "model/stl");
});
$("gf-3mf").addEventListener("click", () => {
  const report = refresh();
  if (!report) return;
  downloadBytes("gridfinity-bin.3mf", write3mf(report.mesh, "Gridfinity"), "model/3mf");
});
$("gf-cost").addEventListener("click", (event) => {
  if ($("gf-cost").getAttribute("aria-disabled") === "true") event.preventDefault();
});

refresh();
