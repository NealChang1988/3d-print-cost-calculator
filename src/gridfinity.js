/** Gridfinity bin and baseplate meshes. Units are millimeters. */

import {
  DENSITY,
  estimateWeightG,
  meshMetrics,
  meshVolumeMm3,
  weldMesh,
  writeBinaryStl,
} from "./mesh.js";
import { writeZip } from "./zip.js";

export const GRID_PITCH = 42;
export const GRID_CLEARANCE = 0.5;
export const HEIGHT_UNIT = 7;
export const STACK_LIP = 4.4;
export const FOOT_HEIGHT = 4.75;
export const MAGNET_DIAMETER = 6;
export const MAGNET_DEPTH = 2;
export const BASEPLATE_HEIGHT = 4.65;
export const BASEPLATE_MAGNET_HEIGHT = 6.4;

const FOOT_LOWER = 0.8;
const FOOT_STRAIGHT = 1.8;
const FOOT_UPPER = 2.15;
const MAGNET_SIDES = 12;
const MAGNET_INSET = 8;

export const GRIDFINITY_DEFAULTS = {
  type: "bin",
  gridX: 2,
  gridY: 2,
  heightU: 3,
  wall: 1.2,
  magnets: false,
  lip: true,
  label: false,
  divX: 0,
  divY: 0,
  material: "PLA",
  infill: 15,
};

export function outerSize(grid) {
  return grid * GRID_PITCH - GRID_CLEARANCE;
}

export function binHeightMm(heightU, lip) {
  return heightU * HEIGHT_UNIT + (lip ? STACK_LIP : 0);
}

function parseWhole(value) {
  const text = String(value ?? "").trim();
  if (!/^-?\d+$/.test(text)) return NaN;
  return Number(text);
}

function clampInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n);
}

export function validateGridfinity(input) {
  const errors = [];
  const type = input.type === "baseplate" ? "baseplate" : "bin";
  const gridX = parseWhole(input.gridX);
  const gridY = parseWhole(input.gridY);
  const heightU = parseWhole(input.heightU);
  const wall = Number(input.wall);
  const divX = clampInt(input.divX ?? 0);
  const divY = clampInt(input.divY ?? 0);
  if (!Number.isFinite(gridX)) errors.push("Grid X must be a whole number.");
  if (!Number.isFinite(gridY)) errors.push("Grid Y must be a whole number.");
  if (type === "bin" && !Number.isFinite(heightU)) errors.push("Height U must be a whole number.");
  if (Number.isFinite(gridX) && !(gridX >= 1 && gridX <= 8)) errors.push("Grid X must be from 1 to 8.");
  if (Number.isFinite(gridY) && !(gridY >= 1 && gridY <= 8)) errors.push("Grid Y must be from 1 to 8.");
  if (gridX > 8 || gridY > 8) errors.push("The maximum grid is 8×8.");
  if (type === "bin" && Number.isFinite(heightU) && !(heightU >= 1 && heightU <= 12)) errors.push("Height must be from 1U to 12U.");
  if (type === "bin" && heightU > 12) errors.push("The maximum height is 12U.");
  if (!(wall >= 0.8 && wall <= 3.2)) errors.push("Wall thickness must be from 0.8 mm to 3.2 mm.");
  if (type === "bin" && !(divX >= 0 && divX <= 4)) errors.push("X dividers must be from 0 to 4.");
  if (type === "bin" && !(divY >= 0 && divY <= 4)) errors.push("Y dividers must be from 0 to 4.");
  const material = DENSITY[input.material] ? input.material : "PLA";
  return {
    ok: errors.length === 0,
    errors,
    value: {
      type,
      gridX,
      gridY,
      heightU: type === "bin" ? heightU : 1,
      wall,
      magnets: Boolean(input.magnets),
      lip: type === "bin" ? Boolean(input.lip) : false,
      label: type === "bin" ? Boolean(input.label) : false,
      divX: type === "bin" ? divX : 0,
      divY: type === "bin" ? divY : 0,
      material,
      infill: 15,
    },
  };
}

class Builder {
  constructor() {
    this.positions = [];
    this.triangles = [];
    this.map = new Map();
  }

  v(x, y, z) {
    const key = `${x.toFixed(5)}:${y.toFixed(5)}:${z.toFixed(5)}`;
    const found = this.map.get(key);
    if (found != null) return found;
    const index = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.map.set(key, index);
    return index;
  }

