// Westway Forwarding — Articulated Shunt Truck, Fine Steering, Building & Trailer/Tractor Collision (SAT)
window.WW = window.WW || {};

WW.Physics = {
  steerHoldFrames: 0,
  lastInputWasGamepad: false,

  getTruckSpec(truck) {
    const models = WW.Config.TRACTOR_MODELS;
    const m = (truck && truck.model && models && models[truck.model]) ? models[truck.model] : null;
    return m ? Object.assign({}, WW.Config.TRUCK, m) : WW.Config.TRUCK;
  },

  getFifthWheelPos(truck) {
    const off = this.getTruckSpec(truck).fifthWheelOffset;
    return {
      x: truck.x + Math.cos(truck.angle) * off,
      y: truck.y + Math.sin(truck.angle) * off
    };
  },

  getKingpinPos(trailer) {
    const off = WW.Config.TRAILER.kingpinOffset;
    return {
      x: trailer.x + Math.cos(trailer.angle) * off,
      y: trailer.y + Math.sin(trailer.angle) * off
    };
  },

  normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  },

  stepSpeed(truck, delta) {
    const cfg = WW.Config.TRUCK;
    const current = truck.speedNotch || 0;
    truck.speedNotch = Math.max(cfg.minNotch, Math.min(cfg.maxNotch, current + delta));
  },

  brakeToStop(truck) {
    truck.speedNotch = 0;
  },

  // Compute the 4 world-space corners of an oriented rectangle
  getCorners(cx, cy, angle, len, wid) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const hl = len / 2;
    const hw = wid / 2;
    return [
      { x: cx + c * hl - s * hw, y: cy + s * hl + c * hw },
      { x: cx + c * hl + s * hw, y: cy + s * hl - c * hw },
      { x: cx - c * hl + s * hw, y: cy - s * hl - c * hw },
      { x: cx - c * hl - s * hw, y: cy - s * hl + c * hw }
    ];
  },

  // Separating Axis Theorem (SAT) overlap test between two 4-corner convex polygons
  obbOverlap(cornersA, cornersB) {
    const polys = [cornersA, cornersB];
    for (let p = 0; p < 2; p++) {
      const poly = polys[p];
      for (let i = 0; i < 4; i++) {
        const p1 = poly[i];
        const p2 = poly[(i + 1) % 4];
        const ax = -(p2.y - p1.y);
        const ay = p2.x - p1.x;

        let minA = Infinity, maxA = -Infinity;
        for (let j = 0; j < 4; j++) {
          const proj = cornersA[j].x * ax + cornersA[j].y * ay;
          if (proj < minA) minA = proj;
          if (proj > maxA) maxA = proj;
        }

        let minB = Infinity, maxB = -Infinity;
        for (let j = 0; j < 4; j++) {
          const proj = cornersB[j].x * ax + cornersB[j].y * ay;
          if (proj < minB) minB = proj;
          if (proj > maxB) maxB = proj;
        }

        if (maxA <= minB || maxB <= minA) {
          return false; // Separating axis found -> no collision
        }
      }
    }
    return true;
  },

  // Check if any corner penetrates the L-shaped Dispatcher Office or Terminal Dock Building
  hitsBuilding(cx, cy, angle, len, wid) {
    const { OFFICE, DOCK_BUILDING } = WW.Config;
    const corners = this.getCorners(cx, cy, angle, len, wid);
    for (const p of corners) {
      // L-wing Dispatcher Office (left)
      if (p.x > OFFICE.x && p.x < OFFICE.x + OFFICE.w && p.y < OFFICE.y + OFFICE.h) {
        return true;
      }
      // Dock Building (right)
      if (p.x >= DOCK_BUILDING.x && p.x < DOCK_BUILDING.x + DOCK_BUILDING.w && p.y < DOCK_BUILDING.y + DOCK_BUILDING.h) {
        return true;
      }
    }
    return false;
  },

  // Check if player truck (cab) or coupled trailer collides with any other trailer or AI tractor
  checkVehicleCollisions(truck, coupledTr, trailers, aiTractors) {
    const cfg = this.getTruckSpec(truck);
    const trCfg = WW.Config.TRAILER;

    // For the shunt truck vs trailers, check the CAB portion (front half) so the rear fifth-wheel chassis
    // can realistically slide underneath a trailer's front nose when lining up to hook up!
    const cabCenterX = truck.x + Math.cos(truck.angle) * 24;
    const cabCenterY = truck.y + Math.sin(truck.angle) * 24;
    const cabCorners = this.getCorners(cabCenterX, cabCenterY, truck.angle, 48, cfg.width - 4);
    const fullTruckCorners = this.getCorners(truck.x, truck.y, truck.angle, cfg.length - 4, cfg.width - 4);

    const coupledCorners = coupledTr
      ? this.getCorners(coupledTr.x, coupledTr.y, coupledTr.angle, trCfg.length - 2, trCfg.width - 1)
      : null;

    // 1. Check against all OTHER trailers
    for (const other of trailers) {
      if (coupledTr && other.id === coupledTr.id) continue;

      // Fast broad-phase distance check
      const distTruck = Math.hypot(truck.x - other.x, truck.y - other.y);
      const distCoupled = coupledTr ? Math.hypot(coupledTr.x - other.x, coupledTr.y - other.y) : Infinity;
      if (distTruck > 200 && distCoupled > 260) continue;

      const otherCorners = this.getCorners(other.x, other.y, other.angle, trCfg.length - 4, trCfg.width - 4);

      if (distTruck <= 200 && this.obbOverlap(cabCorners, otherCorners)) {
        // Grace zone when bobtail backing under a trailer's kingpin (stops cab from going all the way under!)
        if (!coupledTr && other.owner !== "ai") {
          const fw = this.getFifthWheelPos(truck);
          const kp = this.getKingpinPos(other);
          const kpDist = Math.hypot(fw.x - kp.x, fw.y - kp.y);
          const angDiff = Math.abs(this.normalizeAngle(truck.angle - other.angle));
          // Positive = fifth wheel is still in front of the kingpin; negative = fifth wheel went past kingpin under trailer
          const alongTr = (fw.x - kp.x) * Math.cos(other.angle) + (fw.y - kp.y) * Math.sin(other.angle);
          if (kpDist < 48 && alongTr > -12 && angDiff < 0.92) {
            continue;
          }
        }
        return { hit: true, type: "trailer", label: `Trailer #${other.number}` };
      }
      if (coupledCorners && distCoupled <= 260 && this.obbOverlap(coupledCorners, otherCorners)) {
        return { hit: true, type: "trailer", label: `Trailer #${other.number}` };
      }
    }

    // 2. Check against all AI Road Tractors
    if (aiTractors) {
      for (const ai of aiTractors) {
        const distTruck = Math.hypot(truck.x - ai.x, truck.y - ai.y);
        const distCoupled = coupledTr ? Math.hypot(coupledTr.x - ai.x, coupledTr.y - ai.y) : Infinity;
        if (distTruck > 140 && distCoupled > 200) continue;

        const aiCorners = this.getCorners(ai.x, ai.y, ai.angle, 88, 34);
        if (distTruck <= 140 && this.obbOverlap(fullTruckCorners, aiCorners)) {
          return { hit: true, type: "tractor", label: `Road Tractor ${ai.id}` };
        }
        if (coupledCorners && distCoupled <= 200 && this.obbOverlap(coupledCorners, aiCorners)) {
          return { hit: true, type: "tractor", label: `Road Tractor ${ai.id}` };
        }
      }
    }

    return { hit: false };
  },

  updateShuntTruck(truck, keys, trailers, padInput, aiTractors, stalls, opts) {
    const cfg = this.getTruckSpec(truck);
    let crashed = false;
    let crashReason = "";

    const prevTruck = { x: truck.x, y: truck.y, angle: truck.angle, speed: truck.speed };
    const coupledTr = truck.coupledTrailerId
      ? trailers.find((t) => t.id === truck.coupledTrailerId)
      : null;
    const prevTr = coupledTr
      ? { x: coupledTr.x, y: coupledTr.y, angle: coupledTr.angle }
      : null;

    // Shift, B key, or Gamepad B = Air Brake to Neutral (0)
    const isBraking = !!(keys["ShiftLeft"] || keys["ShiftRight"] || keys["KeyB"] || (padInput && padInput.brake));
    if (isBraking) {
      if ((padInput && padInput.brakeJustPressed) || Math.abs(truck.speed) > 0.15) {
        WW.Audio.playAirBrake(0.24, false);
      }
      truck.speedNotch = 0;
    }

    // If tractor just auto-unhooked at a dock door, smoothly roll forward ~1-2 tire lengths (32px)
    if (truck.autoPullForward > 0) {
      const step = Math.min(1.1, truck.autoPullForward);
      truck.speed = step;
      truck.steer *= 0.85;
      truck.x += Math.cos(truck.angle) * step;
      truck.y += Math.sin(truck.angle) * step;
      truck.autoPullForward -= step;
      if (truck.autoPullForward <= 0.05) {
        truck.autoPullForward = 0;
        truck.speed = 0;
        truck.speedNotch = 0;
      }
      if (truck.unhookCooldown > 0) truck.unhookCooldown--;
      for (const tr of trailers) {
        const targetGear = tr.coupled ? 0 : 1;
        tr.landingGear += (targetGear - tr.landingGear) * 0.14;
        const targetDoors = tr.coupled ? 0 : (tr.atDock ? 1 : 0);
        tr.doorsOpen += (targetDoors - tr.doorsOpen) * 0.12;
      }
      return { throttle: true, crashed: false, crashReason: "" };
    }

    // Analog Gamepad Triggers (RT = Forward, LT = Reverse)
    const padDriving = padInput && (padInput.forward > 0 || padInput.reverse > 0);
    let throttle = false;

    if (isBraking) {
      if (Math.abs(truck.speed) <= cfg.brake) truck.speed = 0;
      else truck.speed -= Math.sign(truck.speed) * cfg.brake;
    } else if (padDriving) {
      this.lastInputWasGamepad = true;
      truck.speedNotch = 0;
      const maxFwd = cfg.maxNotch * cfg.fwdStep;
      // Much finer, slower reverse when coupled to a trailer; normal speed when bobtail
      const revStep = coupledTr ? (cfg.coupledRevStep || 0.16) : cfg.revStep;
      const maxRev = Math.abs(cfg.minNotch) * revStep;
      const targetSpeed = padInput.forward * maxFwd - padInput.reverse * maxRev;
      throttle = true;
      truck.speed += (targetSpeed - truck.speed) * 0.12;
      if (Math.abs(targetSpeed - truck.speed) < 0.01) truck.speed = targetSpeed;
    } else {
      // Incremental notch control (Keyboard ↑/↓ or W/X or Gamepad D-Pad)
      const notch = truck.speedNotch || 0;
      const revStep = coupledTr ? (cfg.coupledRevStep || 0.16) : cfg.revStep;
      const fineCreep = (keys["ControlLeft"] || keys["ControlRight"]) ? 0.55 : 1.0;
      const targetSpeed = (notch >= 0 ? notch * cfg.fwdStep : notch * revStep) * fineCreep;
      throttle = notch !== 0;

      if (notch === 0) {
        if (Math.abs(truck.speed) <= cfg.brake) truck.speed = 0;
        else truck.speed -= Math.sign(truck.speed) * cfg.brake;
      } else {
        truck.speed += (targetSpeed - truck.speed) * cfg.accelLerp;
        if (Math.abs(targetSpeed - truck.speed) < 0.01) truck.speed = targetSpeed;
      }
    }

    // Steering: Xbox Left Stick (proportional analog) OR Keyboard A/S/D (never fight each other!)
    const leftHeld = keys["KeyA"] || keys["ArrowLeft"];
    const rightHeld = keys["KeyD"] || keys["ArrowRight"];
    const centerPressed = keys["KeyS"] || keys["KeyC"];
    const fineMode = keys["ControlLeft"] || keys["ControlRight"] || keys["AltLeft"] || keys["AltRight"];

    if (padInput && padInput.steer !== 0) {
      this.lastInputWasGamepad = true;
      const targetSteer = padInput.steer * cfg.maxSteer;
      truck.steer += (targetSteer - truck.steer) * 0.28;
      this.steerHoldFrames = 0;
    } else if (centerPressed) {
      this.lastInputWasGamepad = false;
      truck.steer = 0;
      this.steerHoldFrames = 0;
    } else if (leftHeld || rightHeld) {
      this.lastInputWasGamepad = false;
      this.steerHoldFrames = Math.min(28, this.steerHoldFrames + 1);
      const ramp = this.steerHoldFrames / 28;
      let rate = cfg.steerRateMin + (cfg.steerRateMax - cfg.steerRateMin) * (ramp * ramp);
      if (fineMode) rate *= 0.45;

      if (leftHeld) {
        truck.steer = Math.max(-cfg.maxSteer, truck.steer - rate);
      } else {
        truck.steer = Math.min(cfg.maxSteer, truck.steer + rate);
      }
    } else if (this.lastInputWasGamepad && padInput && padInput.connected) {
      // Only auto-center quickly when actively using the Xbox stick
      truck.steer *= 0.82;
      if (Math.abs(truck.steer) < 0.008) truck.steer = 0;
    } else {
      this.steerHoldFrames = 0;
      if (truck.speed > 0.05) {
        truck.steer *= cfg.steerReturnFwd;
      } else if (truck.speed < -0.05) {
        truck.steer *= cfg.steerReturnRev;
      }
      if (Math.abs(truck.steer) < 0.008) truck.steer = 0;
    }

    // Bicycle model kinematics
    if (Math.abs(truck.speed) > 0.001) {
      const angularVel = (truck.speed / cfg.wheelbase) * Math.tan(truck.steer);
      truck.angle = this.normalizeAngle(truck.angle + angularVel);
      truck.x += Math.cos(truck.angle) * truck.speed;
      truck.y += Math.sin(truck.angle) * truck.speed;
    }

    // Keep inside outer yard fence
    truck.x = Math.max(60, Math.min((WW.Config.YARD_EAST_X || WW.Config.WORLD_W) - 45, truck.x));
    truck.y = Math.max(145, Math.min(WW.Config.WORLD_H - 60, truck.y));

    // Update coupled trailer articulation with realistic anti-jackknife lock
    let jackknifeBlocked = false;
    if (coupledTr) {
      const fw = this.getFifthWheelPos(truck);
      const axleX = coupledTr.x + Math.cos(coupledTr.angle) * WW.Config.TRAILER.axleOffset;
      const axleY = coupledTr.y + Math.sin(coupledTr.angle) * WW.Config.TRAILER.axleOffset;

      let targetAngle = Math.atan2(fw.y - axleY, fw.x - axleX);
      const diff = this.normalizeAngle(targetAngle - truck.angle);
      const maxJack = 1.24; // ~71 deg physical limit before trailer nose meets cab/frame

      if (Math.abs(diff) > maxJack) {
        if (truck.speed < -0.02) {
          // Stop further reversing into a jackknife so the trailer NEVER slides sideways into neighbors!
          jackknifeBlocked = true;
          truck.x = prevTruck.x;
          truck.y = prevTruck.y;
          truck.angle = prevTruck.angle;
          truck.speed = 0;
          truck.speedNotch = 0;
          coupledTr.x = prevTr.x;
          coupledTr.y = prevTr.y;
          coupledTr.angle = prevTr.angle;
        } else {
          targetAngle = this.normalizeAngle(truck.angle + Math.sign(diff) * maxJack);
          coupledTr.angle = targetAngle;
          coupledTr.x = fw.x - Math.cos(coupledTr.angle) * WW.Config.TRAILER.kingpinOffset;
          coupledTr.y = fw.y - Math.sin(coupledTr.angle) * WW.Config.TRAILER.kingpinOffset;
        }
      } else {
        coupledTr.angle = targetAngle;
        coupledTr.x = fw.x - Math.cos(coupledTr.angle) * WW.Config.TRAILER.kingpinOffset;
        coupledTr.y = fw.y - Math.sin(coupledTr.angle) * WW.Config.TRAILER.kingpinOffset;
      }
    }

    // 1. Building Collision Check (with automatic gentle Dock-Touch Unhook + Pull Forward!)
    const truckHitBldg = this.hitsBuilding(truck.x, truck.y, truck.angle, cfg.length, cfg.width);
    const trailerHitBldg = coupledTr
      ? this.hitsBuilding(coupledTr.x, coupledTr.y, coupledTr.angle, WW.Config.TRAILER.length, WW.Config.TRAILER.width)
      : false;

    // If backing a coupled trailer cleanly into a Warehouse Dock Door and the rear touches the dock bumper:
    // Auto-unhook, open doors, drop landing gear, and roll tractor forward ~1.5 tire lengths (32px)!
    if (trailerHitBldg && !truckHitBldg && coupledTr && prevTruck.speed < -0.02 && stalls) {
      const matchedDock = stalls.find(
        (s) =>
          s.type === "dock" &&
          Math.abs(coupledTr.x - s.x) < 36 &&
          Math.abs(this.normalizeAngle(coupledTr.angle - s.angle)) < 0.30
      );
      if (matchedDock) {
        // Seat trailer gently against the dock bumper (pre-penetration position)
        coupledTr.x = prevTr.x;
        coupledTr.y = prevTr.y;
        coupledTr.angle = prevTr.angle;
        coupledTr.coupled = false;
        coupledTr.cablesConnected = false;
        coupledTr.lightsOn = false;
        coupledTr.atDock = true;

        truck.x = prevTruck.x;
        truck.y = prevTruck.y;
        truck.angle = prevTruck.angle;
        truck.lastUnhookedTrailerId = coupledTr.id;
        truck.coupledTrailerId = null;
        truck.speed = 0;
        truck.speedNotch = 0;
        truck.unhookCooldown = 120;
        truck.autoPullForward = 32; // Roll forward ~1-2 tire lengths
        WW.Audio.playHookup(false);
        return { throttle: false, crashed: false, crashReason: "", dockedDoor: matchedDock.id };
      }
    }

    // 2. Trailer & Road Tractor Collision Check
    const vehCol = this.checkVehicleCollisions(truck, coupledTr, trailers, aiTractors);

    if (truckHitBldg || trailerHitBldg || vehCol.hit) {
      truck.x = prevTruck.x;
      truck.y = prevTruck.y;
      truck.angle = prevTruck.angle;
      truck.speed = 0;
      truck.speedNotch = 0;

      if (coupledTr && prevTr) {
        coupledTr.x = prevTr.x;
        coupledTr.y = prevTr.y;
        coupledTr.angle = prevTr.angle;
      }

      if (Math.abs(prevTruck.speed) > 0.08) {
        WW.Audio.playCrash();
        crashed = true;
        crashReason = vehCol.hit ? `COLLISION with ${vehCol.label}` : "BUILDING DAMAGE";
      }
    }

    // Beginner Mode: automatically stop the backup only when the coupled trailer is ALL THE WAY back in its target slot!
    if (opts && opts.beginnerMode && coupledTr && truck.speed < -0.01 && stalls && opts.missionTargetStallId) {
      const targetStall = stalls.find((s) => s.id === opts.missionTargetStallId);
      if (targetStall) {
        const sCos = Math.cos(targetStall.angle);
        const sSin = Math.sin(targetStall.angle);
        // Positive = still in front of the back of the slot; <= 4 = seated all the way back!
        const alongErr = (coupledTr.x - targetStall.x) * sCos + (coupledTr.y - targetStall.y) * sSin;
        const latErr = Math.abs(-(coupledTr.x - targetStall.x) * sSin + (coupledTr.y - targetStall.y) * sCos);
        const angErr = Math.abs(this.normalizeAngle(coupledTr.angle - targetStall.angle));

        if (alongErr <= 4 && alongErr > -28 && latErr < 24 && angErr < 0.22) {
          if (!truck.slotAutoStopped) {
            truck.speed = 0;
            truck.speedNotch = 0;
            truck.slotAutoStopped = true;
            WW.Audio.playAirBrake(0.22, false);
          }
        } else if (alongErr > 18) {
          truck.slotAutoStopped = false;
        }
      }
    } else if (truck.speed > 0.02 || !coupledTr) {
      truck.slotAutoStopped = false;
    }

    // Decrement unhook cooldown & clear lastUnhookedTrailerId once tractor pulls clear (>48px from kingpin)
    if (truck.unhookCooldown > 0) truck.unhookCooldown--;
    if (truck.lastUnhookedTrailerId) {
      const lastTr = trailers.find((t) => t.id === truck.lastUnhookedTrailerId);
      if (!lastTr) {
        truck.lastUnhookedTrailerId = null;
      } else {
        const fw = this.getFifthWheelPos(truck);
        const kp = this.getKingpinPos(lastTr);
        if (Math.hypot(fw.x - kp.x, fw.y - kp.y) > 48) {
          truck.lastUnhookedTrailerId = null;
        }
      }
    }

    // Automatic Hookup when backing under a trailer kingpin (never re-hooks to a just-unhooked trailer until you pull clear!)
    if (!truck.coupledTrailerId && (!truck.unhookCooldown || truck.unhookCooldown <= 0) && truck.speed < -0.05) {
      const fw = this.getFifthWheelPos(truck);
      for (const tr of trailers) {
        if (tr.owner === "ai") continue;
        if (truck.lastUnhookedTrailerId === tr.id) continue;
        const kp = this.getKingpinPos(tr);
        const dist = Math.hypot(fw.x - kp.x, fw.y - kp.y);
        const angleDiff = Math.abs(this.normalizeAngle(truck.angle - tr.angle));
        if (dist < 10 && angleDiff < 0.85) {
          truck.x = kp.x - Math.cos(truck.angle) * this.getTruckSpec(truck).fifthWheelOffset;
          truck.y = kp.y - Math.sin(truck.angle) * this.getTruckSpec(truck).fifthWheelOffset;
          truck.speed = 0;
          truck.speedNotch = 0;
          truck.coupledTrailerId = tr.id;
          tr.coupled = true;
          tr.cablesConnected = true;
          tr.lightsOn = true;
          tr.atDock = false;
          WW.Audio.playHookup(true);
          break;
        }
      }
    }

    // Animate landing gear & doors smoothly on all trailers
    for (const tr of trailers) {
      const targetGear = tr.coupled ? 0 : 1;
      tr.landingGear += (targetGear - tr.landingGear) * 0.14;

      const targetDoors = tr.coupled ? 0 : (tr.atDock ? 1 : 0);
      tr.doorsOpen += (targetDoors - tr.doorsOpen) * 0.12;
    }

    return { throttle, crashed, crashReason };
  },

  toggleHookup(truck, trailers) {
    if (truck.coupledTrailerId) {
      const tr = trailers.find((t) => t.id === truck.coupledTrailerId);
      if (tr) {
        tr.coupled = false;
        tr.cablesConnected = false;
        tr.lightsOn = false;
        tr.atDock = tr.y < 290;
      }
      truck.lastUnhookedTrailerId = tr ? tr.id : null;
      truck.coupledTrailerId = null;
      truck.unhookCooldown = 90;
      WW.Audio.playHookup(false);
      return { action: "unhooked", trailer: tr };
    }

    const fw = this.getFifthWheelPos(truck);
    let best = null;
    let bestDist = 38;

    for (const tr of trailers) {
      if (tr.owner === "ai") continue;
      const kp = this.getKingpinPos(tr);
      const dist = Math.hypot(fw.x - kp.x, fw.y - kp.y);
      const angleDiff = Math.abs(this.normalizeAngle(truck.angle - tr.angle));
      if (dist < bestDist && angleDiff < 1.05) {
        bestDist = dist;
        best = tr;
      }
    }

    if (best) {
      const kp = this.getKingpinPos(best);
      truck.x = kp.x - Math.cos(truck.angle) * this.getTruckSpec(truck).fifthWheelOffset;
      truck.y = kp.y - Math.sin(truck.angle) * this.getTruckSpec(truck).fifthWheelOffset;
      truck.speed = 0;
      truck.speedNotch = 0;
      truck.coupledTrailerId = best.id;
      best.coupled = true;
      best.cablesConnected = true;
      best.lightsOn = true;
      best.atDock = false;
      WW.Audio.playHookup(true);
      return { action: "hooked", trailer: best };
    }

    return { action: "none" };
  }
};
