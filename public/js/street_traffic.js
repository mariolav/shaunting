// Westway Forwarding — Random Two-Way Outside Street Traffic (Cars, Pickups & Vans)
window.WW = window.WW || {};

WW.StreetTraffic = (function () {
  const vehicles = [];
  let spawnTimerN = 90;
  let spawnTimerS = 140;

  const VEHICLE_TYPES = [
    { kind: "sedan",  len: 44, wid: 22, speed: 2.8, colors: ["#c62828", "#1565c0", "#eceff1", "#37474f", "#2e7d32", "#ef6c00", "#546e7a"] },
    { kind: "suv",    len: 50, wid: 24, speed: 2.6, colors: ["#263238", "#cfd8dc", "#1b5e20", "#4e342e", "#0d47a1"] },
    { kind: "pickup", len: 54, wid: 24, speed: 2.5, colors: ["#b71c1c", "#f5f5f5", "#212121", "#1565c0", "#455a64"] },
    { kind: "van",    len: 60, wid: 25, speed: 2.3, colors: ["#ffffff", "#e0e0e0", "#ffe082", "#b0bec5"] }
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function spawnVehicle(dir) {
    const road = WW.Config.ROAD || { southLaneX: 2458, northLaneX: 2588 };
    const laneX = dir === "north" ? road.northLaneX : road.southLaneX;
    const spawnY = dir === "north" ? WW.Config.WORLD_H + 70 : -70;

    // Don't spawn on top of another vehicle
    for (const v of vehicles) {
      if (v.dir === dir && Math.abs(v.y - spawnY) < 220) return;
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
      maxSpeed: tmpl.speed + (Math.random() - 0.5) * 0.45,
      speed: tmpl.speed,
      braking: false
    });
  }

  // Check if an AI tractor or its trailer is occupying the road ahead of a street car
  function isBlockedByRig(v, aiTractors, trailers) {
    const lookAhead = v.len / 2 + 125;
    const dirSign = v.dir === "north" ? -1 : 1;

    for (const ai of aiTractors) {
      if (ai.x < 2360) continue; // Inside yard
      const dy = (ai.y - v.y) * dirSign;
      const dx = Math.abs(ai.x - v.x);
      if (dy > 0 && dy < lookAhead && dx < 62) return true;

      if (ai.trailerId) {
        const tr = trailers.find((t) => t.id === ai.trailerId);
        if (tr && tr.x > 2340) {
          const tdy = (tr.y - v.y) * dirSign;
          const tdx = Math.abs(tr.x - v.x);
          if (tdy > -20 && tdy < lookAhead + 70 && tdx < 74) return true;
        }
      }
    }
    return false;
  }

  // Check if another street vehicle is ahead in the same lane
  function isBlockedByCar(v) {
    const dirSign = v.dir === "north" ? -1 : 1;
    const safeGap = v.len / 2 + 95;
    for (const other of vehicles) {
      if (other === v || other.dir !== v.dir) continue;
      const dy = (other.y - v.y) * dirSign;
      if (dy > 0 && dy < safeGap) return true;
    }
    return false;
  }

  function update(aiTractors, trailers) {
    // Pause street spawning if Traffic toggle is OFF
    const trafficOn = !WW.AITractors || WW.AITractors.isTrafficEnabled();
    if (trafficOn) {
      spawnTimerN--;
      if (spawnTimerN <= 0) {
        if (vehicles.filter((v) => v.dir === "north").length < 5) {
          spawnVehicle("north");
        }
        spawnTimerN = 170 + Math.floor(Math.random() * 210);
      }

      spawnTimerS--;
      if (spawnTimerS <= 0) {
        if (vehicles.filter((v) => v.dir === "south").length < 5) {
          spawnVehicle("south");
        }
        spawnTimerS = 160 + Math.floor(Math.random() * 220);
      }
    }

    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      const blocked = isBlockedByCar(v) || isBlockedByRig(v, aiTractors || [], trailers || []);
      if (blocked) {
        v.braking = true;
        v.speed *= 0.80;
        if (v.speed < 0.04) v.speed = 0;
      } else {
        v.braking = false;
        v.speed += (v.maxSpeed - v.speed) * 0.07;
      }

      v.y += (v.dir === "north" ? -v.speed : v.speed);

      // Remove once well off-screen
      if (v.dir === "north" && v.y < -140) {
        vehicles.splice(i, 1);
      } else if (v.dir === "south" && v.y > WW.Config.WORLD_H + 140) {
        vehicles.splice(i, 1);
      }
    }
  }

  // Helper for AI road tractors: is the Southbound lane clear near the Main Gate?
  function isSouthboundClear(gateY) {
    for (const v of vehicles) {
      if (v.dir !== "south") continue;
      // Incoming from above (y < gateY) within 320px, or currently passing the gate (up to gateY + 110)
      if (v.y > gateY - 320 && v.y < gateY + 110) {
        return false;
      }
    }
    return true;
  }

  // Helper for AI road tractors: is a street car directly ahead of the tractor on the road?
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

  function getAll() {
    return vehicles;
  }

  return {
    update,
    getAll,
    isSouthboundClear,
    isCarAheadInLane
  };
})();
