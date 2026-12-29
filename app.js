/**
 * Minimal 3D-rotatable ASCII red roses on pure black background.
 * Three clearly separated, cupped Fibonacci roses with high-contrast swirling petal rims,
 * green sepals, slender crossing stems, tiny thorns, and crisp pointed leaves.
 */

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = 2.399963229728653;
const RAMP = ' .:-=+*#%@';

// Material kinds
const KIND_EMPTY = 0;
const KIND_PETAL = 1;
const KIND_RIM = 2;
const KIND_LEAF = 3;
const KIND_STEM = 4;
const KIND_THORN = 5;

// Vibrant, rich velvet-red rose tones clearly readable on pure #000000 black
const PETAL_COLORS = [
  '#630514',
  '#8f081d',
  '#bd0d28',
  '#e01433',
  '#f72546',
  '#ff4260',
];
const RIM_COLORS = [
  '#d6112f',
  '#f52445',
  '#ff526d',
];
const STEM_COLORS = [
  '#1a4f28',
  '#26733b',
  '#3a9952',
  '#5bc273',
];
const LEAF_COLORS = [
  '#174724',
  '#246c37',
  '#35914d',
  '#4db566',
  '#76d48a',
];
const THORN_COLORS = [
  '#801d2b',
  '#c43348',
];

// Three well-separated, symmetrically balanced red roses with clear black space between blooms
const ROSES = [
  { x: 0.0, y: 0.56, z: 0.16, tx: 0.62, tz: 0.0, yaw: 0.4, scale: 0.96, bloom: 0.80, petals: 19 },
  { x: -0.98, y: 0.14, z: -0.02, tx: 0.56, tz: 0.36, yaw: 1.7, scale: 0.84, bloom: 0.76, petals: 18 },
  { x: 0.98, y: 0.12, z: -0.02, tx: 0.58, tz: -0.36, yaw: 3.0, scale: 0.84, bloom: 0.76, petals: 18 },
];

const PETAL_SEEDS = Array.from({ length: 24 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898 + 1.2) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 3.4) * 43758.5453;
  return {
    phase: (s1 - Math.floor(s1)) * TAU,
    size: 0.95 + (s2 - Math.floor(s2)) * 0.10,
  };
});

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = Math.min(2, window.devicePixelRatio || 1);
let fontPx = 11.5;
let cellW = 6.9;
let cellH = 13.0;
let charAspect = 1.88;
let cols = 120;
let rows = 56;

let zBuf = new Float32Array(cols * rows);
let lumBuf = new Float32Array(cols * rows);
let kindBuf = new Uint8Array(cols * rows);

