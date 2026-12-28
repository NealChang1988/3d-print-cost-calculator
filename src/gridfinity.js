/** Gridfinity bin and baseplate meshes. Units are millimeters. */

import {
  DENSITY,
  addQuad,
  addTriangle,
  addVertex,
  emptyMesh,
  estimateWeightG,
  meshMetrics,
  weldMesh,
  writeBinaryStl,
} from "./mesh.js";
import { writeZip } from "./zip.js";

export const GRID_PITCH = 42;
export const GRID_CLEARANCE = 0.5;
export const HEIGHT_UNIT = 7;
export const STACK_LIP = 4.4;
export const MAGNET_DIAMETER = 6;
export const MAGNET_DEPTH = 2;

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

function clampInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n);
}

export function validateGridfinity(input) {
  const errors = [];
  const type = input.type === "baseplate" ? "baseplate" : "bin";
  const gridX = clampInt(input.gridX);
  const gridY = clampInt(input.gridY);
  const heightU = clampInt(input.heightU);
  const wall = Number(input.wall);
  const divX = clampInt(input.divX ?? 0);
  const divY = clampInt(input.divY ?? 0);
  if (!(gridX >= 1 && gridX <= 8)) errors.push("Grid X must be from 1 to 8.");
  if (!(gridY >= 1 && gridY <= 8)) errors.push("Grid Y must be from 1 to 8.");
  if (gridX > 8 || gridY > 8) errors.push("The maximum grid is 8×8.");
  if (type === "bin" && !(heightU >= 1 && heightU <= 12)) errors.push("Height must be from 1U to 12U.");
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

function addBox(mesh, x0, y0, z0, x1, y1, z1) {
  const v = [
    addVertex(mesh, x0, y0, z0),
    addVertex(mesh, x1, y0, z0),
    addVertex(mesh, x1, y1, z0),
    addVertex(mesh, x0, y1, z0),
    addVertex(mesh, x0, y0, z1),
    addVertex(mesh, x1, y0, z1),
    addVertex(mesh, x1, y1, z1),
    addVertex(mesh, x0, y1, z1),
  ];
  addQuad(mesh, v[0], v[3], v[2], v[1]);
  addQuad(mesh, v[4], v[5], v[6], v[7]);
  addQuad(mesh, v[0], v[1], v[5], v[4]);
  addQuad(mesh, v[1], v[2], v[6], v[5]);
  addQuad(mesh, v[2], v[3], v[7], v[6]);
  addQuad(mesh, v[3], v[0], v[4], v[7]);
}

function ring(mesh, x0, y0, x1, y1, z) {
  return [
    addVertex(mesh, x0, y0, z),
    addVertex(mesh, x1, y0, z),
    addVertex(mesh, x1, y1, z),
    addVertex(mesh, x0, y1, z),
  ];
}

function addHollowBin(mesh, width, depth, bodyH, lipH, wall, floorT, label) {
  const totalH = bodyH + lipH;
  const ix0 = wall;
  const iy0 = wall;
  const ix1 = width - wall;
  const iy1 = depth - wall;
  const tab = label ? 10 : 0;
  const tabW = Math.min(18, width * 0.35);
  const tabX0 = (width - tabW) / 2;
  const tabX1 = tabX0 + tabW;

  const ob = ring(mesh, 0, 0, width, depth, 0);
  const ot = ring(mesh, 0, 0, width, depth, totalH);
  const ib = ring(mesh, ix0, iy0, ix1, iy1, floorT);
  const it = ring(mesh, ix0, iy0, ix1, iy1, totalH);

  addQuad(mesh, ob[0], ob[3], ob[2], ob[1]);
  addQuad(mesh, ob[0], ob[1], ot[1], ot[0]);
  addQuad(mesh, ob[1], ob[2], ot[2], ot[1]);
  addQuad(mesh, ob[2], ob[3], ot[3], ot[2]);
  addQuad(mesh, ob[3], ob[0], ot[0], ot[3]);

  addQuad(mesh, ib[0], ib[1], ib[2], ib[3]);
  addQuad(mesh, ib[0], it[0], it[1], ib[1]);
  addQuad(mesh, ib[1], it[1], it[2], ib[2]);
  addQuad(mesh, ib[2], it[2], it[3], ib[3]);
  addQuad(mesh, ib[3], it[3], it[0], ib[0]);

  addQuad(mesh, ot[0], ot[1], it[1], it[0]);
  addQuad(mesh, ot[1], ot[2], it[2], it[1]);
  addQuad(mesh, ot[2], ot[3], it[3], it[2]);
  addQuad(mesh, ot[3], ot[0], it[0], it[3]);

  if (tab) {
    addBox(mesh, tabX0, -tab, totalH - 1.2, tabX1, 0.2, totalH);
  }
}

function addMagnetHoles(mesh, gridX, gridY, width, depth, floorT) {
  if (floorT <= MAGNET_DEPTH + 0.4) return;
  const r = MAGNET_DIAMETER / 2;
  const sides = 12;
  for (let ix = 0; ix < gridX; ix += 1) {
    for (let iy = 0; iy < gridY; iy += 1) {
      const cx = GRID_CLEARANCE / 2 + ix * GRID_PITCH + GRID_PITCH / 2 - GRID_CLEARANCE / 2;
      const cy = GRID_CLEARANCE / 2 + iy * GRID_PITCH + GRID_PITCH / 2 - GRID_CLEARANCE / 2;
      const x = Math.min(width - r - 1, Math.max(r + 1, cx));
      const y = Math.min(depth - r - 1, Math.max(r + 1, cy));
      const bottom = [];
      const top = [];
      for (let s = 0; s < sides; s += 1) {
        const a = (s / sides) * Math.PI * 2;
        bottom.push(addVertex(mesh, x + Math.cos(a) * r, y + Math.sin(a) * r, 0));
        top.push(addVertex(mesh, x + Math.cos(a) * r, y + Math.sin(a) * r, MAGNET_DEPTH));
      }
      const cap = addVertex(mesh, x, y, MAGNET_DEPTH);
      for (let s = 0; s < sides; s += 1) {
        const n = (s + 1) % sides;
        addQuad(mesh, bottom[s], bottom[n], top[n], top[s]);
        addTriangle(mesh, cap, top[n], top[s]);
      }
    }
  }
}

function addDividers(mesh, width, depth, floorT, totalH, wall, divX, divY) {
  const innerW = width - 2 * wall;
  const innerD = depth - 2 * wall;
  const thick = Math.max(0.8, wall * 0.8);
  const z1 = Math.max(floorT + 1, totalH - 0.6);
  for (let i = 1; i <= divX; i += 1) {
    const x = wall + (innerW * i) / (divX + 1);
    addBox(mesh, x - thick / 2, wall, floorT, x + thick / 2, depth - wall, z1);
  }
  for (let i = 1; i <= divY; i += 1) {
    const y = wall + (innerD * i) / (divY + 1);
    addBox(mesh, wall, y - thick / 2, floorT, width - wall, y + thick / 2, z1);
  }
}

function addBaseplate(mesh, width, depth, magnets) {
  const h = 5;
  addBox(mesh, 0, 0, 0, width, depth, h);
  if (magnets) addMagnetHoles(mesh, Math.round((width + GRID_CLEARANCE) / GRID_PITCH), Math.round((depth + GRID_CLEARANCE) / GRID_PITCH), width, depth, h);
}

export function buildGridfinityMesh(input) {
  const checked = validateGridfinity(input);
  if (!checked.ok) return { ok: false, errors: checked.errors, mesh: null };
  const p = checked.value;
  const width = outerSize(p.gridX);
  const depth = outerSize(p.gridY);
  const mesh = emptyMesh();
  if (p.type === "baseplate") {
    addBaseplate(mesh, width, depth, p.magnets);
  } else {
    const bodyH = p.heightU * HEIGHT_UNIT;
    const lipH = p.lip ? STACK_LIP : 0;
    const floorT = Math.max(2.0, p.wall);
    addHollowBin(mesh, width, depth, bodyH, lipH, p.wall, floorT, p.label);
    addDividers(mesh, width, depth, floorT, bodyH + lipH, p.wall, p.divX, p.divY);
    if (p.magnets) addMagnetHoles(mesh, p.gridX, p.gridY, width, depth, floorT);
  }
  const welded = weldMesh(mesh, 1e-4);
  return { ok: true, errors: [], mesh: welded, params: p, width, depth };
}

export function gridfinityReport(input) {
  const built = buildGridfinityMesh(input);
  if (!built.ok) return built;
  const metrics = meshMetrics(built.mesh);
  const volumeCm3 = metrics.volumeCm3;
  const weightG = estimateWeightG(volumeCm3, built.params.material, 1);
  const height = built.params.type === "bin" ? binHeightMm(built.params.heightU, built.params.lip) : 5;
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