  tri(a, b, c) {
    if (a === b || b === c || c === a) return;
    this.triangles.push(a, b, c);
  }

  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  mesh() {
    return { positions: this.positions, triangles: this.triangles };
  }
}

function rectRing(b, x0, y0, x1, y1, z) {
  return [b.v(x0, y0, z), b.v(x1, y0, z), b.v(x1, y1, z), b.v(x0, y1, z)];
}

function binPerimeter(gridX, gridY) {
  const width = outerSize(gridX);
  const depth = outerSize(gridY);
  const pts = [];
  const push = (x, y) => {
    const last = pts[pts.length - 1];
    if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
  };
  for (let ix = 0; ix < gridX; ix += 1) {
    push(ix * GRID_PITCH, 0);
    push(ix * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE, 0);
  }
  for (let iy = 0; iy < gridY; iy += 1) {
    push(width, iy * GRID_PITCH);
    push(width, iy * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE);
  }
  for (let ix = gridX - 1; ix >= 0; ix -= 1) {
    push(ix * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE, depth);
    push(ix * GRID_PITCH, depth);
  }
  for (let iy = gridY - 1; iy >= 0; iy -= 1) {
    push(0, iy * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE);
    push(0, iy * GRID_PITCH);
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  return pts;
}

function ringAt(b, pts, z) {
  return pts.map(([x, y]) => b.v(x, y, z));
}

function loftRings(b, lower, upper, outward) {
  for (let i = 0; i < lower.length; i += 1) {
    const j = (i + 1) % lower.length;
    if (outward) b.quad(lower[i], lower[j], upper[j], upper[i]);
    else b.quad(lower[i], upper[i], upper[j], lower[j]);
  }
}

function fillPoly(b, ids, reverse) {
  const ring = reverse ? ids.slice().reverse() : ids;
  for (let i = 1; i < ring.length - 1; i += 1) b.tri(ring[0], ring[i], ring[i + 1]);
}

function signedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const c = points[(i + 1) % points.length];
    area += a.x * c.y - c.x * a.y;
  }
  return area / 2;
}

function pointInTri(p, a, b, c) {
  const s1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const s2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const s3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  const pos = s1 > 1e-8 && s2 > 1e-8 && s3 > 1e-8;
  const neg = s1 < -1e-8 && s2 < -1e-8 && s3 < -1e-8;
  return pos || neg;
}

function earClip(points) {
  const ids = points.map((_, i) => i);
  const tris = [];
  let guard = 0;
  while (ids.length > 3 && guard < 10000) {
    guard += 1;
    let clipped = false;
    for (let i = 0; i < ids.length; i += 1) {
      const i0 = ids[(i + ids.length - 1) % ids.length];
      const i1 = ids[i];
      const i2 = ids[(i + 1) % ids.length];
      const a = points[i0];
      const b = points[i1];
      const c = points[i2];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross <= 1e-10) continue;
      let ear = true;
      for (const id of ids) {
        if (id === i0 || id === i1 || id === i2) continue;
        if (pointInTri(points[id], a, b, c)) {
          ear = false;
          break;
        }
      }
      if (!ear) continue;
      tris.push([i0, i1, i2]);
      ids.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (ids.length === 3) tris.push([ids[0], ids[1], ids[2]]);
  if (ids.length === 4) {
    tris.push([ids[0], ids[1], ids[2]]);
    tris.push([ids[0], ids[2], ids[3]]);
  }
  return tris;
}

function bridgeHoles(outer, holes) {
  let poly = outer.map((p) => ({ ...p }));
  const remaining = holes.map((hole) => hole.map((p) => ({ ...p })));
  remaining.sort((a, b) => Math.max(...b.map((p) => p.x)) - Math.max(...a.map((p) => p.x)));
  for (const hole of remaining) {
    let hi = 0;
    for (let i = 1; i < hole.length; i += 1) if (hole[i].x > hole[hi].x) hi = i;
    const hp = hole[hi];
    let oi = 0;
    let best = Infinity;
    for (let i = 0; i < poly.length; i += 1) {
      const d = (poly[i].x - hp.x) ** 2 + (poly[i].y - hp.y) ** 2;
      if (poly[i].x + 1e-9 >= hp.x && d < best) {
        best = d;
        oi = i;
      }
    }
    const next = [];
    for (let i = 0; i <= oi; i += 1) next.push(poly[i]);
    for (let k = 0; k <= hole.length; k += 1) next.push(hole[(hi + k) % hole.length]);
    next.push(poly[oi]);
    for (let i = oi + 1; i < poly.length; i += 1) next.push(poly[i]);
    poly = next;
  }
  return poly;
}

function addFaceWithHoles(b, outerPts, holes, z, down) {
  const outer = signedArea(outerPts) > 0 ? outerPts : outerPts.slice().reverse();
  const cleaned = holes.map((hole) => (signedArea(hole) < 0 ? hole : hole.slice().reverse()));
  const poly = cleaned.length ? bridgeHoles(outer, cleaned) : outer;
  const compact = [];
  for (const p of poly) {
    const last = compact[compact.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1e-8) compact.push(p);
  }
  if (compact.length > 1 && Math.hypot(compact[0].x - compact[compact.length - 1].x, compact[0].y - compact[compact.length - 1].y) < 1e-8) compact.pop();
  const tris = earClip(compact);
  for (const [i0, i1, i2] of tris) {
    const a = b.v(compact[i0].x, compact[i0].y, z);
    const c = b.v(compact[i1].x, compact[i1].y, z);
    const d = b.v(compact[i2].x, compact[i2].y, z);
    if (down) b.tri(a, d, c);
    else b.tri(a, c, d);
  }
}

function magnetCenters(x0, y0, x1, y1) {
  return [
    [x0 + MAGNET_INSET, y0 + MAGNET_INSET],
    [x1 - MAGNET_INSET, y0 + MAGNET_INSET],
    [x1 - MAGNET_INSET, y1 - MAGNET_INSET],
    [x0 + MAGNET_INSET, y1 - MAGNET_INSET],
  ];
}

function holeRing(cx, cy, z, radius) {
  const pts = [];
  for (let i = 0; i < MAGNET_SIDES; i += 1) {
    const a = (i / MAGNET_SIDES) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius, z });
  }
  return pts;
}

