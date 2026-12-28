/** Triangle mesh helpers used by the Gridfinity and STL repair tools. */

export const DENSITY = { PLA: 1.24, PETG: 1.27, ABS: 1.04 };

export function emptyMesh() {
  return { positions: [], triangles: [] };
}

export function addVertex(mesh, x, y, z) {
  mesh.positions.push(x, y, z);
  return mesh.positions.length / 3 - 1;
}

export function addTriangle(mesh, a, b, c) {
  if (a === b || b === c || c === a) return;
  mesh.triangles.push(a, b, c);
}

export function addQuad(mesh, a, b, c, d) {
  addTriangle(mesh, a, b, c);
  addTriangle(mesh, a, c, d);
}

export function vertexCount(mesh) {
  return mesh.positions.length / 3;
}

export function triangleCount(mesh) {
  return mesh.triangles.length / 3;
}

export function cloneMesh(mesh) {
  return {
    positions: mesh.positions.slice(),
    triangles: mesh.triangles.slice(),
  };
}

function keyOf(x, y, z, scale) {
  return `${Math.round(x * scale)}:${Math.round(y * scale)}:${Math.round(z * scale)}`;
}

export function weldMesh(mesh, epsilon = 1e-5) {
  const scale = 1 / epsilon;
  const map = new Map();
  const positions = [];
  const remap = new Array(vertexCount(mesh));
  for (let i = 0; i < vertexCount(mesh); i += 1) {
    const x = mesh.positions[i * 3];
    const y = mesh.positions[i * 3 + 1];
    const z = mesh.positions[i * 3 + 2];
    const key = keyOf(x, y, z, scale);
    let index = map.get(key);
    if (index == null) {
      index = positions.length / 3;
      map.set(key, index);
      positions.push(x, y, z);
    }
    remap[i] = index;
  }
  const triangles = [];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const a = remap[mesh.triangles[t]];
    const b = remap[mesh.triangles[t + 1]];
    const c = remap[mesh.triangles[t + 2]];
    if (a === b || b === c || c === a) continue;
    triangles.push(a, b, c);
  }
  return { positions, triangles };
}

export function removeUnusedVertices(mesh) {
  const used = new Uint8Array(vertexCount(mesh));
  for (const index of mesh.triangles) used[index] = 1;
  const remap = new Array(vertexCount(mesh)).fill(-1);
  const positions = [];
  for (let i = 0; i < used.length; i += 1) {
    if (!used[i]) continue;
    remap[i] = positions.length / 3;
    positions.push(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]);
  }
  const triangles = mesh.triangles.map((index) => remap[index]);
  return { positions, triangles };
}

export function triangleNormal(mesh, t) {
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
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  return { nx, ny, nz, len, area: len / 2 };
}

export function meshVolumeMm3(mesh) {
  let volume = 0;
  for (let t = 0; t < triangleCount(mesh); t += 1) {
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
  return volume / 6;
}

export function boundingBox(mesh) {
  if (!mesh.positions.length) {
    return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0, x: 0, y: 0, z: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i];
    const y = mesh.positions[i + 1];
    const z = mesh.positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ, x: maxX - minX, y: maxY - minY, z: maxZ - minZ };
}

function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function edgeStats(mesh) {
  const edges = new Map();
  for (let t = 0; t < triangleCount(mesh); t += 1) {
    const a = mesh.triangles[t * 3];
    const b = mesh.triangles[t * 3 + 1];
    const c = mesh.triangles[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = edgeKey(u, v);
      const row = edges.get(key) || { count: 0, directed: [] };
      row.count += 1;
      row.directed.push([u, v, t]);
      edges.set(key, row);
    }
  }
  let open = 0;
  let nonManifold = 0;
  const boundary = [];
  for (const [key, row] of edges) {
    if (row.count === 1) {
      open += 1;
      const [u, v] = key.split(":").map(Number);
      boundary.push([u, v]);
    } else if (row.count > 2) {
      nonManifold += 1;
    }
  }
  return { open, nonManifold, boundary, edges };
}

export function isWatertight(mesh) {
  const stats = edgeStats(mesh);
  return stats.open === 0 && stats.nonManifold === 0 && triangleCount(mesh) > 0;
}

