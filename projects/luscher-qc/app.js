/* Lüscher's quantization condition (S wave, rest frame).
   Finite-volume two-particle levels from an effective-range amplitude, and the
   quantization condition at a chosen box size. Uses Plotly and assets/js/tools.js. */
(function () {
  "use strict";
  const HBARC = 197.3269804; // MeV fm
  const SQRT4PI = Math.sqrt(4 * Math.PI);
  const PI32 = Math.pow(Math.PI, 1.5);
  const C1 = -2.837297, C2 = 6.375183; // large-L expansion coefficients (Lüscher 1986)

  // ---------- Lüscher zeta function Z00(1; q²) ----------
  // Heat-kernel representation, split at t = lam (result is independent of lam):
  //   √(4π) Z00 = Σ_n e^{-lam(n²-q²)}/(n²-q²) + π^{3/2} [∫₀^lam dt t^{-3/2}(e^{tq²}-1) - 2/√lam]
  //             + π^{3/2} Σ_{m≠0} ∫₀^lam dt t^{-3/2} e^{tq² - π²m²/t}
  // The poles 1/(n²-q²) of the low shells are split off analytically; the smooth rest is tabulated.

  function shells(maxN2) {
    const count = new Map();
    const r = Math.floor(Math.sqrt(maxN2));
    for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
      const n2 = x * x + y * y + z * z;
      if (n2 <= maxN2) count.set(n2, (count.get(n2) || 0) + 1);
    }
    return [...count.entries()].sort((a, b) => a[0] - b[0]).map(([n2, mult]) => ({ n2, mult }));
  }

  // Gauss–Legendre nodes and weights on [0, 1]
  function gaussLegendre(n) {
    const x = [], w = [];
    for (let i = 1; i <= n; i++) {
      let z = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), pp = 1;
      for (let it = 0; it < 100; it++) {
        let p1 = 1, p2 = 0;
        for (let j = 1; j <= n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
        pp = (n * (z * p1 - p2)) / (z * z - 1);
        const z1 = z;
        z = z1 - p1 / pp;
        if (Math.abs(z - z1) < 1e-15) break;
      }
      x.push(0.5 * (1 - z));
      w.push(1 / ((1 - z * z) * pp * pp));
    }
    return { x, w };
  }

  const N_SHELLS = shells(100);
  const M_SHELLS = N_SHELLS.filter((s) => s.n2 > 0 && s.n2 <= 9);
  const Q2_MAX = 21;                                     // levels are searched for up to this q²
  const POLES = N_SHELLS.filter((s) => s.n2 <= 22);     // shells whose poles are handled exactly
  const GL = gaussLegendre(80);

  // √(4π) Z00(1;q²) minus the pole terms Σ_{n² ≤ 22} mult/(n²-q²): smooth for q² < 23
  function smoothPart(q2, lam = 1) {
    let s = 0;
    for (const { n2, mult } of N_SHELLS) {
      const x = n2 - q2;
      if (n2 <= 22) s += mult * (Math.abs(x) < 1e-12 ? -lam : Math.expm1(-lam * x) / x);
      else s += (mult * Math.exp(-lam * x)) / x;
    }
    let i1 = 0, i2 = 0;
    for (let k = 0; k < GL.x.length; k++) {
      const u = GL.x[k], t = lam * u * u, g = GL.w[k] / (u * u);
      i1 += g * Math.expm1(t * q2);
      let e = 0;
      for (const { n2: m2, mult } of M_SHELLS) e += mult * Math.exp(t * q2 - (Math.PI * Math.PI * m2) / t);
      i2 += g * e;
    }
    const pref = 2 / Math.sqrt(lam);
    return s + PI32 * (pref * i1 - pref) + PI32 * pref * i2;
  }

  const TAB_LO = -12, TAB_HI = 22, TAB_H = 0.0025;
  const TAB = new Float64Array(Math.round((TAB_HI - TAB_LO) / TAB_H) + 3);
  for (let i = 0; i < TAB.length; i++) TAB[i] = smoothPart(TAB_LO + (i - 1) * TAB_H);

  function smoothFast(q2) {
    const f = (q2 - TAB_LO) / TAB_H + 1;
    const i = Math.floor(f);
    if (i < 1 || i > TAB.length - 3) return smoothPart(q2);
    const t = f - i, p0 = TAB[i - 1], p1 = TAB[i], p2 = TAB[i + 1], p3 = TAB[i + 2];
    // Catmull–Rom cubic interpolation
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }

  function zeta00(q2, exact = false) {
    let s = exact ? smoothPart(q2) : smoothFast(q2);
    for (const { n2, mult } of POLES) s += mult / (n2 - q2);
    return s / SQRT4PI;
  }

  // Search intervals in q²: below threshold, then between consecutive free levels (poles)
  const POLE_N2 = POLES.map((s) => s.n2).filter((n2) => n2 <= Q2_MAX);
  const INTERVALS = [[TAB_LO + 1e-6, 0]];
  for (let i = 0; i + 1 < POLE_N2.length; i++) INTERVALS.push([POLE_N2[i], POLE_N2[i + 1]]);

  // ---------- Physics ----------
  const state = { m1: 1864.84, m2: 1968.35, invA: 2.0, r0: 0, L: 2.9 };
  const Y_MIN = -160, Y_MAX = 300; // plotted window for E_cm - threshold (MeV)
  const L_MIN = 1.5, L_MAX = 6;

  const thr = () => state.m1 + state.m2;
  const mu = () => (state.m1 * state.m2) / (state.m1 + state.m2);
  const energy = (p2) => {
    const mmin = Math.min(state.m1, state.m2);
    return p2 <= -mmin * mmin ? NaN : Math.sqrt(state.m1 * state.m1 + p2) + Math.sqrt(state.m2 * state.m2 + p2);
  };
  // Inverse of energy(): relative momentum squared for a cm energy E
  const p2ofE = (E) => {
    const s = (state.m1 + state.m2) ** 2, d = (state.m1 - state.m2) ** 2;
    return ((E * E - s) * (E * E - d)) / (4 * E * E);
  };
  // p cot δ0 = 1/a0 + r0 p²/2   (MeV; invA in fm^-1, r0 in fm, p² in MeV²)
  const pcotd = (p2) => HBARC * state.invA + (state.r0 / (2 * HBARC)) * p2;

  // All finite-volume levels at box size L (fm) inside the plotted window
  function levelsAt(L, yMax = Y_MAX) {
    const unit = (2 * Math.PI * HBARC) / L;       // MeV per unit of |n|
    const u2 = unit * unit;
    const zfac = (2 * HBARC) / (Math.sqrt(Math.PI) * L);
    const c0 = HBARC * state.invA, c2 = (state.r0 / (2 * HBARC)) * u2;
    const F = (q2) => zfac * zeta00(q2) - (c0 + c2 * q2);
    const out = [];
    const T = thr();
    for (let j = 0; j < INTERVALS.length; j++) {
      const [a, b] = INTERVALS[j];
      if (j > 0 && energy(a * u2) - T > yMax + 40) break; // energies grow with q²: nothing visible beyond
      const N = 24, xs = [], fs = [];
      const eps = 1e-7 * (b - a);
      for (let k = 0; k <= N + 1; k++) {
        const q2 = k === 0 ? a + (j === 0 ? 0 : eps) : k === N + 1 ? b - eps : a + ((b - a) * k) / (N + 1);
        xs.push(q2); fs.push(F(q2));
      }
      let r = 0;
      for (let k = 0; k < xs.length - 1; k++) {
        if (!(fs[k] < 0 !== fs[k + 1] < 0)) continue;
        let lo = xs[k], hi = xs[k + 1], flo = fs[k];
        for (let it = 0; it < 48; it++) {
          const mid = 0.5 * (lo + hi), fm = F(mid);
          if (fm < 0 === flo < 0) { lo = mid; flo = fm; } else hi = mid;
        }
        const q2 = 0.5 * (lo + hi), p2 = q2 * u2, E = energy(p2);
        if (Number.isFinite(E)) out.push({ key: `${j}:${r}`, q2, p2, E, y: E - T, pcot: c0 + c2 * q2 });
        r++;
      }
    }
    return out;
  }

  // Pole of the effective-range amplitude nearest threshold: p = iκ with (r0/2)κ² - κ - 1/a0 = 0
  function nearPole() {
    const a = state.invA, r = state.r0;
    let k;
    if (Math.abs(r) < 1e-9) {
      if (Math.abs(a) < 1e-9) return { kind: "threshold" };
      k = -a;
    } else {
      const disc = 1 + 2 * r * a;
      if (disc < 0) return { kind: "complex" };
      k = (1 - Math.sqrt(disc)) / r;
    }
    const kM = k * HBARC; // MeV
    const E = energy(-kM * kM);
    if (!Number.isFinite(E)) return { kind: "deep" };
    return { kind: k > 0 ? "bound" : "virtual", kappa: kM, y: E - thr() };
  }

  // Large-L expansion of the lowest level for a small scattering length
  function largeL(L) {
    if (Math.abs(state.invA) < 1e-9) return NaN;
    const a = 1 / state.invA;
    if (Math.abs(a) / L > 0.3) return NaN;
    const x = a / L;
    return ((-2 * Math.PI * a * HBARC * HBARC) / (mu() * L * L * L)) * (1 + C1 * x + C2 * x * x);
  }

  // ---------- UI ----------
  const $ = (id) => document.getElementById(id);
  const CHANNELS = [
    { id: "DDs", label: "D⁰ Dₛ⁺", m1: 1864.84, m2: 1968.35 },
    { id: "DDss", label: "D⁰ Dₛ*⁺", m1: 1864.84, m2: 2112.2 },
    { id: "DDst", label: "D⁰ D*⁺ (T_cc channel)", m1: 1864.84, m2: 2010.26 },
    { id: "custom", label: "Custom masses", m1: null, m2: null },
  ];
  const SCENARIOS = {
    repulsive: { invA: -3.0, r0: 0 },
    attractive: { invA: 3.0, r0: 0 },
    unitary: { invA: 0.2, r0: 0 },
    shallow: { invA: -0.5, r0: 0 },
    deep: { invA: -1.8, r0: 0 },
  };

  const sel = $("channel"), m1In = $("m1"), m2In = $("m2");
  sel.innerHTML = CHANNELS.map((c) => `<option value="${c.id}">${c.label}</option>`).join("");
  function loadChannel() {
    const c = CHANNELS.find((x) => x.id === sel.value);
    if (c.m1) { m1In.value = c.m1; m2In.value = c.m2; }
    readMasses();
  }
  function readMasses() {
    const a = parseFloat(m1In.value), b = parseFloat(m2In.value);
    if (a > 0 && b > 0) { state.m1 = a; state.m2 = b; return true; }
    return false;
  }

  const fmtA = (v) => (Math.abs(v) < 0.005 ? "∞" : (1 / v).toFixed(2));
  const invA = Tools.bindRange("invA", (v) => `${v.toFixed(2)} fm⁻¹`, (v) => { state.invA = v; $("a0-val").textContent = fmtA(v); scheduleAll(); });
  const r0 = Tools.bindRange("r0", (v) => `${v.toFixed(2)} fm`, (v) => { state.r0 = v; scheduleAll(); });
  const Lsl = Tools.bindRange("L", (v) => `${v.toFixed(2)} fm`, (v) => { state.L = v; scheduleQC(); });
  state.invA = invA.value; state.r0 = r0.value; state.L = Lsl.value;
  $("a0-val").textContent = fmtA(state.invA);

  // ---------- Plots ----------
  const C = () => ({ level: Tools.series(0), amp: Tools.series(1), approx: Tools.series(2), muted: Tools.css("--text-muted"), border: Tools.css("--border"), surface: Tools.css("--bg-elev"), accent: Tools.css("--accent") });

  const L_GRID = [];
  for (let L = L_MIN; L <= L_MAX + 1e-9; L += 0.025) L_GRID.push(+L.toFixed(3));

  function freeLevel(n2, L) {
    const u = (2 * Math.PI * HBARC) / L;
    return energy(n2 * u * u) - thr();
  }

  function drawLevels() {
    const c = C();
    const traces = [];
    // Non-interacting levels (reference)
    const freeN2 = POLE_N2.filter((n2) => n2 <= Q2_MAX);
    freeN2.forEach((n2, i) => {
      traces.push({
        x: L_GRID, y: L_GRID.map((L) => freeLevel(n2, L)), mode: "lines", name: "non-interacting",
        legendgroup: "free", showlegend: i === 0, line: { color: c.muted, width: 1.25, dash: "dash" },
        hovertemplate: `free, n² = ${n2}<br>L = %{x:.2f} fm<br>E − thr = %{y:.1f} MeV<extra></extra>`,
      });
    });
    // Interacting levels: one curve per (interval, root) key
    const series = new Map();
    L_GRID.forEach((L, iL) => {
      for (const lv of levelsAt(L)) {
        if (!series.has(lv.key)) series.set(lv.key, new Array(L_GRID.length).fill(null));
        series.get(lv.key)[iL] = lv.y;
      }
    });
    let first = true;
    for (const ys of series.values()) {
      traces.push({
        x: L_GRID, y: ys, mode: "lines", name: "interacting (finite volume)", legendgroup: "int",
        showlegend: first, line: { color: c.level, width: 2 }, connectgaps: false,
        hovertemplate: "L = %{x:.2f} fm<br>E − thr = %{y:.1f} MeV<extra>interacting</extra>",
      });
      first = false;
    }
    // Large-L expansion of the lowest level
    const ll = L_GRID.map((L) => largeL(L));
    if (ll.some(Number.isFinite)) {
      traces.push({
        x: L_GRID, y: ll.map((v) => (Number.isFinite(v) ? v : null)), mode: "lines", name: "large-L expansion (level at threshold)",
        line: { color: c.approx, width: 2, dash: "dot" },
        hovertemplate: "L = %{x:.2f} fm<br>ΔE ≈ %{y:.1f} MeV<extra>large-L expansion</extra>",
      });
    }
    // Pole of the infinite-volume amplitude
    const pole = nearPole();
    const shapes = [{ type: "line", xref: "x", yref: "paper", x0: state.L, x1: state.L, y0: 0, y1: 1, line: { color: c.accent, width: 1.5, dash: "dot" } }];
    const annotations = [];
    if (pole.kind === "bound" && pole.y > Y_MIN) {
      traces.push({
        x: [L_MIN, L_MAX], y: [pole.y, pole.y], mode: "lines", name: "bound state (L → ∞)",
        line: { color: c.amp, width: 2, dash: "dash" }, hovertemplate: "bound state: %{y:.1f} MeV<extra></extra>",
      });
    }
    Plotly.react("plot-levels", traces, Tools.layout({
      xaxis: { title: { text: "box size L (fm)" }, range: [L_MIN, L_MAX] },
      yaxis: { title: { text: "E<sub>cm</sub> − (m₁+m₂)  (MeV)" }, range: [Y_MIN, Y_MAX] },
      hovermode: "closest", shapes, annotations,
      legend: { y: -0.22 },
      margin: { t: 34, b: 40 },
    }), Tools.config);
  }

  function moveMarker() {
    Plotly.relayout("plot-levels", { "shapes[0].x0": state.L, "shapes[0].x1": state.L });
  }

  function drawQC() {
    const c = C();
    const L = state.L;
    const unit = (2 * Math.PI * HBARC) / L, u2 = unit * unit;
    const zfac = (2 * HBARC) / (Math.sqrt(Math.PI) * L);
    const T = thr();
    const YLIM = 900;
    $("qc-L").textContent = L.toFixed(2);

    // Box function (2/(√π L)) Z00(1;q²), drawn branch by branch
    const bx = [], by = [];
    const qVisLo = Math.max(TAB_LO, p2ofE(T + Y_MIN - 30) / u2);
    for (let j = 0; j < INTERVALS.length; j++) {
      const a = j === 0 ? qVisLo : INTERVALS[j][0], b = INTERVALS[j][1];
      if (energy(a * u2) - T > Y_MAX + 40) break;
      const N = 140;
      for (let k = 1; k < N; k++) {
        const s = k / N;
        // cluster samples toward the poles, where the function is steep
        const q2 = a + (b - a) * (j === 0 ? 1 - (1 - s) ** 3 : 0.5 - 0.5 * Math.cos(Math.PI * s));
        const E = energy(q2 * u2);
        if (!Number.isFinite(E)) continue;
        const y = zfac * zeta00(q2);
        bx.push(E - T); by.push(Math.abs(y) > 3 * YLIM ? null : y);
      }
      bx.push(null); by.push(null);
    }
    // Effective-range amplitude and its L → ∞ partner -|p| below threshold
    const ax = [], ay = [], ix = [], iy = [];
    const qVisHi = p2ofE(T + Y_MAX + 30) / u2;
    for (let k = 0; k <= 300; k++) {
      const q2 = qVisLo + ((qVisHi - qVisLo) * k) / 300, p2 = q2 * u2, E = energy(p2);
      if (!Number.isFinite(E) || E - T > Y_MAX + 40) continue;
      ax.push(E - T); ay.push(pcotd(p2));
      if (p2 < 0) { ix.push(E - T); iy.push(-Math.sqrt(-p2)); }
    }
    const lv = levelsAt(L);
    const traces = [
      { x: bx, y: by, mode: "lines", name: "(2/√π L) Z₀₀(1; q²)", line: { color: c.muted, width: 2 }, hoverinfo: "skip" },
      { x: ix, y: iy, mode: "lines", name: "−|p|: bound-state condition as L → ∞", line: { color: c.muted, width: 1.25, dash: "dot" }, hoverinfo: "skip" },
      { x: ax, y: ay, mode: "lines", name: "p cot δ₀ (effective range)", line: { color: c.amp, width: 2 },
        hovertemplate: "E − thr = %{x:.1f} MeV<br>p cot δ₀ = %{y:.0f} MeV<extra></extra>" },
      { x: lv.map((l) => l.y), y: lv.map((l) => l.pcot), mode: "markers", name: "finite-volume levels",
        marker: { color: c.level, size: 10, line: { color: c.surface, width: 2 } },
        hovertemplate: "E − thr = %{x:.1f} MeV<br>p cot δ₀ = %{y:.0f} MeV<extra>level</extra>" },
    ];
    Plotly.react("plot-qc", traces, Tools.layout({
      xaxis: { title: { text: "E<sub>cm</sub> − (m₁+m₂)  (MeV)" }, range: [Y_MIN, Y_MAX] },
      yaxis: { title: { text: "p cot δ₀  (MeV)" }, range: [-YLIM, YLIM] },
      hovermode: "closest",
      legend: { y: -0.22 },
      margin: { t: 34, b: 40 },
    }), Tools.config);
    renderTable(lv);
    renderReadouts(lv);
  }

  function renderTable(lv) {
    $("levels-table").querySelector("tbody").innerHTML = lv.filter((l) => l.y <= Y_MAX).map((l, i) =>
      `<tr><td>${i}</td><td>${l.y.toFixed(1)}</td><td>${l.q2.toFixed(3)}</td><td>${l.pcot.toFixed(0)}</td></tr>`).join("");
  }

  function renderReadouts(lv) {
    const pole = nearPole();
    $("ro-a0").textContent = Math.abs(state.invA) < 0.005 ? "±∞" : `${(1 / state.invA).toFixed(2)} fm`;
    const p = $("ro-pole");
    if (pole.kind === "bound") p.textContent = `bound state, ${pole.y.toFixed(1)} MeV`;
    else if (pole.kind === "virtual") p.textContent = `virtual state, ${pole.y.toFixed(1)} MeV`;
    else if (pole.kind === "complex") p.textContent = "complex pair (resonance-like)";
    else if (pole.kind === "threshold") p.textContent = "at threshold (unitary limit)";
    else p.textContent = "far below threshold";
    // The level that starts at threshold: below it for a0 > 0, above it for a0 < 0
    // (with a0 < 0 the amplitude also has a bound state, which pushes this level up)
    const near = lv.find((l) => l.key === (state.invA >= 0 ? "0:0" : "1:0"));
    $("ro-low").textContent = near ? `${near.y.toFixed(1)} MeV` : "–";
    const ll = largeL(state.L);
    $("ro-ll").textContent = Number.isFinite(ll) ? `${ll.toFixed(1)} MeV` : "n/a (|a₀|/L too large)";
  }

  // Coalesce redraws to one per animation frame
  let pendingAll = false, pendingQC = false;
  function flush() {
    if (pendingAll) drawLevels(); else if (pendingQC) moveMarker();
    if (pendingAll || pendingQC) drawQC();
    pendingAll = pendingQC = false;
  }
  function scheduleAll() { if (!pendingAll && !pendingQC) requestAnimationFrame(flush); pendingAll = true; }
  function scheduleQC() { if (!pendingAll && !pendingQC) requestAnimationFrame(flush); pendingQC = true; }

  sel.addEventListener("change", () => { loadChannel(); scheduleAll(); });
  [m1In, m2In].forEach((el) => el.addEventListener("input", () => { sel.value = "custom"; if (readMasses()) scheduleAll(); }));
  document.querySelectorAll("[data-scenario]").forEach((btn) => btn.addEventListener("click", () => {
    stopAnimations();
    const s = SCENARIOS[btn.dataset.scenario];
    r0.set(s.r0); invA.set(s.invA);
  }));

  // ---------- Animations ----------
  const PLAY = "▶", PAUSE = "❚❚";
  let dir = 1;
  const sweepBtn = $("sweep-L"), bindBtn = $("form-bound");
  const sweep = Tools.loop((dt) => {
    let L = state.L + dir * 0.7 * dt;
    if (L > L_MAX) { L = L_MAX; dir = -1; }
    if (L < L_MIN) { L = L_MIN; dir = 1; }
    Lsl.set(+L.toFixed(3));
  });
  let bindT = 0;
  const BIND_FROM = 2.5, BIND_TO = -1.6, BIND_SECONDS = 7;
  const bind = Tools.loop((dt) => {
    bindT = Math.min(1, bindT + dt / BIND_SECONDS);
    const s = 0.5 - 0.5 * Math.cos(Math.PI * bindT); // ease in and out
    invA.set(+(BIND_FROM + (BIND_TO - BIND_FROM) * s).toFixed(3));
    if (bindT >= 1) { setLabels(); return false; }
  });
  function setLabels() {
    sweepBtn.textContent = `${sweep.running ? PAUSE : PLAY} Sweep the box size`;
    bindBtn.textContent = `${bind.running ? PAUSE : PLAY} Watch a bound state form`;
  }
  function stopAnimations() { sweep.stop(); bind.stop(); setLabels(); }
  sweepBtn.addEventListener("click", () => {
    if (sweep.running) sweep.stop(); else { bind.stop(); sweep.start(); }
    setLabels();
  });
  bindBtn.addEventListener("click", () => {
    if (bind.running) { bind.stop(); setLabels(); return; }
    sweep.stop();
    if (bindT >= 1 || bindT === 0) { bindT = 0; r0.set(0); }
    bind.start();
    setLabels();
  });

  Tools.onTheme(() => { drawLevels(); drawQC(); });
  loadChannel();
  setLabels();
  drawLevels();
  drawQC();

  // Exposed for testing in the browser console
  window.Luscher = { zeta00, smoothPart, levelsAt, largeL, nearPole, state, HBARC };
})();