function addMagnetPocket(b, cx, cy, z0, depth) {
  const r = MAGNET_DIAMETER / 2;
  const bottom = holeRing(cx, cy, z0, r);
  const top = holeRing(cx, cy, z0 + depth, r);
  const cap = b.v(cx, cy, z0 + depth);
  for (let i = 0; i < MAGNET_SIDES; i += 1) {
    const j = (i + 1) % MAGNET_SIDES;
    const b0 = b.v(bottom[i].x, bottom[i].y, z0);
    const b1 = b.v(bottom[j].x, bottom[j].y, z0);
    const t0 = b.v(top[i].x, top[i].y, z0 + depth);
    const t1 = b.v(top[j].x, top[j].y, z0 + depth);
    b.quad(b0, t0, t1, b1);
    b.tri(cap, t1, t0);
  }
  return bottom;
}

function footSizeAt(z) {
  const full = GRID_PITCH - GRID_CLEARANCE;
  if (z <= 0) return full - 2 * (FOOT_LOWER + FOOT_UPPER);
  if (z <= FOOT_LOWER) return full - 2 * (FOOT_UPPER + FOOT_LOWER - z);
  if (z <= FOOT_LOWER + FOOT_STRAIGHT) return full - 2 * FOOT_UPPER;
  if (z >= FOOT_HEIGHT) return full;
  return full - 2 * (FOOT_HEIGHT - z);
}

function addFoot(b, ix, iy, magnets) {
  const x0 = ix * GRID_PITCH;
  const y0 = iy * GRID_PITCH;
  const x1 = x0 + GRID_PITCH - GRID_CLEARANCE;
  const y1 = y0 + GRID_PITCH - GRID_CLEARANCE;
  const zs = [0, FOOT_LOWER, FOOT_LOWER + FOOT_STRAIGHT, FOOT_HEIGHT];
  const rings = zs.map((z) => {
    const size = footSizeAt(z);
    const inset = (GRID_PITCH - GRID_CLEARANCE - size) / 2;
    return rectRing(b, x0 + inset, y0 + inset, x1 - inset, y1 - inset, z);
  });
  for (let i = 0; i < rings.length - 1; i += 1) loftRings(b, rings[i], rings[i + 1], true);
  const bottomSize = footSizeAt(0);
  const inset = (GRID_PITCH - GRID_CLEARANCE - bottomSize) / 2;
  const outer = [
    { x: x0 + inset, y: y0 + inset },
    { x: x1 - inset, y: y0 + inset },
    { x: x1 - inset, y: y1 - inset },
    { x: x0 + inset, y: y1 - inset },
  ];
  if (magnets) {
    const holes = magnetCenters(x0, y0, x1, y1).map(([cx, cy]) => addMagnetPocket(b, cx, cy, 0, MAGNET_DEPTH));
    addFaceWithHoles(b, outer, holes, 0, true);
  } else {
    fillPoly(b, rings[0], true);
  }
  return { x0, y0, x1, y1, top: rings[3] };
}

