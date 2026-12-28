/** Local STL diagnostics and repair. No network I/O. */

import {
  DENSITY,
  cloneMesh,
  edgeStats,
  emptyMesh,
  estimateWeightG,
  meshMetrics,
  parseStl,
  removeUnusedVertices,
  triangleCount,
  triangleNormal,
  weldMesh,
  writeBinaryStl,
} from "./mesh.js";

export const MAX_STL_BYTES = 50 * 1024 * 1024;
export const MAX_STL_TRIANGLES = 500000;

/** @param {{ name?: string, size?: number, bytes?: Uint8Array }} [file] */
export function rejectStlFile(file = {}) {
  const { name, size, bytes } = file;
  const fileName = String(name || "");
  if (!/\.stl$/i.test(fileName)) return "Choose a .stl file. Other file types are not opened.";
  if (!size) return "This file is empty.";
  if (size > MAX_STL_BYTES) return "This file is larger than 50 MB. Choose a smaller STL.";
  if (bytes && bytes.length === 0) return "This file is empty.";
  if (bytes && bytes.length > MAX_STL_BYTES) return "This file is larger than 50 MB. Choose a smaller STL.";
  return "";
}

export function sampleBrokenCube() {
  const s = 20;
  const v = [
    [0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0],
    [0, 0, s], [s, 0, s], [s, s, s], [0, s, s],
  ];
  const faces = [
    [0, 3, 2], [0, 2, 1],
    [0, 1, 5], [0, 5, 4],
    [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6],
    [3, 0, 4], [3, 4, 7],
  ];
  faces[2] = [0, 5, 1];
  const mesh = emptyMesh();
  for (const p of v) mesh.positions.push(p[0], p[1], p[2]);
  for (const f of faces) mesh.triangles.push(f[0], f[1], f[2]);
  return mesh;
}

export function diagnoseMesh(mesh, unit = "mm") {
  const scale = unit === "in" ? 25.4 : 1;
  const scaled = cloneMesh(mesh);
  if (scale !== 1) {
    for (let i = 0; i < scaled.positions.length; i += 1) scaled.positions[i] *= scale;
  }
  const welded = weldMesh(scaled, 1e-4);
  const metrics = meshMetrics(welded);
  return {
    mesh: welded,
    triangles: metrics.triangles,
    vertices: metrics.vertices,
    openEdges: metrics.openEdges,
    nonManifold: metrics.nonManifold,
    bbox: metrics.bbox,
    volumeCm3: metrics.volumeCm3,
    watertight: metrics.watertight,
    boundary: edgeStats(welded).boundary,
  };
}

