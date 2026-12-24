// Westway Forwarding — Safe Xbox / XInput Gamepad Module (Baseline-Calibrated)
window.WW = window.WW || {};

WW.Gamepad = (function () {
  const DEADZONE = 0.16;
  const TRIGGER_DEADZONE = 0.06;

  let activeIndex = -1;
  let connectedName = null;
  let prevButtons = {};
  const baselines = {}; // index -> { axes: [...] }

  function applyDeadzone(val, dz) {
    if (Math.abs(val) < dz) return 0;
    const sign = Math.sign(val);
    const norm = Math.min(1, (Math.abs(val) - dz) / (1 - dz));
    return sign * (norm * 0.45 + norm * norm * norm * 0.55);
  }

  function recordBaseline(pad) {
    if (!baselines[pad.index]) {
      baselines[pad.index] = {
        axes: Array.from(pad.axes || [])
      };
    }
  }

  function isButtonDown(pad, idx) {
    const b = pad.buttons && pad.buttons[idx];
    return !!(b && (b.pressed || b.value > 0.5));
  }

  function hasNewActivity(pad) {
    if (!pad || !pad.connected) return false;
    recordBaseline(pad);

    // 1. Any pressed button (strongest signal that user is holding THIS controller)
    for (let i = 0; i < pad.buttons.length; i++) {
      if (pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.35)) {
        return true;
      }
    }

    // 2. Any axis moved significantly AWAY from its resting baseline
    const base = baselines[pad.index].axes;
    for (let i = 0; i < pad.axes.length; i++) {
      const bVal = base[i] !== undefined ? base[i] : 0;
      if (Math.abs(pad.axes[i] - bVal) > 0.28) {
        return true;
      }
    }
    return false;
  }

  function getActivePad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();

    // Record baselines for all connected pads first
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) recordBaseline(pads[i]);
    }

    // 1. If any standard-mapped controller (Xbox) has new activity, lock onto it immediately
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected && p.mapping === "standard" && hasNewActivity(p)) {
        if (activeIndex !== i) prevButtons = {};
        activeIndex = i;
        return p;
      }
    }

    // 2. Keep current active pad if still connected
    if (activeIndex >= 0 && pads[activeIndex] && pads[activeIndex].connected) {
      return pads[activeIndex];
    }

    // 3. Otherwise default to the first standard-mapped controller (ignores flight sticks/pedals)
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected && p.mapping === "standard") {
        activeIndex = i;
        return p;
      }
    }

    return null;
  }

  function buttonJustPressed(pad, idx) {
    const now = isButtonDown(pad, idx);
    const was = !!prevButtons[idx];
    prevButtons[idx] = now;
    return now && !was;
  }

  function poll() {
    const pad = getActivePad();
    if (!pad) {
      connectedName = null;
      activeIndex = -1;
      prevButtons = {};
      return null;
    }

    connectedName = pad.id || "Xbox Controller";
    const base = baselines[pad.index] ? baselines[pad.index].axes : [];

    // 1. LEFT STICK (Axis 1 = Y): Forward (Up) / Reverse (Down)
    const base1 = Math.abs(base[1] || 0) < 0.25 ? (base[1] || 0) : 0;
    const rawLY = (pad.axes[1] || 0) - base1;
    const lStickY = applyDeadzone(rawLY, 0.16);

    const rtVal = pad.buttons[7] ? pad.buttons[7].value : 0;
    const ltVal = pad.buttons[6] ? pad.buttons[6].value : 0;

    let forward = rtVal > TRIGGER_DEADZONE ? (rtVal - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE) : 0;
    let reverse = ltVal > TRIGGER_DEADZONE ? (ltVal - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE) : 0;

    if (forward === 0 && reverse === 0) {
      if (lStickY < 0) forward = -lStickY;
      else if (lStickY > 0) reverse = lStickY;
    }

    // 2. RIGHT STICK (Axis 2 = X, Axis 3 = Y): Upper-Arc Steering Wheel (9 o'clock = Left, 12 = Center, 3 = Right)
    // Lower clock (below 9-3 horizontal) is ignored!
    const base2 = Math.abs(base[2] || 0) < 0.25 ? (base[2] || 0) : 0;
    const base3 = Math.abs(base[3] || 0) < 0.25 ? (base[3] || 0) : 0;
    const rawRX = pad.axes.length >= 3 ? (pad.axes[2] || 0) - base2 : 0;
    const rawRY = pad.axes.length >= 4 ? (pad.axes[3] || 0) - base3 : 0;

    let steer = 0;
    const rMag = Math.hypot(rawRX, rawRY);
    if (rMag > 0.20) {
      // True angle from 12 o'clock: -PI/2 at 9 o'clock, 0 at 12 o'clock, +PI/2 at 3 o'clock
      const angleFromTop = Math.atan2(rawRX, -rawRY);

      // Symmetrical buffer past 9 and 3 o'clock (down to ~7:30 on left and ~4:30 on right)
      // so dipping slightly below 9 or 3 holds FULL LOCK instead of jumping to center!
      // Only the bottom zone around 6 o'clock (past ~7:30 / 4:30) is ignored.
      if (Math.abs(angleFromTop) <= Math.PI * 0.78) {
        const clampedAngle = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, angleFromTop));
        const norm = clampedAngle / (Math.PI / 2);

        // Fine-degree steering curve: extra smooth & precise around 11-12-1 o'clock
        const absN = Math.abs(norm);
        if (absN > 0.04) {
          const adj = (absN - 0.04) / 0.96;
          steer = Math.sign(norm) * (adj * 0.30 + Math.pow(adj, 2.2) * 0.70);
        }
      }
    }

    return {
      connected: true,
      index: pad.index,
      name: connectedName,
      steer,
      forward,
      reverse,
      brake: isButtonDown(pad, 1),                                            // B = Air Brake
      brakeJustPressed: buttonJustPressed(pad, 1),                            // B edge -> Air Brake hiss
      hookJustPressed: buttonJustPressed(pad, 0),                             // A = Hook/Unhook
      cabJustPressed: buttonJustPressed(pad, 2),                              // X = Cab View
      horn: isButtonDown(pad, 3),                                             // Y = Air Horn (hold)
      zoomOutJustPressed: buttonJustPressed(pad, 4),                          // LB = Zoom Out
      zoomInJustPressed: buttonJustPressed(pad, 5),                           // RB = Zoom In
      dispatchJustPressed: buttonJustPressed(pad, 9),                         // Menu = New Dispatch
      spawnAIJustPressed: buttonJustPressed(pad, 8),                          // View = Spawn Road Tractor
      dpadUpJustPressed: buttonJustPressed(pad, 12),                          // D-Pad Up = Notch +1
      dpadDownJustPressed: buttonJustPressed(pad, 13)                         // D-Pad Down = Notch -1
    };
  }

  function isConnected() {
    return !!connectedName;
  }

  function getLabel() {
    return activeIndex >= 0 ? `🎮 Xbox #${activeIndex + 1}` : "";
  }

  window.addEventListener("gamepadconnected", (e) => {
    recordBaseline(e.gamepad);
    if (e.gamepad.mapping === "standard" && activeIndex === -1) {
      activeIndex = e.gamepad.index;
      connectedName = e.gamepad.id || "Xbox Controller";
    }
    if (WW.Audio) WW.Audio.unlock();
  });

  window.addEventListener("gamepaddisconnected", (e) => {
    delete baselines[e.gamepad.index];
    if (e.gamepad.index === activeIndex) {
      activeIndex = -1;
      connectedName = null;
      prevButtons = {};
    }
  });

  return {
    poll,
    isConnected,
    getLabel
  };
})();