function addGapFloors(b, gridX, gridY) {
  const z = FOOT_HEIGHT;
  for (let ix = 0; ix < gridX - 1; ix += 1) {
    const x0 = ix * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE;
    const x1 = (ix + 1) * GRID_PITCH;
    for (let iy = 0; iy < gridY; iy += 1) {
      const y0 = iy * GRID_PITCH;
      const y1 = y0 + GRID_PITCH - GRID_CLEARANCE;
      const a = b.v(x0, y0, z);
      const c = b.v(x1, y0, z);
      const d = b.v(x1, y1, z);
      const e = b.v(x0, y1, z);
      b.quad(a, e, d, c);
    }
  }
  for (let iy = 0; iy < gridY - 1; iy += 1) {
    const y0 = iy * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE;
    const y1 = (iy + 1) * GRID_PITCH;
    for (let ix = 0; ix < gridX; ix += 1) {
      const x0 = ix * GRID_PITCH;
      const x1 = x0 + GRID_PITCH - GRID_CLEARANCE;
      const a = b.v(x0, y0, z);
      const c = b.v(x1, y0, z);
      const d = b.v(x1, y1, z);
      const e = b.v(x0, y1, z);
      b.quad(a, e, d, c);
    }
  }
  for (let ix = 0; ix < gridX - 1; ix += 1) {
    for (let iy = 0; iy < gridY - 1; iy += 1) {
      const x0 = ix * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE;
      const x1 = (ix + 1) * GRID_PITCH;
      const y0 = iy * GRID_PITCH + GRID_PITCH - GRID_CLEARANCE;
      const y1 = (iy + 1) * GRID_PITCH;
      const a = b.v(x0, y0, z);
      const c = b.v(x1, y0, z);
      const d = b.v(x1, y1, z);
      const e = b.v(x0, y1, z);
      b.quad(a, e, d, c);
    }
  }
}

function cavitySplits(start, end, count, thick) {
  const pockets = count + 1;
  const span = end - start - count * thick;
  const size = span / pockets;
  const ranges = [];
  let cursor = start;
  for (let i = 0; i < pockets; i += 1) {
    ranges.push([cursor, cursor + size]);
    cursor += size + thick;
  }
  return ranges;
}

function addClosedBox(b, x0, y0, z0, x1, y1, z1) {
  const v = [
    b.v(x0, y0, z0), b.v(x1, y0, z0), b.v(x1, y1, z0), b.v(x0, y1, z0),
    b.v(x0, y0, z1), b.v(x1, y0, z1), b.v(x1, y1, z1), b.v(x0, y1, z1),
  ];
  b.quad(v[0], v[3], v[2], v[1]);
  b.quad(v[4], v[5], v[6], v[7]);
  b.quad(v[0], v[1], v[5], v[4]);
  b.quad(v[1], v[2], v[6], v[5]);
  b.quad(v[2], v[3], v[7], v[6]);
  b.quad(v[3], v[0], v[4], v[7]);
}

function addCavity(b, width, depth, wall, floorZ, topZ, divX, divY, label) {
  const floor = rectRing(b, wall, wall, width - wall, depth - wall, floorZ);
  fillPoly(b, floor, false);
  loftRings(b, floor, rectRing(b, wall, wall, width - wall, depth - wall, topZ), false);
  const thick = Math.max(0.8, wall * 0.85);
  const gap = 0.05;
  const innerW = width - 2 * wall;
  const innerD = depth - 2 * wall;
  for (let i = 1; i <= divX; i += 1) {
    const x = wall + (innerW * i) / (divX + 1);
    addClosedBox(b, x - thick / 2, wall + gap, floorZ + gap, x + thick / 2, depth - wall - gap, topZ - 0.6);
  }
  for (let i = 1; i <= divY; i += 1) {
    const y = wall + (innerD * i) / (divY + 1);
    addClosedBox(b, wall + gap, y - thick / 2, floorZ + gap, width - wall - gap, y + thick / 2, topZ - 0.6);
  }
  if (label) {
    const tabW = Math.min(28, innerW * 0.55);
    const x0 = (width - tabW) / 2;
    const x1 = x0 + tabW;
    const y1 = depth - wall - gap;
    const y0 = y1 - 9;
    const z1 = topZ - 5.2;
    const z0 = z1 - 1.4;
    addClosedBox(b, x0, y0 - 1.6, z0 - 1.6, x1, y1, z1);
  }
}

