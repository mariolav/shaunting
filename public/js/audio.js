// Westway Forwarding — Deep Cat-Style Diesel Purr ("Ronroneo"), Loud Throttle Growl, Quiet Backup Alarm, Hookup, Air Brake & Horns
window.WW = window.WW || {};

WW.Audio = (function () {
  let ctx = null;
  let enabled = true;
  let started = false;
  let engineVolume = 1.50; // Louder default presence

  // Player Tractor Heavy Diesel ("Cat Ronroneo" idle + strong throttle roar)
  let pSubOsc = null;       // Deep 32Hz crankshaft fundamental
  let pGrowlOsc = null;     // 64Hz warm 2nd harmonic (filtered triangle for throaty diesel body)
  let pGrowlFilter = null;
  let pNoiseFilter = null;  // Filtered brown noise for exhaust/combustion rumble
  let pChugLfo = null;      // Rhythmic cylinder firing pulse ("ronroneo" purr)
  let pChugDepth = null;
  let pEngineMaster = null; // Master gain for player engine
  let pThrottleGain = null; // Extra exhaust roar when stepping on the gas
  let pThrottleFilter = null;

  // AI Road Tractor Deep Diesel (louder & more present)
  let aiSubOsc = null;
  let aiGrowlOsc = null;
  let aiFilter = null;
  let aiChugLfo = null;
  let aiChugDepth = null;
  let aiGain = null;

  let lastBeepTime = 0;
  let lastAiBeepTime = 0;
  let lastCrashTime = 0;
  let lastBrakeTime = 0;
  let lastAiBrakeTime = 0;

  // Player continuous air horn nodes
  let hornOsc1 = null;
  let hornOsc2 = null;
  let hornGain = null;
  let hornActive = false;

  function createBrownNoiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 3.4;
    }
    return buf;
  }

  function createWhiteNoiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function init() {
    if (started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    // --- 1. Player Tractor Heavy Cat-Style Diesel ---
    pEngineMaster = ctx.createGain();
    pEngineMaster.gain.value = enabled ? 0.28 * engineVolume : 0.0;
    pEngineMaster.connect(ctx.destination);

    // A) Deep crankshaft sub-bass (smooth sine)
    pSubOsc = ctx.createOscillator();
    pSubOsc.type = "sine";
    pSubOsc.frequency.value = 32;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.52;
    pSubOsc.connect(subGain);
    subGain.connect(pEngineMaster);
    pSubOsc.start();

    // B) Warm throaty diesel body (heavily lowpassed triangle — NO motorcycle buzz!)
    pGrowlOsc = ctx.createOscillator();
    pGrowlOsc.type = "triangle";
    pGrowlOsc.frequency.value = 64;
    pGrowlFilter = ctx.createBiquadFilter();
    pGrowlFilter.type = "lowpass";
    pGrowlFilter.frequency.value = 130;
    pGrowlFilter.Q.value = 1.1;
    const growlGain = ctx.createGain();
    growlGain.gain.value = 0.36;
    pGrowlOsc.connect(pGrowlFilter);
    pGrowlFilter.connect(growlGain);
    growlGain.connect(pEngineMaster);
    pGrowlOsc.start();

    // C) Rhythmic combustion rumble (brown noise modulated by cylinder-firing LFO = "Cat ronroneo")
    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = createBrownNoiseBuffer(2.5);
    brownSrc.loop = true;

    pNoiseFilter = ctx.createBiquadFilter();
    pNoiseFilter.type = "lowpass";
    pNoiseFilter.frequency.value = 135;
    pNoiseFilter.Q.value = 0.9;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.58;

    // Rhythmic Cat purr LFO (~9.5 Hz at idle -> ~22 Hz under throttle)
    pChugLfo = ctx.createOscillator();
    pChugLfo.type = "sine";
    pChugLfo.frequency.value = 9.5;
    pChugDepth = ctx.createGain();
    pChugDepth.gain.value = 0.24; // Noticeable rhythmic diesel purr!
    pChugLfo.connect(pChugDepth);
    pChugDepth.connect(rumbleGain.gain);
    pChugDepth.connect(growlGain.gain);

    brownSrc.connect(pNoiseFilter);
    pNoiseFilter.connect(rumbleGain);
    rumbleGain.connect(pEngineMaster);

    // D) Extra Diesel Throttle Roar (kicks in strongly when stepping on the gas!)
    const throttleNoise = ctx.createBufferSource();
    throttleNoise.buffer = createBrownNoiseBuffer(2.5);
    throttleNoise.loop = true;

    pThrottleFilter = ctx.createBiquadFilter();
    pThrottleFilter.type = "bandpass";
    pThrottleFilter.frequency.value = 160;
    pThrottleFilter.Q.value = 0.85;

    pThrottleGain = ctx.createGain();
    pThrottleGain.gain.value = 0.0;

    throttleNoise.connect(pThrottleFilter);
    pThrottleFilter.connect(pThrottleGain);
    pThrottleGain.connect(pEngineMaster);

    brownSrc.start();
    throttleNoise.start();
    pChugLfo.start();

    // --- 2. AI Road Tractor Deep Cat-Style Diesel (louder & richer) ---
    const aiBrown = ctx.createBufferSource();
    aiBrown.buffer = createBrownNoiseBuffer(2.5);
    aiBrown.loop = true;

    aiSubOsc = ctx.createOscillator();
    aiSubOsc.type = "sine";
    aiSubOsc.frequency.value = 28;

    aiGrowlOsc = ctx.createOscillator();
    aiGrowlOsc.type = "triangle";
    aiGrowlOsc.frequency.value = 56;

    aiFilter = ctx.createBiquadFilter();
    aiFilter.type = "lowpass";
    aiFilter.frequency.value = 125;
    aiFilter.Q.value = 0.9;

    aiGain = ctx.createGain();
    aiGain.gain.value = 0.0;

    aiChugLfo = ctx.createOscillator();
    aiChugLfo.type = "sine";
    aiChugLfo.frequency.value = 8.8;
    aiChugDepth = ctx.createGain();
    aiChugDepth.gain.value = 0.04;
    aiChugLfo.connect(aiChugDepth);
    aiChugDepth.connect(aiGain.gain);

    aiBrown.connect(aiFilter);
    aiSubOsc.connect(aiFilter);
    aiGrowlOsc.connect(aiFilter);
    aiFilter.connect(aiGain);
    aiGain.connect(ctx.destination);

    aiBrown.start();
    aiSubOsc.start();
    aiGrowlOsc.start();
    aiChugLfo.start();

    started = true;
  }

  function unlock() {
    if (!started) init();
    if (ctx && ctx.state === "suspended") ctx.resume();
  }

  function setEnabled(val) {
    enabled = val;
    if (!ctx) return;
    if (pEngineMaster) {
      pEngineMaster.gain.setTargetAtTime(enabled ? 0.28 * engineVolume : 0.0, ctx.currentTime, 0.08);
    }
    if (aiGain && !enabled) aiGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.08);
  }

  function isEnabled() {
    return enabled;
  }

  function setEngineVolume(val) {
    engineVolume = Math.max(0, Math.min(2.4, Number(val) || 0));
    if (ctx && enabled && pEngineMaster) {
      pEngineMaster.gain.setTargetAtTime(0.28 * engineVolume, ctx.currentTime, 0.08);
    }
  }

  function getEngineVolume() {
    return engineVolume;
  }

  function updateEngine(speed, throttle) {
    if (!started || !ctx || !enabled) return;
    const absSpeed = Math.abs(speed);
    const load = throttle ? 1.0 : 0.0;
    const rpm = Math.min(1, absSpeed / 2.2 + (throttle ? 0.25 : 0));

    // Deep, rhythmic Cat-diesel pitch & purr curve
    pSubOsc.frequency.setTargetAtTime(31 + rpm * 22, ctx.currentTime, 0.10);
    pGrowlOsc.frequency.setTargetAtTime(62 + rpm * 44, ctx.currentTime, 0.10);
    pGrowlFilter.frequency.setTargetAtTime(125 + rpm * 155 + load * 65, ctx.currentTime, 0.10);
    pNoiseFilter.frequency.setTargetAtTime(130 + rpm * 170 + load * 75, ctx.currentTime, 0.10);

    // Rhythmic cylinder-firing purr ("ronroneo"): 9.5 Hz idle -> 21 Hz under load
    pChugLfo.frequency.setTargetAtTime(9.5 + rpm * 11.5, ctx.currentTime, 0.10);

    // Step on the gas -> noticeably louder, deeper diesel surge!
    const baseMaster = 0.26 + rpm * 0.18 + load * 0.14;
    pEngineMaster.gain.setTargetAtTime(baseMaster * engineVolume, ctx.currentTime, 0.10);

    // Extra exhaust/turbo roar when stepping on the diesel pedal
    const roarLevel = load > 0 ? (0.35 + rpm * 0.45) : (absSpeed > 0.2 ? 0.10 : 0.0);
    pThrottleFilter.frequency.setTargetAtTime(145 + rpm * 180, ctx.currentTime, 0.10);
    pThrottleGain.gain.setTargetAtTime(roarLevel, ctx.currentTime, 0.09);

    // Gentle player backup alarm
    if (speed < -0.10) {
      const now = ctx.currentTime;
      if (now - lastBeepTime >= 0.78) {
        lastBeepTime = now;
        playBackupBeep(960, 0.016);
      }
    }
  }

  function updateAITractors(aiList, playerTruck) {
    if (!started || !ctx || !enabled || !aiGain) return;
    if (!aiList || aiList.length === 0) {
      aiGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
      return;
    }

    let closest = null;
    let minDist = Infinity;
    let anyBacking = false;
    let backingVol = 0;

    for (const ai of aiList) {
      if (ai.state === "office_parked") continue;
      const d = Math.hypot(ai.x - playerTruck.x, ai.y - playerTruck.y);
      if (d < minDist) {
        minDist = d;
        closest = ai;
      }
      if (ai.speed < -0.08) {
        anyBacking = true;
        const v = Math.max(0.004, 0.012 * Math.max(0, 1 - d / 1500));
        if (v > backingVol) backingVol = v;
      }
    }

    if (closest) {
      const prox = Math.max(0.14, 1 - minDist / 1650);
      const spdNorm = Math.min(1, Math.abs(closest.speed) / 2.2);
      const aiAccelerating = Math.abs(closest.speed) > 0.25 ? 1 : 0;
      aiSubOsc.frequency.setTargetAtTime(27 + spdNorm * 18, ctx.currentTime, 0.10);
      aiGrowlOsc.frequency.setTargetAtTime(54 + spdNorm * 36, ctx.currentTime, 0.10);
      aiFilter.frequency.setTargetAtTime(115 + spdNorm * 140 + aiAccelerating * 45, ctx.currentTime, 0.10);
      aiChugLfo.frequency.setTargetAtTime(8.5 + spdNorm * 10, ctx.currentTime, 0.10);
      // Louder AI diesel presence, especially when stepping on the gas!
      const vol = (0.16 + spdNorm * 0.22 + aiAccelerating * 0.08) * prox * Math.min(1.4, Math.max(0.5, engineVolume * 0.8));
      aiGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.10);
    } else {
      aiGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
    }

    if (anyBacking) {
      const now = ctx.currentTime;
      if (now - lastAiBeepTime >= 0.74) {
        lastAiBeepTime = now;
        playBackupBeep(880, backingVol);
      }
    }
  }

  // Soft, low-volume backup beep
  function playBackupBeep(freq, vol) {
    if (!ctx || !enabled) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq || 960, ctx.currentTime);
    const v = vol || 0.015;
    g.gain.setValueAtTime(0.0005, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(v, ctx.currentTime + 0.025);
    g.gain.setValueAtTime(v, ctx.currentTime + 0.24);
    g.gain.exponentialRampToValueAtTime(0.0005, ctx.currentTime + 0.30);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.32);
  }

  function playHookup(isHooking) {
    unlock();
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;

    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = "square";
    click.frequency.setValueAtTime(isHooking ? 920 : 620, now);
    click.frequency.exponentialRampToValueAtTime(180, now + 0.045);
    clickGain.gain.setValueAtTime(0.20, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    click.connect(clickGain);
    clickGain.connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.055);

    const clunk = ctx.createOscillator();
    const clunkGain = ctx.createGain();
    clunk.type = "triangle";
    clunk.frequency.setValueAtTime(isHooking ? 145 : 105, now + 0.02);
    clunk.frequency.exponentialRampToValueAtTime(40, now + 0.16);
    clunkGain.gain.setValueAtTime(0.24, now + 0.02);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    clunk.connect(clunkGain);
    clunkGain.connect(ctx.destination);
    clunk.start(now + 0.02);
    clunk.stop(now + 0.19);

    const noise = ctx.createBufferSource();
    noise.buffer = createWhiteNoiseBuffer(0.32);
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = isHooking ? 2600 : 1850;

    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.001, now + 0.08);
    hissGain.gain.linearRampToValueAtTime(0.11, now + 0.13);
    hissGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(bandpass);
    bandpass.connect(hissGain);
    hissGain.connect(ctx.destination);
    noise.start(now + 0.08);
  }

  function playCrash() {
    unlock();
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    if (now - lastCrashTime < 0.55) return;
    lastCrashTime = now;

    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = "sawtooth";
    boom.frequency.setValueAtTime(115, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    boomGain.gain.setValueAtTime(0.45, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.52);

    const noise = ctx.createBufferSource();
    noise.buffer = createWhiteNoiseBuffer(0.65);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(2200, now);
    lowpass.frequency.exponentialRampToValueAtTime(300, now + 0.6);

    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.50, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    noise.connect(lowpass);
    lowpass.connect(crunchGain);
    crunchGain.connect(ctx.destination);
    noise.start(now);
  }

  // Famous heavy truck air-brake exhaust hiss ("PSSSHHH!")
  function playAirBrake(volume, isAI) {
    unlock();
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    if (isAI) {
      if (now - lastAiBrakeTime < 0.7) return;
      lastAiBrakeTime = now;
    } else {
      if (now - lastBrakeTime < 0.45) return;
      lastBrakeTime = now;
    }

    const vol = volume !== undefined ? volume : 0.24;
    const dur = 0.48;
    const noise = ctx.createBufferSource();
    noise.buffer = createWhiteNoiseBuffer(dur);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(isAI ? 2400 : 2800, now);
    bp.frequency.exponentialRampToValueAtTime(1100, now + dur);
    bp.Q.value = 1.1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
  }

  // Player dual-tone semi-truck air horn (hold Y on Xbox or H on keyboard)
  function setPlayerHorn(active) {
    if (active === hornActive) return;
    if (active) {
      unlock();
      if (!ctx || !enabled) return;
      const now = ctx.currentTime;
      hornOsc1 = ctx.createOscillator();
      hornOsc2 = ctx.createOscillator();
      hornOsc1.type = "sawtooth";
      hornOsc2.type = "sawtooth";
      hornOsc1.frequency.setValueAtTime(175, now);
      hornOsc2.frequency.setValueAtTime(220, now);

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 680;
      filter.Q.value = 1.5;

      hornGain = ctx.createGain();
      hornGain.gain.setValueAtTime(0.001, now);
      hornGain.gain.linearRampToValueAtTime(0.16, now + 0.04);

      hornOsc1.connect(filter);
      hornOsc2.connect(filter);
      filter.connect(hornGain);
      hornGain.connect(ctx.destination);

      hornOsc1.start(now);
      hornOsc2.start(now);
      hornActive = true;
    } else {
      hornActive = false;
      if (ctx && hornGain) {
        const now = ctx.currentTime;
        hornGain.gain.cancelScheduledValues(now);
        hornGain.gain.setValueAtTime(hornGain.gain.value, now);
        hornGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.08);
        const o1 = hornOsc1;
        const o2 = hornOsc2;
        setTimeout(() => {
          try { if (o1) o1.stop(); if (o2) o2.stop(); } catch (e) {}
        }, 100);
      }
      hornOsc1 = null;
      hornOsc2 = null;
      hornGain = null;
    }
  }

  // Incoming AI road tractor double-honk air horn when blocked
  function playAIHorn(dist) {
    unlock();
    if (!ctx || !enabled) return;
    const prox = Math.max(0.18, 1 - (dist || 0) / 1400);
    const vol = 0.14 * prox;
    const now = ctx.currentTime;

    [0, 0.34].forEach((offset, idx) => {
      const dur = idx === 0 ? 0.22 : 0.36;
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = "sawtooth";
      o2.type = "sawtooth";
      o1.frequency.setValueAtTime(155, now + offset);
      o2.frequency.setValueAtTime(196, now + offset);

      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 620;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(vol, now + offset + 0.03);
      g.gain.setValueAtTime(vol, now + offset + dur - 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

      o1.connect(f);
      o2.connect(f);
      f.connect(g);
      g.connect(ctx.destination);

      o1.start(now + offset);
      o2.start(now + offset);
      o1.stop(now + offset + dur + 0.02);
      o2.stop(now + offset + dur + 0.02);
    });
  }

  // Old-school CB Radio mic-key static burst & roger-beep squelch tail
  function playCBSquelch(isEnd) {
    unlock();
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;

    const dur = isEnd ? 0.16 : 0.12;
    const noise = ctx.createBufferSource();
    noise.buffer = createWhiteNoiseBuffer(dur);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1850;
    bp.Q.value = 2.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);

    if (isEnd) {
      const beep = ctx.createOscillator();
      const bg = ctx.createGain();
      beep.type = "sine";
      beep.frequency.setValueAtTime(1480, now + 0.02);
      bg.gain.setValueAtTime(0.001, now + 0.02);
      bg.gain.linearRampToValueAtTime(0.07, now + 0.035);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      beep.connect(bg);
      bg.connect(ctx.destination);
      beep.start(now + 0.02);
      beep.stop(now + 0.13);
    }
  }

  return {
    unlock,
    setEnabled,
    isEnabled,
    updateEngine,
    updateAITractors,
    playHookup,
    playCrash,
    playAirBrake,
    setPlayerHorn,
    playAIHorn,
    setEngineVolume,
    getEngineVolume,
    playCBSquelch
  };
})();
