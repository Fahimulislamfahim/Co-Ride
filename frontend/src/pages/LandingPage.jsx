import { useState, useEffect, useRef, useCallback } from 'react';
import {
  MapPin,
  KeyRound,
  ArrowRight,
  CheckCircle2,
  Menu,
  X,
  RotateCcw,
  ShieldCheck,
  Navigation,
  Sparkles,
} from 'lucide-react';
import './LandingPage.css';

// -----------------------------------------------------------------------------
// 1. ROUTE & CORRIDOR DEFINITIONS (DIU Ashulia -> Dhaka Corridors)
// -----------------------------------------------------------------------------
const CAMPUS_ROUTES = [
  {
    id: 'uttara',
    pillLabel: 'DIU → Uttara',
    fareTag: '৳45',
    origin: 'DIU Campus (AB4)',
    destination: 'Uttara House Building',
    corridorTag: 'Ashulia Hwy • Airport Rd • MRT-6',
    etaMinutes: 28,
    distanceKm: '14.2 km',
    fare: '৳45',
    seats: '1 seat left',
    driver: 'Fahimul Islam',
    dept: 'SWE • Batch 42',
    vehicle: 'Yamaha FZ-S V3',
    otp: '4829',
    waypoints: [
      { x: -10.2, y: 1.5 },
      { x: -5.4, y: 1.5 },
      { x: -5.4, y: -2.0 },
      { x: 4.8, y: -2.0 },
      { x: 4.8, y: 0.6 },
      { x: 10.6, y: 0.6 },
    ],
    destLabelPos: { x: 10.6, y: 0.6, z: 0.2 },
  },
  {
    id: 'mirpur',
    pillLabel: 'DIU → Mirpur 10',
    fareTag: '৳50',
    origin: 'DIU Campus (AB4)',
    destination: 'Mirpur 10 Golchattar',
    corridorTag: 'Birulia • Beribadh • Rokeya Sarani',
    etaMinutes: 35,
    distanceKm: '17.8 km',
    fare: '৳50',
    seats: '2 seats left',
    driver: 'Mahinur Naser',
    dept: 'SWE • Batch 42',
    vehicle: 'Honda Hornet 2.0',
    otp: '7391',
    waypoints: [
      { x: -10.2, y: 1.5 },
      { x: -5.4, y: 1.5 },
      { x: -5.4, y: 0.0 },
      { x: 6.4, y: 0.0 },
      { x: 7.4, y: 1.2 },
      { x: 9.0, y: 1.9 },
      { x: 10.7, y: 1.1 },
      { x: 11.0, y: -0.2 },
    ],
    destLabelPos: { x: 9.0, y: 0.0, z: 1.4 },
  },
  {
    id: 'dhanmondi',
    pillLabel: 'DIU → Dhanmondi 27',
    fareTag: '৳60',
    origin: 'DIU Campus (AB4)',
    destination: 'Dhanmondi 27 (Lake Rd)',
    corridorTag: 'Gabtoli • Asad Gate • Satmasjid Rd',
    etaMinutes: 42,
    distanceKm: '21.4 km',
    fare: '৳60',
    seats: '1 seat left',
    driver: 'Anika Bela',
    dept: 'SWE • Batch 42',
    vehicle: 'Suzuki Gixxer SF',
    otp: '6154',
    waypoints: [
      { x: -10.2, y: 1.5 },
      { x: -5.4, y: 1.5 },
      { x: 2.2, y: 1.5 },
      { x: 2.2, y: -1.4 },
      { x: 10.5, y: -1.4 },
    ],
    destLabelPos: { x: 10.5, y: -1.4, z: 0.2 },
  },
];

// -----------------------------------------------------------------------------
// 2. GEOMETRY & SMOOTH FILLETED PATH UTILITIES
// -----------------------------------------------------------------------------
function buildSmoothRoadPath(waypoints, cornerRadius = 1.15, samplesPerCurve = 14) {
  if (!waypoints || waypoints.length < 2) return [];
  const pts = [waypoints[0]];

  for (let i = 1; i < waypoints.length - 1; i++) {
    const prev = waypoints[i - 1];
    const curr = waypoints[i];
    const next = waypoints[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 0.01 || len2 < 0.01) {
      pts.push(curr);
      continue;
    }

    const r = Math.min(cornerRadius, len1 * 0.42, len2 * 0.42);
    const startX = curr.x + (v1x / len1) * r;
    const startY = curr.y + (v1y / len1) * r;
    const endX = curr.x + (v2x / len2) * r;
    const endY = curr.y + (v2y / len2) * r;

    for (let s = 0; s <= samplesPerCurve; s++) {
      const t = s / samplesPerCurve;
      const omt = 1 - t;
      const qx = omt * omt * startX + 2 * omt * t * curr.x + t * t * endX;
      const qy = omt * omt * startY + 2 * omt * t * curr.y + t * t * endY;
      pts.push({ x: qx, y: qy });
    }
  }

  pts.push(waypoints[waypoints.length - 1]);

  const result = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    result.push({ x: pts[i].x, y: pts[i].y, dist: total });
  }
  return result;
}

function samplePathAtDistance(pathPts, targetDist) {
  if (!pathPts.length) return { x: 0, y: 0, yaw: 0, curvature: 0 };
  const totalLen = pathPts[pathPts.length - 1].dist;
  const d = Math.max(0, Math.min(totalLen, targetDist));

  let lo = 0;
  let hi = pathPts.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (pathPts[mid].dist <= d) lo = mid;
    else hi = mid;
  }

  const p0 = pathPts[lo];
  const p1 = pathPts[hi];
  const segLen = Math.max(0.0001, p1.dist - p0.dist);
  const frac = (d - p0.dist) / segLen;
  const x = p0.x + (p1.x - p0.x) * frac;
  const y = p0.y + (p1.y - p0.y) * frac;

  const step = 0.45;
  const getPt = (distVal) => {
    const clamped = Math.max(0, Math.min(totalLen, distVal));
    let a = 0;
    let b = pathPts.length - 1;
    while (a < b - 1) {
      const m = (a + b) >> 1;
      if (pathPts[m].dist <= clamped) a = m;
      else b = m;
    }
    const q0 = pathPts[a];
    const q1 = pathPts[b];
    const f = (clamped - q0.dist) / Math.max(0.0001, q1.dist - q0.dist);
    return { x: q0.x + (q1.x - q0.x) * f, y: q0.y + (q1.y - q0.y) * f };
  };

  const pBack = getPt(d - step);
  const pAhead = getPt(d + step);
  const yaw = Math.atan2(pAhead.y - pBack.y, pAhead.x - pBack.x);

  const yaw1 = Math.atan2(y - pBack.y, x - pBack.x);
  const yaw2 = Math.atan2(pAhead.y - y, pAhead.x - x);
  let dYaw = yaw2 - yaw1;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;

  return { x, y, yaw, curvature: dYaw };
}

