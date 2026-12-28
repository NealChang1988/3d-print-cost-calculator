import { parseAndDiagnose, repairAndReport } from "./stl-repair-core.js";
import { writeBinaryStl } from "./mesh.js";

self.onmessage = (event) => {
  const data = event.data || {};
  try {
    if (data.type === "diagnose") {
      self.postMessage({ type: "progress", value: 0.2, label: "Reading STL" });
      const diagnosed = parseAndDiagnose(new Uint8Array(data.bytes), data.unit || "mm");
      self.postMessage({
        type: "diagnosed",
        triangles: diagnosed.triangles,
        vertices: diagnosed.vertices,
        openEdges: diagnosed.openEdges,
        nonManifold: diagnosed.nonManifold,
        watertight: diagnosed.watertight,
        bbox: diagnosed.bbox,
        volumeCm3: diagnosed.volumeCm3,
        positions: diagnosed.mesh.positions,
        trianglesIdx: diagnosed.mesh.triangles,
        boundary: diagnosed.boundary,
      });
      return;
    }
    if (data.type === "repair") {
      self.postMessage({ type: "progress", value: 0.45, label: "Repairing mesh" });
      const mesh = { positions: data.positions, triangles: data.trianglesIdx };
      const result = repairAndReport(mesh, data.options || {}, "mm", data.material || "PLA");
      self.postMessage({
        type: "repaired",
        before: {
          triangles: result.before.triangles,
          vertices: result.before.vertices,
          openEdges: result.before.openEdges,
          nonManifold: result.before.nonManifold,
          watertight: result.before.watertight,
          bbox: result.before.bbox,
          volumeCm3: result.before.volumeCm3,
        },
        after: {
          triangles: result.after.triangles,
          vertices: result.after.vertices,
          openEdges: result.after.openEdges,
          nonManifold: result.after.nonManifold,
          watertight: result.after.watertight,
          bbox: result.after.bbox,
          volumeCm3: result.after.volumeCm3,
        },
        weightG: result.weightG,
        positions: result.repaired.positions,
        trianglesIdx: result.repaired.triangles,
        stl: result.stl,
      });
      return;
    }
    if (data.type === "export") {
      const mesh = { positions: data.positions, triangles: data.trianglesIdx };
      self.postMessage({ type: "exported", stl: writeBinaryStl(mesh, "Repaired STL 3dprintcosting") });
    }
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