function addTopRim(b, outerTop, innerTop) {
  const outer = outerTop;
  const inner = [
    innerTop[0], innerTop[1], innerTop[2], innerTop[3],
  ];
  const corners = [0];
  let best = 0;
  for (let i = 1; i < outer.length; i += 1) {
    const px = b.positions[outer[i] * 3];
    const py = b.positions[outer[i] * 3 + 1];
    if (px + py < b.positions[outer[best] * 3] + b.positions[outer[best] * 3 + 1]) best = i;
  }
  void corners;
  const start = best;
  const ordered = outer.slice(start).concat(outer.slice(0, start));
  const ox0 = b.positions[inner[0] * 3];
  const oy0 = b.positions[inner[0] * 3 + 1];
  void ox0;
  void oy0;
  b.quad(ordered[0], ordered[Math.floor(ordered.length / 4)] || ordered[1], inner[1], inner[0]);
}

function stitchRim(b, outer, inner4, z) {
  const width = Math.max(...outer.map((id) => b.positions[id * 3]));
  const depth = Math.max(...outer.map((id) => b.positions[id * 3 + 1]));
  const south = outer.filter((id) => Math.abs(b.positions[id * 3 + 1]) < 1e-6).sort((a, c) => b.positions[a * 3] - b.positions[c * 3]);
  const east = outer.filter((id) => Math.abs(b.positions[id * 3] - width) < 1e-6).sort((a, c) => b.positions[a * 3 + 1] - b.positions[c * 3 + 1]);
  const north = outer.filter((id) => Math.abs(b.positions[id * 3 + 1] - depth) < 1e-6).sort((a, c) => b.positions[c * 3] - b.positions[a * 3]);
  const west = outer.filter((id) => Math.abs(b.positions[id * 3]) < 1e-6).sort((a, c) => b.positions[c * 3 + 1] - b.positions[a * 3 + 1]);
  const wall = b.positions[inner4[0] * 3];
  const ix1 = b.positions[inner4[1] * 3];
  const iy1 = b.positions[inner4[2] * 3 + 1];
  const fan = (edge, a, c) => {
    for (let i = 0; i < edge.length - 1; i += 1) b.tri(edge[i], edge[i + 1], a);
    b.tri(edge[edge.length - 1], c, a);
  };
  fan(south, inner4[0], inner4[1]);
  fan(east, inner4[1], inner4[2]);
  fan(north, inner4[2], inner4[3]);
  fan(west, inner4[3], inner4[0]);
  void z;
  void wall;
  void ix1;
  void iy1;
}

function addLip(b, peri, width, depth, wall, bodyH, lip) {
  const topZ = bodyH + (lip ? STACK_LIP : 0);
  const outerBody = ringAt(b, peri, bodyH);
  const outerTop = ringAt(b, peri, topZ);
  if (lip) loftRings(b, outerBody, outerTop, true);
  const innerInset = lip ? Math.max(0.6, wall * 0.45) : 0;
  const innerBody = rectRing(b, wall, wall, width - wall, depth - wall, bodyH);
  const innerTop = rectRing(
    b,
    wall - innerInset,
    wall - innerInset,
    width - wall + innerInset,
    depth - wall + innerInset,
    topZ,
  );
  if (lip) {
    const lipMidZ = bodyH + 1.6;
    const lipMid = rectRing(
      b,
      wall - innerInset,
      wall - innerInset,
      width - wall + innerInset,
      depth - wall + innerInset,
      lipMidZ,
    );
    loftRings(b, innerBody, lipMid, false);
    loftRings(b, lipMid, innerTop, false);
  }
  stitchRim(b, outerTop, innerTop, topZ);
}

function buildBin(p) {
  const b = new Builder();
  const width = outerSize(p.gridX);
  const depth = outerSize(p.gridY);
  const bodyH = p.heightU * HEIGHT_UNIT;
  const floorT = Math.max(1.6, p.wall + 0.2);
  const floorZ = FOOT_HEIGHT + floorT;
  const peri = binPerimeter(p.gridX, p.gridY);
  for (let ix = 0; ix < p.gridX; ix += 1) {
    for (let iy = 0; iy < p.gridY; iy += 1) addFoot(b, ix, iy, p.magnets);
  }
  addGapFloors(b, p.gridX, p.gridY);
  loftRings(b, ringAt(b, peri, FOOT_HEIGHT), ringAt(b, peri, bodyH), true);
  addCavity(b, width, depth, p.wall, floorZ, bodyH, p.divX, p.divY, p.label);
  addLip(b, peri, width, depth, p.wall, bodyH, p.lip);
  return b.mesh();
}