// -----------------------------------------------------------------------------
// 3. 3D ISOMETRIC / ELEVATED AERIAL RENDERER
// -----------------------------------------------------------------------------
function createProjector(width, height, camYaw, camPitch, zoom) {
  const cosY = Math.cos(camYaw);
  const sinY = Math.sin(camYaw);
  const cosP = Math.cos(camPitch);
  const sinP = Math.sin(camPitch);
  const cx = width * 0.5;
  const cy = height * 0.54;
  const scale = Math.min(width / 27.5, height / 13.8) * zoom;

  const project = (wx, wy, wz = 0) => {
    const rx = wx * cosY - wy * sinY;
    const ry = wx * sinY + wy * cosY;
    const sx = cx + rx * scale;
    const sy = cy + ry * sinP * scale - wz * cosP * scale;
    return { sx, sy, depth: ry, scale };
  };

  return { project, scale, cosY, sinY, cosP, sinP };
}

function drawPoly3D(ctx, proj, pts3D, fillStyle, strokeStyle = null, lineWidth = 1) {
  if (!pts3D.length) return;
  ctx.beginPath();
  for (let i = 0; i < pts3D.length; i++) {
    const p = proj.project(pts3D[i][0], pts3D[i][1], pts3D[i][2]);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawBox3D(ctx, proj, cfg) {
  const {
    x,
    y,
    z = 0,
    w,
    d,
    h,
    topColor = '#ffffff',
    southColor = '#e2e8f0',
    eastColor = '#cbd5e1',
    westColor = '#f1f5f9',
    northColor = '#cbd5e1',
    strokeColor = 'rgba(15, 23, 42, 0.08)',
    shadow = true,
    windows = null,
  } = cfg;

  const x0 = x - w / 2;
  const x1 = x + w / 2;
  const y0 = y - d / 2;
  const y1 = y + d / 2;
  const z0 = z;
  const z1 = z + h;

  if (shadow && z0 < 0.15) {
    const shDx = h * 0.48;
    const shDy = h * 0.34;
    drawPoly3D(
      ctx,
      proj,
      [
        [x0, y1, 0.01],
        [x1, y1, 0.01],
        [x1 + shDx, y1 + shDy, 0.01],
        [x1 + shDx, y0 + shDy, 0.01],
        [x1, y0, 0.01],
        [x0 + shDx, y1 + shDy, 0.01],
      ],
      'rgba(15, 23, 42, 0.09)'
    );
  }

  const faces = [
    {
      normal: [0, 1],
      color: southColor,
      pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
      uStart: [x0, y1],
      uEnd: [x1, y1],
    },
    {
      normal: [0, -1],
      color: northColor,
      pts: [[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]],
      uStart: [x1, y0],
      uEnd: [x0, y0],
    },
    {
      normal: [1, 0],
      color: eastColor,
      pts: [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]],
      uStart: [x1, y1],
      uEnd: [x1, y0],
    },
    {
      normal: [-1, 0],
      color: westColor,
      pts: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]],
      uStart: [x0, y0],
      uEnd: [x0, y1],
    },
  ];

  const viewX = -proj.sinY;
  const viewY = proj.cosY;

  for (const face of faces) {
    const dot = face.normal[0] * viewX + face.normal[1] * viewY;
    if (dot > -0.02) {
      drawPoly3D(ctx, proj, face.pts, face.color, strokeColor, 0.75);

      if (windows && windows.floors > 0) {
        const { floors, color, bandHeight = 0.52, padding = 0.08 } = windows;
        for (let f = 0; f < floors; f++) {
          const fz0 = z0 + ((f + 0.22) / floors) * h;
          const fz1 = z0 + ((f + 0.22 + bandHeight) / floors) * h;
          if (fz1 > z1 - 0.06) continue;
          const ux0 = face.uStart[0] + (face.uEnd[0] - face.uStart[0]) * padding;
          const uy0 = face.uStart[1] + (face.uEnd[1] - face.uStart[1]) * padding;
          const ux1 = face.uStart[0] + (face.uEnd[0] - face.uStart[0]) * (1 - padding);
          const uy1 = face.uStart[1] + (face.uEnd[1] - face.uStart[1]) * (1 - padding);
          drawPoly3D(
            ctx,
            proj,
            [[ux0, uy0, fz0], [ux1, uy1, fz0], [ux1, uy1, fz1], [ux0, uy0, fz1]],
            color
          );
        }
      }
    }
  }

  drawPoly3D(
    ctx,
    proj,
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    topColor,
    strokeColor,
    0.8
  );
}