function unifyNormals(mesh) {
  const count = triangleCount(mesh);
  const adj = Array.from({ length: count }, () => []);
  const edgeMap = new Map();
  for (let t = 0; t < count; t += 1) {
    const a = mesh.triangles[t * 3];
    const b = mesh.triangles[t * 3 + 1];
    const c = mesh.triangles[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      const row = edgeMap.get(key) || [];
      row.push({ t, u, v });
      edgeMap.set(key, row);
    }
  }
  for (const row of edgeMap.values()) {
    if (row.length < 2) continue;
    for (let i = 0; i < row.length; i += 1) {
      for (let j = i + 1; j < row.length; j += 1) {
        adj[row[i].t].push({ other: row[j].t, same: row[i].u === row[j].u && row[i].v === row[j].v });
        adj[row[j].t].push({ other: row[i].t, same: row[i].u === row[j].u && row[i].v === row[j].v });
      }
    }
  }
  const seen = new Uint8Array(count);
  const flip = new Uint8Array(count);
  for (let start = 0; start < count; start += 1) {
    if (seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const t = stack.pop();
      for (const link of adj[t]) {
        if (seen[link.other]) continue;
        seen[link.other] = 1;
        const shouldFlip = link.same ? !flip[t] : flip[t];
        flip[link.other] = shouldFlip ? 1 : 0;
        stack.push(link.other);
      }
    }
  }
  for (let t = 0; t < count; t += 1) {
    if (!flip[t]) continue;
    const b = mesh.triangles[t * 3 + 1];
    mesh.triangles[t * 3 + 1] = mesh.triangles[t * 3 + 2];
    mesh.triangles[t * 3 + 2] = b;
  }
  let volume = 0;
  for (let t = 0; t < count; t += 1) {
    const ia = mesh.triangles[t * 3] * 3;
    const ib = mesh.triangles[t * 3 + 1] * 3;
    const ic = mesh.triangles[t * 3 + 2] * 3;
    const ax = mesh.positions[ia];
    const ay = mesh.positions[ia + 1];
    const az = mesh.positions[ia + 2];
    const bx = mesh.positions[ib];
    const by = mesh.positions[ib + 1];
    const bz = mesh.positions[ib + 2];
    const cx = mesh.positions[ic];
    const cy = mesh.positions[ic + 1];
    const cz = mesh.positions[ic + 2];
    volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (volume < 0) {
    for (let t = 0; t < count; t += 1) {
      const b = mesh.triangles[t * 3 + 1];
      mesh.triangles[t * 3 + 1] = mesh.triangles[t * 3 + 2];
      mesh.triangles[t * 3 + 2] = b;
    }
  }
}

function boundaryLoops(mesh) {
  const stats = edgeStats(mesh);
  const next = new Map();
  for (let t = 0; t < triangleCount(mesh); t += 1) {
    const a = mesh.triangles[t * 3];
    const b = mesh.triangles[t * 3 + 1];
    const c = mesh.triangles[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      const row = stats.edges.get(key);
      if (row && row.count === 1) next.set(u, v);
    }
  }
  const loops = [];
  const used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [start];
    used.add(start);
    let cur = next.get(start);
    let guard = 0;
    while (cur != null && cur !== start && guard < 100000) {
      loop.push(cur);
      used.add(cur);
      cur = next.get(cur);
      guard += 1;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

function fillHoles(mesh) {
  const loops = boundaryLoops(mesh);
  for (const loop of loops) {
    for (let i = 1; i < loop.length - 1; i += 1) {
      mesh.triangles.push(loop[0], loop[i], loop[i + 1]);
    }
  }
}

function dropDegenerate(mesh) {
  const triangles = [];
  for (let t = 0; t < triangleCount(mesh); t += 1) {
    const n = triangleNormal(mesh, t);
    if (n.area < 1e-10) continue;
    triangles.push(mesh.triangles[t * 3], mesh.triangles[t * 3 + 1], mesh.triangles[t * 3 + 2]);
  }
  mesh.triangles = triangles;
}

export function repairMesh(mesh, options = {}) {
  const opts = {
    unifyNormals: options.unifyNormals !== false,
    fillHoles: options.fillHoles !== false,
    mergeVertices: options.mergeVertices !== false,
    removeDegenerate: options.removeDegenerate !== false,
  };
  let next = cloneMesh(mesh);
  if (opts.mergeVertices) next = weldMesh(next, 1e-4);
  if (opts.removeDegenerate) dropDegenerate(next);
  if (opts.unifyNormals) unifyNormals(next);
  if (opts.fillHoles) fillHoles(next);
  if (opts.unifyNormals) unifyNormals(next);
  if (opts.mergeVertices) next = weldMesh(next, 1e-4);
  next = removeUnusedVertices(next);
  return next;
}

export function parseAndDiagnose(bytes, unit = "mm") {
  const mesh = parseStl(bytes);
  if (triangleCount(mesh) > MAX_STL_TRIANGLES) throw new Error("This STL has more than 500,000 triangles.");
  return diagnoseMesh(mesh, unit);
}

export function repairAndReport(mesh, options, unit, material) {
  const before = diagnoseMesh(mesh, unit);
  const repaired = repairMesh(before.mesh, options);
  const after = diagnoseMesh(repaired, "mm");
  const weightG = estimateWeightG(after.volumeCm3, material || "PLA", 1);
  return {
    before,
    after,
    repaired,
    weightG,
    density: DENSITY[material] || DENSITY.PLA,
    stl: writeBinaryStl(repaired, "Repaired STL 3dprintcosting"),
  };
}

export function costQueryFromRepair(after, material, weightG) {
  const params = new URLSearchParams();
  params.set("volumeCm3", after.volumeCm3.toFixed(2));
  params.set("weightG", Number(weightG).toFixed(2));
  params.set("material", material || "PLA");
  params.set("source", "stlrepair");
  return `/?${params.toString()}`;
}
