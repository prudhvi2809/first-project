/* ==========================================================================
   Calculator — Math Engine, Sound Synth & Micro-Interactions
   ========================================================================== */

(function (global) {
  "use strict";

  const OP_SYMBOLS = {
    "+": "+",
    "-": "−",
    "*": "×",
    "/": "÷",
  };

  /**
   * Clean floating-point artifacts such as 0.1 + 0.2 = 0.30000000000000004.
   */
  function cleanFloat(num) {
    if (!Number.isFinite(num)) return num;
    if (Object.is(num, -0)) return 0;
    const rounded = Number(num.toPrecision(12));
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  /**
   * Format a numeric string or number for crisp display with grouping commas.
   */
  function formatDisplayNumber(raw) {
    if (raw === "Error" || raw === "Cannot ÷ 0") return raw;
    const str = String(raw);
    if (str === "-" || str === "") return "0";

    if (str.includes("e") || str.includes("E")) {
      const n = Number(str);
      return Number.isFinite(n) ? n.toExponential(6).replace(/\.?0+e/, "e") : "Error";
    }

    const negative = str.startsWith("-");
    const unsigned = negative ? str.slice(1) : str;
    const parts = unsigned.split(".");
    const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const decPart = parts.length > 1 ? "." + parts[1] : "";
    return (negative ? "-" : "") + intPart + decPart;
  }

  /**
   * Evaluate a flat token array like ["12", "+", "3", "*", "4"] honoring * and / precedence.
   */
  function evaluateTokens(tokens) {
    if (!Array.isArray(tokens) || tokens.length === 0) {
      return { ok: true, value: 0 };
    }

    const list = tokens.slice();
    const last = list[list.length - 1];
    if (typeof last === "string" && OP_SYMBOLS[last]) {
      list.pop();
    }
    if (list.length === 0) return { ok: true, value: 0 };

    // Pass 1: multiplication & division
    const addSubStack = [Number(list[0])];
    for (let i = 1; i < list.length; i += 2) {
      const op = list[i];
      const rhs = Number(list[i + 1]);
      if (!Number.isFinite(rhs)) {
        return { ok: false, error: "invalid_operand" };
      }

      if (op === "*") {
        const lhs = addSubStack.pop();
        addSubStack.push(cleanFloat(lhs * rhs));
      } else if (op === "/") {
        if (rhs === 0) {
          return { ok: false, error: "divide_by_zero" };
        }
        const lhs = addSubStack.pop();
        addSubStack.push(cleanFloat(lhs / rhs));
      } else {
        addSubStack.push(op, rhs);
      }
    }

    // Pass 2: addition & subtraction
    let result = Number(addSubStack[0]);
    for (let i = 1; i < addSubStack.length; i += 2) {
      const op = addSubStack[i];
      const rhs = Number(addSubStack[i + 1]);
      if (op === "+") {
        result = cleanFloat(result + rhs);
      } else if (op === "-") {
        result = cleanFloat(result - rhs);
      }
    }

    if (!Number.isFinite(result)) {
      return { ok: false, error: "overflow" };
    }

    return { ok: true, value: result };
  }

  function formatResultValue(num) {
    const cleaned = cleanFloat(num);
    if (!Number.isFinite(cleaned)) return "Error";
    if (Math.abs(cleaned) >= 1e12 || (cleaned !== 0 && Math.abs(cleaned) < 1e-9)) {
      return cleaned.toExponential(6).replace(/\.?0+e/, "e");
    }
    return String(cleaned);
  }

  const Engine = {
    OP_SYMBOLS,
    cleanFloat,
    formatDisplayNumber,
    evaluateTokens,
    formatResultValue,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Engine;
  }
  global.KinetiCalcEngine = Engine;

  if (typeof document === "undefined") return;

  /* ------------------------------------------------------------------------
     Web Audio Tactile Sound Synthesizer
     ------------------------------------------------------------------------ */
  class SoundSynth {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone({ freq = 420, endFreq = 300, duration = 0.042, type = "triangle", gain = 0.07, delay = 0 }) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }

      amp.gain.setValueAtTime(0.001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.005);
      amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    clickDigit(digit) {
      const pitchOffset = Number(digit) * 12 || 0;
      this.playTone({ freq: 330 + pitchOffset, endFreq: 210, duration: 0.036, type: "triangle", gain: 0.065 });
    }

    clickOp() {
      this.playTone({ freq: 520, endFreq: 390, duration: 0.046, type: "sine", gain: 0.07 });
    }

    clickUtil() {
      this.playTone({ freq: 430, endFreq: 260, duration: 0.044, type: "sine", gain: 0.06 });
    }

    clickEquals() {
      this.playTone({ freq: 523.25, endFreq: 523.25, duration: 0.075, type: "triangle", gain: 0.07, delay: 0 });
      this.playTone({ freq: 659.25, endFreq: 659.25, duration: 0.1, type: "triangle", gain: 0.075, delay: 0.05 });
    }

    celebrate() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone({ freq: n, endFreq: n, duration: 0.11, type: "triangle", gain: 0.06, delay: idx * 0.045 });
      });
    }

    error() {
      this.playTone({ freq: 220, endFreq: 120, duration: 0.15, type: "sawtooth", gain: 0.05 });
    }
  }

  /* ------------------------------------------------------------------------
     Lightweight Sparkle Particle Burst Canvas
     ------------------------------------------------------------------------ */
  class ParticleFX {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.rafId = null;
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      if (!this.canvas) return;
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.width = rect.width;
      this.height = rect.height;
    }

    burst(count = 22) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      this.resize();
      const colors = ["#e35d1b", "#ff9f43", "#f5f6f7", "#ffd166", "#ff6b6b"];
      const originX = this.width * 0.78;
      const originY = 148;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 2.1 + Math.random() * 4.0;
        this.particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2.2,
          size: 2.8 + Math.random() * 3.5,
          color: colors[i % colors.length],
          alpha: 1,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.25,
        });
      }

      if (!this.rafId) {
        this.tick();
      }
    }

    tick() {
      this.ctx.clearRect(0, 0, this.width, this.height);
      this.particles = this.particles.filter((p) => p.alpha > 0.03);

      for (const p of this.particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.14;
        p.vx *= 0.985;
        p.rotation += p.vRot;
        p.alpha *= 0.955;

        this.ctx.save();
        this.ctx.globalAlpha = p.alpha;
        this.ctx.translate(p.x, p.y);
        this.ctx.rotate(p.rotation);
        this.ctx.fillStyle = p.color;
        this.ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        this.ctx.restore();
      }

      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(() => this.tick());
      } else {
        this.rafId = null;
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }
  }

  /* ------------------------------------------------------------------------
     DOM Elements & Calculator State
     ------------------------------------------------------------------------ */
  const els = {
    shell: document.getElementById("calculatorShell"),
    displayBezel: document.getElementById("displayBezel"),
    mainReadout: document.getElementById("mainReadout"),
    expressionText: document.getElementById("expressionText"),
    livePreview: document.getElementById("livePreview"),
    inlineBackspace: document.getElementById("inlineBackspace"),
    clearLabel: document.getElementById("clearLabel"),
    keypad: document.getElementById("keypad"),
    toastPill: document.getElementById("toastPill"),
    soundToggle: document.getElementById("soundToggle"),
    menuToggle: document.getElementById("menuToggle"),
    menuSheet: document.getElementById("menuSheet"),
    closeMenuBtn: document.getElementById("closeMenuBtn"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    fxCanvas: document.getElementById("fxCanvas"),
  };

  const synth = new SoundSynth();
  const fx = new ParticleFX(els.fxCanvas);

  const state = {
    tokens: [],
    currentInput: "0",
    enteringNewNumber: true,
    justEvaluated: false,
    hasError: false,
    lastOp: null,
    lastOperand: null,
    history: [],
  };

  let toastTimer = null;

  function showToast(text, durationMs = 1500) {
    clearTimeout(toastTimer);
    els.toastPill.textContent = text;
    els.toastPill.classList.add("is-visible");
    toastTimer = setTimeout(() => {
      els.toastPill.classList.remove("is-visible");
    }, durationMs);
  }

  function checkFunReactions(resultStr) {
    const num = Number(resultStr);
    if (resultStr === "42") {
      showToast("Meaning of life!");
      fx.burst(24);
      synth.celebrate();
      return true;
    }
    if (resultStr === "1337") {
      showToast("Elite math!");
      fx.burst(20);
      return true;
    }
    if (Math.abs(num - Math.PI) < 0.002 && resultStr.length >= 4) {
      showToast("Mmm, Pi!");
      fx.burst(20);
      return true;
    }
    if (Number.isFinite(num) && Math.abs(num) >= 1000000) {
      fx.burst(18);
      return false;
    }
    return false;
  }

  /* ------------------------------------------------------------------------
     Display Rendering & Animations
     ------------------------------------------------------------------------ */
  function bumpReadout() {
    els.mainReadout.classList.remove("is-bumping");
    void els.mainReadout.offsetWidth;
    els.mainReadout.classList.add("is-bumping");
  }

  function pulseScreen(className) {
    els.displayBezel.classList.remove("is-error", "is-pop");
    void els.displayBezel.offsetWidth;
    els.displayBezel.classList.add(className);
  }

  function fitReadoutFont(formattedText) {
    const len = formattedText.length;
    let size = 3.35;
    if (len > 7) size = 2.85;
    if (len > 9) size = 2.4;
    if (len > 12) size = 1.95;
    if (len > 15) size = 1.6;
    if (len > 19) size = 1.32;
    els.mainReadout.style.fontSize = `${size}rem`;
  }

  function formatExpressionTokens(tokens) {
    return tokens
      .map((t) => (OP_SYMBOLS[t] ? OP_SYMBOLS[t] : formatDisplayNumber(t)))
      .join(" ");
  }

  function highlightActiveOperator() {
    const opButtons = els.keypad.querySelectorAll("[data-op]");
    const pendingOp =
      state.enteringNewNumber &&
      state.tokens.length > 0 &&
      OP_SYMBOLS[state.tokens[state.tokens.length - 1]]
        ? state.tokens[state.tokens.length - 1]
        : null;

    opButtons.forEach((btn) => {
      btn.classList.toggle("is-operator-active", btn.dataset.op === pendingOp);
    });
  }

  function renderDisplay(animateBump = false) {
    if (state.hasError) {
      els.mainReadout.textContent = "Cannot ÷ 0";
      els.mainReadout.style.fontSize = "2.25rem";
      els.livePreview.textContent = "";
      els.inlineBackspace.hidden = true;
      els.clearLabel.textContent = "AC";
      highlightActiveOperator();
      return;
    }

    const formatted = formatDisplayNumber(state.currentInput);
    els.mainReadout.textContent = formatted;
    fitReadoutFont(formatted);

    if (animateBump) {
      bumpReadout();
    }

    if (state.justEvaluated && state.tokens.length > 0) {
      els.expressionText.textContent = formatExpressionTokens(state.tokens);
    } else if (state.tokens.length > 0) {
      els.expressionText.textContent = formatExpressionTokens(state.tokens);
    } else {
      els.expressionText.textContent = "";
    }

    const hasOperator = state.tokens.some((t) => Boolean(OP_SYMBOLS[t]));
    if (hasOperator && !state.justEvaluated && !state.enteringNewNumber) {
      const previewEval = evaluateTokens([...state.tokens, state.currentInput]);
      if (previewEval.ok) {
        const formattedPreview = formatDisplayNumber(formatResultValue(previewEval.value));
        els.livePreview.textContent = `= ${formattedPreview}`;
      } else if (previewEval.error === "divide_by_zero") {
        els.livePreview.textContent = "Cannot ÷ 0";
      } else {
        els.livePreview.textContent = "";
      }
    } else {
      els.livePreview.textContent = "";
    }

    // Show subtle inline backspace chip only while actively typing digits
    els.inlineBackspace.hidden = state.enteringNewNumber || state.justEvaluated || state.currentInput === "0";

    const isFreshZero = state.currentInput === "0" && state.tokens.length === 0;
    const canClearEntryOnly =
      state.currentInput !== "0" && state.tokens.length > 0 && !state.justEvaluated && !state.enteringNewNumber;
    els.clearLabel.textContent = isFreshZero ? "C" : canClearEntryOnly ? "C" : "AC";

    highlightActiveOperator();
  }

  /* ------------------------------------------------------------------------
     History Sheet Management
     ------------------------------------------------------------------------ */
  function renderHistory() {
    els.historyList.innerHTML = "";
    if (state.history.length === 0) {
      const empty = document.createElement("p");
      empty.className = "history-empty";
      empty.textContent = "No calculations yet.";
      els.historyList.appendChild(empty);
      return;
    }

    state.history.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item";
      btn.title = "Tap to reuse this result";

      const exprSpan = document.createElement("span");
      exprSpan.className = "history-item-expr";
      exprSpan.textContent = `${item.expr} =`;

      const resSpan = document.createElement("span");
      resSpan.className = "history-item-res";
      resSpan.textContent = formatDisplayNumber(item.result);

      btn.appendChild(exprSpan);
      btn.appendChild(resSpan);

      btn.addEventListener("click", () => {
        state.tokens = [];
        state.currentInput = item.result;
        state.enteringNewNumber = true;
        state.justEvaluated = true;
        state.hasError = false;
        closeMenu();
        synth.clickUtil();
        showToast("Recalled");
        renderDisplay(true);
      });

      els.historyList.appendChild(btn);
    });
  }

  function pushHistory(exprStr, resultStr) {
    state.history.unshift({ expr: exprStr, result: resultStr });
    if (state.history.length > 30) state.history.pop();
    renderHistory();
  }

  /* ------------------------------------------------------------------------
     Calculator Input Actions
     ------------------------------------------------------------------------ */
  function resetErrorIfNeeded() {
    if (!state.hasError) return;
    state.hasError = false;
    state.tokens = [];
    state.currentInput = "0";
    state.enteringNewNumber = true;
    state.justEvaluated = false;
  }

  function inputDigit(digit) {
    resetErrorIfNeeded();
    if (state.justEvaluated) {
      state.tokens = [];
      state.justEvaluated = false;
    }

    if (state.enteringNewNumber) {
      state.currentInput = digit;
      state.enteringNewNumber = false;
    } else {
      if (state.currentInput.replace("-", "").replace(".", "").length >= 15) {
        showToast("Max 15 digits");
        return;
      }
      state.currentInput =
        state.currentInput === "0"
          ? digit
          : state.currentInput === "-0"
            ? "-" + digit
            : state.currentInput + digit;
    }

    synth.clickDigit(digit);
    renderDisplay(true);
  }

  function inputDecimal() {
    resetErrorIfNeeded();
    if (state.justEvaluated) {
      state.tokens = [];
      state.justEvaluated = false;
    }

    if (state.enteringNewNumber) {
      state.currentInput = "0.";
      state.enteringNewNumber = false;
    } else if (!state.currentInput.includes(".")) {
      state.currentInput += ".";
    }

    synth.clickDigit(2);
    renderDisplay(true);
  }

  function inputOperator(op) {
    if (state.hasError) {
      resetErrorIfNeeded();
      renderDisplay();
      return;
    }

    if (state.justEvaluated) {
      state.tokens = [state.currentInput, op];
      state.justEvaluated = false;
      state.enteringNewNumber = true;
    } else if (state.enteringNewNumber && state.tokens.length > 0 && OP_SYMBOLS[state.tokens[state.tokens.length - 1]]) {
      state.tokens[state.tokens.length - 1] = op;
    } else {
      state.tokens.push(state.currentInput, op);
      state.enteringNewNumber = true;
    }

    synth.clickOp();
    renderDisplay(false);
  }

  function handleEquals() {
    if (state.hasError) {
      clearAll();
      return;
    }

    let evalTokens;
    if (state.justEvaluated && state.lastOp && state.lastOperand !== null) {
      evalTokens = [state.currentInput, state.lastOp, state.lastOperand];
    } else if (state.tokens.length === 0) {
      synth.clickEquals();
      pulseScreen("is-pop");
      return;
    } else {
      evalTokens = [...state.tokens, state.currentInput];
      if (evalTokens.length >= 3) {
        state.lastOp = evalTokens[evalTokens.length - 2];
        state.lastOperand = evalTokens[evalTokens.length - 1];
      }
    }

    const res = evaluateTokens(evalTokens);
    if (!res.ok) {
      state.hasError = true;
      state.tokens = evalTokens;
      synth.error();
      pulseScreen("is-error");
      renderDisplay(false);
      return;
    }

    const resultStr = formatResultValue(res.value);
    const exprString = formatExpressionTokens(evalTokens);

    state.tokens = evalTokens;
    state.currentInput = resultStr;
    state.enteringNewNumber = true;
    state.justEvaluated = true;

    pushHistory(exprString, resultStr);
    pulseScreen("is-pop");

    const celebrated = checkFunReactions(resultStr);
    if (!celebrated) {
      synth.clickEquals();
    }

    renderDisplay(true);
  }

  function clearAll() {
    if (!state.hasError && state.currentInput !== "0" && state.tokens.length > 0 && !state.justEvaluated && !state.enteringNewNumber) {
      state.currentInput = "0";
      state.enteringNewNumber = true;
      synth.clickUtil();
      renderDisplay(true);
      return;
    }

    state.tokens = [];
    state.currentInput = "0";
    state.enteringNewNumber = true;
    state.justEvaluated = false;
    state.hasError = false;
    state.lastOp = null;
    state.lastOperand = null;

    synth.clickUtil();
    renderDisplay(true);
  }

  function toggleSign() {
    if (state.hasError || state.currentInput === "0") return;
    state.currentInput = state.currentInput.startsWith("-")
      ? state.currentInput.slice(1)
      : "-" + state.currentInput;

    if (state.justEvaluated) {
      state.tokens = [];
      state.justEvaluated = false;
    }

    synth.clickUtil();
    renderDisplay(true);
  }

  function applyPercent() {
    if (state.hasError) return;
    const val = Number(state.currentInput);
    if (!Number.isFinite(val)) return;

    let computed = cleanFloat(val / 100);
    if (
      state.tokens.length >= 2 &&
      (state.tokens[state.tokens.length - 1] === "+" || state.tokens[state.tokens.length - 1] === "-")
    ) {
      const baseEval = evaluateTokens(state.tokens.slice(0, -1));
      if (baseEval.ok) {
        computed = cleanFloat((baseEval.value * val) / 100);
      }
    }

    state.currentInput = formatResultValue(computed);
    state.enteringNewNumber = false;
    if (state.justEvaluated) {
      state.tokens = [];
      state.justEvaluated = false;
    }

    synth.clickUtil();
    renderDisplay(true);
  }

  function backspace() {
    if (state.hasError) {
      clearAll();
      return;
    }
    if (state.justEvaluated || state.enteringNewNumber) {
      return;
    }

    if (state.currentInput.length <= 1 || (state.currentInput.length === 2 && state.currentInput.startsWith("-"))) {
      state.currentInput = "0";
      state.enteringNewNumber = true;
    } else {
      state.currentInput = state.currentInput.slice(0, -1);
    }

    synth.clickUtil();
    renderDisplay(true);
  }

  /* ------------------------------------------------------------------------
     Ripples, Tilt Sheen, Swipe Backspace, Copy & Keyboard Support
     ------------------------------------------------------------------------ */
  function spawnRipple(btn, clientX, clientY) {
    const cap = btn.querySelector(".key-cap");
    if (!cap) return;
    const rect = cap.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple = document.createElement("span");
    ripple.className = "key-ripple";
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;

    const x = clientX !== undefined ? clientX - rect.left - size / 2 : rect.width / 2 - size / 2;
    const y = clientY !== undefined ? clientY - rect.top - size / 2 : rect.height / 2 - size / 2;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;

    cap.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  }

  function triggerButtonAction(btn, clientX, clientY) {
    spawnRipple(btn, clientX, clientY);

    if (btn.dataset.digit !== undefined) {
      inputDigit(btn.dataset.digit);
    } else if (btn.dataset.op !== undefined) {
      inputOperator(btn.dataset.op);
    } else {
      switch (btn.dataset.action) {
        case "decimal":
          inputDecimal();
          break;
        case "equals":
          handleEquals();
          break;
        case "clear":
          clearAll();
          break;
        case "toggle-sign":
          toggleSign();
          break;
        case "percent":
          applyPercent();
          break;
      }
    }
  }

  els.keypad.addEventListener("click", (e) => {
    const btn = e.target.closest(".key");
    if (!btn) return;
    const hasCoords = e.clientX !== 0 || e.clientY !== 0;
    triggerButtonAction(btn, hasCoords ? e.clientX : undefined, hasCoords ? e.clientY : undefined);
  });

  els.inlineBackspace.addEventListener("click", () => backspace());

  // Swipe left on the display area to delete last digit
  let touchStartX = null;
  els.displayBezel.addEventListener("touchstart", (e) => {
    touchStartX = e.touches[0].clientX;
  }, { passive: true });
  els.displayBezel.addEventListener("touchend", (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (dx < -36) {
      backspace();
    }
  }, { passive: true });

  // Copy result on display readout tap/click
  async function copyCurrentResult() {
    const textToCopy = state.hasError ? "Error" : state.currentInput;
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = textToCopy;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      ta.remove();
    }
    synth.clickEquals();
    showToast("Copied!");
  }

  els.mainReadout.addEventListener("click", copyCurrentResult);
  els.mainReadout.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      copyCurrentResult();
    }
  });

  // Keyboard mapping with tactile press feedback
  const KEY_TO_SELECTOR = {
    "0": '[data-digit="0"]',
    "1": '[data-digit="1"]',
    "2": '[data-digit="2"]',
    "3": '[data-digit="3"]',
    "4": '[data-digit="4"]',
    "5": '[data-digit="5"]',
    "6": '[data-digit="6"]',
    "7": '[data-digit="7"]',
    "8": '[data-digit="8"]',
    "9": '[data-digit="9"]',
    ".": '[data-action="decimal"]',
    ",": '[data-action="decimal"]',
    "+": '[data-op="+"]',
    "-": '[data-op="-"]',
    "*": '[data-op="*"]',
    "x": '[data-op="*"]',
    "X": '[data-op="*"]',
    "/": '[data-op="/"]',
    "%": '[data-action="percent"]',
    Enter: '[data-action="equals"]',
    "=": '[data-action="equals"]',
    Escape: '[data-action="clear"]',
    Delete: '[data-action="clear"]',
    c: '[data-action="clear"]',
    C: '[data-action="clear"]',
  };

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      backspace();
      return;
    }

    if (e.key === "Escape" && !els.menuSheet.hidden) {
      e.preventDefault();
      closeMenu();
      return;
    }

    const selector = KEY_TO_SELECTOR[e.key];
    if (!selector) return;

    const btn = els.keypad.querySelector(selector);
    if (!btn) return;

    e.preventDefault();
    btn.classList.add("is-pressed");
    triggerButtonAction(btn);

    setTimeout(() => {
      btn.classList.remove("is-pressed");
    }, 120);
  });

  // Subtle 3D chassis tilt & light sheen on pointer move
  if (els.shell && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.shell.addEventListener("mousemove", (e) => {
      const rect = els.shell.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;

      els.shell.style.setProperty("--mouse-x", `${(px * 100).toFixed(1)}%`);
      els.shell.style.setProperty("--mouse-y", `${(py * 100).toFixed(1)}%`);

      const rotateY = (px - 0.5) * 4;
      const rotateX = (0.5 - py) * 4;
      els.shell.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
    });

    els.shell.addEventListener("mouseleave", () => {
      els.shell.style.transform = "rotateX(0deg) rotateY(0deg)";
    });
  }

  // Menu Sheet Open/Close
  function openMenu() {
    els.menuSheet.hidden = false;
    els.menuToggle.setAttribute("aria-expanded", "true");
    synth.clickUtil();
  }

  function closeMenu() {
    els.menuSheet.hidden = true;
    els.menuToggle.setAttribute("aria-expanded", "false");
    synth.clickUtil();
  }

  els.menuToggle.addEventListener("click", () => {
    if (els.menuSheet.hidden) openMenu();
    else closeMenu();
  });

  els.closeMenuBtn.addEventListener("click", closeMenu);

  els.clearHistoryBtn.addEventListener("click", () => {
    state.history = [];
    synth.clickUtil();
    renderHistory();
    showToast("History cleared");
  });

  // Sound toggle
  function setSoundEnabled(enabled) {
    synth.enabled = enabled;
    els.soundToggle.setAttribute("aria-pressed", String(enabled));
    els.soundToggle.title = enabled ? "Sound On" : "Sound Muted";
    try {
      localStorage.setItem("kinetic_calc_sound", enabled ? "1" : "0");
    } catch {}
  }

  els.soundToggle.addEventListener("click", () => {
    const next = !synth.enabled;
    setSoundEnabled(next);
    if (next) {
      synth.clickEquals();
      showToast("Sound on");
    } else {
      showToast("Muted");
    }
  });

  try {
    const savedSound = localStorage.getItem("kinetic_calc_sound");
    if (savedSound === "0") setSoundEnabled(false);
  } catch {}

  renderHistory();
  renderDisplay(false);
})(typeof window !== "undefined" ? window : globalThis);