function drawTree3D(ctx, proj, x, y, scale = 1) {
  const base = proj.project(x, y, 0);
  const top = proj.project(x, y, 0.95 * scale);
  const s = proj.scale * scale;

  ctx.beginPath();
  ctx.ellipse(base.sx + s * 0.14, base.sy + s * 0.08, s * 0.3, s * 0.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(base.sx, base.sy);
  ctx.lineTo(base.sx, base.sy - s * 0.34);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = Math.max(1.8, s * 0.1);
  ctx.lineCap = 'round';
  ctx.stroke();

  const r1 = s * 0.34;
  const cy1 = base.sy - s * 0.48;
  ctx.beginPath();
  ctx.arc(base.sx, cy1, r1, 0, Math.PI * 2);
  ctx.fillStyle = '#15803d';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(base.sx - r1 * 0.22, cy1 - r1 * 0.22, r1 * 0.78, 0, Math.PI * 2);
  ctx.fillStyle = '#22c55e';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(top.sx - r1 * 0.12, top.sy + r1 * 0.18, r1 * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = '#4ade80';
  ctx.fill();
}

function drawMotorcycle3D(ctx, proj, x, y, yaw, bankAngle, speedNorm) {
  const cosH = Math.cos(yaw);
  const sinH = Math.sin(yaw);
  const cosB = Math.cos(bankAngle);
  const sinB = Math.sin(bankAngle);

  const toWorld = (lx, ly, lz) => {
    const by = ly * cosB - lz * sinB;
    const bz = ly * sinB + lz * cosB;
    const wx = x + lx * cosH - by * sinH;
    const wy = y + lx * sinH + by * cosH;
    return [wx, wy, Math.max(0.02, bz)];
  };

  const beamPts = [
    toWorld(0.45, -0.06, 0.04),
    toWorld(0.45, 0.06, 0.04),
    toWorld(1.95, 0.48, 0.03),
    toWorld(1.95, -0.48, 0.03),
  ];
  const pHead = proj.project(...toWorld(0.45, 0, 0.04));
  const pTip = proj.project(...toWorld(1.95, 0, 0.03));
  const beamGrad = ctx.createLinearGradient(pHead.sx, pHead.sy, pTip.sx, pTip.sy);
  beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.65)');
  beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  drawPoly3D(ctx, proj, beamPts, beamGrad);

  const shadowPts = [
    [x + 0.56 * cosH - 0.22 * sinH, y + 0.56 * sinH + 0.22 * cosH, 0.02],
    [x + 0.56 * cosH + 0.22 * sinH, y + 0.56 * sinH - 0.22 * cosH, 0.02],
    [x - 0.56 * cosH + 0.22 * sinH, y - 0.56 * sinH - 0.22 * cosH, 0.02],
    [x - 0.56 * cosH - 0.22 * sinH, y - 0.56 * sinH + 0.22 * cosH, 0.02],
  ];
  drawPoly3D(ctx, proj, shadowPts, 'rgba(15, 23, 42, 0.42)');

  if (speedNorm > 0.08) {
    const pTail = proj.project(...toWorld(-0.52, 0, 0.28));
    ctx.beginPath();
    ctx.arc(pTail.sx, pTail.sy, proj.scale * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.fill();
  }

  const drawSeg = (a, b, color, widthScale) => {
    const pa = proj.project(...toWorld(...a));
    const pb = proj.project(...toWorld(...b));
    ctx.beginPath();
    ctx.moveTo(pa.sx, pa.sy);
    ctx.lineTo(pb.sx, pb.sy);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, proj.scale * widthScale);
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  drawSeg([-0.46, 0, 0.16], [-0.22, 0, 0.16], '#090d16', 0.22);
  drawSeg([0.24, 0, 0.16], [0.48, 0, 0.16], '#090d16', 0.22);
  drawSeg([-0.38, 0, 0.16], [-0.30, 0, 0.16], '#94a3b8', 0.09);
  drawSeg([0.32, 0, 0.16], [0.40, 0, 0.16], '#94a3b8', 0.09);

  drawSeg([-0.32, 0.08, 0.19], [0.18, 0.06, 0.20], '#64748b', 0.08);
  drawSeg([-0.26, 0, 0.24], [0.24, 0, 0.28], '#1e293b', 0.18);

  const tankTop = [
    toWorld(-0.08, -0.11, 0.44),
    toWorld(0.28, -0.09, 0.46),
    toWorld(0.28, 0.09, 0.46),
    toWorld(-0.08, 0.11, 0.44),
  ];
  const tankSideR = [
    toWorld(-0.08, 0.11, 0.28),
    toWorld(0.32, 0.09, 0.30),
    toWorld(0.28, 0.09, 0.46),
    toWorld(-0.08, 0.11, 0.44),
  ];
  const tankSideL = [
    toWorld(-0.08, -0.11, 0.28),
    toWorld(0.32, -0.09, 0.30),
    toWorld(0.28, -0.09, 0.46),
    toWorld(-0.08, -0.11, 0.44),
  ];
  drawPoly3D(ctx, proj, tankSideL, '#047857');
  drawPoly3D(ctx, proj, tankSideR, '#059669');
  drawPoly3D(ctx, proj, tankTop, '#10b981', '#34d399', 0.6);

  drawPoly3D(
    ctx,
    proj,
    [
      toWorld(-0.44, -0.09, 0.36),
      toWorld(-0.08, -0.10, 0.38),
      toWorld(-0.08, 0.10, 0.38),
      toWorld(-0.44, 0.09, 0.36),
    ],
    '#0f172a'
  );

  drawSeg([0.24, -0.22, 0.48], [0.24, 0.22, 0.48], '#cbd5e1', 0.055);
  const pLight = proj.project(...toWorld(0.38, 0, 0.38));
  ctx.beginPath();
  ctx.arc(pLight.sx, pLight.sy, Math.max(1.8, proj.scale * 0.065), 0, Math.PI * 2);
  ctx.fillStyle = '#fef9c3';
  ctx.fill();

  drawSeg([-0.14, 0, 0.44], [0.06, 0, 0.68], '#0f172a', 0.22);
  drawSeg([-0.06, -0.09, 0.56], [0.08, 0.09, 0.66], '#10b981', 0.055);
  drawSeg([0.04, -0.11, 0.62], [0.23, -0.19, 0.49], '#1e293b', 0.075);
  drawSeg([0.04, 0.11, 0.62], [0.23, 0.19, 0.49], '#1e293b', 0.075);

  const pHelm = proj.project(...toWorld(0.09, 0, 0.80));
  const hr = Math.max(3.6, proj.scale * 0.135);
  ctx.beginPath();
  ctx.arc(pHelm.sx, pHelm.sy, hr, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const pVisor = proj.project(...toWorld(0.18, 0, 0.79));
  ctx.beginPath();
  ctx.arc(pVisor.sx, pVisor.sy, hr * 0.54, 0, Math.PI * 2);
  ctx.fillStyle = '#0284c7';
  ctx.fill();
}

function drawLabel3D(ctx, proj, wx, wy, wz, text, style = 'dark') {
  const p = proj.project(wx, wy, wz);
  ctx.save();
  ctx.font = '700 10.5px Inter, system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 10;
  const w = metrics.width + padX * 2;
  const h = 22;
  const rx = p.sx - w / 2;
  const ry = p.sy - h - 8;

  ctx.beginPath();
  ctx.moveTo(p.sx, p.sy);
  ctx.lineTo(p.sx, ry + h);
  ctx.strokeStyle = style === 'emerald' ? 'rgba(5, 150, 105, 0.55)' : 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 11);
  if (style === 'dark') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
  } else if (style === 'emerald') {
    ctx.fillStyle = 'rgba(5, 150, 105, 0.94)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, p.sx, ry + h / 2 + 0.5);
  ctx.restore();
}

const CardBikeBadge = () => (
  <svg viewBox="0 0 64 40" className="lp_bike_svg">
    <ellipse cx="32" cy="36" rx="22" ry="3" fill="rgba(15,23,42,0.16)" />
    <circle cx="15" cy="28" r="7.5" fill="#0f172a" />
    <circle cx="15" cy="28" r="3.8" fill="#cbd5e1" />
    <circle cx="49" cy="28" r="7.5" fill="#0f172a" />
    <circle cx="49" cy="28" r="3.8" fill="#cbd5e1" />
    <path d="M 15 28 L 30 24 L 41 16 L 49 28" stroke="#475569" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M 12 18 L 28 18 L 36 13 L 45 16 L 42 22 L 24 22 Z" fill="#10b981" />
    <path d="M 22 17 L 30 10 L 38 14" stroke="#0f172a" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="34" cy="8" r="4.2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.2" />
    <path d="M 35 6.5 L 38.5 7.2 L 38 9.2 L 34.8 8.8 Z" fill="#0284c7" />
  </svg>
);

// -----------------------------------------------------------------------------
// 4. MAIN LANDING PAGE COMPONENT
// -----------------------------------------------------------------------------
const LandingPage = ({ onNavigateLogin, onNavigateRegister }) => {
  const [selectedRouteId, setSelectedRouteId] = useState('uttara');
  const [progress, setProgress] = useState(0.28);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const lastTimeRef = useRef(null);
  const cycleClockRef = useRef(2.8);
  const metroClockRef = useRef(0);

  const camTargetRef = useRef({ yaw: -0.34, pitch: 0.62, zoom: 1.04 });
  const camCurrentRef = useRef({ yaw: -0.34, pitch: 0.62, zoom: 1.04 });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });

  const activeRoute =
    CAMPUS_ROUTES.find((r) => r.id === selectedRouteId) || CAMPUS_ROUTES[0];

  const resetCamera = useCallback(() => {
    camTargetRef.current = { yaw: -0.34, pitch: 0.62, zoom: 1.04 };
  }, []);

  const handleRouteSelect = (routeId) => {
    setSelectedRouteId(routeId);
    cycleClockRef.current = 0.5;
    setProgress(0.04);
  };

  const onPointerDown = (e) => {
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };
  const onPointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    camTargetRef.current.yaw = Math.max(
      -0.68,
      Math.min(-0.08, camTargetRef.current.yaw - dx * 0.0032)
    );
    camTargetRef.current.pitch = Math.max(
      0.46,
      Math.min(0.84, camTargetRef.current.pitch + dy * 0.0026)
    );
  };
  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const smoothPath = buildSmoothRoadPath(activeRoute.waypoints, 1.15, 14);
    const totalLen = smoothPath.length ? smoothPath[smoothPath.length - 1].dist : 1;

    const travelSec = 11.0;
    const dwellSec = 1.8;
    const totalCycleSec = travelSec + dwellSec;

    let uiSyncCounter = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const renderFrame = (now) => {
      const dt =
        lastTimeRef.current != null
          ? Math.min((now - lastTimeRef.current) / 1000, 0.05)
          : 0.016;
      lastTimeRef.current = now;

      cycleClockRef.current = (cycleClockRef.current + dt) % totalCycleSec;
      metroClockRef.current += dt;

      const cam = camCurrentRef.current;
      const tgt = camTargetRef.current;
      cam.yaw += (tgt.yaw - cam.yaw) * 0.1;
      cam.pitch += (tgt.pitch - cam.pitch) * 0.1;
      cam.zoom += (tgt.zoom - cam.zoom) * 0.1;

      const t = cycleClockRef.current;
      let u = 1;
      let speedNorm = 0;
      if (t < travelSec) {
        const s = t / travelSec;
        u = 3 * s * s - 2 * s * s * s;
        speedNorm = Math.max(0, 4 * s * (1 - s));
      }

      uiSyncCounter++;
      if (uiSyncCounter % 4 === 0) {
        setProgress(u);
      }

      const bikeSample = samplePathAtDistance(smoothPath, u * totalLen);
      const bankAngle = Math.max(
        -0.36,
        Math.min(0.36, bikeSample.curvature * 1.9 * (0.3 + speedNorm))
      );

      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      ctx.clearRect(0, 0, width, height);

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        40,
        width * 0.5,
        height * 0.5,
        width * 0.72
      );
      bgGrad.addColorStop(0, '#f8fafc');
      bgGrad.addColorStop(1, '#eef2f6');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const proj = createProjector(width, height, cam.yaw, cam.pitch, cam.zoom);

      drawPoly3D(
        ctx,
        proj,
        [[-14.2, -6.4, -0.02], [14.2, -6.4, -0.02], [14.2, 6.4, -0.02], [-14.2, 6.4, -0.02]],
        '#e8edf3',
        '#dce3ec',
        1
      );

      const landBlocks = [
        { x0: -13.4, y0: -5.8, x1: -6.4, y1: 0.45, color: '#dcfce7', border: '#bbf7d0' },
        { x0: -13.4, y0: 2.55, x1: -6.4, y1: 5.8, color: '#ffffff', border: '#e2e8f0' },
        { x0: -4.2, y0: -5.8, x1: 4.0, y1: -3.05, color: '#ffffff', border: '#e2e8f0' },
        {
          x0: -4.2,
          y0: selectedRouteId === 'dhanmondi' ? -0.35 : -0.95,
          x1: selectedRouteId === 'dhanmondi' ? 1.15 : 3.7,
          y1: selectedRouteId === 'mirpur' ? -0.95 : 0.45,
          color: '#ecfdf5',
          border: '#d1fae5',
        },
        { x0: -4.2, y0: 2.55, x1: 4.2, y1: 5.8, color: '#ffffff', border: '#e2e8f0' },
        { x0: 5.8, y0: -5.8, x1: 13.4, y1: -2.45, color: '#ffffff', border: '#e2e8f0' },
        { x0: 5.8, y0: 2.55, x1: 13.4, y1: 5.8, color: '#ffffff', border: '#e2e8f0' },
      ];

      for (const b of landBlocks) {
        if (b.y1 <= b.y0 + 0.1 || b.x1 <= b.x0 + 0.1) continue;
        drawPoly3D(
          ctx,
          proj,
          [[b.x0, b.y0, 0], [b.x1, b.y0, 0], [b.x1, b.y1, 0], [b.x0, b.y1, 0]],
          b.color,
          b.border,
          1.2
        );
      }

      drawPoly3D(
        ctx,
        proj,
        [[-12.2, -1.6, 0.01], [-7.2, -1.6, 0.01], [-7.2, 0.25, 0.01], [-12.2, 0.25, 0.01]],
        '#f8fafc',
        '#e2e8f0',
        1
      );

      drawPoly3D(
        ctx,
        proj,
        [[-12.5, 3.1, 0.01], [-7.4, 3.1, 0.01], [-7.8, 5.2, 0.01], [-12.2, 5.2, 0.01]],
        '#bae6fd',
        '#7dd3fc',
        1.2
      );

      if (selectedRouteId === 'uttara') {
        drawPoly3D(
          ctx,
          proj,
          [[6.4, 3.0, 0.01], [12.6, 3.0, 0.01], [12.6, 5.2, 0.01], [6.4, 5.2, 0.01]],
          '#dcfce7',
          '#bbf7d0',
          1
        );
      } else if (selectedRouteId === 'dhanmondi') {
        drawPoly3D(
          ctx,
          proj,
          [[6.0, 1.0, 0.01], [12.8, 1.0, 0.01], [12.4, 4.9, 0.01], [6.6, 4.7, 0.01]],
          '#7dd3fc',
          '#38bdf8',
          1.4
        );
        drawPoly3D(
          ctx,
          proj,
          [[7.0, 1.8, 0.02], [11.6, 1.8, 0.02], [11.2, 3.8, 0.02], [7.4, 3.6, 0.02]],
          '#bae6fd'
        );
      }

      const strokeWorldPolyline = (pts, widthWorld, color, dash = null) => {
        if (pts.length < 2) return;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = proj.project(pts[i].x, pts[i].y, 0.02);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.5, proj.scale * widthWorld);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (dash) ctx.setLineDash(dash);
        ctx.stroke();
        ctx.restore();
      };

      const bgRoads = [
        [{ x: -5.4, y: -5.6 }, { x: -5.4, y: 5.6 }],
        [{ x: 4.8, y: -5.6 }, { x: 4.8, y: 5.6 }],
        [{ x: -13.2, y: 1.5 }, { x: 13.2, y: 1.5 }],
        [{ x: -5.4, y: -2.0 }, { x: 13.2, y: -2.0 }],
      ];

      for (const road of bgRoads) {
        strokeWorldPolyline(road, 0.92, '#d5dde7');
        strokeWorldPolyline(road, 0.72, '#cbd5e1');
      }

      if (selectedRouteId === 'mirpur') {
        const ringCenter = { x: 9.0, y: 0.0 };
        strokeWorldPolyline([{ x: 9.0, y: -5.6 }, { x: 9.0, y: 5.6 }], 1.05, '#1e293b');
        strokeWorldPolyline([{ x: 5.0, y: 0.0 }, { x: 13.4, y: 0.0 }], 1.05, '#1e293b');

        const drawCircle3D = (cx, cy, r, z, fill, stroke, lw = 1, dash = null) => {
          ctx.save();
          ctx.beginPath();
          const steps = 40;
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            const p = proj.project(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, z);
            if (i === 0) ctx.moveTo(p.sx, p.sy);
            else ctx.lineTo(p.sx, p.sy);
          }
          ctx.closePath();
          if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
          }
          if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lw;
            if (dash) ctx.setLineDash(dash);
            ctx.stroke();
          }
          ctx.restore();
        };

        drawCircle3D(ringCenter.x, ringCenter.y, 2.52, 0.02, '#cbd5e1', null);
        drawCircle3D(ringCenter.x, ringCenter.y, 2.38, 0.025, '#0f172a', null);
        drawCircle3D(ringCenter.x, ringCenter.y, 1.92, 0.03, null, 'rgba(255,255,255,0.65)', 1.5, [6, 6]);
        drawCircle3D(ringCenter.x, ringCenter.y, 1.38, 0.04, '#e2e8f0', '#ffffff', 1.5);
        drawCircle3D(ringCenter.x, ringCenter.y, 1.24, 0.05, '#10b981', '#ecfdf5', 1.2);
      }

      strokeWorldPolyline(smoothPath, 1.18, '#ffffff');
      strokeWorldPolyline(smoothPath, 0.96, '#0f172a');

      const traveledPts = [];
      const targetDist = u * totalLen;
      for (let i = 0; i < smoothPath.length; i++) {
        if (smoothPath[i].dist <= targetDist) {
          traveledPts.push(smoothPath[i]);
        } else {
          traveledPts.push({ x: bikeSample.x, y: bikeSample.y });
          break;
        }
      }
      if (traveledPts.length > 1) {
        strokeWorldPolyline(traveledPts, 0.24, 'rgba(16, 185, 129, 0.65)');
      }

      strokeWorldPolyline(smoothPath, 0.075, 'rgba(255, 255, 255, 0.85)', [7, 8]);

      const drawBeacon = (wx, wy, primaryColor, ringColor) => {
        const p = proj.project(wx, wy, 0.04);
        const pulse = 1 + Math.sin(metroClockRef.current * 4) * 0.22;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, proj.scale * 0.55 * pulse, proj.scale * 0.3 * pulse, 0, 0, Math.PI * 2);
        ctx.fillStyle = ringColor;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, proj.scale * 0.26, proj.scale * 0.14, 0, 0, Math.PI * 2);
        ctx.fillStyle = primaryColor;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      };

      const startPt = activeRoute.waypoints[0];
      const endPt = activeRoute.waypoints[activeRoute.waypoints.length - 1];
      drawBeacon(startPt.x, startPt.y, '#10b981', 'rgba(16, 185, 129, 0.28)');
      drawBeacon(endPt.x, endPt.y, '#0f172a', 'rgba(15, 23, 42, 0.2)');

      const renderQueue = [];
      const addItem = (wx, wy, wz, drawFn, depthBias = 0) => {
        const d = proj.project(wx, wy, wz).depth + depthBias;
        renderQueue.push({ depth: d, draw: drawFn });
      };

      addItem(-11.4, -3.4, 0, () => {
        drawBox3D(ctx, proj, {
          x: -11.4,
          y: -3.4,
          w: 2.1,
          d: 2.1,
          h: 2.4,
          topColor: '#fff7ed',
          southColor: '#ea580c',
          westColor: '#fb923c',
          eastColor: '#c2410c',
          northColor: '#9a3412',
          windows: { floors: 5, color: 'rgba(15, 23, 42, 0.42)', bandHeight: 0.48 },
        });
      });

      addItem(-9.4, -3.5, 0, () => {
        drawBox3D(ctx, proj, {
          x: -9.4,
          y: -3.5,
          w: 2.4,
          d: 2.5,
          h: 3.9,
          topColor: '#f8fafc',
          southColor: '#38bdf8',
          westColor: '#7dd3fc',
          eastColor: '#0284c7',
          northColor: '#0369a1',
          windows: { floors: 7, color: 'rgba(255, 255, 255, 0.34)', bandHeight: 0.32 },
        });
        drawBox3D(ctx, proj, {
          x: -9.4,
          y: -3.5,
          z: 3.9,
          w: 1.5,
          d: 1.5,
          h: 0.55,
          topColor: '#0f172a',
          southColor: '#1e293b',
          westColor: '#334155',
          eastColor: '#0f172a',
          shadow: false,
        });
        const spireBase = proj.project(-9.4, -3.5, 4.45);
        const spireTip = proj.project(-9.4, -3.5, 5.2);
        ctx.beginPath();
        ctx.moveTo(spireBase.sx, spireBase.sy);
        ctx.lineTo(spireTip.sx, spireTip.sy);
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(spireTip.sx, spireTip.sy, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
      });

      addItem(-7.5, -3.4, 0, () => {
        drawBox3D(ctx, proj, {
          x: -7.5,
          y: -3.4,
          w: 2.0,
          d: 2.1,
          h: 2.7,
          topColor: '#fff7ed',
          southColor: '#ea580c',
          westColor: '#fb923c',
          eastColor: '#c2410c',
          northColor: '#9a3412',
          windows: { floors: 5, color: 'rgba(15, 23, 42, 0.42)', bandHeight: 0.48 },
        });
      });

      addItem(-6.2, 0.75, 0, () => {
        drawBox3D(ctx, proj, {
          x: -6.2,
          y: 0.75,
          w: 0.35,
          d: 0.35,
          h: 1.65,
          topColor: '#0f172a',
          southColor: '#1e293b',
          eastColor: '#0f172a',
          westColor: '#334155',
        });
      });
      addItem(-6.2, 2.25, 0, () => {
        drawBox3D(ctx, proj, {
          x: -6.2,
          y: 2.25,
          w: 0.35,
          d: 0.35,
          h: 1.65,
          topColor: '#0f172a',
          southColor: '#1e293b',
          eastColor: '#0f172a',
          westColor: '#334155',
        });
      });
      addItem(-6.2, 1.5, 1.65, () => {
        drawBox3D(ctx, proj, {
          x: -6.2,
          y: 1.5,
          z: 1.55,
          w: 0.48,
          d: 2.15,
          h: 0.36,
          topColor: '#10b981',
          southColor: '#059669',
          eastColor: '#047857',
          westColor: '#34d399',
          shadow: false,
        });
      }, 0.9);

      const midBuildings = [
        { x: -2.4, y: -4.2, w: 1.8, d: 1.5, h: 1.8, floors: 4 },
        { x: 0.4, y: -4.4, w: 2.0, d: 1.6, h: 2.5, floors: 5 },
        { x: 2.8, y: -4.1, w: 1.5, d: 1.4, h: 1.5, floors: 3 },
        { x: -2.2, y: 4.1, w: 1.9, d: 1.6, h: 1.6, floors: 3 },
        { x: 0.8, y: 4.3, w: 2.2, d: 1.5, h: 2.1, floors: 4 },
      ];
      for (const b of midBuildings) {
        addItem(b.x, b.y, 0, () => {
          drawBox3D(ctx, proj, {
            x: b.x,
            y: b.y,
            w: b.w,
            d: b.d,
            h: b.h,
            topColor: '#ffffff',
            southColor: '#e2e8f0',
            westColor: '#f8fafc',
            eastColor: '#cbd5e1',
            windows: { floors: b.floors, color: 'rgba(100, 116, 139, 0.25)', bandHeight: 0.45 },
          });
        });
      }

      if (selectedRouteId === 'uttara') {
        addItem(8.2, -4.1, 0, () => {
          drawBox3D(ctx, proj, {
            x: 8.2,
            y: -4.1,
            w: 2.1,
            d: 1.8,
            h: 3.6,
            topColor: '#f0f9ff',
            southColor: '#60a5fa',
            westColor: '#93c5fd',
            eastColor: '#2563eb',
            windows: { floors: 7, color: 'rgba(255, 255, 255, 0.35)', bandHeight: 0.35 },
          });
        });
        addItem(11.1, -3.9, 0, () => {
          drawBox3D(ctx, proj, {
            x: 11.1,
            y: -3.9,
            w: 2.2,
            d: 1.9,
            h: 2.8,
            topColor: '#ffffff',
            southColor: '#cbd5e1',
            westColor: '#f1f5f9',
            eastColor: '#94a3b8',
            windows: { floors: 5, color: 'rgba(30, 41, 59, 0.28)', bandHeight: 0.42 },
          });
        });

        for (const px of [6.4, 9.2, 12.0]) {
          addItem(px, -2.5, 0, () => {
            drawBox3D(ctx, proj, {
              x: px,
              y: -2.5,
              w: 0.38,
              d: 0.38,
              h: 1.7,
              topColor: '#94a3b8',
              southColor: '#94a3b8',
              eastColor: '#64748b',
              westColor: '#cbd5e1',
            });
          });
        }
        addItem(9.2, -2.5, 1.7, () => {
          drawBox3D(ctx, proj, {
            x: 9.2,
            y: -2.5,
            z: 1.68,
            w: 7.4,
            d: 0.85,
            h: 0.28,
            topColor: '#f8fafc',
            southColor: '#cbd5e1',
            eastColor: '#94a3b8',
            westColor: '#e2e8f0',
            shadow: false,
          });
          const trainX = 6.5 + ((metroClockRef.current * 1.4) % 5.4);
          drawBox3D(ctx, proj, {
            x: trainX,
            y: -2.5,
            z: 1.96,
            w: 2.2,
            d: 0.56,
            h: 0.46,
            topColor: '#ffffff',
            southColor: '#10b981',
            eastColor: '#059669',
            westColor: '#34d399',
            shadow: false,
          });
        }, 0.5);
      }

      if (selectedRouteId === 'mirpur') {
        addItem(9.0, 0.0, 0.05, () => {
          drawBox3D(ctx, proj, {
            x: 9.0,
            y: 0.0,
            z: 0.05,
            w: 0.55,
            d: 0.55,
            h: 1.25,
            topColor: '#ffffff',
            southColor: '#f1f5f9',
            eastColor: '#cbd5e1',
            westColor: '#ffffff',
            shadow: false,
          });
          const p0 = proj.project(9.0, 0.0, 1.3);
          const p1 = proj.project(9.0, 0.0, 1.9);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        });

        for (const px of [6.8, 11.2]) {
          addItem(px, -3.5, 0, () => {
            drawBox3D(ctx, proj, {
              x: px,
              y: -3.5,
              w: 0.42,
              d: 0.42,
              h: 1.85,
              topColor: '#94a3b8',
              southColor: '#94a3b8',
              eastColor: '#64748b',
            });
          });
        }
        addItem(9.0, -3.5, 1.85, () => {
          drawBox3D(ctx, proj, {
            x: 9.0,
            y: -3.5,
            z: 1.85,
            w: 6.2,
            d: 1.3,
            h: 0.42,
            topColor: '#059669',
            southColor: '#f8fafc',
            eastColor: '#cbd5e1',
            westColor: '#e2e8f0',
            shadow: false,
          });
        });

        addItem(11.6, 3.8, 0, () => {
          drawBox3D(ctx, proj, {
            x: 11.6,
            y: 3.8,
            w: 2.0,
            d: 1.7,
            h: 2.2,
            topColor: '#ffffff',
            southColor: '#e2e8f0',
            eastColor: '#cbd5e1',
            windows: { floors: 4, color: 'rgba(15, 23, 42, 0.25)', bandHeight: 0.44 },
          });
        });
      }

      if (selectedRouteId === 'dhanmondi') {
        addItem(7.6, -4.1, 0, () => {
          drawBox3D(ctx, proj, {
            x: 7.6,
            y: -4.1,
            w: 2.2,
            d: 1.8,
            h: 2.9,
            topColor: '#ffedd5',
            southColor: '#ea580c',
            westColor: '#fb923c',
            eastColor: '#c2410c',
            windows: { floors: 5, color: 'rgba(15, 23, 42, 0.35)', bandHeight: 0.42 },
          });
        });
        addItem(10.8, -4.0, 0, () => {
          drawBox3D(ctx, proj, {
            x: 10.8,
            y: -4.0,
            w: 2.3,
            d: 1.9,
            h: 3.4,
            topColor: '#f0f9ff',
            southColor: '#38bdf8',
            westColor: '#7dd3fc',
            eastColor: '#0284c7',
            windows: { floors: 6, color: 'rgba(255, 255, 255, 0.35)', bandHeight: 0.38 },
          });
        });

        addItem(9.4, 2.8, 0.3, () => {
          ctx.save();
          const pL = proj.project(7.4, 2.9, 0.08);
          const pMid = proj.project(9.4, 2.7, 0.85);
          const pR = proj.project(11.4, 2.9, 0.08);
          ctx.beginPath();
          ctx.moveTo(pL.sx, pL.sy);
          ctx.quadraticCurveTo(pMid.sx, pMid.sy, pR.sx, pR.sy);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(5, proj.scale * 0.28);
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        });
      }

      const trees = [
        { x: -12.6, y: -1.1, s: 1.05 },
        { x: -12.4, y: -4.8, s: 0.95 },
        { x: -6.9, y: -1.2, s: 0.95 },
        { x: -6.9, y: -4.9, s: 1.0 },
        { x: -8.6, y: 3.8, s: 0.95 },
        { x: -11.8, y: 4.1, s: 1.0 },
        { x: -3.4, y: 3.4, s: 0.9 },
        { x: 3.1, y: 3.8, s: 0.95 },
        { x: 7.4, y: 4.3, s: 1.0 },
        { x: 11.8, y: 4.4, s: 0.95 },
      ];
      for (const tr of trees) {
        addItem(tr.x, tr.y, 0, () => drawTree3D(ctx, proj, tr.x, tr.y, tr.s));
      }

      addItem(
        bikeSample.x,
        bikeSample.y,
        0.25,
        () => {
          drawMotorcycle3D(
            ctx,
            proj,
            bikeSample.x,
            bikeSample.y,
            bikeSample.yaw,
            bankAngle,
            speedNorm
          );
        },
        0.15
      );

      renderQueue.sort((a, b) => a.depth - b.depth);
      for (const item of renderQueue) {
        item.draw();
      }

      drawLabel3D(ctx, proj, -9.4, -3.5, 5.35, 'DIU AB4 • Knowledge Tower', 'dark');
      drawLabel3D(ctx, proj, -6.2, 1.5, 2.05, 'Smart City Gate', 'emerald');
      drawLabel3D(
        ctx,
        proj,
        activeRoute.destLabelPos.x,
        activeRoute.destLabelPos.y,
        activeRoute.destLabelPos.z + 0.55,
        activeRoute.destination,
        'light'
      );

      animRef.current = requestAnimationFrame(renderFrame);
    };

    animRef.current = requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      lastTimeRef.current = null;
    };
  }, [activeRoute, selectedRouteId]);

  const remainingMinutes = Math.max(
    1,
    Math.ceil(activeRoute.etaMinutes * (1 - progress))
  );
  const tripStage = progress < 0.18 ? 0 : progress < 0.85 ? 1 : 2;
  const pct = Math.max(8, Math.round(progress * 100));

  return (
    <div className="lp_root">
      <header className="lp_header">
        <div className="lp_header_inner">
          <button
            type="button"
            onClick={resetCamera}
            className="lp_brand"
            aria-label="CoRide home"
          >
            <span className="lp_brand_icon">
              <MapPin size={16} />
            </span>
            <span className="lp_brand_name">CoRide</span>
            <span className="lp_brand_badge">DIU Campus</span>
          </button>

          <nav className="lp_nav">
            <button type="button" onClick={onNavigateLogin} className="lp_nav_link">
              Find Rides
            </button>
            <button
              type="button"
              onClick={() => onNavigateRegister?.('driver')}
              className="lp_nav_link"
            >
              Offer a Ride
            </button>
            <button type="button" onClick={onNavigateLogin} className="lp_nav_link">
              Safety &amp; OTP
            </button>
          </nav>

          <div className="lp_auth_actions">
            <button type="button" onClick={onNavigateLogin} className="lp_btn_login">
              Log In
            </button>
            <button
              type="button"
              onClick={() => onNavigateRegister?.('passenger')}
              className="lp_btn_signup"
            >
              Sign Up (@diu.edu.bd)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lp_mobile_toggle"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="lp_mobile_menu">
            <div className="lp_mobile_grid">
              <button
                type="button"
                onClick={onNavigateLogin}
                className="lp_mobile_nav_btn"
              >
                Find Rides
              </button>
              <button
                type="button"
                onClick={() => onNavigateRegister?.('driver')}
                className="lp_mobile_nav_btn"
              >
                Offer a Ride
              </button>
            </div>
            <div className="lp_mobile_auth">
              <button type="button" onClick={onNavigateLogin} className="lp_mobile_login">
                Log In
              </button>
              <button
                type="button"
                onClick={() => onNavigateRegister?.('passenger')}
                className="lp_mobile_signup"
              >
                Sign Up (@diu.edu.bd)
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="lp_main">
        <section className="lp_hero">
          <div className="lp_hero_copy">
            <div className="lp_eyebrow">
              <Sparkles size={12} />
              <span>Exclusive for Daffodil International University Commuters</span>
            </div>
            <h1 className="lp_title">
              Go anywhere from campus,{' '}
              <span className="lp_title_accent">move the way you want.</span>
            </h1>
            <p className="lp_subtitle">
              Cost-shared student bike &amp; car pooling from DIU Ashulia with 4-digit boarding OTP and real-time Socket.io tracking.
            </p>
          </div>

          <div className="lp_hero_actions">
            <button type="button" onClick={onNavigateLogin} className="lp_cta_primary">
              <span>Find a Ride</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => onNavigateRegister?.('driver')}
              className="lp_cta_secondary"
            >
              Offer a Ride
            </button>
          </div>
        </section>

        <section className="lp_map_stage">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            className="lp_canvas"
          />

          <div className="lp_route_pills">
            {CAMPUS_ROUTES.map((route) => {
              const active = route.id === selectedRouteId;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => handleRouteSelect(route.id)}
                  className={`lp_route_pill ${active ? 'lp_route_pill--active' : ''}`}
                >
                  <span>{route.pillLabel}</span>
                  <span className="lp_route_fare">{route.fareTag}</span>
                </button>
              );
            })}
          </div>

          <div className="lp_ride_card">
            <div className="lp_card_top">
              <div>
                <div className="lp_card_eyebrow">
                  <span className="lp_live_dot" />
                  <p className="lp_card_label">Your Campus Ride</p>
                </div>
                <div className="lp_eta_row">
                  <span className="lp_eta_prefix">Arriving in</span>
                  <span className="lp_eta_num">{remainingMinutes}</span>
                  <span className="lp_eta_unit">min</span>
                </div>
              </div>

              <div className="lp_otp_col">
                <span className="lp_otp_badge">
                  <KeyRound size={12} />
                  OTP {activeRoute.otp}
                </span>
                <p className="lp_fare_sub">
                  {activeRoute.fare} • {activeRoute.seats}
                </p>
              </div>
            </div>

            <div className="lp_driver_row">
              <div className="lp_driver_info">
                <p className="lp_driver_name">
                  <span>{activeRoute.driver}</span>
                  <CheckCircle2 size={14} color="#10b981" />
                </p>
                <p className="lp_driver_meta">
                  {activeRoute.vehicle} • {activeRoute.dept}
                </p>
              </div>
              <div className="lp_bike_thumb">
                <CardBikeBadge />
              </div>
            </div>

            <div className="lp_progress_wrap">
              <div className="lp_progress_track">
                <div className="lp_progress_fill" style={{ width: `${pct}%` }} />
                <span
                  className="lp_progress_dot"
                  style={{ left: `${Math.min(96, pct)}%` }}
                />
              </div>
              <div className="lp_progress_labels">
                <span className={tripStage >= 0 ? 'lp_stage_active' : ''}>Matched</span>
                <span className={tripStage >= 1 ? 'lp_stage_active' : ''}>On the way</span>
                <span className={tripStage >= 2 ? 'lp_stage_arriving' : ''}>Arriving</span>
              </div>
            </div>
          </div>

          <div className="lp_corridor_bar">
            <div className="lp_corridor_pill">
              <Navigation size={14} color="#059669" />
              <span>{activeRoute.corridorTag}</span>
              <span className="lp_corridor_sep">|</span>
              <span className="lp_corridor_dist">{activeRoute.distanceKm}</span>
            </div>

            <button
              type="button"
              onClick={resetCamera}
              className="lp_reset_btn"
              title="Reset 3D camera angle"
              aria-label="Reset 3D camera angle"
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </section>
      </main>

      <footer className="lp_footer">
        <div className="lp_footer_inner">
          <span className="lp_footer_item">
            <ShieldCheck size={14} color="#059669" />
            @diu.edu.bd Verified Students Only
          </span>
          <span className="lp_footer_item">
            <KeyRound size={14} color="#059669" />
            4-Digit Boarding OTP Security
          </span>
          <span className="lp_footer_item">
            <span className="lp_footer_dot" />
            Real-Time Socket.io Push Updates
          </span>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
