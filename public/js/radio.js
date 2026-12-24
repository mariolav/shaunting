// Westway Forwarding — Old-School CB Radio Dispatcher (Older Gruff Voice, Dynamic Nicknames & 10-4 Acknowledge)
window.WW = window.WW || {};

WW.Radio = (function () {
  let voiceEnabled = true;
  let selectedVoice = null;
  let pendingAck = false;
  let ackTimer = null;
  let idleNagTimer = null;
  let maxSpeedSeen = 0;
  let missionStartTime = Date.now();
  let lastCallout = "";

  const NICKNAMES = {
    normal: ["Crackerjack", "Good Buddy", "Rubber Duck", "Big Rig", "Ace", "Diesel", "Skipper", "Partner"],
    slow: ["Sleepy", "Slowpoke", "Sunday Driver", "Coffee Break", "Easy Rider"],
    fast: ["Flash", "Hotshot", "Bandit", "Leadfoot", "Hammer Down"]
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function loadVoices() {
    if (!window.speechSynthesis) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;

    // Prioritize natural/older-sounding English male voices (less robotic)
    const preferred = [
      "Natural", "Christopher", "Eric", "Roger", "Guy", "George", "Daniel", "David", "Mark", "Google UK English Male"
    ];
    for (const name of preferred) {
      const found = voices.find((v) => v.lang && v.lang.startsWith("en") && v.name.includes(name) && !v.name.includes("Jenny") && !v.name.includes("Aria") && !v.name.includes("Zira"));
      if (found) {
        selectedVoice = found;
        return;
      }
    }
    selectedVoice = voices.find((v) => v.lang && v.lang.startsWith("en")) || voices[0];
  }

  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function speakCB(text, onDone) {
    lastCallout = text;
    if (!voiceEnabled) {
      if (onDone) onDone();
      return;
    }

    if (WW.Audio && WW.Audio.playCBSquelch) {
      WW.Audio.playCBSquelch(false);
    }

    if (!window.speechSynthesis) {
      if (onDone) onDone();
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      if (!selectedVoice) loadVoices();
      if (selectedVoice) utter.voice = selectedVoice;
      utter.pitch = 0.84; // Natural deeper tone without robotic distortion
      utter.rate = 0.93;  // Relaxed veteran cadence
      utter.volume = 0.95;

      utter.onend = () => {
        if (WW.Audio && WW.Audio.playCBSquelch) {
          WW.Audio.playCBSquelch(true);
        }
        if (onDone) onDone();
      };
      utter.onerror = () => {
        if (onDone) onDone();
      };

      setTimeout(() => {
        window.speechSynthesis.speak(utter);
      }, 110);
    } catch (e) {
      if (onDone) onDone();
    }
  }

  function getDriverNickname() {
    const elapsedSec = (Date.now() - missionStartTime) / 1000;
    if (maxSpeedSeen > 1.75) return pick(NICKNAMES.fast);
    if (elapsedSec > 55) return pick(NICKNAMES.slow);
    return pick(NICKNAMES.normal);
  }

  function showBubble(msgText, showAckBtn) {
    const el = document.getElementById("cb-bubble");
    const txt = document.getElementById("cb-msg-text");
    const btn = document.getElementById("btn-10-4");
    if (!el || !txt) return;
    txt.textContent = msgText;
    if (btn) btn.style.display = showAckBtn ? "inline-block" : "none";
    el.classList.remove("hidden");
  }

  function hideBubble() {
    const el = document.getElementById("cb-bubble");
    if (el) el.classList.add("hidden");
  }

  function clearTimers() {
    clearTimeout(ackTimer);
    clearTimeout(idleNagTimer);
  }

  function announceDispatch(trailerNum, fromLabel, destLabel, isSlow, isFast) {
    clearTimers();
    pendingAck = true;

    let nick = pick(NICKNAMES.normal);
    if (isFast) nick = pick(NICKNAMES.fast);
    else if (isSlow) nick = pick(NICKNAMES.slow);

    const templates = [
      `Breaker one-nine. Hey ${nick}, grab trailer ${trailerNum} from the ${fromLabel} and put her in ${destLabel}. Come on back.`,
      `Hey ${nick}, you got your ears on? Take trailer ${trailerNum} out of the ${fromLabel} over to ${destLabel}. Ten-four?`,
      `Westway Dispatch to ${nick}. Haul trailer ${trailerNum} from the ${fromLabel} right into ${destLabel}, over.`,
      `Hey ${nick}, move trailer ${trailerNum} from the ${fromLabel} to ${destLabel}, and keep the shiny side up.`
    ];

    const line = pick(templates);
    showBubble(`📻 "${line}"`, true);
    speakCB(line);

    maxSpeedSeen = 0;
    missionStartTime = Date.now();

    ackTimer = setTimeout(() => {
      if (pendingAck) {
        const nag = pick([
          `Breaker, breaker! Hey Sleepy, you fall asleep in that cab? Give me a ten-four on trailer ${trailerNum}.`,
          `Hello? Earth to Sleepy! Put down the coffee and copy trailer ${trailerNum} to ${destLabel}.`
        ]);
        showBubble(`📻 "${nag}"`, true);
        speakCB(nag);
      }
    }, 14000);

    idleNagTimer = setTimeout(() => {
      const slowNag = pick([
        `Hey Sleepy, how is it going with trailer ${trailerNum}? We do not have all night.`,
        `Come on Sleepy, let's get rolling! ${destLabel} is waiting on trailer ${trailerNum}.`
      ]);
      showBubble(`📻 "${slowNag}"`, false);
      speakCB(slowNag, () => {
        setTimeout(() => { if (!pendingAck) hideBubble(); }, 3500);
      });
    }, 50000);
  }

  function acknowledge104() {
    if (!pendingAck) return;
    pendingAck = false;
    clearTimeout(ackTimer);

    showBubble(`🎙️ You: "10-4, Good Buddy! On my way!"`, false);
    if (WW.Audio && WW.Audio.playCBSquelch) {
      WW.Audio.playCBSquelch(true);
    }
    setTimeout(() => {
      if (!pendingAck) hideBubble();
    }, 2200);
  }

  function announceComplete(grade, pay, trailerNum) {
    clearTimers();
    pendingAck = false;
    const nick = getDriverNickname();

    let line;
    if (grade.includes("PERFECT")) {
      line = pick([
        `Right on the money, ${nick}! Nice job on ${trailerNum}. That is ${pay} bucks in your pocket.`,
        `Look at that, ${nick}. Straight as an arrow on ${trailerNum}. Good buddy, here is ${pay} dollars.`
      ]);
    } else if (grade.includes("GOOD")) {
      line = `Not too shabby, ${nick}. Trailer ${trailerNum} is in. ${pay} bucks for you, ten-four.`;
    } else {
      line = `Whoa there ${nick}, she is a bit crooked in the hole. Only ${pay} bucks for ${trailerNum} this time.`;
    }

    showBubble(`📻 "${line}"`, false);
    speakCB(line);
  }

  function announceCrash(reason) {
    const nick = maxSpeedSeen > 1.6 ? "Flash" : "Crackerjack";
    const line = pick([
      `Whoa there ${nick}! Watch the paint! That is fifty bucks off your pay.`,
      `Easy, ${nick}! You are going to give the boss a heart attack. Fifty dollars deducted.`
    ]);
    showBubble(`📻 "${line}"`, false);
    speakCB(line, () => {
      setTimeout(() => { if (!pendingAck) hideBubble(); }, 2800);
    });
  }

  function trackSpeed(speed) {
    const absS = Math.abs(speed);
    if (absS > maxSpeedSeen) maxSpeedSeen = absS;
  }

  function setEnabled(val) {
    voiceEnabled = val;
    if (!voiceEnabled && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }

  function isEnabled() {
    return voiceEnabled;
  }

  function isPendingAck() {
    return pendingAck;
  }

  return {
    announceDispatch,
    acknowledge104,
    announceComplete,
    announceCrash,
    trackSpeed,
    setEnabled,
    isEnabled,
    isPendingAck
  };
})();
