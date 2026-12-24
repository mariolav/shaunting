// Westway Forwarding — Outside Street Traffic + Automatic Gate Traffic Signal Lights
window.WW = window.WW || {};

WW.StreetTraffic = (function () {
  const vehicles = [];
  let spawnTimerN = 100;
  let spawnTimerS = 150;
  let roadSignal = "green"; // "green" | "red" (switches RED when a truck is turning at the Main Gate)

  // Calm, realistic industrial-street speeds
  const VEHICLE_TYPES = [
    { kind: "sedan",  len: 44, wid: 22, speed: 1.65, colors: ["#c62828", "#1565c0", "#eceff1", "#37474f", "#2e7d32", "#ef6c00", "#546e7a"] },
    { kind: "suv",    len: 50, wid: 24, speed: 1.55, colors: ["#263238", "#cfd8dc", "#1b5e20", "#4e342e", "#0d47a1"] },
    { kind: "pickup", len: 54, wid: 24, speed: 1.50, colors: ["#b71c1c", "#f5f5f5", "#212121", "#1565c0", "#455a64"] },
    { kind: "van",    len: 60, wid: 25, speed: 1.40, colors: ["#ffffff", "#e0e0e0", "#ffe082", "#b0bec5"] }
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function spawnVehicle(dir) {
    const road = WW.Config.ROAD || { southLaneX: 2458, northLaneX: 2588 };
    const laneX = dir === "north" ? road.northLaneX : road.southLaneX;
    const spawnY = dir === "north" ? WW.Config.WORLD_H + 70 : -70;

    for (const v of vehicles) {
      if (v.dir === dir && Math.abs(v.y - spawnY) < 250) return;
    }

    const tmpl = pick(VEHICLE_TYPES);
    vehicles.push({
      dir,
      kind: tmpl.kind,
      len: tmpl.len,
      wid: tmpl.wid,
      color: pick(tmpl.colors),
      x: laneX,
      y: spawnY,
      angle: dir === "north" ? -Math.PI / 2 : Math.PI / 2,
      maxSpeed: tmpl.speed + (Math.random() - 0.5) * 0.25,
      speed: tmpl.speed,
      braking: false
    });
  }

  // Determine whether the Main Gate traffic signal should hold road traffic (RED) for a turning truck
  function computeGateSignal(aiTractors, trailers) {
    const gateY = WW.Config.GATE.y;
    for (const ai of aiTractors) {
      // Incoming truck nearing or turning into Main Gate
      if (ai.state === "road_approach" && ai.y < gateY + 280) {
        return "red";
      }
      // Truck waiting at gate to exit, or actively turning out onto the road
      if (ai.state === "gate_out_wait" && ai.waitTimer < 60) {
        return "red";
      }
      if (ai.state === "exiting_gate" && ai.y < gateY + 180) {
        return "red";
      }
      // Any trailer still sticking out across the outside road
      if (ai.trailerId) {
        const tr = trailers.find((t) => t.id === ai.trailerId);
        if (tr && tr.x > 2280 && Math.abs(tr.y - gateY) < 220) {
          return "red";
        }
      }
    }
    return "green";
  }

  // Stop at the Main Gate red signal line (before entering the gate intersection)
  function isStoppedAtRedLight(v) {
    if (roadSignal !== "red") return false;
    const gateY = WW.Config.GATE.y;
    if (v.dir === "south") {
      // Stop line is at gateY - 105 (cars approaching from above stop cleanly before the driveway)
      const stopY = gateY - 105;
      const dist = stopY - (v.y + v.len / 2);
      if (dist > -12 && dist < 115) return true;
    } else {
      // Northbound stop line is at gateY + 115
      const stopY = gateY + 115;
      const dist = (v.y - v.len / 2) - stopY;
      if (dist > -12 && dist < 115) return true;
    }
    return false;
  }

  // Full multi-point check along both the AI tractor AND the entire 53' trailer so no car EVER goes under a trailer!
  function isBlockedByRig(v, aiTractors, trailers) {
    const lookAhead = v.len / 2 + 120;
    const dirSign = v.dir === "north" ? -1 : 1;

    for (const ai of aiTractors) {
      // Check tractor body
      if (ai.x > 2330) {
        const dy = (ai.y - v.y) * dirSign;
        const dx = Math.abs(ai.x - v.x);
        if (dy > -15 && dy < lookAhead && dx < 68) return true;
      }

      // Check 5 sample points along the full length of the coupled trailer (nose to rear bumper)
      if (ai.trailerId) {
        const tr = trailers.find((t) => t.id === ai.trailerId);
        if (tr) {
          const tc = Math.cos(tr.angle);
          const ts = Math.sin(tr.angle);
          const halfL = WW.Config.TRAILER.length / 2;
          for (const f of [-1, -0.5, 0, 0.5, 1]) {
            const px = tr.x + tc * (halfL * f);
            const py = tr.y + ts * (halfL * f);
            if (px < 2360) continue;
            const tdy = (py - v.y) * dirSign;
            const tdx = Math.abs(px - v.x);
            if (tdy > -18 && tdy < lookAhead + 25 && tdx < 58) return true;
          }
        }
      }
    }
    return false;
  }

  function isBlockedByCar(v) {
    const dirSign = v.dir === "north" ? -1 : 1;
    const safeGap = v.len / 2 + 88;
    for (const other of vehicles) {
      if (other === v || other.dir !== v.dir) continue;
      const dy = (other.y - v.y) * dirSign;
      if (dy > 0 && dy < safeGap) return true;
    }
    return false;
  }

  function update(aiTractors, trailers) {
    roadSignal = computeGateSignal(aiTractors || [], trailers || []);

    const trafficOn = !WW.AITractors || WW.AITractors.isTrafficEnabled();
    if (trafficOn) {
      spawnTimerN--;
      if (spawnTimerN <= 0) {
        if (vehicles.filter((v) => v.dir === "north").length < 5) {
          spawnVehicle("north");
        }
        spawnTimerN = 210 + Math.floor(Math.random() * 230);
      }

      spawnTimerS--;
      if (spawnTimerS <= 0) {
        if (vehicles.filter((v) => v.dir === "south").length < 5) {
          spawnVehicle("south");
        }
        spawnTimerS = 200 + Math.floor(Math.random() * 240);
      }
    }

    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      const blocked =
        isStoppedAtRedLight(v) ||
        isBlockedByCar(v) ||
        isBlockedByRig(v, aiTractors || [], trailers || []);

      if (blocked) {
        v.braking = true;
        v.speed *= 0.78;
        if (v.speed < 0.03) v.speed = 0;
      } else {
        v.braking = false;
        v.speed += (v.maxSpeed - v.speed) * 0.06;
      }

      v.y += (v.dir === "north" ? -v.speed : v.speed);

      if (v.dir === "north" && v.y < -140) {
        vehicles.splice(i, 1);
      } else if (v.dir === "south" && v.y > WW.Config.WORLD_H + 140) {
        vehicles.splice(i, 1);
      }
    }
  }

  function isSouthboundClear(gateY) {
    const stopBarY = gateY - 104;
    for (const v of vehicles) {
      if (v.dir !== "south") continue;
      // Ignore cars that are safely stopped behind the red-light stop bar (prevents deadlock!)
      const stoppedBehindBar = (v.y + v.len / 2) <= stopBarY + 14 && v.speed < 0.25;
      if (stoppedBehindBar) continue;
      // Block only if a car is actively moving toward the gate OR already inside the gate intersection
      if (v.y > gateY - 260 && v.y < gateY + 120) {
        return false;
      }
    }
    return true;
  }

  function isCarAheadInLane(ai, dir) {
    const dirSign = dir === "north" ? -1 : 1;
    for (const v of vehicles) {
      if (v.dir !== dir) continue;
      const dx = Math.abs(v.x - ai.x);
      const dy = (v.y - ai.y) * dirSign;
      if (dx < 52 && dy > 0 && dy < 145) {
        return true;
      }
    }
    return false;
  }

  function getSignalState() {
    return roadSignal;
  }

  function getAll() {
    return vehicles;
  }

  return {
    update,
    getAll,
    getSignalState,
    isSouthboundClear,
    isCarAheadInLane
  };
})();
