// Westway Forwarding — Main Controller, Dispatch & Game Loop
window.WW = window.WW || {};

WW.Main = (function () {
  const yardCanvas = document.getElementById("yard-canvas");
  const yardCtx = yardCanvas.getContext("2d");
  const cabCanvas = document.getElementById("cab-canvas");
  const cabCtx = cabCanvas.getContext("2d");
  const steerCanvas = document.getElementById("steer-canvas");
  const steerCtx = steerCanvas ? steerCanvas.getContext("2d") : null;
  const mapCanvas = document.getElementById("map-canvas");
  const mapCtx = mapCanvas ? mapCanvas.getContext("2d") : null;

  const keys = {};
  let zoom = 0.85;
  let cabVisible = true;
  let steerVisible = true;
  let mapVisible = true;

  const state = {
    stalls: [],
    trailers: [],
    truck: null,
    mission: null,
    money: 0,
    lightMode: "day", // "day" | "dusk" | "night"
    view3D: true,
    paused: false,
    beginnerMode: true,
    floorType: "concrete",
    backupLightsOn: true,
    missionCount: 0,
    officeFleet: []
  };

  function createInitialState() {
    state.stalls = [
      ...WW.Config.createDockDoors(),
      ...WW.Config.createGravelStalls()
    ];

    // Spawn 10 initial trailers (some at doors, some in gravel yard)
    state.trailers = [];
    const initialSpots = ["D2", "D5", "D8", "W2", "W5", "W8", "E1", "E4", "E7", "E9"];
    initialSpots.forEach((spotId, idx) => {
      const stall = state.stalls.find((s) => s.id === spotId);
      if (!stall) return;
      state.trailers.push({
        id: `T-${101 + idx}`,
        number: String(101 + idx),
        x: stall.x,
        y: stall.y,
        angle: stall.angle,
        coupled: false,
        cablesConnected: false,
        lightsOn: false,
        landingGear: 1,
        doorsOpen: stall.type === "dock" ? 1 : 0,
        atDock: stall.type === "dock",
        owner: "yard"
      });
    });

    WW.AITractors.initOfficeTractors();
    // Park the selectable fleet tractors right in front of the Dispatcher Office (click any to drive it!)
    state.officeFleet = [
      { model: "peterbilt", label: "PETERBILT", x: 175, y: 285, angle: Math.PI / 2, steer: 0, speed: 0 },
      { model: "white",     label: "WHITE BOSS", x: 295, y: 285, angle: Math.PI / 2, steer: 0, speed: 0 },
      { model: "scania",    label: "SCANIA R",  x: 415, y: 285, angle: Math.PI / 2, steer: 0, speed: 0 },
      { model: "shunt",     label: "SHUNT",     x: 175, y: 285, angle: Math.PI / 2, steer: 0, speed: 0 }
    ];
    resetTruck();
    newDispatch(true);
  }

  function resetTruck() {
    const currentModel = state.truck && state.truck.model ? state.truck.model : "shunt";
    state.truck = {
      model: currentModel,
      x: 1180,
      y: 620,
      angle: 0,
      speed: 0,
      speedNotch: 0,
      steer: 0,
      coupledTrailerId: null
    };
  }

  function newDispatch(force) {
    // Never replace an active, unfinished order unless explicitly forced by the New Dispatch button
    if (!force && state.mission && !state.mission.completed) {
      return;
    }
    clearTimeout(state.nextDispatchTimer);
    state.missionCount++;
    // Alternate between Door -> Gravel Yard and Gravel Yard -> Empty Dock Door
    const wantYardToDoor = state.missionCount % 2 === 0;

    const freeDocks = state.stalls.filter((s) => {
      if (s.type !== "dock") return false;
      if (WW.AITractors.isStallReserved(s.id)) return false;
      return !state.trailers.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < 85);
    });
    const freeGravels = state.stalls.filter((s) => {
      if (s.type !== "gravel") return false;
      if (WW.AITractors.isStallReserved(s.id)) return false;
      return !state.trailers.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < 95);
    });
    const freeDock = freeDocks.length > 0 ? freeDocks[Math.floor(Math.random() * freeDocks.length)] : null;
    const freeGravel = freeGravels.length > 0 ? freeGravels[Math.floor(Math.random() * freeGravels.length)] : null;

    const yardTrailers = state.trailers.filter((t) => !t.atDock && t.owner === "yard" && !t.coupled);
    const dockTrailers = state.trailers.filter((t) => t.atDock && t.owner === "yard" && !t.coupled);

    let chosenTrailer = null;
    let targetStall = null;

    if (wantYardToDoor && yardTrailers.length > 0 && freeDock) {
      chosenTrailer = yardTrailers[Math.floor(Math.random() * yardTrailers.length)];
      targetStall = freeDock;
    } else if (dockTrailers.length > 0 && freeGravel) {
      chosenTrailer = dockTrailers[Math.floor(Math.random() * dockTrailers.length)];
      targetStall = freeGravel;
    } else if (yardTrailers.length > 0 && freeDock) {
      chosenTrailer = yardTrailers[Math.floor(Math.random() * yardTrailers.length)];
      targetStall = freeDock;
    }

    if (chosenTrailer && targetStall) {
      state.mission = {
        trailerId: chosenTrailer.id,
        trailerNumber: chosenTrailer.number,
        targetStallId: targetStall.id,
        completed: false
      };
      const destLabel = targetStall.type === "dock" ? `Warehouse ${targetStall.label}` : `Gravel Stall ${targetStall.id}`;
      const fromLabel = chosenTrailer.atDock ? "dock" : "gravel yard";
      state.mission.text = `Move Trailer #${chosenTrailer.number} from ${fromLabel} → ${destLabel}.`;
      document.getElementById("mission-text").textContent = state.mission.text;
      if (WW.Radio) {
        WW.Radio.announceDispatch(chosenTrailer.number, fromLabel, destLabel);
      }
    }
  }

  function checkMission() {
    if (!state.mission || state.mission.completed) return;
    const tr = state.trailers.find((t) => t.id === state.mission.trailerId);
    const stall = state.stalls.find((s) => s.id === state.mission.targetStallId);
    if (!tr || !stall) return;

    const dist = Math.hypot(tr.x - stall.x, tr.y - stall.y);
    if (dist < 56 && !tr.coupled) {
      state.mission.completed = true;
      const angErr = Math.abs(WW.Physics.normalizeAngle(tr.angle - stall.angle));
      const eco = WW.Config.ECONOMY;
      let pay, grade;

      if (dist < 22 && angErr < 0.14) {
        pay = eco.perfectPay;
        grade = "PERFECT PARK";
      } else if (dist < 38 && angErr < 0.28) {
        pay = eco.goodPay;
        grade = "GOOD PARK";
      } else {
        pay = eco.iffyPay;
        grade = "IFFY PARK (Crooked/Off-Center)";
      }

      state.money += pay;
      document.getElementById("mission-text").textContent =
        `✅ ${grade}! +$${pay} for Trailer #${tr.number} in ${stall.id}. Next dispatch incoming...`;
      if (WW.Radio) {
        WW.Radio.announceComplete(grade, pay, tr.number);
      }
      clearTimeout(state.nextDispatchTimer);
      state.nextDispatchTimer = setTimeout(() => {
        if (state.mission && state.mission.completed) newDispatch(false);
      }, 4200);
    }
  }

  function resize() {
    const vp = document.getElementById("viewport");
    yardCanvas.width = vp.clientWidth;
    yardCanvas.height = vp.clientHeight;
  }

  function bindEvents() {
    window.addEventListener("resize", resize);

    window.addEventListener("keydown", (e) => {
      WW.Audio.unlock();
      if (!e.repeat) {
        if (e.code === "ArrowUp" || e.code === "KeyW") {
          e.preventDefault();
          WW.Physics.stepSpeed(state.truck, 1);
        } else if (e.code === "ArrowDown" || e.code === "KeyX") {
          e.preventDefault();
          WW.Physics.stepSpeed(state.truck, -1);
        } else if (e.code === "Space") {
          e.preventDefault();
          WW.Physics.toggleHookup(state.truck, state.trailers);
        } else if (e.code === "Enter") {
          if (WW.Radio && WW.Radio.isPendingAck()) {
            e.preventDefault();
            WW.Radio.acknowledge104();
          }
        } else if (e.code === "KeyP") {
          e.preventDefault();
          togglePause();
        }
      }
      keys[e.code] = true;
    });

    window.addEventListener("keyup", (e) => {
      keys[e.code] = false;
    });

    document.getElementById("btn-hook").addEventListener("click", () => {
      WW.Audio.unlock();
      WW.Physics.toggleHookup(state.truck, state.trailers);
    });

    function togglePause() {
      state.paused = !state.paused;
      const pBtn = document.getElementById("btn-pause");
      if (pBtn) {
        pBtn.textContent = state.paused ? "▶ Resume [P]" : "⏸ Pause [P]";
        pBtn.classList.toggle("primary", state.paused);
      }
      if (state.paused) {
        WW.Audio.setPlayerHorn(false);
        WW.Audio.setEnabled(false);
      } else {
        const sBtn = document.getElementById("btn-sound");
        const soundWanted = !sBtn || sBtn.classList.contains("active");
        WW.Audio.setEnabled(soundWanted);
      }
    }

    const pauseBtn = document.getElementById("btn-pause");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", (e) => {
        e.target.blur();
        togglePause();
      });
    }

    const modeBtn = document.getElementById("btn-mode");
    if (modeBtn) {
      modeBtn.addEventListener("click", (e) => {
        state.beginnerMode = !state.beginnerMode;
        e.target.textContent = state.beginnerMode ? "🎯 Mode: Beginner" : "🏆 Mode: Pro";
        e.target.classList.toggle("active", state.beginnerMode);
        e.target.blur();
      });
    }

    document.getElementById("btn-dispatch").addEventListener("click", (e) => {
      e.target.blur();
      newDispatch(true);
    });

    document.getElementById("btn-traffic").addEventListener("click", (e) => {
      const next = !WW.AITractors.isTrafficEnabled();
      WW.AITractors.setTrafficEnabled(next);
      // Remove any still-coupled AI trailers if traffic was turned off
      if (!next) {
        state.trailers = state.trailers.filter((t) => t.owner !== "ai");
      }
      e.target.textContent = `Traffic: ${next ? "ON" : "OFF"}`;
      e.target.classList.toggle("active", next);
    });

    document.getElementById("btn-ai-truck").addEventListener("click", () => {
      WW.Audio.unlock();
      WW.AITractors.spawnRoadTractor(state.trailers, state.stalls, null, state.mission ? state.mission.targetStallId : null);
    });

    // Full Screen toggle button (works on ASUS ROG Ally X / touchscreens without a keyboard!)
    const fsBtn = document.getElementById("btn-fullscreen");
    if (fsBtn) {
      const updateFsLabel = () => {
        const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        fsBtn.textContent = isFs ? "✕ Exit Full" : "⛶ Full Screen";
        setTimeout(resize, 60);
      };
      fsBtn.addEventListener("click", () => {
        WW.Audio.unlock();
        const docEl = document.documentElement;
        if (!document.fullscreenElement && !document.webkitFullscreenElement) {
          if (docEl.requestFullscreen) docEl.requestFullscreen().catch(() => {});
          else if (docEl.webkitRequestFullscreen) docEl.webkitRequestFullscreen();
        } else {
          if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        }
      });
      document.addEventListener("fullscreenchange", updateFsLabel);
      document.addEventListener("webkitfullscreenchange", updateFsLabel);
    }

    // Show / Hide Right-Hand Dashboard Sidebar
    const sideBtn = document.getElementById("btn-toggle-sidebar");
    const sidePanel = document.getElementById("side-panel");
    if (sideBtn && sidePanel) {
      sideBtn.addEventListener("click", () => {
        const hidden = sidePanel.classList.toggle("hidden");
        sideBtn.classList.toggle("active", !hidden);
        sideBtn.textContent = hidden ? "☰ Menu" : "✕ Hide";
        resize();
      });
    }

    document.getElementById("btn-cab").addEventListener("click", (e) => {
      cabVisible = !cabVisible;
      document.getElementById("cab-overlay").classList.toggle("hidden", !cabVisible);
      e.target.classList.toggle("active", cabVisible);
    });

    const steerBtn = document.getElementById("btn-steer-win");
    const steerOverlay = document.getElementById("steer-overlay");
    const steerHeader = document.getElementById("steer-header");
    if (steerBtn && steerOverlay) {
      steerBtn.addEventListener("click", (e) => {
        steerVisible = !steerVisible;
        steerOverlay.classList.toggle("hidden", !steerVisible);
        // keep compact label
        e.target.classList.toggle("active", steerVisible);
      });
    }

    function makeDraggable(panel, handle) {
      if (!panel || !handle) return;
      let dragging = false;
      let offsetX = 0;
      let offsetY = 0;

      const startDrag = (clientX, clientY) => {
        const rect = panel.getBoundingClientRect();
        const vpRect = document.getElementById("viewport").getBoundingClientRect();
        // Switch from right-anchored to left-anchored on first drag
        panel.style.right = "auto";
        panel.style.bottom = "auto";
        panel.style.left = `${rect.left - vpRect.left}px`;
        panel.style.top = `${rect.top - vpRect.top}px`;
        dragging = true;
        offsetX = clientX - rect.left;
        offsetY = clientY - rect.top;
      };

      const moveDrag = (clientX, clientY) => {
        if (!dragging) return;
        const vpRect = document.getElementById("viewport").getBoundingClientRect();
        let nx = clientX - vpRect.left - offsetX;
        let ny = clientY - vpRect.top - offsetY;
        nx = Math.max(4, Math.min(vpRect.width - panel.offsetWidth - 4, nx));
        ny = Math.max(4, Math.min(vpRect.height - panel.offsetHeight - 36, ny));
        panel.style.left = `${nx}px`;
        panel.style.top = `${ny}px`;
      };

      const endDrag = () => { dragging = false; };

      handle.addEventListener("mousedown", (e) => { e.preventDefault(); startDrag(e.clientX, e.clientY); });
      window.addEventListener("mousemove", (e) => moveDrag(e.clientX, e.clientY));
      window.addEventListener("mouseup", endDrag);

      handle.addEventListener("touchstart", (e) => {
        if (e.touches.length > 0) startDrag(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener("touchmove", (e) => {
        if (dragging && e.touches.length > 0) moveDrag(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener("touchend", endDrag);
    }

    makeDraggable(steerOverlay, steerHeader);
    makeDraggable(document.getElementById("keys-overlay"), document.getElementById("keys-header"));
    makeDraggable(document.getElementById("cab-overlay"), document.getElementById("cab-header"));
    makeDraggable(document.getElementById("map-overlay"), document.getElementById("map-header"));

    const mapBtn = document.getElementById("btn-map-win");
    const mapOverlay = document.getElementById("map-overlay");
    if (mapBtn && mapOverlay) {
      mapBtn.addEventListener("click", (e) => {
        mapVisible = !mapVisible;
        mapOverlay.classList.toggle("hidden", !mapVisible);
        // keep compact label
        e.target.classList.toggle("active", mapVisible);
      });
    }

    const floorBtn = document.getElementById("btn-floor");
    if (floorBtn) {
      floorBtn.addEventListener("click", (e) => {
        state.floorType = state.floorType === "concrete" ? "asphalt" : "concrete";
        e.target.textContent = `Floor: ${state.floorType === "concrete" ? "Concrete" : "Asphalt"}`;
        e.target.classList.toggle("active", state.floorType === "concrete");
      });
    }

    const revLightBtn = document.getElementById("btn-rev-light");
    if (revLightBtn) {
      revLightBtn.addEventListener("click", (e) => {
        state.backupLightsOn = !state.backupLightsOn;
        e.target.textContent = `Rev Light: ${state.backupLightsOn ? "ON" : "OFF"}`;
        e.target.classList.toggle("active", state.backupLightsOn);
      });
    }

    const keysBtn = document.getElementById("btn-keys-win");
    const keysOverlay = document.getElementById("keys-overlay");
    if (keysBtn && keysOverlay) {
      keysBtn.addEventListener("click", (e) => {
        const hidden = keysOverlay.classList.toggle("hidden");
        // keep compact label
        e.target.classList.toggle("active", !hidden);
      });
    }

    const btn3d = document.getElementById("btn-3d");
    if (btn3d) {
      btn3d.addEventListener("click", (e) => {
        state.view3D = !state.view3D;
        e.target.textContent = `3D: ${state.view3D ? "ON" : "OFF"}`;
        e.target.classList.toggle("active", state.view3D);
      });
    }

    document.getElementById("btn-night").addEventListener("click", (e) => {
      const order = ["day", "dusk", "night"];
      const nextIdx = (order.indexOf(state.lightMode) + 1) % order.length;
      state.lightMode = order[nextIdx];
      const labels = { day: "☀️ Day", dusk: "🌆 Dusk", night: "🌙 Night" };
      e.target.textContent = labels[state.lightMode];
      e.target.classList.toggle("active", state.lightMode !== "day");
    });

    function switchTractorModel(newModel) {
      if (!newModel || state.truck.model === newModel) return;
      const oldModel = state.truck.model;
      // Put the old tractor into the office parking spot of the newly chosen tractor
      const targetSlot = state.officeFleet.find((f) => f.model === newModel);
      const oldSlot = state.officeFleet.find((f) => f.model === oldModel);
      if (targetSlot && oldSlot) {
        oldSlot.x = targetSlot.x;
        oldSlot.y = targetSlot.y;
      }
      state.truck.model = newModel;
      const sel = document.getElementById("select-tractor");
      if (sel) sel.value = newModel;
    }

    const tractorSel = document.getElementById("select-tractor");
    if (tractorSel) {
      tractorSel.addEventListener("change", (e) => {
        switchTractorModel(e.target.value);
        e.target.blur();
      });
    }

    // Click any parked fleet tractor by the office to hop in and drive it!
    yardCanvas.addEventListener("click", (e) => {
      WW.Audio.unlock();
      const rect = yardCanvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;

      const viewW = yardCanvas.width / zoom;
      const viewH = yardCanvas.height / zoom;
      const camX = Math.max(0, Math.min(WW.Config.WORLD_W - viewW, state.truck.x - viewW / 2));
      const camY = Math.max(0, Math.min(WW.Config.WORLD_H - viewH, state.truck.y - viewH / 2));

      const worldX = camX + clickX / zoom;
      const worldY = camY + clickY / zoom;

      for (const ft of state.officeFleet) {
        if (ft.model === state.truck.model) continue;
        if (Math.hypot(worldX - ft.x, worldY - ft.y) < 75) {
          switchTractorModel(ft.model);
          break;
        }
      }
    });

    const engSlider = document.getElementById("slider-engine-vol");
    if (engSlider) {
      engSlider.addEventListener("input", (e) => {
        WW.Audio.unlock();
        WW.Audio.setEngineVolume(Number(e.target.value) / 100);
      });
    }

    const btn104 = document.getElementById("btn-10-4");
    if (btn104) {
      btn104.addEventListener("click", () => {
        WW.Audio.unlock();
        if (WW.Radio) WW.Radio.acknowledge104();
      });
    }

    const btnCB = document.getElementById("btn-cb");
    if (btnCB) {
      btnCB.addEventListener("click", (e) => {
        WW.Audio.unlock();
        const next = !WW.Radio.isEnabled();
        WW.Radio.setEnabled(next);
        e.target.textContent = `📻 CB: ${next ? "ON" : "OFF"}`;
        e.target.classList.toggle("active", next);
      });
    }

    document.getElementById("btn-sound").addEventListener("click", (e) => {
      WW.Audio.unlock();
      const next = !WW.Audio.isEnabled();
      WW.Audio.setEnabled(next);
      e.target.textContent = `🔊 Sound: ${next ? "ON" : "OFF"}`;
      e.target.classList.toggle("active", next);
    });

    document.getElementById("btn-reset").addEventListener("click", resetTruck);

    document.getElementById("btn-zoom-in").addEventListener("click", () => {
      zoom = Math.min(1.25, +(zoom + 0.1).toFixed(2));
      document.getElementById("zoom-label").textContent = `${Math.round(zoom * 100)}%`;
    });

    document.getElementById("btn-zoom-out").addEventListener("click", () => {
      zoom = Math.max(0.55, +(zoom - 0.1).toFixed(2));
      document.getElementById("zoom-label").textContent = `${Math.round(zoom * 100)}%`;
    });
  }

  function updateHUD() {
    const kmh = Math.round(Math.abs(state.truck.speed) * 6);
    const deg = Math.round((state.truck.steer * 180) / Math.PI);
    const n = state.truck.speedNotch || 0;
    const gear = n > 0 ? `F${n}` : n < 0 ? `R${Math.abs(n)}` : "N";

    const padTag = WW.Gamepad && WW.Gamepad.isConnected() ? `${WW.Gamepad.getLabel()} | ` : "";
    document.getElementById("status-truck").textContent = `${padTag}Throttle: ${gear} (${kmh} km/h) | Steer: ${deg}°`;
    document.getElementById("cab-gear").textContent = `GEAR: ${gear}`;
    document.getElementById("status-coupling").textContent = state.truck.coupledTrailerId
      ? `Coupling: HOOKED (${state.truck.coupledTrailerId}) | Gear UP | Cables ON`
      : "Coupling: BOBTAIL (Unhooked)";
    document.getElementById("status-ai").textContent = WW.AITractors.getAnnouncement();
    const moneyEl = document.getElementById("money-display");
    if (moneyEl) {
      moneyEl.textContent = `Pay: $${state.money}`;
      moneyEl.style.color = state.money < 0 ? "#ff8a80" : "#b9f6ca";
    }
  }

  let crashFlash = 0;

  function loop() {
    if (!state.paused) {
      const pad = WW.Gamepad ? WW.Gamepad.poll() : null;
      if (pad) {
      if (pad.forward > 0 || pad.reverse > 0 || pad.hookJustPressed) WW.Audio.unlock();
      if (pad.hookJustPressed) WW.Physics.toggleHookup(state.truck, state.trailers);
      if (pad.dpadUpJustPressed) WW.Physics.stepSpeed(state.truck, 1);
      if (pad.dpadDownJustPressed) WW.Physics.stepSpeed(state.truck, -1);
      if (pad.cabJustPressed) { if (WW.Radio && WW.Radio.isPendingAck()) WW.Radio.acknowledge104(); else document.getElementById("btn-cab").click(); }
      if (pad.zoomInJustPressed) document.getElementById("btn-zoom-in").click();
      if (pad.zoomOutJustPressed) document.getElementById("btn-zoom-out").click();
      if (pad.dispatchJustPressed && (!state.mission || state.mission.completed)) newDispatch(false);
      if (pad.spawnAIJustPressed) WW.AITractors.spawnRoadTractor(state.trailers, state.stalls, null, state.mission ? state.mission.targetStallId : null);
    }

    const res = WW.Physics.updateShuntTruck(state.truck, keys, state.trailers, pad, WW.AITractors.getAll(), state.stalls, {
      beginnerMode: state.beginnerMode,
      missionTargetStallId: state.mission && !state.mission.completed ? state.mission.targetStallId : null
    });
    if (res.crashed) {
      crashFlash = 18;
      const pen = WW.Config.ECONOMY.buildingDamagePenalty;
      state.money -= pen;
      if (WW.Radio) WW.Radio.announceCrash(res.crashReason);
      document.getElementById("mission-text").textContent =
        `💥 ${res.crashReason || "COLLISION"}! -$${pen} deducted. Watch your mirrors & rear camera!`;
      clearTimeout(state.crashMsgTimer);
      state.crashMsgTimer = setTimeout(() => {
        if (state.mission && !state.mission.completed && state.mission.text) {
          document.getElementById("mission-text").textContent = state.mission.text;
        }
      }, 3000);
    }
    WW.Audio.updateEngine(state.truck.speed, res.throttle);
    if (WW.Radio) WW.Radio.trackSpeed(state.truck.speed);
    const hornPressed = !!(keys["KeyH"] || (pad && pad.horn));
    WW.Audio.setPlayerHorn(hornPressed);
    WW.Renderer.updateSmoke(state);
    if (WW.StreetTraffic) WW.StreetTraffic.update(WW.AITractors.getAll(), state.trailers);
    WW.AITractors.update(state.trailers, state.truck, state.stalls, state.mission ? state.mission.targetStallId : null);
    WW.Audio.updateAITractors(WW.AITractors.getAll(), state.truck);
      checkMission();
      updateHUD();
    }

    // Clear & center camera on shunt truck with smooth bounds clamping
    yardCtx.clearRect(0, 0, yardCanvas.width, yardCanvas.height);
    const viewW = yardCanvas.width / zoom;
    const viewH = yardCanvas.height / zoom;
    let camX = Math.max(0, Math.min(WW.Config.WORLD_W - viewW, state.truck.x - viewW / 2));
    let camY = Math.max(0, Math.min(WW.Config.WORLD_H - viewH, state.truck.y - viewH / 2));

    // Brief camera shake on building impact
    if (crashFlash > 0) {
      camX += (Math.random() - 0.5) * 14;
      camY += (Math.random() - 0.5) * 14;
      crashFlash--;
    }

    yardCtx.save();
    yardCtx.scale(zoom, zoom);
    yardCtx.translate(-camX, -camY);
    WW.Renderer.drawYard(yardCtx, state);
    yardCtx.restore();

    if (crashFlash > 0) {
      yardCtx.fillStyle = `rgba(220, 20, 20, ${crashFlash * 0.022})`;
      yardCtx.fillRect(0, 0, yardCanvas.width, yardCanvas.height);
    }

    if (state.paused) {
      yardCtx.save();
      yardCtx.fillStyle = "rgba(10, 25, 47, 0.55)";
      yardCtx.fillRect(0, 0, yardCanvas.width, yardCanvas.height);
      yardCtx.fillStyle = "#ffca28";
      yardCtx.font = "900 44px Arial";
      yardCtx.textAlign = "center";
      yardCtx.fillText("⏸ PAUSED", yardCanvas.width / 2, yardCanvas.height / 2 - 8);
      yardCtx.fillStyle = "#ffffff";
      yardCtx.font = "700 15px Arial";
      yardCtx.fillText("Click Resume or press P to continue", yardCanvas.width / 2, yardCanvas.height / 2 + 24);
      yardCtx.restore();
    }

    if (mapVisible && mapCtx) WW.Renderer.drawMiniMap(mapCtx, mapCanvas.width, mapCanvas.height, state);

    if (cabVisible) {
      WW.CabView.render(cabCtx, cabCanvas.width, cabCanvas.height, state);
    }

    if (steerVisible && steerCtx) {
      WW.Renderer.drawSteerWidget(steerCtx, steerCanvas.width, steerCanvas.height, state.truck);
      const degBadge = document.getElementById("steer-deg-badge");
      if (degBadge) {
        const d = Math.round((state.truck.steer * 180) / Math.PI);
        degBadge.textContent = `${d > 0 ? "+" : ""}${d}°`;
      }
    }

    requestAnimationFrame(loop);
  }

  resize();
  createInitialState();
  bindEvents();
  requestAnimationFrame(loop);

  return { state };
})();