function rectRingSplit(b, x0, y0, x1, y1, z, xs, ys) {
  const pts = [];
  const push = (x, y) => {
    const last = pts[pts.length - 1];
    if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
  };
  for (const x of xs.filter((v) => v >= x0 - 1e-9 && v <= x1 + 1e-9)) push(x, y0);
  for (const y of ys.filter((v) => v > y0 + 1e-9 && v <= y1 + 1e-9)) push(x1, y);
  for (const x of xs.filter((v) => v >= x0 - 1e-9 && v < x1 - 1e-9).reverse()) push(x, y1);
  for (const y of ys.filter((v) => v > y0 + 1e-9 && v < y1 - 1e-9).reverse()) push(x0, y);
  return ringAt(b, pts, z);
}

function squareHole(x0, y0, size) {
  return [
    { x: x0, y: y0 },
    { x: x0 + size, y: y0 },
    { x: x0 + size, y: y0 + size },
    { x: x0, y: y0 + size },
  ];
}

function addOrthoFrame(b, width, depth, holes, z, down, extraX = [], extraY = []) {
  const xs = new Set([0, width, ...extraX]);
  const ys = new Set([0, depth, ...extraY]);
  for (const hole of holes) {
    for (const p of hole) {
      xs.add(p.x);
      ys.add(p.y);
    }
  }
  const xv = [...xs].sort((a, c) => a - c);
  const yv = [...ys].sort((a, c) => a - c);
  const holeEdge = (x0, x1, y0, y1) => holes.some((hole) => {
    const hx0 = Math.min(...hole.map((p) => p.x));
    const hx1 = Math.max(...hole.map((p) => p.x));
    const hy0 = Math.min(...hole.map((p) => p.y));
    const hy1 = Math.max(...hole.map((p) => p.y));
    const onH = (Math.abs(y0 - hy0) < 1e-6 && Math.abs(y1 - hy0) < 1e-6) || (Math.abs(y0 - hy1) < 1e-6 && Math.abs(y1 - hy1) < 1e-6);
    const onV = (Math.abs(x0 - hx0) < 1e-6 && Math.abs(x1 - hx0) < 1e-6) || (Math.abs(x0 - hx1) < 1e-6 && Math.abs(x1 - hx1) < 1e-6);
    return (onH && x0 >= hx0 - 1e-6 && x1 <= hx1 + 1e-6) || (onV && y0 >= hy0 - 1e-6 && y1 <= hy1 + 1e-6);
  });
  const insideHole = (x, y) => holes.some((hole) => {
    const hx0 = Math.min(...hole.map((p) => p.x));
    const hx1 = Math.max(...hole.map((p) => p.x));
    const hy0 = Math.min(...hole.map((p) => p.y));
    const hy1 = Math.max(...hole.map((p) => p.y));
    return x > hx0 + 1e-6 && x < hx1 - 1e-6 && y > hy0 + 1e-6 && y < hy1 - 1e-6;
  });
  for (let i = 0; i < xv.length - 1; i += 1) {
    for (let j = 0; j < yv.length - 1; j += 1) {
      const x0 = xv[i];
      const x1 = xv[i + 1];
      const y0 = yv[j];
      const y1 = yv[j + 1];
      if (insideHole((x0 + x1) / 2, (y0 + y1) / 2)) continue;
      const a = b.v(x0, y0, z);
      const c = b.v(x1, y0, z);
      const d = b.v(x1, y1, z);
      const e = b.v(x0, y1, z);
      if (down) b.quad(a, e, d, c);
      else b.quad(a, c, d, e);
    }
  }
}

