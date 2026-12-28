import { MAX_STL_BYTES, costQueryFromRepair, rejectStlFile, sampleBrokenCube } from "./stl-repair-core.js";
import { writeBinaryStl } from "./mesh.js";
import { createViewer, downloadBytes } from "./viewer3d.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);
const viewer = createViewer($("stl-canvas"));

let worker = null;
let current = null;
let repaired = null;

function setProgress(value, label) {
  $("stl-progress").hidden = false;
  $("stl-progress-bar").value = Math.round(value * 100);
  $("stl-progress-label").textContent = label;
}

function hideProgress() {
  $("stl-progress").hidden = true;
}

function showError(message) {
  $("stl-error").hidden = !message;
  $("stl-error").textContent = message || "";
}

function clearResults() {
  current = null;
  repaired = null;
  $("stl-table").replaceChildren();
  $("stl-status").textContent = "Load an STL or try the sample broken cube.";
  $("stl-repair").disabled = true;
  $("stl-download").disabled = true;
  $("stl-cost").setAttribute("aria-disabled", "true");
  $("stl-cost").href = "/";
  viewer.setMesh(null);
  hideProgress();
}

function failFile(message) {
  clearResults();
  showError(message);
}

function options() {
  return {
    unifyNormals: $("opt-normals").checked,
    fillHoles: $("opt-holes").checked,
    mergeVertices: $("opt-weld").checked,
    removeDegenerate: $("opt-degen").checked,
  };
}

function paintTable(before, after) {
  const rows = [
    ["Triangle count", before.triangles, after ? after.triangles : "—"],
    ["Vertex count", before.vertices, after ? after.vertices : "—"],
    ["Open boundary edges", before.openEdges, after ? after.openEdges : "—"],
    ["Non-manifold edges", before.nonManifold, after ? after.nonManifold : "—"],
    ["Bounding box", `${before.bbox.x.toFixed(1)} × ${before.bbox.y.toFixed(1)} × ${before.bbox.z.toFixed(1)} mm`, after ? `${after.bbox.x.toFixed(1)} × ${after.bbox.y.toFixed(1)} × ${after.bbox.z.toFixed(1)} mm` : "—"],
    ["Volume", `${before.volumeCm3.toFixed(2)} cm³`, after ? `${after.volumeCm3.toFixed(2)} cm³` : "—"],
    ["Watertight", before.watertight ? "Yes" : "No", after ? (after.watertight ? "Yes" : "No") : "—"],
  ];
  $("stl-table").replaceChildren();
  for (const [name, a, b] of rows) {
    const tr = document.createElement("tr");
    for (const text of [name, String(a), String(b)]) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    $("stl-table").append(tr);
  }
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker("/stl-repair-worker.js", { type: "module" });
  worker.onmessage = (event) => {
    const data = event.data || {};
    if (data.type === "progress") {
      setProgress(data.value, data.label);
      return;
    }
    if (data.type === "error") {
      failFile(data.message);
      return;
    }
    if (data.type === "diagnosed") {
      hideProgress();
      current = data;
      repaired = null;
      $("stl-repair").disabled = false;
      $("stl-download").disabled = true;
      $("stl-cost").setAttribute("aria-disabled", "true");
      paintTable(data, null);
      viewer.setMesh({ positions: data.positions, triangles: data.trianglesIdx }, { errorEdges: data.boundary, repaired: false });
      $("stl-status").textContent = data.watertight ? "This mesh looks watertight." : "Open boundary edges are highlighted in red.";
      return;
    }
    if (data.type === "repaired") {
      hideProgress();
      repaired = data;
      $("stl-download").disabled = false;
      $("stl-cost").removeAttribute("aria-disabled");
      $("stl-cost").href = costQueryFromRepair(data.after, $("stl-material").value, data.weightG);
      paintTable(data.before, data.after);
      viewer.setMesh({ positions: data.positions, triangles: data.trianglesIdx }, { errorEdges: [], repaired: true });
      $("stl-status").textContent = data.after.watertight
        ? `Repair finished. Watertight: Yes. Solid ${$("stl-material").value} weight ${data.weightG.toFixed(2)} g.`
        : "Repair finished, but some edges are still open.";
    }
  };
  worker.onerror = () => {
    hideProgress();
    showError("The repair worker could not start. Reload the page and try again.");
  };
  return worker;
}

function loadBytes(name, bytes) {
  showError("");
  const problem = rejectStlFile({ name, size: bytes.length, bytes });
  if (problem) {
    failFile(problem);
    return;
  }
  setProgress(0.1, "Checking file");
  const copy = bytes.slice();
  ensureWorker().postMessage({ type: "diagnose", bytes: copy.buffer, unit: $("stl-unit").value }, [copy.buffer]);
}

async function onFile(file) {
  if (!file) return;
  const problem = rejectStlFile({ name: file.name, size: file.size });
  if (problem) {
    failFile(problem);
    return;
  }
  const buffer = await file.arrayBuffer();
  loadBytes(file.name, new Uint8Array(buffer));
}

$("stl-file").addEventListener("change", () => onFile($("stl-file").files && $("stl-file").files[0]));
$("stl-drop").addEventListener("dragover", (event) => {
  event.preventDefault();
});
$("stl-drop").addEventListener("drop", (event) => {
  event.preventDefault();
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  onFile(file);
});
$("stl-sample").addEventListener("click", () => {
  const mesh = sampleBrokenCube();
  const stl = writeBinaryStl(mesh, "Sample broken cube");
  loadBytes("sample-broken-cube.stl", stl);
});
$("stl-repair").addEventListener("click", () => {
  if (!current) return;
  setProgress(0.3, "Repairing");
  ensureWorker().postMessage({
    type: "repair",
    positions: current.positions,
    trianglesIdx: current.trianglesIdx,
    options: options(),
    material: $("stl-material").value,
  });
});
$("stl-download").addEventListener("click", () => {
  if (!repaired) return;
  downloadBytes("repaired.stl", repaired.stl, "model/stl");
});
$("stl-cost").addEventListener("click", (event) => {
  if ($("stl-cost").getAttribute("aria-disabled") === "true") event.preventDefault();
});
$("stl-unit").addEventListener("change", () => {
  if (current) $("stl-status").textContent = "Reload the STL after changing units so the bounding box is scaled again.";
});

$("stl-repair").disabled = true;
$("stl-download").disabled = true;
$("stl-cost").setAttribute("aria-disabled", "true");
if (MAX_STL_BYTES) $("stl-limit").textContent = "Maximum file size is 50 MB or 500,000 triangles.";