// Camera starts straight-on and symmetrical so all 3 red rose cups & leaves greet the viewer
let rotX = 0.16;
let rotY = 0.0;
let targetRotX = 0.16;
let targetRotY = 0.0;
let velRotX = 0;
let velRotY = 0;
let zoom = 1.0;
let targetZoom = 1.0;
let activePointers = new Map();
let lastPinchDist = 0;
let isDragging = false;
let time = 0;
let lastTs = 0;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = Math.max(320, window.innerWidth);
  viewH = Math.max(320, window.innerHeight);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  fontPx = viewW < 520 ? 8.2 : viewW < 900 ? 9.8 : 11.4;
  ctx.font = `600 ${fontPx}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  cellW = Math.max(4.2, ctx.measureText('M').width);
  cellH = fontPx * 1.14;
  charAspect = cellH / cellW;

  cols = Math.max(48, Math.floor(viewW / cellW));
  rows = Math.max(30, Math.floor(viewH / cellH));

  const len = cols * rows;
  if (zBuf.length !== len) {
    zBuf = new Float32Array(len);
    lumBuf = new Float32Array(len);
    kindBuf = new Uint8Array(len);
  }
}

function plot(col, row, z, lum, kind) {
  if (col < 0 || col >= cols || row < 0 || row >= rows) return;
  const idx = row * cols + col;
  if (z >= zBuf[idx]) {
    zBuf[idx] = z;
    lumBuf[idx] = clamp01(lum);
    kindBuf[idx] = kind;
  }
}

function makeCamera() {
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const minSpan = Math.min(cols / charAspect, rows);
  const scale = minSpan * 0.245 * zoom;
  const fov = 5.6;
  const centerCol = cols * 0.5;
  const centerRow = rows * (viewW < 520 ? 0.45 : 0.44);
  const panY = 0.26;

  return {
    project(x, y, z) {
      const ty = y + panY;
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;
      const y2 = ty * cosX - z1 * sinX;
      const z2 = ty * sinX + z1 * cosX;
      const persp = fov / (fov - z2 * 0.44);
      return {
        sx: centerCol + x1 * scale * persp * charAspect,
        sy: centerRow - y2 * scale * persp,
        cz: z2,
      };
    },
    rotNormal(nx, ny, nz) {
      const x1 = nx * cosY + nz * sinY;
      const z1 = -nx * sinY + nz * cosY;
      const y2 = ny * cosX - z1 * sinX;
      const z2 = ny * sinX + z1 * cosX;
      return { nx: x1, ny: y2, nz: z2 };
    },
  };
}

function shade(nx, ny, nz, ao, rimBoost, isPetal) {
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (len < 1e-6) return 0.5;
  nx /= len; ny /= len; nz /= len;
  if (nz < 0) {
    nx = -nx; ny = -ny; nz = -nz;
  }
  const ndl = nx * 0.42 + ny * 0.62 + nz * 0.66;
  const diff = clamp01((ndl + 0.18) / 1.18);
  const rim = Math.pow(1 - Math.abs(nz), 2.2) * (isPetal ? 0.22 : 0.14);
  return clamp01((0.06 + diff * 0.78 + rim + rimBoost) * ao);
}

function makeTransform(origin, tiltX, tiltZ, yawY, s) {
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
  const cy = Math.cos(yawY), sy = Math.sin(yawY);

  return {
    pt(x, y, z) {
      const X = x * s, Y = y * s, Z = z * s;
      const x1 = X * cy + Z * sy;
      const z1 = -X * sy + Z * cy;
      const y2 = Y * cx - z1 * sx;
      const z2 = Y * sx + z1 * cx;
      const x3 = x1 * cz - y2 * sz;
      const y3 = x1 * sz + y2 * cz;
      return { x: x3 + origin.x, y: y3 + origin.y, z: z2 + origin.z };
    },
    dir(nx, ny, nz) {
      const x1 = nx * cy + nz * sy;
      const z1 = -nx * sy + nz * cy;
      const y2 = ny * cx - z1 * sx;
      const z2 = ny * sx + z1 * cx;
      const x3 = x1 * cz - y2 * sz;
      const y3 = x1 * sz + y2 * cz;
      return { x: x3, y: y3, z: z2 };
    },
  };
}

/**
 * Render one upright sculpted goblet rose head with crisp visible spiral petal rims.
 * Every outer petal cups upward (NEVER drooping like an umbrella!) and flares only at the very lip.
 */
function renderRoseHead(cam, xform, spec, sway) {
  const petalCount = spec.petals;
  const B = spec.bloom;

  // Rounded green calyx cup directly under the red rose petals
  for (let i = 0; i <= 7; i++) {
    const v = i / 7;
    const r = mix(0.042, 0.17, Math.sin(v * Math.PI * 0.60));
    const y = mix(-0.18, 0.04, v);
    for (let j = 0; j < 14; j++) {
      const a = (j / 14) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wp = xform.pt(ca * r, y, sa * r);
      const wn = xform.dir(ca, 0.18 - v * 0.35, sa);
      const cn = cam.rotNormal(wn.x, wn.y, wn.z);
      const pr = cam.project(wp.x, wp.y, wp.z);
      plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, shade(cn.nx, cn.ny, cn.nz, 0.72 + v * 0.25, 0.04, false), KIND_LEAF);
    }
  }

  // 5 crisp pointed green sepals flaring neatly around the calyx base
  for (let s = 0; s < 5; s++) {
    const theta = (s / 5) * TAU + 0.25;
    const ct = Math.cos(theta), st = Math.sin(theta);
    for (let iv = 0; iv <= 9; iv++) {
      const v = iv / 9;
      const halfW = 0.075 * (1 - v * 0.88) * Math.sin(v * Math.PI * 0.92 + 0.12);
      const sr = 0.11 + v * 0.38;
      const sy = -0.02 + v * 0.08 - v * v * 0.22;
      for (let iu = -2; iu <= 2; iu++) {
        const wOff = (iu / 2) * halfW;
        const wp = xform.pt(ct * sr - st * wOff, sy, st * sr + ct * wOff);
        const wn = xform.dir(ct * 0.4, 0.7, st * 0.4);
        const cn = cam.rotNormal(wn.x, wn.y, wn.z);
        const pr = cam.project(wp.x, wp.y, wp.z);
        plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, shade(cn.nx, cn.ny, cn.nz, 0.85, 0.08, false), KIND_LEAF);
      }
    }
  }

  // Cupped Fibonacci spiral rose petals
  for (let i = 0; i < petalCount; i++) {
    const t = i / (petalCount - 1); // 0 = tight center swirl, 1 = outer guard petals
    const seed = PETAL_SEEDS[i % PETAL_SEEDS.length];
    const theta = i * GOLDEN_ANGLE + sway * 0.05;
    const ct = Math.cos(theta), st = Math.sin(theta);

    // Compact classic rose proportions so each of the 3 roses stays completely distinct
    const pLen = mix(0.28, 0.56, Math.pow(t, 0.76)) * seed.size;
    const pWid = mix(0.15, 0.35, Math.pow(t, 0.80)) * seed.size;
    const baseR = 0.02 + 0.16 * Math.pow(t, 1.32);
    const baseY = mix(0.14, -0.02, Math.pow(t, 0.85));

    // Goblet tilt angles: inner heart vertical (0.12 rad), outer petals gracefully cupped UP (max ~1.05 rad!)
    const tiltBase = mix(0.12, mix(0.62, 0.96, B), Math.pow(t, 0.88));
    // Gentle outward roll strictly along the upper 30% of each petal lip!
    const reflexAmt = mix(0.14, 0.38 * B, Math.pow(t, 0.72));
    // Strong transverse cupping wraps petals seamlessly around the rose bud center
    const cupFactor = mix(0.46, 0.62, 1 - t * 0.3);

    const nv = Math.round(mix(12, 18, t));
    const nu = Math.round(mix(10, 16, t));

    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      // Classic rounded teardrop petal width silhouette
      const wEnv = Math.pow(Math.sin(Math.pow(v, 0.56) * Math.PI * 0.98), 0.70);

      // Gentle upward goblet arc + subtle outward rolled tip at very edge
      const lipStart = Math.max(0, (v - 0.66) / 0.34);
      const lipCurl = reflexAmt * lipStart * lipStart;
      // Negative curve near mid-belly creates the lush rounded rose bowl silhouette
      const phi = tiltBase - 0.24 * Math.sin(v * Math.PI) + lipCurl;

      const radial = baseR + Math.sin(phi) * v * pLen;
      const height = baseY + Math.cos(phi) * v * pLen;

      // Tangent V for crisp shading normal
      const dPhiDv = -0.24 * Math.PI * Math.cos(v * Math.PI) + (lipStart > 0 ? (reflexAmt * 2 * lipStart) / 0.34 : 0);
      const drDv = pLen * (Math.sin(phi) + v * Math.cos(phi) * dPhiDv);
      const dhDv = pLen * (Math.cos(phi) - v * Math.sin(phi) * dPhiDv);

      for (let iu = -nu; iu <= nu; iu++) {
        const u = iu / nu;
        const absU = Math.abs(u);

        // Wrap petal transversely around the cylinder of the rose bud
        const wrapAngle = u * cupFactor * wEnv * 1.65;
        const cWrap = Math.cos(wrapAngle);
        const sWrap = Math.sin(wrapAngle);

        // Subtle outward flare at upper corners creating delicate rose point
        const point = v > 0.78 ? 0.025 * (1 - absU * absU) * ((v - 0.78) / 0.22) : 0;
        const cornerFlare = absU * absU * lipStart * lipStart * 0.045;
        const rLoc = radial + cornerFlare;

        // Cylindrical wrap around center keeps every petal neatly nested inside the rose spiral
        const lat = sWrap * (rLoc * 0.55 + pWid * 0.62);
        const rad = rLoc - (1 - cWrap) * pWid * 0.42;

        const lx = ct * rad - st * lat;
        const lz = st * rad + ct * lat;
        const ly = height + point;

        // Simple crisp surface normal pointing radially outward + gently upward along cup
        const wnx = ct * Math.cos(phi - 0.45) * cWrap - st * sWrap * 0.65;
        const wnz = st * Math.cos(phi - 0.45) * cWrap + ct * sWrap * 0.65;
        const wny = Math.sin(phi - 0.35) + (dhDv > 0 ? 0.25 : 0.05) + 0.12 * (1 - drDv);

        const wp = xform.pt(lx, ly, lz);
        const wn = xform.dir(wnx, wny, wnz);
        const cn = cam.rotNormal(wn.x, wn.y, wn.z);
        const pr = cam.project(wp.x, wp.y, wp.z);

        // Lush velvet gradient with crisp red edges (no hollow holes inside petals!)
        const isTopRim = v > 0.935;
        const isSideRim = absU > 0.94 && v > 0.36;
        const isRim = isTopRim || isSideRim;

        const pocketDepth = Math.pow(v, 0.72);
        const ringDepth = mix(0.42, 1.04, Math.pow(t, 0.55));
        const ao = ringDepth * (0.44 + 0.62 * pocketDepth);

        if (isRim) {
          const rimLum = clamp01(0.76 + (isTopRim ? 0.18 : 0.06) + cn.nz * 0.08);
          plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, rimLum, KIND_RIM);
        } else {
          const lum = clamp01(0.24 + shade(cn.nx, cn.ny, cn.nz, ao, 0, true) * 0.74);
          plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, lum, KIND_PETAL);
        }
      }
    }
  }
}

function renderLeaflet(cam, origin, dirVec, length, width, arch) {
  let fx = dirVec.x, fy = dirVec.y, fz = dirVec.z;
  const fLen = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
  fx /= fLen; fy /= fLen; fz /= fLen;

  let sx = -fz, sy = 0, sz = fx;
  const sLen = Math.sqrt(sx * sx + sz * sz) || 1;
  sx /= sLen; sz /= sLen;

  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;

  for (let iv = 0; iv <= 18; iv++) {
    const v = iv / 18;
    const halfW = width * Math.pow(Math.sin(Math.pow(v, 0.72) * Math.PI), 0.85);
    const drop = -arch * v * v * length;
    const fwd = v * length;
    for (let iu = -9; iu <= 9; iu++) {
      const u = iu / 9;
      const lat = u * halfW;
      const fold = Math.abs(u) * 0.12 * width;
      const wx = origin.x + fx * fwd + sx * lat + ux * (drop + fold);
      const wy = origin.y + fy * fwd + sy * lat + uy * (drop + fold);
      const wz = origin.z + fz * fwd + sz * lat + uz * (drop + fold);

      const side = u >= 0 ? -0.35 : 0.35;
      const cn = cam.rotNormal(ux + sx * side, uy + sy * side, uz + sz * side);
      const pr = cam.project(wx, wy, wz);
      const isEdge = Math.abs(u) > 0.84;
      const vein = Math.abs(u) < 0.16 ? 0.16 : isEdge ? 0.12 : 0;
      plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, shade(cn.nx, cn.ny, cn.nz, 0.74 + v * 0.26, vein, false), KIND_LEAF);
    }
  }
}

function renderStem(cam, pts, withLeaves, sideDir) {
  const segs = pts.length - 1;
  const sample = (t) => {
    const f = clamp01(t) * segs;
    const i0 = Math.min(segs - 1, Math.floor(f));
    const u = f - i0;
    return {
      x: mix(pts[i0].x, pts[i0 + 1].x, u),
      y: mix(pts[i0].y, pts[i0 + 1].y, u),
      z: mix(pts[i0].z, pts[i0 + 1].z, u),
    };
  };

  // Slender delicate green stems (not bulky trunks)
  for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    const s = sample(t);
    const r = mix(0.036, 0.030, t);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const cn = cam.rotNormal(ca, 0.08, sa);
      const pr = cam.project(s.x + ca * r, s.y, s.z + sa * r);
      plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, shade(cn.nx, cn.ny, cn.nz, 0.86, 0.06, false), KIND_STEM);
    }
  }

  // Two delicate curved thorns per outer stem
  if (withLeaves) {
    for (const [tt, angOff] of [[0.30, 0.2], [0.66, Math.PI - 0.1]]) {
      const b = sample(tt);
      const a = sideDir < 0 ? Math.PI + angOff : angOff;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k <= 4; k++) {
        const v = k / 4;
        const pr = cam.project(b.x + ca * (0.03 + v * 0.09), b.y - v * v * 0.04, b.z + sa * (0.03 + v * 0.09));
        plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, 0.72 - v * 0.15, KIND_THORN);
      }
    }

    // Crisp outward compound rose leaves
    const base = sample(0.46);
    const ang = sideDir < 0 ? Math.PI - 0.16 : 0.16;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const petioleLen = 0.26;
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      const pr = cam.project(base.x + ca * v * petioleLen, base.y + v * 0.07, base.z + sa * v * petioleLen);
      plot(Math.round(pr.sx), Math.round(pr.sy), pr.cz, 0.75, KIND_STEM);
    }
    const tip = { x: base.x + ca * petioleLen, y: base.y + 0.07, z: base.z + sa * petioleLen };
    renderLeaflet(cam, tip, { x: ca, y: 0.10, z: sa }, 0.56, 0.23, 0.30);
    renderLeaflet(cam, { x: base.x + ca * 0.15, y: base.y + 0.04, z: base.z + sa * 0.15 }, { x: Math.cos(ang - 0.95), y: 0.16, z: Math.sin(ang - 0.95) }, 0.36, 0.15, 0.24);
    renderLeaflet(cam, { x: base.x + ca * 0.15, y: base.y + 0.04, z: base.z + sa * 0.15 }, { x: Math.cos(ang + 0.95), y: 0.16, z: Math.sin(ang + 0.95) }, 0.36, 0.15, 0.24);
  }
}

function renderScene() {
  zBuf.fill(-1e9);
  lumBuf.fill(0);
  kindBuf.fill(KIND_EMPTY);

  const cam = makeCamera();
  const sway = Math.sin(time * 0.85) * 0.035;
  const tie = { x: 0, y: -0.92, z: 0 };

  ROSES.forEach((spec, idx) => {
    const ox = spec.x + sway * (idx === 0 ? 1.0 : 0.7);
    const origin = { x: ox, y: spec.y, z: spec.z };
    const xform = makeTransform(origin, spec.tx, spec.tz - sway * 0.35, spec.yaw, spec.scale);

    const stemPts = [
      { x: ox, y: spec.y - 0.10 * spec.scale, z: spec.z },
      { x: ox * 0.52, y: mix(spec.y, tie.y, 0.55), z: spec.z * 0.5 },
      { x: tie.x + spec.x * 0.04, y: tie.y, z: tie.z + spec.z * 0.04 },
      { x: -spec.x * 0.24, y: -1.46, z: -spec.z * 0.2 },
    ];
    renderStem(cam, stemPts, idx === 1 || idx === 2, spec.x < 0 ? -1 : 1);
    renderRoseHead(cam, xform, spec, sway);
  });

  // Paint pure black + crisp classic ASCII characters
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.font = `600 ${fontPx}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const offsetX = (viewW - cols * cellW) * 0.5;
  const offsetY = (viewH - rows * cellH) * 0.5;
  let lastColor = '';

  for (let r = 0; r < rows; r++) {
    const y = offsetY + r * cellH;
    const base = r * cols;
    for (let c = 0; c < cols; c++) {
      const idx = base + c;
      const kind = kindBuf[idx];
      if (kind === KIND_EMPTY) continue;
      const lum = lumBuf[idx];
      const charIdx = Math.min(RAMP.length - 1, Math.max(1, Math.floor(lum * (RAMP.length - 1))));
      const ch = RAMP[charIdx];

      let colHex;
      if (kind === KIND_PETAL) {
        colHex = PETAL_COLORS[Math.min(PETAL_COLORS.length - 1, Math.floor(lum * PETAL_COLORS.length))];
      } else if (kind === KIND_RIM) {
        colHex = RIM_COLORS[Math.min(RIM_COLORS.length - 1, Math.floor(clamp01(0.25 + lum * 0.75) * RIM_COLORS.length))];
      } else if (kind === KIND_LEAF) {
        colHex = LEAF_COLORS[Math.min(LEAF_COLORS.length - 1, Math.floor(clamp01(0.18 + lum * 0.82) * LEAF_COLORS.length))];
      } else if (kind === KIND_THORN) {
        colHex = THORN_COLORS[lum > 0.55 ? 1 : 0];
      } else {
        colHex = STEM_COLORS[Math.min(STEM_COLORS.length - 1, Math.floor(clamp01(0.2 + lum * 0.8) * STEM_COLORS.length))];
      }

      if (colHex !== lastColor) {
        ctx.fillStyle = colHex;
        lastColor = colHex;
      }
      ctx.fillText(ch, offsetX + c * cellW, y);
    }
  }
}