function buildBaseplate(p) {
  const b = new Builder();
  const width = p.gridX * GRID_PITCH;
  const depth = p.gridY * GRID_PITCH;
  const height = p.magnets ? BASEPLATE_MAGNET_HEIGHT : BASEPLATE_HEIGHT;
  const faceHole = 38.2;
  const midHole = 36.4;
  const chamfer = 0.9;
  const faceHoles = [];
  const magnetHoles = [];
  const holeBottom = p.magnets ? MAGNET_DEPTH + 0.4 : 0;
  for (let ix = 0; ix < p.gridX; ix += 1) {
    for (let iy = 0; iy < p.gridY; iy += 1) {
      const x0 = ix * GRID_PITCH;
      const y0 = iy * GRID_PITCH;
      const fx0 = x0 + (GRID_PITCH - faceHole) / 2;
      const fy0 = y0 + (GRID_PITCH - faceHole) / 2;
      const mx0 = x0 + (GRID_PITCH - midHole) / 2;
      const my0 = y0 + (GRID_PITCH - midHole) / 2;
      const botFace = rectRing(b, fx0, fy0, fx0 + faceHole, fy0 + faceHole, holeBottom);
      const botMid = rectRing(b, mx0, my0, mx0 + midHole, my0 + midHole, holeBottom + chamfer);
      const topMid = rectRing(b, mx0, my0, mx0 + midHole, my0 + midHole, height - chamfer);
      const topFace = rectRing(b, fx0, fy0, fx0 + faceHole, fy0 + faceHole, height);
      loftRings(b, botFace, botMid, false);
      loftRings(b, botMid, topMid, false);
      loftRings(b, topMid, topFace, false);
      if (p.magnets) fillPoly(b, botFace, true);
      faceHoles.push(squareHole(fx0, fy0, faceHole));
      if (p.magnets) {
        for (const [cx, cy] of magnetCenters(x0, y0, x0 + GRID_PITCH, y0 + GRID_PITCH)) {
          magnetHoles.push(addMagnetPocket(b, cx, cy, 0, MAGNET_DEPTH));
        }
      }
    }
  }
  const xs = [...new Set([
    0, width,
    ...(p.magnets ? Array.from({ length: p.gridX + 1 }, (_, i) => Math.min(width, i * GRID_PITCH)) : []),
    ...faceHoles.flatMap((hole) => hole.map((p) => p.x)),
  ])].sort((a, c) => a - c);
  const ys = [...new Set([
    0, depth,
    ...(p.magnets ? Array.from({ length: p.gridY + 1 }, (_, i) => Math.min(depth, i * GRID_PITCH)) : []),
    ...faceHoles.flatMap((hole) => hole.map((p) => p.y)),
  ])].sort((a, c) => a - c);
  addOrthoFrame(b, width, depth, faceHoles, height, false, p.magnets ? xs : [], p.magnets ? ys : []);
  const deckX = [...new Set([...xs, ...Array.from({ length: p.gridX + 1 }, (_, i) => Math.min(width, i * GRID_PITCH))])].sort((a, c) => a - c);
  const deckY = [...new Set([...ys, ...Array.from({ length: p.gridY + 1 }, (_, i) => Math.min(depth, i * GRID_PITCH))])].sort((a, c) => a - c);
  const peri = [];
  for (const x of xs) peri.push([x, 0]);
  for (const y of ys.slice(1)) peri.push([width, y]);
  for (const x of xs.slice(0, -1).reverse()) peri.push([x, depth]);
  for (const y of ys.slice(1, -1).reverse()) peri.push([0, y]);
  if (p.magnets) {
    const magPeri = [];
    for (const x of deckX) magPeri.push([x, 0]);
    for (const y of deckY.slice(1)) magPeri.push([width, y]);
    for (const x of deckX.slice(0, -1).reverse()) magPeri.push([x, depth]);
    for (const y of deckY.slice(1, -1).reverse()) magPeri.push([0, y]);
    for (let ix = 0; ix < p.gridX; ix += 1) {
      for (let iy = 0; iy < p.gridY; iy += 1) {
        const x0 = ix * GRID_PITCH;
        const y0 = iy * GRID_PITCH;
        const x1 = x0 + GRID_PITCH;
        const y1 = y0 + GRID_PITCH;
        const outer = [];
        const push = (x, y) => {
          const last = outer[outer.length - 1];
          if (!last || last.x !== x || last.y !== y) outer.push({ x, y });
        };
        const south = (y0 === 0 ? xs : [x0, x1]).filter((v) => v >= x0 - 1e-9 && v <= x1 + 1e-9);
        const east = (x1 === width ? ys : [y0, y1]).filter((v) => v >= y0 - 1e-9 && v <= y1 + 1e-9);
        const north = (y1 === depth ? xs : [x0, x1]).filter((v) => v >= x0 - 1e-9 && v <= x1 + 1e-9).slice().reverse();
        const west = (x0 === 0 ? ys : [y0, y1]).filter((v) => v >= y0 - 1e-9 && v <= y1 + 1e-9).slice().reverse();
        for (const x of south) push(x, y0);
        for (const y of east) push(x1, y);
        for (const x of north) push(x, y1);
        for (const y of west) push(x0, y);
        if (outer.length > 1 && outer[0].x === outer[outer.length - 1].x && outer[0].y === outer[outer.length - 1].y) outer.pop();
        const holes = magnetHoles.filter((hole) => {
          const cx = hole.reduce((sum, p) => sum + p.x, 0) / hole.length;
          const cy = hole.reduce((sum, p) => sum + p.y, 0) / hole.length;
          return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
        });
        addFaceWithHoles(b, outer, holes, 0, true);
      }
    }
  } else {
    addOrthoFrame(b, width, depth, faceHoles, 0, true);
  }
  const bottomPeri = p.magnets
    ? (() => {
      const ring = [];
      for (const x of deckX) ring.push([x, 0]);
      for (const y of deckY.slice(1)) ring.push([width, y]);
      for (const x of deckX.slice(0, -1).reverse()) ring.push([x, depth]);
      for (const y of deckY.slice(1, -1).reverse()) ring.push([0, y]);
      return ring;
    })()
    : peri;
  loftRings(b, ringAt(b, peri, 0), ringAt(b, peri, height), true);
  return b.mesh();
}