export function meshMetrics(mesh) {
  const welded = weldMesh(mesh);
  const box = boundingBox(welded);
  const volumeMm3 = Math.abs(meshVolumeMm3(welded));
  const stats = edgeStats(welded);
  return {
    triangles: triangleCount(welded),
    vertices: vertexCount(welded),
    openEdges: stats.open,
    nonManifold: stats.nonManifold,
    watertight: stats.open === 0 && stats.nonManifold === 0 && triangleCount(welded) > 0,
    bbox: box,
    volumeMm3,
    volumeCm3: volumeMm3 / 1000,
  };
}

export function writeBinaryStl(mesh, headerText = "3dprintcosting") {
  const count = triangleCount(mesh);
  const buffer = new ArrayBuffer(84 + 50 * count);
  const view = new DataView(buffer);
  const header = new Uint8Array(buffer, 0, 80);
  const label = String(headerText).slice(0, 80);
  for (let i = 0; i < label.length; i += 1) header[i] = label.charCodeAt(i) & 0x7f;
  view.setUint32(80, count, true);
  let offset = 84;
  for (let t = 0; t < count; t += 1) {
    const normal = triangleNormal(mesh, t);
    const inv = normal.len > 0 ? 1 / normal.len : 0;
    view.setFloat32(offset, normal.nx * inv, true);
    view.setFloat32(offset + 4, normal.ny * inv, true);
    view.setFloat32(offset + 8, normal.nz * inv, true);
    offset += 12;
    for (let k = 0; k < 3; k += 1) {
      const i = mesh.triangles[t * 3 + k] * 3;
      view.setFloat32(offset, mesh.positions[i], true);
      view.setFloat32(offset + 4, mesh.positions[i + 1], true);
      view.setFloat32(offset + 8, mesh.positions[i + 2], true);
      offset += 12;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

function looksBinaryStl(bytes) {
  if (bytes.length < 84) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  return 84 + 50 * count === bytes.length;
}

export function parseStl(bytes) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (!bytes.length) throw new Error("This file is empty.");
  if (looksBinaryStl(bytes)) return parseBinaryStl(bytes);
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (/^\s*solid\b/i.test(text) && /facet\s+normal/i.test(text)) return parseAsciiStl(text);
  if (bytes.length >= 84) {
    try {
      return parseBinaryStl(bytes);
    } catch {
      /* fall through */
    }
  }
  throw new Error("This file is not a readable STL. Use a binary or ASCII .stl file.");
}

function parseBinaryStl(bytes) {
  if (bytes.length < 84) throw new Error("This STL header is incomplete.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (count > 500000) throw new Error("This STL has more than 500,000 triangles.");
  if (84 + 50 * count !== bytes.length) throw new Error("This STL header is corrupted or the triangle count does not match the file size.");
  const mesh = emptyMesh();
  let offset = 84;
  for (let t = 0; t < count; t += 1) {
    offset += 12;
    const ids = [];
    for (let k = 0; k < 3; k += 1) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      if (![x, y, z].every(Number.isFinite)) throw new Error("This STL contains a non-numeric vertex.");
      ids.push(addVertex(mesh, x, y, z));
      offset += 12;
    }
    addTriangle(mesh, ids[0], ids[1], ids[2]);
    offset += 2;
  }
  return mesh;
}

function parseAsciiStl(text) {
  const mesh = emptyMesh();
  const facet = /facet\s+normal\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)[\s\S]*?outer\s+loop([\s\S]*?)endloop/gi;
  let match;
  let triangles = 0;
  while ((match = facet.exec(text))) {
    const verts = [...match[4].matchAll(/vertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi)];
    if (verts.length < 3) throw new Error("This ASCII STL has a facet with fewer than 3 vertices.");
    const ids = verts.slice(0, 3).map((row) => {
      const x = Number(row[1]);
      const y = Number(row[2]);
      const z = Number(row[3]);
      if (![x, y, z].every(Number.isFinite)) throw new Error("This ASCII STL contains a non-numeric vertex.");
      return addVertex(mesh, x, y, z);
    });
    addTriangle(mesh, ids[0], ids[1], ids[2]);
    triangles += 1;
    if (triangles > 500000) throw new Error("This STL has more than 500,000 triangles.");
  }
  if (!triangles) throw new Error("This ASCII STL has no triangles.");
  return mesh;
}

export function estimateWeightG(volumeCm3, material, infill = 1) {
  const density = DENSITY[material] || DENSITY.PLA;
  return volumeCm3 * density * infill;
}