// Direct 3D drag/touch rotation & pinch/scroll zoom (zero visible controls)
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    isDragging = true;
    canvas.classList.add('is-dragging');
  } else if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  const prev = activePointers.get(e.pointerId);
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1 && isDragging) {
    targetRotY += dx * 0.0085;
    targetRotX = Math.max(-0.42, Math.min(1.18, targetRotX + dy * 0.0075));
    velRotY = dx * 0.005;
    velRotX = dy * 0.0038;
  } else if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (lastPinchDist > 0) {
      targetZoom = Math.max(0.65, Math.min(1.75, targetZoom * (dist / lastPinchDist)));
    }
    lastPinchDist = dist;
  }
});

const releasePointer = (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) lastPinchDist = 0;
  if (activePointers.size === 0) {
    isDragging = false;
    canvas.classList.remove('is-dragging');
  }
};
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  targetZoom = Math.max(0.65, Math.min(1.75, targetZoom - e.deltaY * 0.0009));
}, { passive: false });

window.addEventListener('resize', resize);

function frame(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  time += dt;

  if (!isDragging) {
    targetRotY += velRotY + dt * 0.22;
    targetRotX = Math.max(-0.42, Math.min(1.18, targetRotX + velRotX));
    velRotX *= 0.92;
    velRotY *= 0.92;
  }

  const damp = Math.min(1, dt * 10);
  rotX += (targetRotX - rotX) * damp;
  rotY += (targetRotY - rotY) * damp;
  zoom += (targetZoom - zoom) * damp;

  renderScene();
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
