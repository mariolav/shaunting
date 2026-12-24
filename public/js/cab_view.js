// Westway Forwarding — Live 3D Cab View, West-Coast Mirrors & Rear Backup Camera
window.WW = window.WW || {};

WW.CabView = (function () {
  const NEAR = 8;

  function project(p, vp, focal, flipX) {
    const r = flipX ? -p.r : p.r;
    return {
      x: vp.x + vp.w * 0.5 + (r / p.d) * focal,
      y: vp.y + vp.h * 0.44 - (p.z / p.d) * focal
    };
  }

  function toCam(wx, wy, wz, cam) {
    const dx = wx - cam.x;
    const dy = wy - cam.y;
    return {
      d: dx * cam.fx + dy * cam.fy,
      r: dx * cam.rx + dy * cam.ry,
      z: wz - cam.z
    };
  }

  function clipNear(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = a.d >= NEAR;
      const bIn = b.d >= NEAR;
      if (aIn && bIn) {
        out.push(b);
      } else if (aIn && !bIn) {
        const t = (NEAR - a.d) / (b.d - a.d);
        out.push({ d: NEAR, r: a.r + t * (b.r - a.r), z: a.z + t * (b.z - a.z) });
      } else if (!aIn && bIn) {
        const t = (NEAR - a.d) / (b.d - a.d);
        out.push({ d: NEAR, r: a.r + t * (b.r - a.r), z: a.z + t * (b.z - a.z) });
        out.push(b);
      }
    }
    return out;
  }

  function drawPoly3D(ctx, camPts, vp, focal, flipX, fill, stroke, lineWidth) {
    const clipped = clipNear(camPts);
    if (clipped.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < clipped.length; i++) {
      const s = project(clipped[i], vp, focal, flipX);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function drawLine3D(ctx, p1, p2, vp, focal, flipX, stroke, lineWidth) {
    let a = p1, b = p2;
    if (a.d < NEAR && b.d < NEAR) return;
    if (a.d < NEAR) {
      const t = (NEAR - a.d) / (b.d - a.d);
      a = { d: NEAR, r: a.r + t * (b.r - a.r), z: a.z + t * (b.z - a.z) };
    } else if (b.d < NEAR) {
      const t = (NEAR - b.d) / (a.d - b.d);
      b = { d: NEAR, r: b.r + t * (a.r - b.r), z: b.z + t * (a.z - b.z) };
    }
    const s1 = project(a, vp, focal, flipX);
    const s2 = project(b, vp, focal, flipX);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 1.8;
    ctx.beginPath();
    ctx.moveTo(s1.x, s1.y);
    ctx.lineTo(s2.x, s2.y);
    ctx.stroke();
  }

  function addOrientedBox(faces, cam, cx, cy, angle, len, wid, h, colors, label, zBottom) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const hl = len / 2;
    const hw = wid / 2;

    const corners = [
      { x: cx + c * hl - s * hw, y: cy + s * hl + c * hw },
      { x: cx + c * hl + s * hw, y: cy + s * hl - c * hw },
      { x: cx - c * hl + s * hw, y: cy - s * hl - c * hw },
      { x: cx - c * hl - s * hw, y: cy - s * hl + c * hw }
    ];

    const zb = zBottom || 0;
    const bot = corners.map((p) => toCam(p.x, p.y, zb, cam));
    const top = corners.map((p) => toCam(p.x, p.y, zb + h, cam));

    let anyInFront = false;
    for (const p of bot) {
      if (p.d > 2 && p.d < 1500) anyInFront = true;
    }
    if (!anyInFront) return;

    const sideDefs = [
      { idx: [0, 1], fill: colors.front, isFront: true },
      { idx: [1, 2], fill: colors.left },
      { idx: [2, 3], fill: colors.back },
      { idx: [3, 0], fill: colors.right }
    ];

    for (const sd of sideDefs) {
      const [i0, i1] = sd.idx;
      const quad = [bot[i0], bot[i1], top[i1], top[i0]];
      const avgD = (quad[0].d + quad[1].d + quad[2].d + quad[3].d) * 0.25;
      if (avgD < -120) continue;
      faces.push({
        pts: quad,
        depth: avgD,
        fill: sd.fill,
        stroke: colors.stroke || "#0d47a1",
        label: sd.isFront ? label : null
      });
    }

    const roof = [top[0], top[1], top[2], top[3]];
    const roofD = (roof[0].d + roof[1].d + roof[2].d + roof[3].d) * 0.25;
    faces.push({
      pts: roof,
      depth: roofD + 0.5,
      fill: colors.roof || "#ffffff",
      stroke: colors.stroke || "#0d47a1"
    });
  }

  function renderCameraView(ctx, vp, cam, focal, flipX, state) {
    const { WORLD_W, WORLD_H, ASPHALT_SPLIT_Y, OFFICE, DOCK_BUILDING } = WW.Config;
    const isNight = state.lightMode === "night";
    const isDusk = state.lightMode === "dusk";

    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();

    // 1. Sky & Base Ground
    const horizonY = vp.y + vp.h * 0.44;
    const skyGrad = ctx.createLinearGradient(0, vp.y, 0, horizonY);
    if (isNight) {
      skyGrad.addColorStop(0, "#071022");
      skyGrad.addColorStop(1, "#182848");
    } else if (isDusk) {
      skyGrad.addColorStop(0, "#1a237e");
      skyGrad.addColorStop(1, "#ff8a65");
    } else {
      skyGrad.addColorStop(0, "#1976d2");
      skyGrad.addColorStop(1, "#90caf9");
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(vp.x, vp.y, vp.w, horizonY - vp.y);

    ctx.fillStyle = isNight ? "#22201c" : "#5d584e";
    ctx.fillRect(vp.x, horizonY, vp.w, vp.y + vp.h - horizonY);

    // 2. Ground Zones
    drawPoly3D(ctx, [
      toCam(0, 0, 0, cam), toCam(WORLD_W, 0, 0, cam),
      toCam(WORLD_W, ASPHALT_SPLIT_Y, 0, cam), toCam(0, ASPHALT_SPLIT_Y, 0, cam)
    ], vp, focal, flipX, isNight ? "#1b2126" : (state.floorType !== "asphalt" ? "#b8b6ae" : "#37414a"), null);

    drawPoly3D(ctx, [
      toCam(0, ASPHALT_SPLIT_Y, 0, cam), toCam(WORLD_W, ASPHALT_SPLIT_Y, 0, cam),
      toCam(WORLD_W, WORLD_H, 0, cam), toCam(0, WORLD_H, 0, cam)
    ], vp, focal, flipX, isNight ? "#333029" : "#7b7466", null);

    drawLine3D(
      ctx,
      toCam(0, ASPHALT_SPLIT_Y, 0.5, cam),
      toCam(WORLD_W, ASPHALT_SPLIT_Y, 0.5, cam),
      vp, focal, flipX, "#cfd8dc", 2.2
    );

    // 3. Crisp, Bright Parking Lines on Ground (clearly visible in mirrors & rear cam!)
    for (const stall of state.stalls) {
      const isTarget = state.mission && state.mission.targetStallId === stall.id;
      const lineCol = isTarget ? "#ffca28" : (stall.type === "dock" ? "#ffffff" : "rgba(255,255,255,0.72)");
      const lw = isTarget ? 3.2 : 2.0;

      if (stall.type === "dock") {
        const x1 = stall.x - 32;
        const x2 = stall.x + 32;
        drawLine3D(ctx, toCam(x1, stall.doorY + 4, 0.6, cam), toCam(x1, stall.doorY + 244, 0.6, cam), vp, focal, flipX, lineCol, lw);
        drawLine3D(ctx, toCam(x2, stall.doorY + 4, 0.6, cam), toCam(x2, stall.doorY + 244, 0.6, cam), vp, focal, flipX, lineCol, lw);
      } else {
        const x1 = stall.x - 122;
        const x2 = stall.x + 122;
        const y1 = stall.y - 30;
        const y2 = stall.y + 30;
        drawLine3D(ctx, toCam(x1, y1, 0.6, cam), toCam(x2, y1, 0.6, cam), vp, focal, flipX, lineCol, lw);
        drawLine3D(ctx, toCam(x1, y2, 0.6, cam), toCam(x2, y2, 0.6, cam), vp, focal, flipX, lineCol, lw);
        // Back stop line of gravel stall
        const backX = stall.x < 1200 ? x1 : x2;
        drawLine3D(ctx, toCam(backX, y1, 0.6, cam), toCam(backX, y2, 0.6, cam), vp, focal, flipX, lineCol, lw);
      }
    }

    // 4. 3D Buildings, Trailers & Road Tractors
    const faces = [];

    addOrientedBox(
      faces, cam,
      OFFICE.x + OFFICE.w / 2, OFFICE.y + OFFICE.h / 2, 0,
      OFFICE.w, OFFICE.h, 76,
      { front: "#d6cfc2", back: "#c8c0b2", left: "#81d4fa", right: "#c8c0b2", roof: "#22252a", stroke: "#546e7a" },
      "WESTWAY OFFICE"
    );

    addOrientedBox(
      faces, cam,
      DOCK_BUILDING.x + DOCK_BUILDING.w / 2, DOCK_BUILDING.y + DOCK_BUILDING.h / 2, 0,
      DOCK_BUILDING.w, DOCK_BUILDING.h, 86,
      { front: "#d6cfc2", back: "#c8c0b2", left: "#dcd6ca", right: "#c8c0b2", roof: "#22252a", stroke: "#546e7a" }
    );

    for (const stall of state.stalls) {
      if (stall.type !== "dock") continue;
      const yWall = stall.doorY + 1;
      const quad = [
        toCam(stall.doorX - 24, yWall, 6, cam),
        toCam(stall.doorX + 24, yWall, 6, cam),
        toCam(stall.doorX + 24, yWall, 56, cam),
        toCam(stall.doorX - 24, yWall, 56, cam)
      ];
      const avgD = (quad[0].d + quad[1].d + quad[2].d + quad[3].d) * 0.25;
      if (avgD > 2 && avgD < 1400) {
        faces.push({ pts: quad, depth: avgD - 1, fill: "#1565c0", stroke: "#ffffff", label: stall.id });
      }
    }

    for (const tr of state.trailers) {
      const isTarget = state.mission && state.mission.trailerId === tr.id;
      const tc = Math.cos(tr.angle);
      const ts = Math.sin(tr.angle);
      const hw = WW.Config.TRAILER.width / 2 - 4;

      // 1. Trailer Box elevated at zBottom = 13 (height 46) so tires & landing gear are visible underneath!
      addOrientedBox(
        faces, cam,
        tr.x, tr.y, tr.angle,
        WW.Config.TRAILER.length, WW.Config.TRAILER.width, 46,
        {
          front: "#e3f2fd", back: "#cfd8dc", left: "#f5f7fa", right: "#e0e7ef", roof: "#ffffff",
          stroke: isTarget ? "#ffca28" : "#455a64"
        },
        tr.number,
        13
      );

      // 2. 3D Rear Tandem Tires (2 axles x left/right sides)
      const tireCols = { front: "#1c1c1c", back: "#1c1c1c", left: "#262626", right: "#262626", roof: "#111111", stroke: "#000000" };
      for (const axOff of [-64, -88]) {
        for (const side of [-hw, hw]) {
          const wx = tr.x + tc * axOff - ts * side;
          const wy = tr.y + ts * axOff + tc * side;
          addOrientedBox(faces, cam, wx, wy, tr.angle, 16, 8, 14, tireCols, null, 0);
        }
      }

      // 3. 3D Landing Gear Legs (extend down to the ground when unhooked, retract up when coupled!)
      const legHeight = 13 * (tr.landingGear !== undefined ? tr.landingGear : 1);
      if (legHeight > 1.5) {
        const legCols = { front: "#37474f", back: "#263238", left: "#455a64", right: "#455a64", roof: "#263238", stroke: "#111111" };
        const legOff = 54;
        for (const side of [-(hw - 2), hw - 2]) {
          const lx = tr.x + tc * legOff - ts * side;
          const ly = tr.y + ts * legOff + tc * side;
          addOrientedBox(faces, cam, lx, ly, tr.angle, 6, 5, legHeight, legCols, null, 13 - legHeight);
        }
      }

      // 4. 3D Front-Nose Hookup Plate (Blue Air, Black 7-Way, Red Air)
      const noseX = tr.x + tc * (WW.Config.TRAILER.length / 2 + 1);
      const noseY = tr.y + ts * (WW.Config.TRAILER.length / 2 + 1);
      addOrientedBox(faces, cam, noseX, noseY, tr.angle, 2.5, 18, 8, {
        front: "#90a4ae", back: "#607d8b", left: "#78909c", right: "#78909c", roof: "#cfd8dc", stroke: "#263238"
      }, null, 16);
    }

    for (const ai of WW.AITractors.getAll()) {
      addOrientedBox(
        faces, cam,
        ai.x, ai.y, ai.angle,
        96, 42, 46,
        { front: "#1e88e5", back: "#1565c0", left: "#2196f3", right: "#1976d2", roof: "#42a5f5", stroke: "#ffffff" },
        "ROAD"
      );
    }

    faces.sort((a, b) => b.depth - a.depth);

    for (const f of faces) {
      drawPoly3D(ctx, f.pts, vp, focal, flipX, f.fill, f.stroke, 1.2);
      if (f.label && f.depth > 25 && f.depth < 650) {
        const cx = (f.pts[0].r + f.pts[1].r + f.pts[2].r + f.pts[3].r) * 0.25;
        const cd = (f.pts[0].d + f.pts[1].d + f.pts[2].d + f.pts[3].d) * 0.25;
        const cz = (f.pts[0].z + f.pts[1].z + f.pts[2].z + f.pts[3].z) * 0.25;
        if (cd > NEAR) {
          const sp = project({ r: cx, d: cd, z: cz }, vp, focal, flipX);
          const fontSize = Math.max(8, Math.min(16, Math.round(2200 / cd)));
          ctx.fillStyle = "#ffffff";
          ctx.font = `900 ${fontSize}px Arial`;
          ctx.textAlign = "center";
          ctx.fillText(f.label, sp.x, sp.y + fontSize * 0.35);
        }
      }
    }

    ctx.restore();
  }

  function drawCabInterior(ctx, vp, truck) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();

    const spec = WW.Physics ? WW.Physics.getTruckSpec(truck) : WW.Config.TRUCK;
    ctx.fillStyle = spec.hoodColor || "#ffffff";
    ctx.strokeStyle = spec.hasLongNose ? "#e0e0e0" : "#0d47a1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(vp.x + vp.w * 0.22, vp.y + vp.h);
    ctx.lineTo(vp.x + vp.w * 0.30, vp.y + vp.h * 0.76);
    ctx.lineTo(vp.x + vp.w * 0.70, vp.y + vp.h * 0.76);
    ctx.lineTo(vp.x + vp.w * 0.78, vp.y + vp.h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#1c262f";
    ctx.fillRect(vp.x, vp.y + vp.h * 0.84, vp.w, vp.h * 0.16);

    const swX = vp.x + vp.w * 0.32;
    const swY = vp.y + vp.h * 0.98;
    ctx.save();
    ctx.translate(swX, swY);
    ctx.rotate(truck.steer * 3.8);
    ctx.strokeStyle = "#cfd8dc";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(20, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 20);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    ctx.strokeStyle = "#90caf9";
    ctx.lineWidth = 2;
    ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);
  }

  // Draw car-style backup camera distance guide lines (Green / Yellow / Red)
  function drawBackupCamOverlay(ctx, vp, label) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();

    const cx = vp.x + vp.w * 0.5;
    const botY = vp.y + vp.h - 4;

    // Guide rails (perspective trapezoid)
    const tiers = [
      { y1: botY, y2: botY - 18, w1: 72, w2: 56, col: "rgba(255, 40, 40, 0.85)" },   // Red (closest)
      { y1: botY - 18, y2: botY - 38, w1: 56, w2: 40, col: "rgba(255, 214, 0, 0.85)" }, // Yellow
      { y1: botY - 38, y2: botY - 56, w1: 40, w2: 26, col: "rgba(0, 230, 118, 0.85)" }  // Green (far)
    ];

    ctx.lineWidth = 2.2;
    for (const t of tiers) {
      ctx.strokeStyle = t.col;
      ctx.beginPath();
      // Left rail
      ctx.moveTo(cx - t.w1, t.y1);
      ctx.lineTo(cx - t.w2, t.y2);
      // Right rail
      ctx.moveTo(cx + t.w1, t.y1);
      ctx.lineTo(cx + t.w2, t.y2);
      // Horizontal distance tick
      ctx.moveTo(cx - t.w2, t.y2);
      ctx.lineTo(cx + t.w2, t.y2);
      ctx.stroke();
    }

    // Label banner
    ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
    ctx.fillRect(vp.x, vp.y, vp.w, 16);
    ctx.fillStyle = "#ffca28";
    ctx.font = "800 9.5px Arial";
    ctx.textAlign = "center";
    ctx.fillText(label, vp.x + vp.w / 2, vp.y + 11.5);

    ctx.restore();
    ctx.strokeStyle = "#ffca28";
    ctx.lineWidth = 2;
    ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);
  }

  function drawMirrorFrame(ctx, vp, label) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(vp.x, vp.y, vp.w, 16);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 9.5px Arial";
    ctx.textAlign = "center";
    ctx.fillText(label, vp.x + vp.w / 2, vp.y + 11.5);

    ctx.strokeStyle = "#e0e0e0";
    ctx.lineWidth = 3;
    ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);
  }

  function makeCamera(x, y, z, yaw) {
    return {
      x, y, z,
      fx: Math.cos(yaw),
      fy: Math.sin(yaw),
      rx: -Math.sin(yaw),
      ry: Math.cos(yaw)
    };
  }

  function render(ctx, w, h, state) {
    const truck = state.truck;
    ctx.clearRect(0, 0, w, h);

    // Responsive layout: scales cleanly inside the right-hand sidebar (312x190) or larger
    const topH = Math.round(h * 0.58);
    const mirrorW = Math.round(w * 0.25);
    const gap = 4;

    const leftVP = { x: 3, y: 3, w: mirrorW, h: h - 6 };
    const rightVP = { x: w - mirrorW - 3, y: 3, w: mirrorW, h: h - 6 };
    const centerW = w - (mirrorW + gap + 3) * 2;
    const frontVP = { x: leftVP.x + leftVP.w + gap, y: 3, w: centerW, h: topH - 5 };
    const rearCamVP = { x: frontVP.x, y: topH + 1, w: centerW, h: h - topH - 4 };

    const cosA = Math.cos(truck.angle);
    const sinA = Math.sin(truck.angle);

    // 1. Front Windshield Camera
    const frontCam = makeCamera(truck.x + cosA * 26, truck.y + sinA * 26, 34, truck.angle);
    renderCameraView(ctx, frontVP, frontCam, 170, false, state);
    drawCabInterior(ctx, frontVP, truck);

    // 2. Left West-Coast Mirror (horizontally mirrored)
    const leftCam = makeCamera(
      truck.x + cosA * 20 + sinA * 26,
      truck.y + sinA * 20 - cosA * 26,
      32,
      truck.angle + Math.PI - 0.07
    );
    renderCameraView(ctx, leftVP, leftCam, 145, true, state);
    drawMirrorFrame(ctx, leftVP, "LEFT MIRROR");

    // 3. Right West-Coast Mirror (horizontally mirrored)
    const rightCam = makeCamera(
      truck.x + cosA * 20 - sinA * 26,
      truck.y + sinA * 20 + cosA * 26,
      32,
      truck.angle + Math.PI + 0.07
    );
    renderCameraView(ctx, rightVP, rightCam, 145, true, state);
    drawMirrorFrame(ctx, rightVP, "RIGHT MIRROR");

    // 4. Car-Style Rear Backup Camera (mounted on rear of coupled trailer, or rear of shunt truck if bobtail)
    let rearCam;
    let rearLabel;
    if (truck.coupledTrailerId) {
      const tr = state.trailers.find((t) => t.id === truck.coupledTrailerId);
      if (tr) {
        const halfL = WW.Config.TRAILER.length / 2 + 2;
        rearCam = makeCamera(
          tr.x - Math.cos(tr.angle) * halfL,
          tr.y - Math.sin(tr.angle) * halfL,
          36,
          tr.angle + Math.PI
        );
        rearLabel = `REAR CAM — TRAILER #${tr.number}`;
      }
    }
    if (!rearCam) {
      const halfT = WW.Config.TRUCK.length / 2 + 2;
      rearCam = makeCamera(
        truck.x - cosA * halfT,
        truck.y - sinA * halfT,
        28,
        truck.angle + Math.PI
      );
      rearLabel = "REAR CAM — SHUNT TRUCK";
    }
    renderCameraView(ctx, rearCamVP, rearCam, 125, true, state);
    drawBackupCamOverlay(ctx, rearCamVP, rearLabel);
  }

  return { render };
})();
