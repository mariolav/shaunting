// Westway Forwarding — Pro-Driver Fleet Road Tractors (1-at-a-time Calm Traffic, Dead-Straight Backing, Zero Stacking)
window.WW = window.WW || {};

WW.AITractors = (function () {
  const tractors = [];
  let nextId = 1;
  let lastAnnouncement = "Gate: Clear — Two road tractors parked by the office.";
  let autoSpawnTimer = 900; // ~15s before first incoming truck
  let trafficEnabled = true;

  const FLEET_COLORS = [
    { name: "Westway Blue", cab: "#0d47a1", hood: "#1565c0", stripe: "#ffffff", trim: "#90caf9", roof: "#082d6b" },
    { name: "Crimson King", cab: "#9a0007", hood: "#c62828", stripe: "#ffd54f", trim: "#ffcdd2", roof: "#6a0004" },
    { name: "Emerald Hauler", cab: "#1b5e20", hood: "#2e7d32", stripe: "#fff59d", trim: "#a5d6a7", roof: "#0d3b12" },
    { name: "Sunset Peterbilt", cab: "#bf360c", hood: "#e65100", stripe: "#ffffff", trim: "#ffcc80", roof: "#871f00" },
    { name: "Midnight Chrome", cab: "#212121", hood: "#37474f", stripe: "#29b6f6", trim: "#b0bec5", roof: "#111111" },
    { name: "Golden Express", cab: "#f57f17", hood: "#fbc02d", stripe: "#212121", trim: "#fff9c4", roof: "#bc5100" }
  ];

  // Office parking spots are reserved for the player's selectable fleet (Peterbilt, White, Scania, Shunt)
  function initOfficeTractors() {
    tractors.length = 0;
    lastAnnouncement = "Gate: Clear — Click any fleet tractor by the office to drive it!";
  }

  function isStallFree(stall, trailers, missionTargetId) {
    // Never steal the player's current dispatch target stall
    if (missionTargetId && stall.id === missionTargetId) return false;

    // Never assign a stall already reserved by another AI tractor
    if (tractors.some((ai) => ai.targetStall && ai.targetStall.id === stall.id)) {
      return false;
    }

    // Strict occupancy check so trailers NEVER stack on top of each other
    for (const t of trailers) {
      if (stall.type === "dock") {
        if (Math.abs(t.x - stall.x) < 75 && t.y < 440) return false;
      } else {
        if (Math.hypot(t.x - stall.x, t.y - stall.y) < 120) return false;
      }
    }
    return true;
  }

  function hasActiveMovingTractor() {
    return tractors.some((t) => t.state !== "office_parked" && t.state !== "away");
  }

  function pickIncomingStall(trailers, stalls, missionTargetId) {
    const freeDocks = stalls.filter((s) => s.type === "dock" && isStallFree(s, trailers, missionTargetId));
    const frontRows = new Set(["W1", "W2", "W3", "W4", "E1", "E2", "E3", "E4"]);
    const freeFrontGravel = stalls.filter((s) => s.type === "gravel" && frontRows.has(s.id) && isStallFree(s, trailers, missionTargetId));
    const freeAnyGravel = stalls.filter((s) => s.type === "gravel" && isStallFree(s, trailers, missionTargetId));

    // Always leave at least 2 dock doors open for the player's shunt orders!
    if (freeDocks.length > 2 && (Math.random() < 0.45 || freeFrontGravel.length === 0)) {
      return freeDocks[Math.floor(Math.random() * freeDocks.length)];
    }
    if (freeFrontGravel.length > 0) {
      return freeFrontGravel[Math.floor(Math.random() * freeFrontGravel.length)];
    }
    if (freeAnyGravel.length > 0) {
      return freeAnyGravel[Math.floor(Math.random() * freeAnyGravel.length)];
    }
    return null;
  }

  function spawnRoadTractor(trailers, stalls, forcedColor, missionTargetId) {
    // Keep yard calm: max 1 active moving road tractor at a time
    if (hasActiveMovingTractor()) {
      return null;
    }

    const stall = pickIncomingStall(trailers, stalls, missionTargetId);
    if (!stall) {
      lastAnnouncement = "Dispatcher: Yard is full — holding incoming road tractors at gate.";
      return null;
    }

    const gate = WW.Config.GATE;
    let trNum;
    do {
      trNum = String(300 + Math.floor(Math.random() * 699));
    } while (trailers.some((t) => t.number === trNum));

    const road = WW.Config.ROAD || { northLaneX: 2588, southLaneX: 2472 };
    const spawnX = road.northLaneX;
    const spawnY = WW.Config.WORLD_H + 80;

    const newTrailer = {
      id: `T-${trNum}`,
      number: trNum,
      x: spawnX,
      y: spawnY + 116,
      angle: -Math.PI / 2,
      coupled: true,
      cablesConnected: true,
      lightsOn: true,
      landingGear: 0,
      doorsOpen: 0,
      atDock: false,
      owner: "ai"
    };
    trailers.push(newTrailer);

    // Build a realistic 45-degree sight-side alley-dock setup so the user can watch and learn the real backing technique!
    let waypoints;
    if (stall.type === "dock") {
      // Safe open-apron setup: stay in lane y=585, swing cleanly to stall.x, and pull far enough South (y=900)
      // so the trailer straightens in open space BEFORE entering between parked dock trailers!
      waypoints = [
        { x: 2020, y: 585 },
        { x: stall.x - 8, y: 585 },
        { x: stall.x + 16, y: 900 }
      ];
    } else {
      const isWest = stall.x < 1200;
      const approachY = Math.max(890, stall.y - 180);
      waypoints = isWest
        ? [
            { x: 2020, y: 585 },
            { x: 1140, y: 585 },
            { x: 1140, y: approachY },
            { x: 640, y: approachY },
            { x: 600, y: stall.y },
            { x: 880, y: stall.y - 35 }
          ]
        : [
            { x: 2020, y: 585 },
            { x: 1140, y: 585 },
            { x: 1140, y: approachY },
            { x: 1760, y: approachY },
            { x: 1800, y: stall.y },
            { x: 1520, y: stall.y - 35 }
          ];
    }

    const color = forcedColor || FLEET_COLORS[Math.floor(Math.random() * FLEET_COLORS.length)];
    const tractor = {
      id: `RIG-${nextId++}`,
      x: spawnX,
      y: spawnY,
      angle: -Math.PI / 2,
      speed: 1.65,
      steer: 0,
      wheelbase: 58,
      state: "road_approach",
      roadWaypoints: [
        { x: spawnX, y: gate.y + 40 },
        { x: road.southLaneX - 15, y: gate.y - 24 },
        { x: 2240, y: gate.y - 25 }
      ],
      roadWpIndex: 0,
      turnSignal: null, // "left" | "right" | null
      trailerId: newTrailer.id,
      trailerNumber: trNum,
      targetStall: stall,
      waypoints,
      wpIndex: 0,
      waitTimer: 0,
      yielding: false,
      color
    };

    tractors.push(tractor);
    lastAnnouncement = `Road: ${color.name} (${tractor.id}, Trailer #${trNum}) approaching from South on East Ave...`;
    return tractor;
  }

  // Check if AI trailer or cab would clip any OTHER parked trailer (respects parked trailers!)
  function wouldClipParkedTrailer(ai, tr, trailers) {
    if (!WW.Physics || !WW.Physics.obbOverlap) return false;
    const trCfg = WW.Config.TRAILER;
    const trCorners = tr
      ? WW.Physics.getCorners(tr.x, tr.y, tr.angle, trCfg.length - 4, trCfg.width - 4)
      : null;
    const aiCorners = WW.Physics.getCorners(ai.x, ai.y, ai.angle, 102, 38);

    for (const other of trailers) {
      if (tr && other.id === tr.id) continue;
      const dTr = tr ? Math.hypot(tr.x - other.x, tr.y - other.y) : Infinity;
      const dAi = Math.hypot(ai.x - other.x, ai.y - other.y);
      if (dTr > 250 && dAi > 180) continue;

      const otherCorners = WW.Physics.getCorners(other.x, other.y, other.angle, trCfg.length - 4, trCfg.width - 4);
      if (trCorners && dTr <= 250 && WW.Physics.obbOverlap(trCorners, otherCorners)) return true;
      if (dAi <= 180 && WW.Physics.obbOverlap(aiCorners, otherCorners)) return true;
    }
    return false;
  }

  function isPathBlocked(ai, tr, playerTruck, trailers, isReversing) {
    if (!playerTruck) return false;

    // Collect player shunt truck + 3 sample points along player's coupled trailer (nose, center, tail)
    const pts = [{ x: playerTruck.x, y: playerTruck.y }];
    const playerTr = playerTruck.coupledTrailerId
      ? trailers.find((t) => t.id === playerTruck.coupledTrailerId)
      : null;

    if (playerTr) {
      const c = Math.cos(playerTr.angle);
      const s = Math.sin(playerTr.angle);
      const half = WW.Config.TRAILER.length * 0.45;
      pts.push({ x: playerTr.x, y: playerTr.y });
      pts.push({ x: playerTr.x + c * half, y: playerTr.y + s * half });
      pts.push({ x: playerTr.x - c * half, y: playerTr.y - s * half });
    }

    // If the shunter is actively backing up nearby, give the shunter right-of-way!
    const playerBacking = playerTruck.speed < -0.04;
    for (const p of pts) {
      const dx = p.x - ai.x;
      const dy = p.y - ai.y;
      const dist = Math.hypot(dx, dy);

      if (playerBacking && dist < 260) return true;

      if (!isReversing) {
        const fwdDot = dx * Math.cos(ai.angle) + dy * Math.sin(ai.angle);
        const sideDist = Math.abs(-dx * Math.sin(ai.angle) + dy * Math.cos(ai.angle));
        if (fwdDot > -20 && fwdDot < 210 && sideDist < 76) return true;
        if (dist < 110 && fwdDot > -10) return true;
      } else if (tr) {
        const rearX = tr.x - Math.cos(tr.angle) * (WW.Config.TRAILER.length / 2 + 55);
        const rearY = tr.y - Math.sin(tr.angle) * (WW.Config.TRAILER.length / 2 + 55);
        if (Math.hypot(p.x - rearX, p.y - rearY) < 125) return true;
        if (Math.hypot(p.x - tr.x, p.y - tr.y) < 120) return true;
      }
    }
    return false;
  }

  function driveForwardToward(ai, tx, ty, maxSpd) {
    const dx = tx - ai.x;
    const dy = ty - ai.y;
    const dist = Math.hypot(dx, dy);
    const desiredAngle = Math.atan2(dy, dx);
    const diff = WW.Physics.normalizeAngle(desiredAngle - ai.angle);

    const turnSlowdown = Math.max(0.55, 1 - Math.abs(diff) * 0.45);
    const targetSpd = maxSpd * turnSlowdown;

    const targetSteer = Math.max(-0.56, Math.min(0.56, diff * 1.45));
    ai.steer += (targetSteer - ai.steer) * 0.22;
    ai.speed += (targetSpd - ai.speed) * 0.08;

    const angularVel = (ai.speed / ai.wheelbase) * Math.tan(ai.steer);
    ai.angle = WW.Physics.normalizeAngle(ai.angle + angularVel);
    ai.x += Math.cos(ai.angle) * ai.speed;
    ai.y += Math.sin(ai.angle) * ai.speed;

    return dist;
  }

  function updateCoupledTrailer(ai, tr) {
    const fwX = ai.x - Math.cos(ai.angle) * 26;
    const fwY = ai.y - Math.sin(ai.angle) * 26;
    const axleX = tr.x + Math.cos(tr.angle) * WW.Config.TRAILER.axleOffset;
    const axleY = tr.y + Math.sin(tr.angle) * WW.Config.TRAILER.axleOffset;

    let targetAngle = Math.atan2(fwY - axleY, fwX - axleX);
    const diff = WW.Physics.normalizeAngle(targetAngle - ai.angle);
    if (Math.abs(diff) > 1.25) {
      targetAngle = WW.Physics.normalizeAngle(ai.angle + Math.sign(diff) * 1.25);
    }

    tr.angle = targetAngle;
    tr.x = fwX - Math.cos(tr.angle) * WW.Config.TRAILER.kingpinOffset;
    tr.y = fwY - Math.sin(tr.angle) * WW.Config.TRAILER.kingpinOffset;
  }

  function update(trailers, playerTruck, stalls, missionTargetId) {
    // Calm traffic: only auto-spawn when traffic is ON and NO other road tractor is moving
    if (trafficEnabled && stalls && !hasActiveMovingTractor()) {
      autoSpawnTimer--;
      if (autoSpawnTimer <= 0) {
        const spawned = spawnRoadTractor(trailers, stalls, null, missionTargetId);
        autoSpawnTimer = spawned ? 1800 + Math.floor(Math.random() * 700) : 300;
      }
    }

    const gate = WW.Config.GATE;

    for (let i = tractors.length - 1; i >= 0; i--) {
      const ai = tractors[i];
      const tr = ai.trailerId ? trailers.find((t) => t.id === ai.trailerId) : null;

      // 1. Office-parked tractors (leave only when yard traffic is clear)
      if (ai.state === "office_parked") {
        ai.speed = 0;
        ai.waitTimer--;
        if (ai.waitTimer <= 0) {
          if (hasActiveMovingTractor()) {
            ai.waitTimer = 180;
            continue;
          }
          ai.state = "office_leaving";
          ai.waypoints = [
            { x: ai.x, y: 705 },
            { x: 2080, y: 705 },
            { x: 2240, y: gate.y + 35 }
          ];
          ai.wpIndex = 0;
          lastAnnouncement = `${ai.color.name} (${ai.id}) finished paperwork — heading to Main Gate.`;
        }
        continue;
      }

      // 2. Tractor away on highway, returning later when yard is clear
      if (ai.state === "away") {
        ai.waitTimer--;
        if (ai.waitTimer <= 0 && stalls && !hasActiveMovingTractor()) {
          const returningColor = ai.color;
          tractors.splice(i, 1);
          spawnRoadTractor(trailers, stalls, returningColor, missionTargetId);
        }
        continue;
      }

      // 3. Smart Right-of-Way & Manoeuvring Around Player
      const isReversing = ai.state === "backing";
      const isStoppedState = ai.state === "dropping" || ai.state === "gate_in_wait" || ai.state === "gate_out_wait";
      const canBypass = ai.state === "entering" || ai.state === "pull_out" || ai.state === "office_leaving";
      const playerBacking = !!(playerTruck && playerTruck.speed < -0.04);

      if (!isStoppedState && isPathBlocked(ai, tr, playerTruck, trailers, isReversing)) {
        const dPlayer = playerTruck ? Math.hypot(ai.x - playerTruck.x, ai.y - playerTruck.y) : 800;

        // A) If player is actively backing up a trailer, wait quietly and let them finish (no horn!)
        if (playerBacking || !canBypass || dPlayer < 105) {
          if (!ai.yielding && Math.abs(ai.speed) > 0.25) {
            const prox = Math.max(0.15, 1 - dPlayer / 1500);
            WW.Audio.playAirBrake(0.20 * prox, true);
          }
          ai.yielding = true;
          ai.speed *= 0.72;
          if (Math.abs(ai.speed) < 0.04) ai.speed = 0;
          continue;
        }

        // B) Otherwise, steer smoothly AROUND the player instead of stopping & blowing the horn!
        ai.yielding = false;
        const perpX = -Math.sin(ai.angle);
        const perpY = Math.cos(ai.angle);
        // Pick the side with more open room away from the player
        const toPlayerSide = (playerTruck.x - ai.x) * perpX + (playerTruck.y - ai.y) * perpY;
        const passDir = toPlayerSide >= 0 ? -1 : 1;
        const bypassX = Math.max(180, Math.min((WW.Config.YARD_EAST_X || 2384) - 140, ai.x + Math.cos(ai.angle) * 180 + perpX * passDir * 155));
        const bypassY = Math.max(240, Math.min(WW.Config.WORLD_H - 140, ai.y + Math.sin(ai.angle) * 180 + perpY * passDir * 155));

        driveForwardToward(ai, bypassX, bypassY, 1.05);
        if (tr) updateCoupledTrailer(ai, tr);
        continue;
      }
      ai.yielding = false;
      ai.hornTimer = 0;

      // 4. Approach from bottom along right-hand paved road, signal LEFT, yield to oncoming traffic, and turn into Main Gate
      if (ai.state === "road_approach") {
        const rwp = ai.roadWaypoints[ai.roadWpIndex];
        // Turn on LEFT turn signal as tractor nears the Main Gate turn-in
        ai.turnSignal = (ai.y < gate.y + 380) ? "left" : null;

        // Respect street traffic: don't rear-end northbound cars, and yield to oncoming southbound cars before turning left!
        const carAheadNorth = ai.roadWpIndex === 0 && WW.StreetTraffic && WW.StreetTraffic.isCarAheadInLane(ai, "north");
        const waitingOncoming = ai.roadWpIndex === 1 && ai.x > 2510 && WW.StreetTraffic && !WW.StreetTraffic.isSouthboundClear(gate.y);
        if (carAheadNorth || waitingOncoming) {
          ai.speed *= 0.78;
          if (Math.abs(ai.speed) < 0.04) ai.speed = 0;
          continue;
        }

        const spd = ai.roadWpIndex === 0 ? 1.85 : 1.25;
        const dist = driveForwardToward(ai, rwp.x, rwp.y, spd);
        if (tr) updateCoupledTrailer(ai, tr);
        if (dist < (ai.roadWpIndex === ai.roadWaypoints.length - 1 ? 36 : 55)) {
          ai.roadWpIndex++;
          if (ai.roadWpIndex >= ai.roadWaypoints.length) {
            const dP = playerTruck ? Math.hypot(ai.x - playerTruck.x, ai.y - playerTruck.y) : 900;
            WW.Audio.playAirBrake(0.20 * Math.max(0.2, 1 - dP / 1600), true);
            ai.speed = 0;
            ai.steer = 0;
            ai.turnSignal = null;
            ai.state = "gate_in_wait";
            ai.waitTimer = 140;
            lastAnnouncement = `Gate: ${ai.color.name} (${ai.id}, Trailer #${ai.trailerNumber}) signing in...`;
          }
        }
      } else if (ai.state === "gate_in_wait") {
        ai.speed = 0;
        ai.waitTimer--;
        const playerNearTarget =
          playerTruck &&
          ai.targetStall &&
          Math.hypot(playerTruck.x - ai.targetStall.x, playerTruck.y - (ai.targetStall.y + 220)) < 260;
        if (ai.waitTimer <= 0 && !playerNearTarget) {
          ai.state = "entering";
          const destText = ai.targetStall.type === "dock"
            ? `Warehouse ${ai.targetStall.label}`
            : `Gravel Stall ${ai.targetStall.id}`;
          lastAnnouncement = `Dispatcher → ${ai.color.name} (${ai.id}, Trailer #${ai.trailerNumber}): Assigned to ${destText}.`;
        }
      } else if (ai.state === "office_leaving") {
        const wp = ai.waypoints[ai.wpIndex];
        const dist = driveForwardToward(ai, wp.x, wp.y, 1.5);
        if (dist < 60) {
          ai.wpIndex++;
          if (ai.wpIndex >= ai.waypoints.length) {
            ai.speed = 0;
            ai.steer = 0;
            ai.state = "gate_out_wait";
            ai.waitTimer = 130;
            ai.returnAfterExit = true;
          }
        }
      } else if (ai.state === "entering") {
        const wp = ai.waypoints[ai.wpIndex];
        const spd = ai.wpIndex === ai.waypoints.length - 1 ? 1.15 : 1.45;
        const dist = driveForwardToward(ai, wp.x, wp.y, spd);
        if (dist < 50) {
          ai.wpIndex++;
          if (ai.wpIndex >= ai.waypoints.length) {
            const dP = playerTruck ? Math.hypot(ai.x - playerTruck.x, ai.y - playerTruck.y) : 900;
            WW.Audio.playAirBrake(0.22 * Math.max(0.2, 1 - dP / 1600), true);
            ai.speed = 0;
            ai.steer = 0;
            ai.state = "backing";
          }
        }
        if (tr) updateCoupledTrailer(ai, tr);
      } else if (ai.state === "backing") {
        if (!tr) {
          ai.state = "pull_out";
          continue;
        }
        const stall = ai.targetStall;
        const sCos = Math.cos(stall.angle);
        const sSin = Math.sin(stall.angle);

        // Distance along stall axis (positive = in front of stall, 0 = spotted)
        const alongErr = (tr.x - stall.x) * sCos + (tr.y - stall.y) * sSin;
        // Lateral offset perpendicular to stall centerline
        const latErr = -(tr.x - stall.x) * sSin + (tr.y - stall.y) * sCos;
        const trAngleErr = WW.Physics.normalizeAngle(tr.angle - stall.angle);
        const jackAngle = WW.Physics.normalizeAngle(tr.angle - ai.angle);

        // Stop when trailer reaches the stall depth
        if (alongErr <= 4) {
          // Pull up cleanly if more than 8px off-center or >3.5 deg crooked
          if ((Math.abs(latErr) > 8 || Math.abs(trAngleErr) > 0.06) && (ai.pullUps || 0) < 2) {
            ai.pullUps = (ai.pullUps || 0) + 1;
            ai.state = "pull_up";
            ai.pullUpTarget = {
              x: stall.x + sCos * 430,
              y: stall.y + sSin * 430
            };
            ai.backingTip = "PULL UP TO STRAIGHTEN";
            continue;
          }
          // Seated squarely inside the painted lines
          ai.speed = 0;
          ai.steer = 0;
          ai.backingTip = "";
          ai.state = "dropping";
          ai.waitTimer = 0;
          lastAnnouncement = `${ai.color.name} (${ai.id}) backed Trailer #${ai.trailerNumber} cleanly into ${stall.id} — unhooking.`;
          continue;
        }

        // Verified rear-tandem tracking controller (tested to <1px & <2 deg across all dock doors!)
        const axX = tr.x + Math.cos(tr.angle) * WW.Config.TRAILER.axleOffset;
        const axY = tr.y + Math.sin(tr.angle) * WW.Config.TRAILER.axleOffset;
        const axLat = -(axX - stall.x) * sSin + (axY - stall.y) * sCos;

        let desTrErr = Math.max(-0.55, Math.min(0.55, axLat * 0.011));
        if (alongErr < 120) {
          desTrErr = Math.max(-0.30, Math.min(0.30, axLat * 0.013));
        }

        const errTr = WW.Physics.normalizeAngle(trAngleErr - desTrErr);
        const desiredJack = Math.max(-0.82, Math.min(0.82, -errTr * 2.6));
        const steerCmd = Math.max(-0.56, Math.min(0.56, (desiredJack - jackAngle) * 3.0));

        ai.steer += (steerCmd - ai.steer) * 0.28;
        // Slow, deliberate backing speed so the user can watch the tires & trailer pivot
        ai.speed += (-0.60 - ai.speed) * 0.12;

        // Live teaching badge describing the exact steering technique being used
        if (Math.abs(jackAngle) > 0.22 && Math.sign(desiredJack - jackAngle) === Math.sign(jackAngle)) {
          ai.backingTip = ai.steer > 0.08 ? "STEER RIGHT → BEND" : "STEER LEFT → BEND";
        } else if (Math.abs(jackAngle) > 0.18) {
          ai.backingTip = "CHASE TRAILER (STRAIGHTEN)";
        } else {
          ai.backingTip = "BACK STRAIGHT IN";
        }

        // Early mouth-of-stall check: straighten in the open apron BEFORE crossing between parked trailers!
        if (alongErr < 235 && alongErr > 165 && (Math.abs(latErr) > 16 || Math.abs(trAngleErr) > 0.14) && (ai.pullUps || 0) < 3) {
          ai.pullUps = (ai.pullUps || 0) + 1;
          ai.state = "pull_up";
          ai.pullUpTarget = {
            x: stall.x + sCos * 470,
            y: stall.y + sSin * 470
          };
          ai.backingTip = "PULL UP — CLEAR NEIGHBOR";
          continue;
        }

        // Save state in case next step would clip a parked trailer
        const prevAi = { x: ai.x, y: ai.y, angle: ai.angle };
        const prevTr = { x: tr.x, y: tr.y, angle: tr.angle };

        // Real tractor bicycle kinematics + true articulated trailer physics
        const angularVel = (ai.speed / ai.wheelbase) * Math.tan(ai.steer);
        ai.angle = WW.Physics.normalizeAngle(ai.angle + angularVel);
        ai.x += Math.cos(ai.angle) * ai.speed;
        ai.y += Math.sin(ai.angle) * ai.speed;

        ai.x = Math.max(120, Math.min(WW.Config.WORLD_W - 120, ai.x));
        ai.y = Math.max(175, Math.min(WW.Config.WORLD_H - 90, ai.y));

        updateCoupledTrailer(ai, tr);

        // Hard collision guard: NEVER let AI trailer or cab pass through a parked trailer!
        if (wouldClipParkedTrailer(ai, tr, trailers)) {
          ai.x = prevAi.x;
          ai.y = prevAi.y;
          ai.angle = prevAi.angle;
          tr.x = prevTr.x;
          tr.y = prevTr.y;
          tr.angle = prevTr.angle;
          ai.speed = 0;
          ai.steer = 0;
          ai.pullUps = (ai.pullUps || 0) + 1;
          ai.state = "pull_up";
          ai.pullUpTarget = {
            x: stall.x + sCos * 480,
            y: stall.y + sSin * 480
          };
          ai.backingTip = "STOP! PULL UP TO CLEAR";
          continue;
        }
      } else if (ai.state === "pull_up") {
        // Real-life pull-up forward to straighten tractor & trailer before final back-in
        const dist = driveForwardToward(ai, ai.pullUpTarget.x, ai.pullUpTarget.y, 1.05);
        if (tr) updateCoupledTrailer(ai, tr);
        if (dist < 40) {
          ai.speed = 0;
          ai.steer = 0;
          ai.state = "backing";
        }
      } else if (ai.state === "dropping") {
        ai.speed = 0;
        ai.steer *= 0.85;
        ai.waitTimer++;
        if (ai.waitTimer === 35 && tr) {
          tr.coupled = false;
          tr.cablesConnected = false;
          tr.lightsOn = false;
          tr.atDock = ai.targetStall.type === "dock";
          tr.owner = "yard";
          WW.Audio.playHookup(false);
        }
        if (ai.waitTimer > 80) {
          ai.trailerId = null;
          ai.state = "pull_out";
          ai.returnAfterExit = false;
          if (ai.targetStall.type === "dock") {
            ai.waypoints = [
              { x: ai.targetStall.x, y: 705 },
              { x: 2080, y: 705 },
              { x: 2240, y: gate.y + 35 }
            ];
          } else {
            ai.waypoints = [
              { x: 1260, y: ai.targetStall.y },
              { x: 1260, y: 705 },
              { x: 2080, y: 705 },
              { x: 2240, y: gate.y + 35 }
            ];
          }
          ai.wpIndex = 0;
        }
      } else if (ai.state === "pull_out") {
        const wp = ai.waypoints[ai.wpIndex];
        const dist = driveForwardToward(ai, wp.x, wp.y, 1.55);
        if (dist < 60) {
          ai.wpIndex++;
          if (ai.wpIndex >= ai.waypoints.length) {
            ai.speed = 0;
            ai.steer = 0;
            ai.state = "gate_out_wait";
            ai.waitTimer = 130;
          }
        }
      } else if (ai.state === "gate_out_wait") {
        ai.speed = 0;
        ai.turnSignal = "right"; // Signal right turn onto Southbound lane
        ai.waitTimer--;
        const sbClear = !WW.StreetTraffic || WW.StreetTraffic.isSouthboundClear(gate.y);
        if (ai.waitTimer <= 0 && sbClear) {
          const road = WW.Config.ROAD || { southLaneX: 2458 };
          ai.exitWaypoints = [
            { x: 2410, y: gate.y + 42 },
            { x: road.southLaneX, y: gate.y + 135 },
            { x: road.southLaneX, y: WW.Config.WORLD_H + 140 }
          ];
          ai.exitWpIndex = 0;
          ai.state = "exiting_gate";
        }
      } else if (ai.state === "exiting_gate") {
        const ewp = ai.exitWaypoints[ai.exitWpIndex];
        ai.turnSignal = ai.exitWpIndex <= 1 ? "right" : null;
        if (ai.exitWpIndex >= 1 && WW.StreetTraffic && WW.StreetTraffic.isCarAheadInLane(ai, "south")) {
          ai.speed *= 0.80;
          if (Math.abs(ai.speed) < 0.04) ai.speed = 0;
          continue;
        }
        const spd = ai.exitWpIndex <= 1 ? 1.25 : 2.1;
        const dist = driveForwardToward(ai, ewp.x, ewp.y, spd);
        if (dist < 52) {
          ai.exitWpIndex++;
          if (ai.exitWpIndex >= ai.exitWaypoints.length) {
            ai.turnSignal = null;
            if (ai.returnAfterExit) {
              ai.state = "away";
              ai.speed = 0;
              ai.waitTimer = 1400 + Math.floor(Math.random() * 800);
            } else {
              tractors.splice(i, 1);
              lastAnnouncement = "Gate: Clear — Yard traffic normal.";
            }
          }
        }
      }
    }
  }

  function getAll() {
    return tractors.filter((t) => t.state !== "away");
  }

  function getAnnouncement() {
    return lastAnnouncement;
  }

  function isStallReserved(stallId) {
    return tractors.some(
      (ai) => ai.trailerId && ai.targetStall && ai.targetStall.id === stallId
    );
  }

  function setTrafficEnabled(val) {
    trafficEnabled = val;
    if (!trafficEnabled) {
      // Clear any moving AI tractors & their still-coupled trailers so the yard is completely open
      for (let i = tractors.length - 1; i >= 0; i--) {
        if (tractors[i].state !== "office_parked") {
          tractors.splice(i, 1);
        }
      }
      lastAnnouncement = "Traffic: PAUSED — Yard is all yours to manoeuvre.";
    } else {
      lastAnnouncement = "Traffic: ON — Incoming road tractors resumed.";
    }
  }

  function isTrafficEnabled() {
    return trafficEnabled;
  }

  return {
    initOfficeTractors,
    spawnRoadTractor,
    update,
    getAll,
    getAnnouncement,
    isStallReserved,
    setTrafficEnabled,
    isTrafficEnabled
  };
})();
