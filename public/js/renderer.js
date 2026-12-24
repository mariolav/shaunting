// Westway Forwarding — Top-Down 2D Yard Renderer, Smoke Particles, Night Lighting & Mini-Map
window.WW = window.WW || {};

WW.Renderer = {
  smokeParticles: [],

  // Draw a 2.5D/3D extruded box in world space (ground shadow + shaded side walls + elevated roof)
  draw3DBox(ctx, x, y, w, h, elevX, elevY, wallColor, roofColor, strokeColor, lineWidth) {
    // 1. Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(x + Math.abs(elevX) * 1.1, y + Math.abs(elevY) * 1.1, w, h);

    // 2. South & East extruded walls (assuming roof shifts up-left by elevX, elevY)
    ctx.fillStyle = wallColor;
    // South wall
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w + elevX, y + h + elevY);
    ctx.lineTo(x + elevX, y + h + elevY);
    ctx.closePath();
    ctx.fill();

    // East wall
    ctx.beginPath();
    ctx.moveTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w + elevX, y + h + elevY);
    ctx.lineTo(x + w + elevX, y + elevY);
    ctx.closePath();
    ctx.fill();

    // 3. Elevated roof
    ctx.fillStyle = roofColor;
    ctx.fillRect(x + elevX, y + elevY, w, h);
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth || 2;
      ctx.strokeRect(x + elevX, y + elevY, w, h);
    }
  },

  spawnSmoke(x, y, vx, vy, isThrottling) {
    this.smokeParticles.push({
      x,
      y,
      vx: vx + (Math.random() - 0.5) * 0.35,
      vy: vy + (Math.random() - 0.5) * 0.35,
      radius: isThrottling ? 3.2 + Math.random() * 2.2 : 2.0 + Math.random() * 1.5,
      alpha: isThrottling ? 0.28 : 0.14,
      shade: isThrottling ? 105 : 175, // Soft light-gray diesel puffs
      life: 0,
      maxLife: isThrottling ? 34 + Math.random() * 18 : 22 + Math.random() * 14
    });
    if (this.smokeParticles.length > 180) {
      this.smokeParticles.shift();
    }
  },

  updateSmoke(state) {
    // Emit subtle smoke from Shunt Truck stack (behind cab, right side)
    const trk = state.truck;
    const isThrottle = Math.abs(trk.speed) > 0.15 || (trk.speedNotch || 0) !== 0;
    if (Math.random() < (isThrottle ? 0.32 : 0.10)) {
      const cos = Math.cos(trk.angle);
      const sin = Math.sin(trk.angle);
      const sx = trk.x + cos * 6 - sin * 16;
      const sy = trk.y + sin * 6 + cos * 16;
      this.spawnSmoke(sx, sy, -cos * 0.35, -sin * 0.35, isThrottle);
    }

    // Emit subtle smoke from AI Road Tractor dual stacks
    for (const ai of WW.AITractors.getAll()) {
      const aiThrottle = Math.abs(ai.speed) > 0.15;
      if (Math.random() < (aiThrottle ? 0.26 : 0.08)) {
        const cos = Math.cos(ai.angle);
        const sin = Math.sin(ai.angle);
        for (const side of [-19, 19]) {
          const sx = ai.x + cos * -12 - sin * side;
          const sy = ai.y + sin * -12 + cos * side;
          this.spawnSmoke(sx, sy, -cos * 0.3, -sin * 0.3, aiThrottle);
        }
      }
    }

    // Step particles
    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.life++;
      p.x += p.vx;
      p.y += p.vy - 0.12; // Gentle drift
      p.radius += 0.24;
      p.alpha *= 0.955;
      if (p.life >= p.maxLife || p.alpha < 0.02) {
        this.smokeParticles.splice(i, 1);
      }
    }
  },

  drawSmoke(ctx) {
    ctx.save();
    for (const p of this.smokeParticles) {
      ctx.fillStyle = `rgba(${p.shade}, ${p.shade}, ${p.shade}, ${p.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  drawYard(ctx, state) {
    const { WORLD_W, WORLD_H, ASPHALT_SPLIT_Y, OFFICE, DOCK_BUILDING, GATE } = WW.Config;

    const yardW = WW.Config.YARD_EAST_X || 2384;

    // 1. North Terminal Surface: Concrete (light grey so dark tires pop!) or Asphalt
    const isConcrete = state.floorType !== "asphalt";
    ctx.fillStyle = isConcrete ? "#b8b6ae" : "#37414a";
    ctx.fillRect(0, 0, yardW + 16, ASPHALT_SPLIT_Y);

    if (isConcrete) {
      // Concrete slab expansion joints
      ctx.strokeStyle = "rgba(70, 72, 76, 0.22)";
      ctx.lineWidth = 1.5;
      for (let gx = 0; gx <= yardW; gx += 120) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, ASPHALT_SPLIT_Y); ctx.stroke();
      }
      for (let gy = 0; gy <= ASPHALT_SPLIT_Y; gy += 120) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(yardW, gy); ctx.stroke();
      }
    }

    // 2. South Unpaved Gravel Back Yard
    ctx.fillStyle = "#7b7466";
    ctx.fillRect(0, ASPHALT_SPLIT_Y, yardW + 16, WORLD_H - ASPHALT_SPLIT_Y);

    // 2.5 Two-Way Paved Street on Right-Hand Side (outside East fence)
    this.drawTwoWayStreet(ctx, WORLD_H, GATE);

    // Gravel texture speckles
    ctx.fillStyle = "rgba(45, 40, 32, 0.16)";
    for (let x = 30; x < yardW; x += 55) {
      for (let y = ASPHALT_SPLIT_Y + 25; y < WORLD_H; y += 45) {
        ctx.fillRect(x + ((y * 13) % 23), y + ((x * 7) % 19), 5, 4);
      }
    }

    // Asphalt / Gravel Transition Line
    ctx.strokeStyle = "#cfd8dc";
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.moveTo(0, ASPHALT_SPLIT_Y);
    ctx.lineTo(yardW, ASPHALT_SPLIT_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    const is3D = state.view3D !== false;

    const isDarkNow = state.lightMode === "dusk" || state.lightMode === "night";

    // 3 & 4. L-Shaped Terminal: Alquitrán (Tar) Black Roof, Soft Warm Walls, Panoramic Dispatcher Glass Windows
    const tarRoof = "#22252a";
    const softWall = "#d6cfc2";
    const roofTrim = "#546e7a";
    const ex = is3D ? -10 : 0;
    const ey = is3D ? -14 : 0;

    if (is3D) {
      // Dock wing (right)
      this.draw3DBox(ctx, DOCK_BUILDING.x, DOCK_BUILDING.y, DOCK_BUILDING.w, DOCK_BUILDING.h, ex, ey, softWall, tarRoof, roofTrim, 3);
      // L-shaped Dispatcher Office wing (left, extends South to y=285)
      this.draw3DBox(ctx, OFFICE.x, OFFICE.y, OFFICE.w, OFFICE.h, ex, ey, softWall, tarRoof, roofTrim, 3);
    } else {
      ctx.fillStyle = tarRoof;
      ctx.strokeStyle = roofTrim;
      ctx.lineWidth = 3;
      ctx.fillRect(DOCK_BUILDING.x, DOCK_BUILDING.y, DOCK_BUILDING.w, DOCK_BUILDING.h);
      ctx.strokeRect(DOCK_BUILDING.x, DOCK_BUILDING.y, DOCK_BUILDING.w, DOCK_BUILDING.h);
      ctx.fillRect(OFFICE.x, OFFICE.y, OFFICE.w, OFFICE.h);
      ctx.strokeRect(OFFICE.x, OFFICE.y, OFFICE.w, OFFICE.h);
    }

    // Subtle tar-roof gravel seams & rooftop HVAC units
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 1.5;
    for (let sx = DOCK_BUILDING.x + 120; sx < DOCK_BUILDING.x + DOCK_BUILDING.w; sx += 160) {
      ctx.beginPath();
      ctx.moveTo(sx + ex, DOCK_BUILDING.y + ey);
      ctx.lineTo(sx + ex, DOCK_BUILDING.y + DOCK_BUILDING.h + ey);
      ctx.stroke();
    }

    // Panoramic Glass Windows on the L-shaped Dispatcher Office (South & East yard-facing walls)
    const winColor = isDarkNow ? "#fff59d" : "#81d4fa";
    ctx.fillStyle = winColor;
    ctx.strokeStyle = "#263238";
    ctx.lineWidth = 2;
    // South panoramic window overlooking yard
    ctx.fillRect(OFFICE.x + 28, OFFICE.y + OFFICE.h - 10, OFFICE.w - 56, 11);
    ctx.strokeRect(OFFICE.x + 28, OFFICE.y + OFFICE.h - 10, OFFICE.w - 56, 11);
    // East window overlooking dock apron (the inner corner of the L)
    ctx.fillRect(OFFICE.x + OFFICE.w - 9, DOCK_BUILDING.y + DOCK_BUILDING.h + 8, 10, OFFICE.h - DOCK_BUILDING.h - 24);
    ctx.strokeRect(OFFICE.x + OFFICE.w - 9, DOCK_BUILDING.y + DOCK_BUILDING.h + 8, 10, OFFICE.h - DOCK_BUILDING.h - 24);

    // Westway Forwarding Rooftop Signage on the black tar roof
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 22px Arial";
    ctx.textAlign = "center";
    ctx.fillText("WESTWAY FORWARDING", OFFICE.x + OFFICE.w / 2 + ex, OFFICE.y + 92 + ey);
    ctx.fillStyle = "#90caf9";
    ctx.font = "700 14px Arial";
    ctx.fillText("DISPATCHER OFFICE", OFFICE.x + OFFICE.w / 2 + ex, OFFICE.y + 120 + ey);

    // 5. Dock Doors & Painted Asphalt Markings
    const aiList = WW.AITractors.getAll();
    for (const stall of state.stalls) {
      const isTarget = state.mission && state.mission.targetStallId === stall.id;
      const aiAssigned = aiList.find((ai) => ai.trailerId && ai.targetStall && ai.targetStall.id === stall.id);

      if (stall.type === "dock") {
        // Dock rubber bumpers, door plate & overhead door lamp
        ctx.fillStyle = "#1565c0";
        ctx.fillRect(stall.doorX - 28, stall.doorY - 12, 56, 14);
        ctx.fillStyle = "#212121";
        ctx.fillRect(stall.doorX - 30, stall.doorY - 3, 8, 7);
        ctx.fillRect(stall.doorX + 22, stall.doorY - 3, 8, 7);
        // Overhead dock door lamp fixture
        ctx.fillStyle = "#fff9c4";
        ctx.fillRect(stall.doorX - 8, stall.doorY - 15, 16, 4);

        ctx.fillStyle = "#0d47a1";
        ctx.font = "800 15px Arial";
        ctx.textAlign = "center";
        ctx.fillText(stall.id, stall.doorX, stall.doorY - 22);

        // White painted parking lines on asphalt (snug around 44px trailer)
        ctx.strokeStyle = isTarget ? "#ffca28" : (isConcrete ? "rgba(38,50,56,0.75)" : "rgba(255,255,255,0.85)");
        ctx.lineWidth = isTarget ? 4 : 2.5;
        ctx.strokeRect(stall.x - 32, stall.doorY + 4, 64, 240);
      } else {
        // Shaded / weathered gravel stall markings
        ctx.save();
        ctx.translate(stall.x, stall.y);
        ctx.fillStyle = isTarget
          ? "rgba(255, 202, 40, 0.25)"
          : aiAssigned
          ? "rgba(41, 182, 246, 0.28)"
          : "rgba(35, 32, 28, 0.30)";
        ctx.fillRect(-122, -30, 244, 60);
        ctx.strokeStyle = isTarget
          ? "#ffca28"
          : aiAssigned
          ? "#29b6f6"
          : "rgba(255, 255, 255, 0.42)";
        ctx.lineWidth = isTarget || aiAssigned ? 3.5 : 2;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(-122, -30, 244, 60);
        ctx.setLineDash([]);

        ctx.fillStyle = isTarget ? "#ffca28" : aiAssigned ? "#81d4fa" : "rgba(255,255,255,0.8)";
        ctx.font = "700 14px Arial";
        ctx.textAlign = "center";
        ctx.fillText(aiAssigned ? `${stall.id} (INCOMING #${aiAssigned.trailerNumber})` : stall.id, 0, 5);
        ctx.restore();
      }
    }

    // 6. Perimeter Chain-Link / Steel Yard Fence (with opening at East Main Gate)
    this.drawPerimeterFence(ctx, yardW + 16, WORLD_H, GATE);

    // 6.5 Main Gate Entrance (East)
    ctx.fillStyle = "#263238";
    ctx.fillRect(GATE.x - 10, GATE.y - 70, 50, 140);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 14px Arial";
    ctx.textAlign = "right";
    ctx.fillText("MAIN GATE ⇄", GATE.x - 20, GATE.y + 5);

    const isDark = state.lightMode === "dusk" || state.lightMode === "night";

    // 6.8 Beginner Backup Guide Lasers (drawn on the yard floor under tractor & trailer)
    if (state.beginnerMode) {
      this.drawBackupLasers(ctx, state);
    }

    // 7. Draw Spare Fleet Tractors parked by the Office (clickable to switch!) + Player Truck + AI Tractors
    if (state.officeFleet) {
      for (const ft of state.officeFleet) {
        if (ft.model === state.truck.model) continue; // Currently driving this one
        this.drawShuntTruck(ctx, ft, isDark, is3D);
        // Clickable nameplate badge
        ctx.save();
        const label = ft.label;
        const bw = Math.max(78, label.length * 7.8);
        ctx.fillStyle = "rgba(13, 71, 161, 0.90)";
        ctx.strokeStyle = "#ffca28";
        ctx.lineWidth = 1.5;
        ctx.fillRect(ft.x - bw / 2, ft.y + 84, bw, 19);
        ctx.strokeRect(ft.x - bw / 2, ft.y + 84, bw, 19);
        ctx.fillStyle = "#ffca28";
        ctx.font = "800 10px Arial";
        ctx.textAlign = "center";
        ctx.fillText(label, ft.x, ft.y + 97);
        ctx.restore();
      }
    }
    this.drawShuntTruck(ctx, state.truck, isDark, is3D);
    for (const ai of aiList) {
      this.drawRoadTractor(ctx, ai, isDark, is3D);
    }
    if (WW.StreetTraffic) {
      for (const car of WW.StreetTraffic.getAll()) {
        this.drawStreetVehicle(ctx, car, isDark, is3D);
      }
    }

    // 7.5 Draw Flashing Tractor Backup Light UNDER the trailer chassis when reversing (if enabled)
    const revFlashOn = Math.floor(Date.now() / 320) % 2 === 0;
    if (state.backupLightsOn !== false && state.truck.speed < -0.05 && revFlashOn) {
      this.drawRearLightGlow(ctx, state.truck.x, state.truck.y, state.truck.angle, WW.Physics.getTruckSpec(state.truck).rearOffset, true);
    }

    // 8. Draw Trailers ON TOP of truck fifth wheel
    for (const tr of state.trailers) {
      const isMissionTarget = state.mission && state.mission.trailerId === tr.id;
      this.drawTrailer(ctx, tr, isMissionTarget, isDark, is3D);
    }

    // 9. Draw Coiled Air Brake & Light Cables once hooked up
    if (state.truck.coupledTrailerId) {
      const tr = state.trailers.find((t) => t.id === state.truck.coupledTrailerId);
      if (tr) this.drawCables(ctx, state.truck, tr, WW.Physics.getTruckSpec(state.truck).cabBackOffset);
    }
    for (const ai of aiList) {
      if (ai.trailerId) {
        const tr = state.trailers.find((t) => t.id === ai.trailerId);
        if (tr) this.drawCables(ctx, ai, tr, -10);
      }
    }

    // 10. Draw Perimeter Light Posts
    this.drawLightPosts(ctx, isDark);

    // 11. Draw Diesel Exhaust Smoke ON TOP
    this.drawSmoke(ctx);

    // 12. Dusk (Almost Dark) / Night Overlay + Fading Headlights + Perimeter Soft Lights
    if (isDark) {
      this.drawNightLighting(ctx, state, aiList);
    }
  },

  // Beginner Backup Guide Lasers:
  // Shown ONLY on the coupled trailer when backing up — predicts the exact curved path of both rear trailer corners!
  drawBackupLasers(ctx, state) {
    const truck = state.truck;
    const isBackingUp = truck.speed < -0.01 || (truck.speedNotch || 0) < 0;
    if (!isBackingUp || !truck.coupledTrailerId) return;

    const coupledTr = state.trailers.find((t) => t.id === truck.coupledTrailerId);
    if (!coupledTr) return;

    const spec = WW.Physics.getTruckSpec(truck);
    const wb = spec.wheelbase || 78;
    const fwOff = spec.fifthWheelOffset;
    const trCfg = WW.Config.TRAILER;
    const trHalfL = trCfg.length / 2;
    const trHalfW = trCfg.width / 2;
    const steer = truck.steer || 0;

    // Simulate articulated tractor + trailer backing up (subtle, compact ~140px guide arc)
    const steps = 14;
    const stepDist = 10; // ~140px subtle reverse guide
    const leftPts = [];
    const rightPts = [];

    let tx = truck.x;
    let ty = truck.y;
    let ta = truck.angle;
    let trx = coupledTr.x;
    let try_ = coupledTr.y;
    let tra = coupledTr.angle;

    // Starting points at rear-left & rear-right corners of trailer
    leftPts.push({
      x: trx - Math.cos(tra) * trHalfL - Math.sin(tra) * (-trHalfW),
      y: try_ - Math.sin(tra) * trHalfL + Math.cos(tra) * (-trHalfW)
    });
    rightPts.push({
      x: trx - Math.cos(tra) * trHalfL - Math.sin(tra) * trHalfW,
      y: try_ - Math.sin(tra) * trHalfL + Math.cos(tra) * trHalfW
    });

    for (let i = 0; i < steps; i++) {
      // Step tractor backward
      const dAng = (-stepDist / wb) * Math.tan(steer);
      ta = WW.Physics.normalizeAngle(ta + dAng);
      tx -= Math.cos(ta) * stepDist;
      ty -= Math.sin(ta) * stepDist;

      // Step articulated trailer from new fifth-wheel position
      const fwX = tx + Math.cos(ta) * fwOff;
      const fwY = ty + Math.sin(ta) * fwOff;
      const axX = trx + Math.cos(tra) * trCfg.axleOffset;
      const axY = try_ + Math.sin(tra) * trCfg.axleOffset;

      let nextTra = Math.atan2(fwY - axY, fwX - axX);
      const diff = WW.Physics.normalizeAngle(nextTra - ta);
      if (Math.abs(diff) > 1.24) break; // Stop laser at jackknife limit

      tra = nextTra;
      trx = fwX - Math.cos(tra) * trCfg.kingpinOffset;
      try_ = fwY - Math.sin(tra) * trCfg.kingpinOffset;

      leftPts.push({
        x: trx - Math.cos(tra) * trHalfL - Math.sin(tra) * (-trHalfW),
        y: try_ - Math.sin(tra) * trHalfL + Math.cos(tra) * (-trHalfW)
      });
      rightPts.push({
        x: trx - Math.cos(tra) * trHalfL - Math.sin(tra) * trHalfW,
        y: try_ - Math.sin(tra) * trHalfL + Math.cos(tra) * trHalfW
      });
    }

    ctx.save();
    for (const pts of [leftPts, rightPts]) {
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }

      // Subtle outer glow
      ctx.strokeStyle = "rgba(255, 202, 40, 0.16)";
      ctx.lineWidth = 3.8;
      ctx.setLineDash([]);
      ctx.stroke();

      // Clean, understated dashed gold guide line
      ctx.strokeStyle = "rgba(255, 238, 88, 0.78)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  },

  drawStreetVehicle(ctx, car, isDark, is3D) {
    const hl = car.len / 2;
    const hw = car.wid / 2;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // 3D ground shadow
    if (is3D) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(-hl + 4, -hw + 5, car.len, car.wid);
    }

    // Main body
    ctx.fillStyle = car.color;
    ctx.strokeStyle = "#1c262f";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-hl, -hw, car.len, car.wid, 4);
    ctx.fill();
    ctx.stroke();

    // Windshield & cabin roof / pickup bed
    if (car.kind === "pickup") {
      // Dark truck bed at rear
      ctx.fillStyle = "#263238";
      ctx.fillRect(-hl + 3, -hw + 3, car.len * 0.42, car.wid - 6);
      // Front windshield
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(hl * 0.22, -hw + 3, 7, car.wid - 6);
    } else if (car.kind === "van") {
      // Long cargo roof
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(-hl + 4, -hw + 3, car.len * 0.72, car.wid - 6);
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(hl - 10, -hw + 3, 6, car.wid - 6);
    } else {
      // Sedan / SUV windshields
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(hl * 0.22, -hw + 3, 7, car.wid - 6);
      ctx.fillRect(-hl * 0.58, -hw + 3.5, 5, car.wid - 7);
    }

    // Headlights
    ctx.fillStyle = isDark ? "#ffffff" : "#fff59d";
    ctx.fillRect(hl - 2, -hw + 2.5, 3, 4.5);
    ctx.fillRect(hl - 2, hw - 7, 3, 4.5);

    // Tail lights (brighter red when braking!)
    ctx.fillStyle = car.braking ? "#ff1744" : "#b71c1c";
    ctx.fillRect(-hl - 1, -hw + 2.5, 2.5, 4.5);
    ctx.fillRect(-hl - 1, hw - 7, 2.5, 4.5);

    ctx.restore();
  },

  drawTwoWayStreet(ctx, H, gate) {
    const road = WW.Config.ROAD || { xStart: 2400, width: 260, southLaneX: 2472, northLaneX: 2588 };
    const rx = road.xStart;
    const rw = road.width;
    const midX = rx + rw / 2;

    ctx.save();
    // Paved asphalt road bed
    ctx.fillStyle = "#2f353b";
    ctx.fillRect(rx, 0, rw, H);

    // Paved driveway apron connecting the street into the Main Gate
    ctx.fillRect(rx - 32, gate.y - 72, 34, 144);

    // Subtle shoulder strips
    ctx.fillStyle = "#454d55";
    ctx.fillRect(rx, 0, 14, gate.y - 72);
    ctx.fillRect(rx, gate.y + 72, 14, H - (gate.y + 72));
    ctx.fillRect(rx + rw - 14, 0, 14, H);

    // Solid white outer edge lines (broken at Main Gate driveway)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx + 16, 0); ctx.lineTo(rx + 16, gate.y - 72);
    ctx.moveTo(rx + 16, gate.y + 72); ctx.lineTo(rx + 16, H);
    ctx.moveTo(rx + rw - 16, 0); ctx.lineTo(rx + rw - 16, H);
    ctx.stroke();

    // Double yellow center divider (broken with dashed turn opening at Main Gate)
    ctx.strokeStyle = "#ffca28";
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Above gate
    ctx.moveTo(midX - 4, 0); ctx.lineTo(midX - 4, gate.y - 76);
    ctx.moveTo(midX + 4, 0); ctx.lineTo(midX + 4, gate.y - 76);
    // Below gate
    ctx.moveTo(midX - 4, gate.y + 76); ctx.lineTo(midX - 4, H);
    ctx.moveTo(midX + 4, gate.y + 76); ctx.lineTo(midX + 4, H);
    ctx.stroke();

    // Dashed yellow turn-zone across gate entrance
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(midX, gate.y - 72);
    ctx.lineTo(midX, gate.y + 72);
    ctx.stroke();
    ctx.setLineDash([]);

    // White painted lane directional arrows (↑ Northbound right lane, ↓ Southbound left lane)
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    for (let ay = 180; ay < H - 100; ay += 280) {
      if (Math.abs(ay - gate.y) < 110) continue;
      // Northbound arrow (↑)
      ctx.beginPath();
      ctx.moveTo(road.northLaneX, ay - 22);
      ctx.lineTo(road.northLaneX - 11, ay - 4);
      ctx.lineTo(road.northLaneX - 4, ay - 4);
      ctx.lineTo(road.northLaneX - 4, ay + 20);
      ctx.lineTo(road.northLaneX + 4, ay + 20);
      ctx.lineTo(road.northLaneX + 4, ay - 4);
      ctx.lineTo(road.northLaneX + 11, ay - 4);
      ctx.closePath();
      ctx.fill();

      // Southbound arrow (↓)
      ctx.beginPath();
      ctx.moveTo(road.southLaneX, ay + 22);
      ctx.lineTo(road.southLaneX - 11, ay + 4);
      ctx.lineTo(road.southLaneX - 4, ay + 4);
      ctx.lineTo(road.southLaneX - 4, ay - 20);
      ctx.lineTo(road.southLaneX + 4, ay - 20);
      ctx.lineTo(road.southLaneX + 4, ay + 4);
      ctx.lineTo(road.southLaneX + 11, ay + 4);
      ctx.closePath();
      ctx.fill();
    }

    // White painted STOP BARS at the Main Gate traffic signal intersection
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    // Southbound stop bar (above gate)
    ctx.fillRect(rx + 18, gate.y - 104, midX - rx - 24, 6);
    // Northbound stop bar (below gate)
    ctx.fillRect(midX + 6, gate.y + 110, (rx + rw - 18) - (midX + 6), 6);

    // Automatic Gate/Road Traffic Signal Lights (turns RED when a semi-truck is turning at the gate!)
    const sig = WW.StreetTraffic ? WW.StreetTraffic.getSignalState() : "green";
    const isRed = sig === "red";
    const drawSignalHead = (sx, sy) => {
      // Pole & housing
      ctx.fillStyle = "#263238";
      ctx.strokeStyle = "#cfd8dc";
      ctx.lineWidth = 1.5;
      ctx.fillRect(sx - 9, sy - 16, 18, 32);
      ctx.strokeRect(sx - 9, sy - 16, 18, 32);

      // Red lamp (top)
      ctx.beginPath();
      ctx.arc(sx, sy - 7, 5, 0, Math.PI * 2);
      ctx.fillStyle = isRed ? "#ff1744" : "#4a1414";
      if (isRed) { ctx.shadowColor = "#ff1744"; ctx.shadowBlur = 12; }
      ctx.fill();
      ctx.shadowBlur = 0;

      // Green lamp (bottom)
      ctx.beginPath();
      ctx.arc(sx, sy + 7, 5, 0, Math.PI * 2);
      ctx.fillStyle = !isRed ? "#00e676" : "#0e3b24";
      if (!isRed) { ctx.shadowColor = "#00e676"; ctx.shadowBlur = 10; }
      ctx.fill();
      ctx.shadowBlur = 0;
    };

    // Signal post for Southbound lane (west shoulder above gate) & Northbound lane (east shoulder below gate)
    drawSignalHead(rx + 6, gate.y - 104);
    drawSignalHead(rx + rw - 6, gate.y + 112);

    ctx.restore();
  },

  drawPerimeterFence(ctx, W, H, gate) {
    const pad = 16;
    const gateTop = gate.y - 74;
    const gateBot = gate.y + 74;

    ctx.save();
    // Fence wire rails
    ctx.strokeStyle = "#37474f";
    ctx.lineWidth = 4;
    ctx.beginPath();
    // North fence
    ctx.moveTo(pad, pad); ctx.lineTo(W - pad, pad);
    // West fence
    ctx.moveTo(pad, pad); ctx.lineTo(pad, H - pad);
    // South fence
    ctx.moveTo(pad, H - pad); ctx.lineTo(W - pad, H - pad);
    // East fence (above gate & below gate)
    ctx.moveTo(W - pad, pad); ctx.lineTo(W - pad, gateTop);
    ctx.moveTo(W - pad, gateBot); ctx.lineTo(W - pad, H - pad);
    ctx.stroke();

    // Inner metallic chain-link highlight
    ctx.strokeStyle = "#90a4ae";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Steel fence posts every 90px
    ctx.fillStyle = "#263238";
    for (let x = pad; x <= W - pad; x += 90) {
      ctx.fillRect(x - 3, pad - 3, 6, 6);
      ctx.fillRect(x - 3, H - pad - 3, 6, 6);
    }
    for (let y = pad; y <= H - pad; y += 90) {
      ctx.fillRect(pad - 3, y - 3, 6, 6);
      if (y < gateTop || y > gateBot) {
        ctx.fillRect(W - pad - 3, y - 3, 6, 6);
      }
    }
    // Heavy gate pillars
    ctx.fillStyle = "#ffca28";
    ctx.fillRect(W - pad - 5, gateTop - 5, 10, 10);
    ctx.fillRect(W - pad - 5, gateBot - 5, 10, 10);
    ctx.restore();
  },

  drawShuntTruck(ctx, truck, isDark, is3D) {
    if (truck.model === "peterbilt" || truck.model === "white" || truck.model === "scania") {
      this.drawPlayerDoubleAxle(ctx, truck, isDark, is3D);
      return;
    }
    const spec = WW.Physics.getTruckSpec(truck);
    const { length, width } = spec;
    ctx.save();
    ctx.translate(truck.x, truck.y);
    ctx.rotate(truck.angle);

    // Longer rear frame rails & diamond-plate catwalk behind cab
    ctx.fillStyle = "#263238";
    ctx.fillRect(-length / 2, -width / 2 + 6, length * 0.64, width - 12);
    ctx.fillStyle = "#455a64";
    ctx.fillRect(-8, -width / 2 + 8, 22, width - 16);

    // Mudflaps & rear bumper
    ctx.fillStyle = "#111111";
    ctx.fillRect(-length / 2 - 2, -width / 2 + 4, 3, 10);
    ctx.fillRect(-length / 2 - 2, width / 2 - 14, 3, 10);

    // Fifth wheel plate + locking jaws (well behind cabin)
    ctx.fillStyle = "#607d8b";
    ctx.beginPath();
    ctx.arc(spec.fifthWheelOffset, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#263238";
    ctx.beginPath();
    ctx.arc(spec.fifthWheelOffset, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Single rear drive axle dual tires
    ctx.fillStyle = "#111111";
    ctx.fillRect(-length / 2 + 8, -width / 2 - 3, 19, 7);
    ctx.fillRect(-length / 2 + 8, width / 2 - 4, 19, 7);

    // Front steer tires (rotate with steering)
    ctx.save();
    ctx.translate(length / 2 - 20, -width / 2 - 1);
    ctx.rotate(truck.steer);
    ctx.fillRect(-8, -3, 17, 6.5);
    ctx.restore();

    ctx.save();
    ctx.translate(length / 2 - 20, width / 2 + 1);
    ctx.rotate(truck.steer);
    ctx.fillRect(-8, -3.5, 17, 6.5);
    ctx.restore();

    // Side fuel tank & air brake reservoirs
    ctx.fillStyle = "#90a4ae";
    ctx.fillRect(-6, -width / 2 - 1, 18, 4.5);
    ctx.fillRect(-6, width / 2 - 3.5, 18, 4.5);

    // Shunt Cab (positioned forward for clear hookup space behind cab)
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0d47a1";
    ctx.lineWidth = 2.5;
    ctx.fillRect(14, -width / 2 + 2, length / 2 - 14, width - 4);
    ctx.strokeRect(14, -width / 2 + 2, length / 2 - 14, width - 4);

    // Blue roof stripe & roof AC unit
    ctx.fillStyle = "#1565c0";
    ctx.fillRect(20, -width / 2 + 7, 18, width - 14);
    ctx.fillStyle = "#e3f2fd";
    ctx.fillRect(23, -7, 10, 14);

    // Flashing Amber Roof Strobe Beacon
    const strobeOn = Math.floor(Date.now() / 260) % 2 === 0;
    ctx.fillStyle = strobeOn ? "#ffab00" : "#ff6f00";
    ctx.beginPath();
    ctx.arc(18, -10, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Chrome Vertical Exhaust Stack behind cab (right side)
    ctx.fillStyle = "#cfd8dc";
    ctx.strokeStyle = "#37474f";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(6, 16, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // West-Coast Side Mirrors on arms
    ctx.strokeStyle = "#cfd8dc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, -width / 2 + 2);
    ctx.lineTo(41, -width / 2 - 6);
    ctx.moveTo(38, width / 2 - 2);
    ctx.lineTo(41, width / 2 + 6);
    ctx.stroke();

    // Windshield & Front Grille
    ctx.fillStyle = "#81d4fa";
    ctx.fillRect(42, -width / 2 + 5, 9, width - 10);
    ctx.fillStyle = "#37474f";
    ctx.fillRect(length / 2 - 2, -width / 2 + 8, 3, width - 16);

    // Headlights
    ctx.fillStyle = isDark ? "#ffffff" : "#fff59d";
    ctx.fillRect(length / 2 - 2, -width / 2 + 4, 4, 7);
    ctx.fillRect(length / 2 - 2, width / 2 - 11, 4, 7);

    // Always-visible Rear Red Tail Lights + Bright White Reverse Lights when backing
    ctx.fillStyle = "#ff1744";
    ctx.fillRect(-length / 2 - 2, -width / 2 + 5, 3.5, 6);
    ctx.fillRect(-length / 2 - 2, width / 2 - 11, 3.5, 6);
    if (truck.speed < -0.05) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-length / 2 - 2, -width / 2 + 12, 3.5, 5);
      ctx.fillRect(-length / 2 - 2, width / 2 - 17, 3.5, 5);
    }

    ctx.restore();
  },

  drawPlayerDoubleAxle(ctx, truck, isDark, is3D) {
    const spec = WW.Physics.getTruckSpec(truck);
    const { length, width } = spec;
    const model = truck.model;

    ctx.save();
    ctx.translate(truck.x, truck.y);
    ctx.rotate(truck.angle);

    // Heavy tandem frame rails & polished aluminum catwalk
    ctx.fillStyle = "#263238";
    ctx.fillRect(-length / 2, -14, length * 0.65, 28);
    ctx.fillStyle = "#cfd8dc";
    ctx.fillRect(-14, -11, 18, 22);

    // Rear mudflaps
    ctx.fillStyle = "#111111";
    ctx.fillRect(-length / 2 - 2, -21, 3, 12);
    ctx.fillRect(-length / 2 - 2, 9, 3, 12);

    // Fifth wheel plate + locking jaws
    ctx.fillStyle = "#607d8b";
    ctx.beginPath();
    ctx.arc(spec.fifthWheelOffset, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#263238";
    ctx.beginPath();
    ctx.arc(spec.fifthWheelOffset, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    // TANDEM (DOUBLE) Rear Drive Axles (dual tires on both axles!)
    ctx.fillStyle = "#111111";
    const ax1 = -length / 2 + 6;
    const ax2 = ax1 + 21;
    ctx.fillRect(ax1, -width / 2 - 2, 17, 7);
    ctx.fillRect(ax1, width / 2 - 5, 17, 7);
    ctx.fillRect(ax2, -width / 2 - 2, 17, 7);
    ctx.fillRect(ax2, width / 2 - 5, 17, 7);

    // Front steer tires (rotate with truck.steer)
    const steerX = length / 2 - 20;
    ctx.save();
    ctx.translate(steerX, -width / 2 + 1);
    ctx.rotate(truck.steer || 0);
    ctx.fillRect(-8, -3, 17, 6);
    ctx.restore();

    ctx.save();
    ctx.translate(steerX, width / 2 - 1);
    ctx.rotate(truck.steer || 0);
    ctx.fillRect(-8, -3, 17, 6);
    ctx.restore();

    // Polished chrome fuel tanks
    ctx.fillStyle = "#e0e0e0";
    ctx.fillRect(-8, -width / 2 - 1, 24, 5);
    ctx.fillRect(-8, width / 2 - 4, 24, 5);

    if (is3D) {
      // Ground drop shadow under double-axle rig
      ctx.fillStyle = "rgba(0, 0, 0, 0.30)";
      ctx.fillRect(-length / 2 + 6, -width / 2 + 7, length, width);
    }

    if (model === "peterbilt") {
      // PETERBILT 379 — Classic Crimson & Chrome Long-Nose Stretch-Frame Sleeper (sleeper back at x=+6)
      ctx.fillStyle = "#9a0007";
      ctx.strokeStyle = "#ffd54f";
      ctx.lineWidth = 2;
      ctx.fillRect(6, -20, 38, 40);
      ctx.strokeRect(6, -20, 38, 40);

      // Sleeper roof & gold stripe
      ctx.fillStyle = "#6a0004";
      ctx.fillRect(9, -15, 22, 30);
      ctx.fillStyle = "#ffd54f";
      ctx.fillRect(10, -4, 32, 8);

      // Dual chrome vertical stacks right behind sleeper
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#455a64";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(7, -20, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(7, 20, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Windshield + chrome visor + 5 amber clearance lights
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(37, -16, 7, 32);
      ctx.fillStyle = "#e0e0e0";
      ctx.fillRect(35, -17, 3, 34);
      ctx.fillStyle = "#ffab00";
      for (const ly of [-12, -6, 0, 6, 12]) ctx.fillRect(34, ly - 1.2, 2.5, 2.4);

      // Long classic Peterbilt nose hood
      ctx.fillStyle = "#b71c1c";
      ctx.strokeStyle = "#ffd54f";
      ctx.lineWidth = 1.5;
      ctx.fillRect(44, -14, 33, 28);
      ctx.strokeRect(44, -14, 33, 28);
      ctx.fillStyle = "#eceff1";
      ctx.fillRect(45, -1.5, 31, 3);

      // Chrome Texas bumper
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(length / 2 - 4, -20, 4.5, 40);
    } else if (model === "white") {
      // WHITE ROAD BOSS — Classic Vintage White & Charcoal Conventional (cab back at x=+4 -> ~5.5 ft gap!)
      ctx.fillStyle = "#f5f7fa";
      ctx.strokeStyle = "#37474f";
      ctx.lineWidth = 2;
      ctx.fillRect(4, -20, 36, 40);
      ctx.strokeRect(4, -20, 36, 40);

      // Classic double stripes
      ctx.fillStyle = "#455a64";
      ctx.fillRect(6, -15, 32, 5);
      ctx.fillRect(6, 10, 32, 5);

      // Single chrome stack right side
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#455a64";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(5, 20, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Windshield & 5 amber lights
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(33, -16, 7, 32);
      ctx.fillStyle = "#ffab00";
      for (const ly of [-12, -6, 0, 6, 12]) ctx.fillRect(30, ly - 1.2, 2.5, 2.4);

      // Long conventional hood
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#37474f";
      ctx.lineWidth = 1.5;
      ctx.fillRect(40, -15, 32, 30);
      ctx.strokeRect(40, -15, 32, 30);
      ctx.fillStyle = "#455a64";
      ctx.fillRect(41, -4, 30, 8);

      // Chrome bumper
      ctx.fillStyle = "#e0e0e0";
      ctx.fillRect(length / 2 - 4, -20, 4.5, 40);
    } else {
      // SCANIA R-SERIES — European Flat-Nose Cab-Over (Slate Grey & Silver, cab back at x=+14 -> ~5 ft gap!)
      ctx.fillStyle = "#455a64";
      ctx.strokeStyle = "#eceff1";
      ctx.lineWidth = 2;
      ctx.fillRect(14, -21, length / 2 - 16, 42);
      ctx.strokeRect(14, -21, length / 2 - 16, 42);

      // High-roof silver aero trim
      ctx.fillStyle = "#eceff1";
      ctx.fillRect(20, -15, 24, 30);
      ctx.fillStyle = "#37474f";
      ctx.fillRect(24, -9, 15, 18);

      // Curved wide European windshield
      ctx.fillStyle = "#81d4fa";
      ctx.fillRect(length / 2 - 13, -18, 9, 36);

      // Signature Scania grille slats
      ctx.fillStyle = "#263238";
      ctx.fillRect(length / 2 - 4, -16, 3.5, 32);
      ctx.fillStyle = "#eceff1";
      ctx.fillRect(length / 2 - 3, -12, 2, 24);
    }

    // West-Coast Side Mirrors
    ctx.strokeStyle = "#eceff1";
    ctx.lineWidth = 2;
    const mirX = model === "scania" ? length / 2 - 10 : 22;
    ctx.beginPath();
    ctx.moveTo(mirX, -20); ctx.lineTo(mirX + 4, -26);
    ctx.moveTo(mirX, 20); ctx.lineTo(mirX + 4, 26);
    ctx.stroke();

    // Headlights
    ctx.fillStyle = isDark ? "#ffffff" : "#fff59d";
    ctx.fillRect(length / 2 - 3, -17, 4, 6);
    ctx.fillRect(length / 2 - 3, 11, 4, 6);

    // Rear red tail lights + white reverse lights
    ctx.fillStyle = "#ff1744";
    ctx.fillRect(-length / 2 - 2, -16, 3.5, 6);
    ctx.fillRect(-length / 2 - 2, 10, 3.5, 6);
    if (truck.speed < -0.05) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-length / 2 - 2, -9, 3.5, 5);
      ctx.fillRect(-length / 2 - 2, 4, 3.5, 5);
    }

    ctx.restore();
  },

  drawRoadTractor(ctx, ai, isDark, is3D) {
    ctx.save();
    ctx.translate(ai.x, ai.y);
    ctx.rotate(ai.angle);

    const col = ai.color || { cab: "#1565c0", hood: "#1976d2", stripe: "#ffffff", trim: "#90caf9", roof: "#0d47a1" };

    // Rear frame rails & polished aluminum deck plate (tucks under trailer)
    ctx.fillStyle = "#263238";
    ctx.fillRect(-56, -14, 58, 28);
    ctx.fillStyle = "#cfd8dc";
    ctx.fillRect(-16, -11, 14, 22);

    // Rear mudflaps with chrome weights
    ctx.fillStyle = "#111111";
    ctx.fillRect(-57, -21, 3, 12);
    ctx.fillRect(-57, 9, 3, 12);

    // Fifth wheel plate + jaws
    ctx.fillStyle = "#607d8b";
    ctx.beginPath();
    ctx.arc(-28, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    // Tandem rear drive axles (dual tires)
    ctx.fillStyle = "#111111";
    ctx.fillRect(-50, -24, 17, 7);
    ctx.fillRect(-50, 17, 17, 7);
    ctx.fillRect(-29, -24, 17, 7);
    ctx.fillRect(-29, 17, 17, 7);

    // Front steer tires (visibly turn with ai.steer)
    ctx.save();
    ctx.translate(36, -21);
    ctx.rotate(ai.steer || 0);
    ctx.fillRect(-8, -3, 17, 6);
    ctx.restore();

    ctx.save();
    ctx.translate(36, 21);
    ctx.rotate(ai.steer || 0);
    ctx.fillRect(-8, -3, 17, 6);
    ctx.restore();

    // Polished chrome fuel tanks with straps
    ctx.fillStyle = "#e0e0e0";
    ctx.fillRect(-8, -23, 24, 5.5);
    ctx.fillRect(-8, 17.5, 24, 5.5);
    ctx.fillStyle = "#37474f";
    ctx.fillRect(-2, -23, 2, 5.5);
    ctx.fillRect(8, -23, 2, 5.5);
    ctx.fillRect(-2, 17.5, 2, 5.5);
    ctx.fillRect(8, 17.5, 2, 5.5);

    // Sleeper Cab body (custom show-rig paint + pinstriping)
    ctx.fillStyle = col.cab;
    ctx.strokeStyle = col.trim || "#ffffff";
    ctx.lineWidth = 2;
    ctx.fillRect(-14, -20, 38, 40);
    ctx.strokeRect(-14, -20, 38, 40);

    // Sleeper roof aero fairing & custom two-tone stripe
    ctx.fillStyle = col.roof;
    ctx.fillRect(-11, -15, 22, 30);
    ctx.fillStyle = col.stripe;
    ctx.fillRect(-10, -4, 32, 8);

    // Chrome headache rack behind sleeper
    ctx.fillStyle = "#eceff1";
    ctx.fillRect(-16, -18, 2.5, 36);

    // Dual polished chrome exhaust stacks
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#455a64";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-13, -20, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-13, 20, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chrome West-Coast mirrors
    ctx.strokeStyle = "#eceff1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, -20);
    ctx.lineTo(22, -26);
    ctx.moveTo(18, 20);
    ctx.lineTo(22, 26);
    ctx.stroke();

    // Windshield + Chrome Sun Visor
    ctx.fillStyle = "#81d4fa";
    ctx.fillRect(17, -16, 7, 32);
    ctx.fillStyle = "#e0e0e0";
    ctx.fillRect(15, -17, 3, 34);

    // 5 Amber Cab Roof Clearance Lights (chicken lights!)
    ctx.fillStyle = "#ffab00";
    for (const ly of [-12, -6, 0, 6, 12]) {
      ctx.fillRect(14, ly - 1.2, 2.5, 2.4);
    }

    // Long-nose classic hood + center chrome trim
    ctx.fillStyle = col.hood;
    ctx.strokeStyle = col.trim || "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.fillRect(24, -14, 28, 28);
    ctx.strokeRect(24, -14, 28, 28);
    ctx.fillStyle = col.stripe;
    ctx.fillRect(25, -4, 26, 8);
    ctx.fillStyle = "#eceff1";
    ctx.fillRect(25, -1, 26, 2);

    // Heavy Chrome Texas Bumper & Dual Headlights
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(52, -20, 4.5, 40);
    ctx.fillStyle = isDark ? "#ffffff" : "#fff59d";
    ctx.fillRect(52, -17, 4.5, 6);
    ctx.fillRect(52, 11, 4.5, 6);

    // Rear red tail lights + white reverse lights
    ctx.fillStyle = "#ff1744";
    ctx.fillRect(-57, -15, 3, 5);
    ctx.fillRect(-57, 10, 3, 5);
    if (ai.speed < -0.05) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-57, -9, 3, 4);
      ctx.fillRect(-57, 5, 3, 4);
    }

    // Flashing Amber Turn Signals (Front & Rear corner + soft glow!)
    if (ai.turnSignal && Math.floor(Date.now() / 280) % 2 === 0) {
      const sy = ai.turnSignal === "left" ? -19 : 19;
      ctx.fillStyle = "#ffab00";
      ctx.shadowColor = "#ffab00";
      ctx.shadowBlur = 10;
      // Front corner turn signal
      ctx.beginPath();
      ctx.arc(52, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Rear corner turn signal
      ctx.beginPath();
      ctx.arc(-55, sy, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.restore();

    // Status badges for Office Paperwork, Gate Sign-In/Out, or Dropping Trailer
    if (
      ai.state === "dropping" ||
      ai.state === "office_parked" ||
      ai.state === "gate_in_wait" ||
      ai.state === "gate_out_wait" ||
      ((ai.state === "backing" || ai.state === "pull_up") && ai.backingTip)
    ) {
      ctx.save();
      let text = "PAPERWORK";
      let bw = 82;
      let accent = "#90caf9";
      if (ai.state === "dropping") {
        text = `DROPPING #${ai.trailerNumber}`;
        bw = 106;
        accent = "#ffca28";
      } else if (ai.state === "gate_in_wait") {
        text = "SIGNING IN...";
        bw = 92;
        accent = "#69f0ae";
      } else if (ai.state === "gate_out_wait") {
        text = "SIGNING OUT...";
        bw = 96;
        accent = "#ffab40";
      } else if (ai.state === "backing" || ai.state === "pull_up") {
        text = ai.backingTip;
        bw = Math.max(120, text.length * 7.2);
        accent = "#80d8ff";
      }
      ctx.fillStyle = "rgba(13, 71, 161, 0.9)";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.fillRect(ai.x - bw / 2, ai.y - 46, bw, 19);
      ctx.strokeRect(ai.x - bw / 2, ai.y - 46, bw, 19);
      ctx.fillStyle = accent;
      ctx.font = "800 10px Arial";
      ctx.textAlign = "center";
      ctx.fillText(text, ai.x, ai.y - 33);
      ctx.restore();
    }
  },

  drawTrailer(ctx, tr, isTarget, isNight, is3D) {
    const { length, width } = WW.Config.TRAILER;
    ctx.save();
    ctx.translate(tr.x, tr.y);
    ctx.rotate(tr.angle);

    // 3D Ground Shadow + Extruded Side Wall Depth
    if (is3D) {
      // Transform world-space South-East shadow offset (+9, +11) into trailer-local coordinates
      const cosA = Math.cos(-tr.angle);
      const sinA = Math.sin(-tr.angle);
      const shX = 9 * cosA - 11 * sinA;
      const shY = 9 * sinA + 11 * cosA;
      ctx.fillStyle = "rgba(0, 0, 0, 0.30)";
      ctx.fillRect(-length / 2 + shX, -width / 2 + shY, length, width);

      // Subtle 3D lower body wall (shifted toward shadow side so roof sits elevated)
      ctx.fillStyle = "#b0bec5";
      ctx.fillRect(-length / 2 + shX * 0.35, -width / 2 + shY * 0.35, length, width);
    }

    // Landing gear legs (visible when DOWN)
    if (tr.landingGear > 0.05) {
      const ext = tr.landingGear * 7;
      ctx.fillStyle = "#212121";
      ctx.fillRect(50, -width / 2 - ext, 8, ext + 2);
      ctx.fillRect(50, width / 2 - 2, 8, ext + 2);
    }

    // Main trailer roof (Color-blind friendly crisp Silver-White & Charcoal/Slate Grey)
    ctx.fillStyle = "#f0f2f4";
    ctx.strokeStyle = isTarget ? "#ffca28" : "#37474f";
    ctx.lineWidth = isTarget ? 4.5 : 2.5;
    ctx.fillRect(-length / 2, -width / 2, length, width);
    ctx.strokeRect(-length / 2, -width / 2, length, width);

    // Slate grey side stripes (high contrast, zero blue blur)
    ctx.fillStyle = "#546e7a";
    ctx.fillRect(-length / 2 + 5, -width / 2 + 2, length - 10, 5);
    ctx.fillRect(-length / 2 + 5, width / 2 - 7, length - 10, 5);

    // Roof ribs for extra realism
    ctx.strokeStyle = "rgba(55, 71, 79, 0.16)";
    ctx.lineWidth = 1.5;
    for (let rx = -length / 2 + 24; rx < length / 2 - 36; rx += 22) {
      ctx.beginPath();
      ctx.moveTo(rx, -width / 2 + 7);
      ctx.lineTo(rx, width / 2 - 7);
      ctx.stroke();
    }

    // Front-Nose Hookup Plate (Blue Service Air, Black 7-Way Lights, Red Emergency Air + Document Tube)
    ctx.fillStyle = "#b0bec5";
    ctx.fillRect(length / 2 - 2, -13, 4, 26);
    // Blue Service glad-hand (left)
    ctx.fillStyle = "#2979ff";
    ctx.fillRect(length / 2, -11, 3.5, 5);
    // Black 7-way electrical socket (center)
    ctx.fillStyle = "#111111";
    ctx.fillRect(length / 2, -3, 4, 6);
    // Red Emergency glad-hand (right)
    ctx.fillStyle = "#ff1744";
    ctx.fillRect(length / 2, 6, 3.5, 5);
    // Round black document holder tube (far right)
    ctx.fillStyle = "#263238";
    ctx.beginPath();
    ctx.arc(length / 2 + 1, 16, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Trailer XXX Number on front top
    ctx.save();
    ctx.translate(length / 2 - 30, 0);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#263238";
    ctx.font = "900 17px Arial";
    ctx.textAlign = "center";
    ctx.fillText(tr.number, 0, 6);
    ctx.restore();

    // Rear swing doors (open when at dock & unhooked)
    const doorAng = tr.doorsOpen * 2.1;
    ctx.strokeStyle = "#37474f";
    ctx.lineWidth = 3.5;
    ctx.save();
    ctx.translate(-length / 2, -width / 2);
    ctx.rotate(-doorAng);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, width / 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(-length / 2, width / 2);
    ctx.rotate(doorAng);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -width / 2);
    ctx.stroke();
    ctx.restore();

    // Full DOT Trailer Marker & Tail Lights — ON when hooked up, OFF when unhooked!
    if (tr.lightsOn) {
      // Back top: 3 centered red ICC identification lights + 2 rear corner red marker lights
      ctx.fillStyle = "#ff1744";
      ctx.fillRect(-length / 2 - 2.5, -width / 2 + 2, 4.5, 6);
      ctx.fillRect(-length / 2 - 2.5, width / 2 - 8, 4.5, 6);
      for (const iy of [-7, 0, 7]) {
        ctx.fillRect(-length / 2 - 2, iy - 1.5, 4, 3);
      }

      // Middle on each side: Amber mid-body marker/turn lights
      ctx.fillStyle = "#ffab00";
      ctx.fillRect(-4, -width / 2 - 2.5, 8, 3.5);
      ctx.fillRect(-4, width / 2 - 1, 8, 3.5);

      // Front on each side: Amber front corner clearance lights
      ctx.fillRect(length / 2 - 10, -width / 2 - 2.5, 8, 3.5);
      ctx.fillRect(length / 2 - 10, width / 2 - 1, 8, 3.5);
    }

    ctx.restore();
  },

  drawCables(ctx, truck, tr, cabBackOffset) {
    const offBack = cabBackOffset !== undefined ? cabBackOffset : 12;
    const cosT = Math.cos(truck.angle);
    const sinT = Math.sin(truck.angle);
    const cosR = Math.cos(tr.angle);
    const sinR = Math.sin(tr.angle);

    const colors = ["#ff1744", "#2979ff", "#111111"]; // Red (Emergency Air), Blue (Service Air), Black (7-way Lights)
    colors.forEach((col, idx) => {
      const lat = (idx - 1) * 6;
      const sx = truck.x + cosT * offBack - sinT * lat;
      const sy = truck.y + sinT * offBack + cosT * lat;
      const ex = tr.x + cosR * (WW.Config.TRAILER.length / 2) - sinR * lat;
      const ey = tr.y + sinR * (WW.Config.TRAILER.length / 2) + cosR * lat;
      const mx = (sx + ex) * 0.5 - sinT * (lat * 0.5);
      const my = (sy + ey) * 0.5 + cosT * (lat * 0.5);

      ctx.strokeStyle = col;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      // Glad-hand connector dot on trailer nose
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  },

  drawLightPosts(ctx, isDark) {
    for (const p of WW.Config.LIGHT_POSTS) {
      ctx.save();
      ctx.fillStyle = "#546e7a";
      ctx.strokeStyle = "#263238";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? "#fff9c4" : "#cfd8dc";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  },

  drawHeadlightBeam(ctx, x, y, angle, frontOffset, range, spread) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Smooth linear-style radial fade toward the far end of the beam
    const grad = ctx.createLinearGradient(frontOffset, 0, frontOffset + range, 0);
    grad.addColorStop(0.0, "rgba(255, 250, 210, 0.30)");
    grad.addColorStop(0.35, "rgba(255, 246, 195, 0.14)");
    grad.addColorStop(0.72, "rgba(255, 242, 175, 0.04)");
    grad.addColorStop(1.0, "rgba(255, 242, 175, 0.0)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(frontOffset, -14);
    ctx.lineTo(frontOffset + range, -spread);
    ctx.lineTo(frontOffset + range, spread);
    ctx.lineTo(frontOffset, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  drawRearLightGlow(ctx, x, y, angle, rearOffset, isReversing) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Soft red tail glow
    const rGrad = ctx.createRadialGradient(-rearOffset, 0, 4, -rearOffset - 22, 0, 58);
    rGrad.addColorStop(0, "rgba(255, 30, 50, 0.42)");
    rGrad.addColorStop(1, "rgba(255, 30, 50, 0.0)");
    ctx.fillStyle = rGrad;
    ctx.beginPath();
    ctx.arc(-rearOffset - 10, 0, 58, 0, Math.PI * 2);
    ctx.fill();

    // Bright white backup light cone when reversing
    if (isReversing) {
      const wGrad = ctx.createLinearGradient(-rearOffset, 0, -rearOffset - 135, 0);
      wGrad.addColorStop(0, "rgba(255, 255, 255, 0.46)");
      wGrad.addColorStop(0.5, "rgba(235, 248, 255, 0.16)");
      wGrad.addColorStop(1, "rgba(235, 248, 255, 0.0)");
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.moveTo(-rearOffset, -12);
      ctx.lineTo(-rearOffset - 135, -52);
      ctx.lineTo(-rearOffset - 135, 52);
      ctx.lineTo(-rearOffset, 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  },

  drawNightLighting(ctx, state, aiList) {
    const { WORLD_W, WORLD_H } = WW.Config;
    const isNight = state.lightMode === "night";

    // 1. Dusk ("almost dark") vs Full Night wash
    ctx.save();
    ctx.fillStyle = isNight ? "rgba(6, 14, 30, 0.62)" : "rgba(18, 26, 48, 0.36)";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 2. Additive light beams (Headlights, Rear Lights & Soft Perimeter Posts)
    ctx.globalCompositeOperation = "screen";

    // Shunt truck headlights (and rear glow only when bobtail; when coupled, backup light shines under trailer)
    this.drawHeadlightBeam(ctx, state.truck.x, state.truck.y, state.truck.angle, WW.Physics.getTruckSpec(state.truck).frontOffset, 390, 125);
    if (!state.truck.coupledTrailerId) {
      this.drawRearLightGlow(ctx, state.truck.x, state.truck.y, state.truck.angle, WW.Physics.getTruckSpec(state.truck).rearOffset, state.backupLightsOn !== false && state.truck.speed < -0.05 && (Math.floor(Date.now() / 320) % 2 === 0));
    }

    // Coupled trailer rear tail & backup glow
    if (state.truck.coupledTrailerId) {
      const tr = state.trailers.find((t) => t.id === state.truck.coupledTrailerId);
      if (tr) {
        this.drawRearLightGlow(ctx, tr.x, tr.y, tr.angle, WW.Config.TRAILER.length / 2, state.backupLightsOn !== false && state.truck.speed < -0.05 && (Math.floor(Date.now() / 320) % 2 === 0));
      }
    }

    // Outside street car headlights at dusk/night
    if (WW.StreetTraffic) {
      for (const car of WW.StreetTraffic.getAll()) {
        this.drawHeadlightBeam(ctx, car.x, car.y, car.angle, car.len / 2, 180, 52);
      }
    }

    // AI road tractor headlights & rear lights (on trailer rear if coupled, tractor rear if bobtail)
    for (const ai of aiList) {
      this.drawHeadlightBeam(ctx, ai.x, ai.y, ai.angle, 52, 360, 115);
      if (ai.trailerId) {
        const tr = state.trailers.find((t) => t.id === ai.trailerId);
        if (tr) {
          this.drawRearLightGlow(ctx, tr.x, tr.y, tr.angle, WW.Config.TRAILER.length / 2, ai.speed < -0.05);
        }
      } else {
        this.drawRearLightGlow(ctx, ai.x, ai.y, ai.angle, 52, ai.speed < -0.05);
      }
    }

    // Warm overhead lights at the top of each Warehouse Dock Door (D1-D10)
    const doorAlpha = isNight ? 0.28 : 0.18;
    for (const stall of state.stalls) {
      if (stall.type !== "dock") continue;
      const dg = ctx.createRadialGradient(stall.doorX, stall.doorY + 6, 4, stall.doorX, stall.doorY + 24, 95);
      dg.addColorStop(0, `rgba(255, 240, 185, ${doorAlpha})`);
      dg.addColorStop(1, "rgba(255, 230, 150, 0.0)");
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(stall.doorX, stall.doorY + 24, 95, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm pools of light from every perimeter light post
    const postAlpha = isNight ? 0.24 : 0.16;
    for (const p of WW.Config.LIGHT_POSTS) {
      const g = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, 240);
      g.addColorStop(0, `rgba(255, 232, 170, ${postAlpha})`);
      g.addColorStop(0.55, `rgba(255, 224, 150, ${postAlpha * 0.35})`);
      g.addColorStop(1, "rgba(255, 220, 140, 0.0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 240, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  },

  drawSteerWidget(ctx, w, h, truck) {
    ctx.clearRect(0, 0, w, h);

    // Subtle dark asphalt backdrop
    ctx.fillStyle = "#1a2634";
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2 + 4;
    const steer = truck.steer || 0;
    const deg = Math.round((steer * 180) / Math.PI);
    const isStraight = Math.abs(deg) <= 1;

    // Straight-ahead reference centerline
    ctx.strokeStyle = isStraight ? "rgba(0, 230, 118, 0.55)" : "rgba(255, 255, 255, 0.20)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, 8);
    ctx.lineTo(cx, h - 22);
    ctx.stroke();
    ctx.setLineDash([]);

    // Front chassis frame & bumper outline
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.strokeStyle = "#90caf9";
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx - 24, cy - 34, 48, 56);
    ctx.strokeRect(cx - 24, cy - 34, 48, 56);

    // Front axle bar
    ctx.strokeStyle = "#cfd8dc";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy - 4);
    ctx.lineTo(cx + 42, cy - 4);
    ctx.stroke();

    // Draw Left & Right Front Steer Tires (exaggerated slightly for instant readability? No, exact angle is already +/-32 deg and very clear!)
    const tireOffsets = [-42, 42];
    for (const ox of tireOffsets) {
      ctx.save();
      ctx.translate(cx + ox, cy - 4);
      ctx.rotate(steer);

      // Tire body
      ctx.fillStyle = "#111111";
      ctx.strokeStyle = isStraight ? "#00e676" : "#ffca28";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-10, -24, 20, 48, 4);
      ctx.fill();
      ctx.stroke();

      // Tire tread grooves
      ctx.strokeStyle = "#455a64";
      ctx.lineWidth = 1.5;
      for (let ty = -16; ty <= 16; ty += 8) {
        ctx.beginPath();
        ctx.moveTo(-7, ty);
        ctx.lineTo(7, ty);
        ctx.stroke();
      }

      // Direction arrow on front of tire
      ctx.fillStyle = isStraight ? "#00e676" : "#ffca28";
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(-4, -22);
      ctx.lineTo(4, -22);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // Bottom status label
    const dirLabel = isStraight ? "STRAIGHT" : deg < 0 ? `LEFT ${Math.abs(deg)}°` : `RIGHT ${deg}°`;
    ctx.fillStyle = isStraight ? "#00e676" : "#ffca28";
    ctx.font = "800 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText(dirLabel, cx, h - 7);
  },

  drawMiniMap(ctx, mw, mh, state) {
    ctx.clearRect(0, 0, mw, mh);
    const sx = mw / WW.Config.WORLD_W;
    const sy = mh / WW.Config.WORLD_H;

    ctx.save();
    const yardW = WW.Config.YARD_EAST_X || 2384;
    ctx.fillStyle = state.floorType !== "asphalt" ? "#9e9c94" : "#455a64";
    ctx.fillRect(0, 0, yardW * sx, WW.Config.ASPHALT_SPLIT_Y * sy);
    ctx.fillStyle = "#7b7466";
    ctx.fillRect(0, WW.Config.ASPHALT_SPLIT_Y * sy, yardW * sx, mh - WW.Config.ASPHALT_SPLIT_Y * sy);
    // Two-way paved street strip on right side of mini-map
    ctx.fillStyle = "#263238";
    ctx.fillRect(yardW * sx, 0, mw - yardW * sx, mh);
    ctx.strokeStyle = "#ffca28";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo((yardW + 130) * sx, 0);
    ctx.lineTo((yardW + 130) * sx, mh);
    ctx.stroke();

    for (const tr of state.trailers) {
      ctx.fillStyle = state.mission && state.mission.trailerId === tr.id ? "#ffca28" : "#ffffff";
      ctx.fillRect(tr.x * sx - 3, tr.y * sy - 2, 6, 4);
    }

    for (const ai of WW.AITractors.getAll()) {
      ctx.fillStyle = "#29b6f6";
      ctx.beginPath();
      ctx.arc(ai.x * sx, ai.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (WW.StreetTraffic) {
      ctx.fillStyle = "#cfd8dc";
      for (const car of WW.StreetTraffic.getAll()) {
        ctx.fillRect(car.x * sx - 1.5, car.y * sy - 2, 3, 4);
      }
    }

    ctx.fillStyle = "#00e676";
    ctx.beginPath();
    ctx.arc(state.truck.x * sx, state.truck.y * sy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
};