function flipIfNeeded(mesh) {
  if (meshVolumeMm3(mesh) >= 0) return mesh;
  const triangles = [];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    triangles.push(mesh.triangles[t], mesh.triangles[t + 2], mesh.triangles[t + 1]);
  }
  return { positions: mesh.positions, triangles };
}

export function buildGridfinityMesh(input) {
  const checked = validateGridfinity(input);
  if (!checked.ok) return { ok: false, errors: checked.errors, mesh: null };
  const p = checked.value;
  const raw = p.type === "baseplate" ? buildBaseplate(p) : buildBin(p);
  const welded = flipIfNeeded(weldMesh(raw, 1e-4));
  const width = p.type === "baseplate" ? p.gridX * GRID_PITCH : outerSize(p.gridX);
  const depth = p.type === "baseplate" ? p.gridY * GRID_PITCH : outerSize(p.gridY);
  return { ok: true, errors: [], mesh: welded, params: p, width, depth };
}

export function gridfinityReport(input) {
  const built = buildGridfinityMesh(input);
  if (!built.ok) return built;
  const metrics = meshMetrics(built.mesh);
  const volumeCm3 = metrics.volumeCm3;
  const weightG = estimateWeightG(volumeCm3, built.params.material, 1);
  const height = built.params.type === "bin"
    ? binHeightMm(built.params.heightU, built.params.lip)
    : (built.params.magnets ? BASEPLATE_MAGNET_HEIGHT : BASEPLATE_HEIGHT);
  return {
    ok: true,
    errors: [],
    mesh: built.mesh,
    params: built.params,
    widthMm: built.width,
    depthMm: built.depth,
    heightMm: height,
    volumeCm3,
    weightG,
    signedVolumeMm3: meshVolumeMm3(built.mesh),
    metrics,
  };
}

function xmlEscape(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

export function write3mf(mesh, name = "gridfinity") {
  const verts = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    verts.push(`<vertex x="${mesh.positions[i]}" y="${mesh.positions[i + 1]}" z="${mesh.positions[i + 2]}" />`);
  }
  const tris = [];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    tris.push(`<triangle v1="${mesh.triangles[t]}" v2="${mesh.triangles[t + 1]}" v3="${mesh.triangles[t + 2]}" />`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${xmlEscape(name)}</metadata>
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>
          ${verts.join("\n          ")}
        </vertices>
        <triangles>
          ${tris.join("\n          ")}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1" />
  </build>
</model>
`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;
  return writeZip([
    { name: "[Content_Types].xml", data: types },
    { name: "_rels/.rels", data: rels },
    { name: "3D/3dmodel.model", data: model },
  ]);
}

export function exportGridfinityStl(mesh) {
  return writeBinaryStl(mesh, "Gridfinity 3dprintcosting");
}

export function costQueryFromReport(report, source) {
  const params = new URLSearchParams();
  params.set("volumeCm3", report.volumeCm3.toFixed(2));
  params.set("weightG", report.weightG.toFixed(2));
  params.set("material", report.params.material);
  params.set("source", source);
  return `/?${params.toString()}`;
}
