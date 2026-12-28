/** Lightweight canvas 3D viewer. No external libraries. */

function rotatePoint(x, y, z, yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy - y * sy;
  const y1 = x * sy + y * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = y1 * cp - z * sp;
  const z2 = y1 * sp + z * cp;
  return [x1, y2, z2];
}

/** @param {any} canvas */
export function createViewer(canvas) {
  const ctx = canvas.getContext("2d");
  let mesh = null;
  let yaw = 0.7;
  let pitch = 0.55;
  let zoom = 1;
  let wireframe = false;
  let errorEdges = [];
  let repaired = false;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function project(meshNow) {
    const pos = meshNow.positions;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      minX = Math.min(minX, pos[i]);
      minY = Math.min(minY, pos[i + 1]);
      minZ = Math.min(minZ, pos[i + 2]);
      maxX = Math.max(maxX, pos[i]);
      maxY = Math.max(maxY, pos[i + 1]);
      maxZ = Math.max(maxZ, pos[i + 2]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
    const rect = canvas.getBoundingClientRect();
    const scale = (Math.min(rect.width, rect.height) * 0.72 * zoom) / span;
    const pts = [];
    for (let i = 0; i < pos.length; i += 3) {
      const [x, y, z] = rotatePoint(pos[i] - cx, pos[i + 1] - cy, pos[i + 2] - cz, yaw, pitch);
      pts.push([rect.width / 2 + x * scale, rect.height / 2 - z * scale, y]);
    }
    return pts;
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, rect.width, rect.height);
    if (!mesh || !mesh.triangles.length) {
      ctx.fillStyle = "#5e584e";
      ctx.font = "16px system-ui, sans-serif";
      ctx.fillText("Preview appears here", 16, 28);
      return;
    }
    const pts = project(mesh);
    const faces = [];
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const a = pts[mesh.triangles[t]];
      const b = pts[mesh.triangles[t + 1]];
      const c = pts[mesh.triangles[t + 2]];
      faces.push({ a, b, c, z: (a[2] + b[2] + c[2]) / 3 });
    }
    faces.sort((l, r) => l.z - r.z);
    for (const face of faces) {
      ctx.beginPath();
      ctx.moveTo(face.a[0], face.a[1]);
      ctx.lineTo(face.b[0], face.b[1]);
      ctx.lineTo(face.c[0], face.c[1]);
      ctx.closePath();
      if (!wireframe) {
        ctx.fillStyle = repaired ? "#b7d8c8" : "#d7ebe7";
        ctx.fill();
      }
      ctx.strokeStyle = "#0d5c56";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (errorEdges.length) {
      ctx.strokeStyle = repaired ? "#15803d" : "#dc2626";
      ctx.lineWidth = 2.5;
      for (const [u, v] of errorEdges) {
        const a = pts[u];
        const b = pts[v];
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
  }

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    yaw += (event.clientX - lastX) * 0.01;
    pitch += (event.clientY - lastY) * 0.01;
    pitch = Math.max(-1.2, Math.min(1.2, pitch));
    lastX = event.clientX;
    lastY = event.clientY;
    draw();
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
  });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoom *= event.deltaY > 0 ? 0.92 : 1.08;
    zoom = Math.max(0.4, Math.min(3, zoom));
    draw();
  }, { passive: false });

  window.addEventListener("resize", resize);
  resize();

  return {
    setMesh(next, options = {}) {
      mesh = next;
      errorEdges = options.errorEdges || [];
      repaired = Boolean(options.repaired);
      draw();
    },
    setWireframe(on) {
      wireframe = Boolean(on);
      draw();
    },
    resize,
  };
}

export function downloadBytes(filename, bytes, type) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
