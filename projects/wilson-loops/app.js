/* Two-dimensional compact U(1) lattice gauge theory.
   Heat-bath Monte Carlo, plaquette and Wilson-loop measurements, exact results for comparison. */
(function () {
  "use strict";
  const T = window.Tools;
  const TWO_PI = 2 * Math.PI;
  const RMAX = 5;        // largest Wilson-loop side that is measured
  const THERM = 20;      // sweeps discarded after every reset
  const HIST_MAX = 3000; // sweeps kept in the history plot
  const NBINS = 20;      // jackknife blocks
  const MAX_ERR = 0.3;   // hide points whose error on -ln<W> is larger than this
  const SEED = 2445;

  // Loop shapes R x T with R <= T (W(R,T) = W(T,R) after averaging over orientations)
  const SHAPES = [];
  for (let r = 1; r <= RMAX; r++) for (let t = r; t <= RMAX; t++) SHAPES.push([r, t]);

  // ---------- Exact results ----------

  // Modified Bessel function I_nu(x) for integer nu >= 0, from its power series.
  function besselI(nu, x) {
    let term = 1;
    for (let k = 1; k <= nu; k++) term *= x / 2 / k;
    let sum = term;
    for (let k = 1; k < 400; k++) {
      term *= (x * x / 4) / (k * (k + nu));
      sum += term;
      if (term < 1e-17 * sum) break;
    }
    return sum;
  }
  const exactPlaq = (beta) => besselI(1, beta) / besselI(0, beta);

  const wrap = (a) => a - TWO_PI * Math.floor((a + Math.PI) / TWO_PI);

  // Sample psi in [-pi, pi) with density proportional to exp(k cos psi) (Best & Fisher 1979).
  function vonMises(k, rand) {
    if (k < 1e-6) return Math.PI * (2 * rand() - 1);
    const tau = 1 + Math.sqrt(1 + 4 * k * k);
    const rho = (tau - Math.sqrt(2 * tau)) / (2 * k);
    const r = (1 + rho * rho) / (2 * rho);
    for (;;) {
      const z = Math.cos(Math.PI * rand());
      const f = (1 + r * z) / (r + z);
      const c = k * (r - f);
      const u = rand();
      if (c * (2 - c) - u > 0 || Math.log(c / u) + 1 - c >= 0) {
        const a = Math.acos(Math.max(-1, Math.min(1, f)));
        return rand() < 0.5 ? -a : a;
      }
    }
  }

  // ---------- The lattice ----------

  // Link (x, y, mu) is stored at 2*(y*N + x) + mu; mu = 0 points along x (direction 1), mu = 1 along y (direction 2).
  function createSim(N, seed) {
    const th = new Float64Array(2 * N * N);
    const rand = T.rng(seed);
    const P = new Float64Array(N * N), row = new Float64Array(N * N), acc = new Float64Array(N * N);
    const L = (x, y, mu) => 2 * (y * N + x) + mu;

    function hot() { for (let i = 0; i < th.length; i++) th[i] = Math.PI * (2 * rand() - 1); }
    function cold() { th.fill(0); }

    // One heat-bath sweep. For each link the action restricted to it is
    // -beta * Re(e^{i theta} Sigma), where Sigma sums the rest of the two plaquettes containing it,
    // so theta is drawn from exp(beta |Sigma| cos(theta + arg Sigma)).
    function sweep(beta) {
      for (let y = 0; y < N; y++) {
        const yp = (y + 1) % N, ym = (y + N - 1) % N;
        for (let x = 0; x < N; x++) {
          const xp = (x + 1) % N, xm = (x + N - 1) % N;
          // Direction-1 link: +theta in P(x, y), -theta in P(x, y-1)
          const A = th[L(xp, y, 1)] - th[L(x, yp, 0)] - th[L(x, y, 1)];
          const B = th[L(x, ym, 0)] + th[L(xp, ym, 1)] - th[L(x, ym, 1)];
          let re = Math.cos(A) + Math.cos(B), im = Math.sin(A) - Math.sin(B);
          th[L(x, y, 0)] = wrap(vonMises(beta * Math.hypot(re, im), rand) - Math.atan2(im, re));
          // Direction-2 link: -theta in P(x, y), +theta in P(x-1, y)
          const C = th[L(x, y, 0)] + th[L(xp, y, 1)] - th[L(x, yp, 0)];
          const D = th[L(xm, y, 0)] - th[L(xm, yp, 0)] - th[L(xm, y, 1)];
          re = Math.cos(C) + Math.cos(D); im = Math.sin(D) - Math.sin(C);
          th[L(x, y, 1)] = wrap(vonMises(beta * Math.hypot(re, im), rand) - Math.atan2(im, re));
        }
      }
    }

    // Plaquette angles (unwrapped sums of the four link angles), P[y*N + x]
    function plaqAngles() {
      for (let y = 0; y < N; y++) {
        const yp = (y + 1) % N;
        for (let x = 0; x < N; x++) {
          const xp = (x + 1) % N;
          P[y * N + x] = th[L(x, y, 0)] + th[L(xp, y, 1)] - th[L(x, yp, 0)] - th[L(x, y, 1)];
        }
      }
      return P;
    }

    function plaqAvg() {
      plaqAngles();
      let s = 0;
      for (let i = 0; i < P.length; i++) s += Math.cos(P[i]);
      return s / P.length;
    }

    // Lattice average of cos(loop angle) for every R x T rectangle (R along x, T along y), R, T <= RMAX.
    // The angle around a rectangle equals the sum of the unwrapped plaquette angles inside it (lattice Stokes).
    function loopAverages() {
      plaqAngles();
      const W = new Float64Array(RMAX * RMAX);
      row.set(P);
      for (let R = 1; R <= RMAX; R++) {
        if (R > 1) {
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) row[y * N + x] += P[y * N + (x + R - 1) % N];
        }
        acc.fill(0);
        for (let t = 1; t <= RMAX; t++) {
          let s = 0;
          for (let y = 0; y < N; y++) {
            const src = ((y + t - 1) % N) * N, dst = y * N;
            for (let x = 0; x < N; x++) s += Math.cos((acc[dst + x] += row[src + x]));
          }
          W[(R - 1) * RMAX + t - 1] = s / (N * N);
        }
      }
      return W;
    }

    // Sum of link angles counter-clockwise around the R x T rectangle with lower-left corner (x0, y0)
    function loopAngle(x0, y0, R, t) {
      let s = 0;
      for (let i = 0; i < R; i++) s += th[L((x0 + i) % N, y0, 0)];
      for (let j = 0; j < t; j++) s += th[L((x0 + R) % N, (y0 + j) % N, 1)];
      for (let i = 0; i < R; i++) s -= th[L((x0 + i) % N, (y0 + t) % N, 0)];
      for (let j = 0; j < t; j++) s -= th[L(x0, (y0 + j) % N, 1)];
      return s;
    }

    return { N, th, rand, hot, cold, sweep, plaqAngles, plaqAvg, loopAverages, loopAngle };
  }

  // Exposed for checking the numbers from the browser console
  window.WilsonLoops = { createSim, besselI, exactPlaq, vonMises, RMAX };

  // ---------- Statistics ----------

  function blocks(arr, nb = NBINS) {
    const n = arr.length;
    const k = Math.min(nb, n), size = Math.floor(n / k), out = [];
    for (let b = 0; b < k; b++) {
      let s = 0;
      for (let i = b * size; i < (b + 1) * size; i++) s += arr[i];
      out.push(s / size);
    }
    return out;
  }
  const fmt = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : "–");
  function fmtErr(v, e) {
    if (!Number.isFinite(v)) return "–";
    if (!Number.isFinite(e) || e <= 0) return v.toFixed(4);
    const d = Math.min(6, Math.max(1, 1 - Math.floor(Math.log10(e))));
    return `${v.toFixed(d)} ± ${e.toFixed(d)}`;
  }

  // ---------- App state ----------

  const $ = (id) => document.getElementById(id);
  const canvas = $("lattice"), ctx = canvas.getContext("2d");
  const state = {
    sim: null, start: "hot", beta: 2, speed: 12, playing: false,
    sinceReset: 0, hist: [], histOffset: 0, run: 0,
    meas: { plaq: [], loops: SHAPES.map(() => []) },
    loop: { x: 0, y: 0, R: 2, T: 2 },
    hover: null, dragging: false, gauge: null, acc: 0, lastPlot: 0,
  };

  function resetMeasurements() {
    state.sinceReset = 0; state.hist = []; state.histOffset = 0; state.run++;
    state.meas = { plaq: [], loops: SHAPES.map(() => []) };
    state.acc = 0;
  }

  function newLattice(N) {
    state.sim = createSim(N, SEED + N);
    state.sim[state.start]();
    clampLoop();
    if (!state.loopPlaced) { state.loop.x = Math.floor((N - state.loop.R) / 2); state.loop.y = Math.floor((N - state.loop.T) / 2); }
    resetMeasurements();
    resize();
  }

  function doSweep() {
    const sim = state.sim;
    sim.sweep(state.beta);
    state.sinceReset++;
    let plaq;
    if (state.sinceReset > THERM) {
      const W = sim.loopAverages();
      plaq = W[0];
      state.meas.plaq.push(plaq);
      SHAPES.forEach(([r, t], i) => state.meas.loops[i].push(0.5 * (W[(r - 1) * RMAX + t - 1] + W[(t - 1) * RMAX + r - 1])));
    } else {
      plaq = sim.plaqAvg();
    }
    state.hist.push(plaq);
    if (state.hist.length > HIST_MAX) { state.hist.shift(); state.histOffset++; }
  }

  // ---------- Canvas ----------

  let colors = {}, lut = [];
  function refreshColors() {
    colors = { ink: T.css("--text"), muted: T.css("--text-muted"), surface: T.css("--bg-elev"), accent: T.css("--accent") };
    const lo = T.css("--seq-lo"), hi = T.css("--seq-hi");
    lut = Array.from({ length: 65 }, (_, i) => T.mix(lo, hi, i / 64));
  }

  let geom = { size: 300, s: 10, pad: 5 };
  function resize() {
    const box = canvas.parentElement;
    const size = Math.max(200, Math.min(Math.floor(box.clientWidth), 560));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = size / (state.sim.N + 0.9);
    geom = { size, s, pad: 0.45 * s };
    draw();
  }
  const px = (x) => geom.pad + x * geom.s;
  const py = (y) => geom.pad + (state.sim.N - y) * geom.s;

  function draw() {
    const sim = state.sim, N = sim.N, { size, s } = geom;
    ctx.clearRect(0, 0, size, size);

    // Plaquettes, colored by action density 1 - cos(theta_P) in [0, 2]
    const P = sim.plaqAngles();
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        ctx.fillStyle = lut[Math.round(32 * (1 - Math.cos(P[y * N + x])))];
        ctx.fillRect(px(x), py(y + 1), s + 0.6, s + 0.6);
      }
    }

    // Hovered plaquette
    if (state.hover) {
      ctx.strokeStyle = colors.ink; ctx.lineWidth = 1;
      ctx.strokeRect(px(state.hover.x) + 0.5, py(state.hover.y + 1) + 0.5, s - 1, s - 1);
    }

    // Sites
    const r = Math.max(1.1, 0.07 * s);
    ctx.fillStyle = colors.muted;
    ctx.beginPath();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { ctx.moveTo(px(x) + r, py(y)); ctx.arc(px(x), py(y), r, 0, TWO_PI); }
    ctx.fill();

    // Link needles: a clock hand from the link midpoint, theta = 0 pointing up
    const len = 0.4 * s, th = sim.th, path = new Path2D();
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = 2 * (y * N + x);
        let cx = px(x + 0.5), cy = py(y), a = th[i];
        path.moveTo(cx, cy); path.lineTo(cx - len * Math.sin(a), cy - len * Math.cos(a));
        cx = px(x); cy = py(y + 0.5); a = th[i + 1];
        path.moveTo(cx, cy); path.lineTo(cx - len * Math.sin(a), cy - len * Math.cos(a));
      }
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = colors.surface; ctx.lineWidth = Math.max(3, 0.2 * s); ctx.stroke(path);
    ctx.strokeStyle = colors.ink; ctx.lineWidth = Math.max(1.3, 0.085 * s); ctx.stroke(path);

    // Wilson loop
    const { x: lx, y: ly, R, T: Tt } = state.loop;
    ctx.strokeStyle = colors.surface; ctx.lineWidth = 6;
    ctx.strokeRect(px(lx), py(ly + Tt), R * s, Tt * s);
    ctx.strokeStyle = colors.accent; ctx.lineWidth = 3;
    ctx.strokeRect(px(lx), py(ly + Tt), R * s, Tt * s);

    updateLiveText(P);
  }

  function updateLiveText(P) {
    const sim = state.sim, { x, y, R, T: Tt } = state.loop;
    const w = Math.cos(sim.loopAngle(x, y, R, Tt));
    const exact = Math.pow(exactPlaq(state.beta), R * Tt);
    $("loop-readout").innerHTML =
      `This ${R}&times;${Tt} loop now: cos(&Sigma;<i>&theta;</i>) = <b>${w.toFixed(3)}</b> · exact average &lang;<i>W</i>&rang; = <b>${exact.toPrecision(3)}</b>`;
    if (state.hover) {
      const a = wrap(P[state.hover.y * sim.N + state.hover.x]);
      $("hover-readout").innerHTML =
        `Plaquette at (${state.hover.x}, ${state.hover.y}): <i>&theta;</i><sub>P</sub> = <b>${a.toFixed(3)}</b>, 1 &minus; cos <i>&theta;</i><sub>P</sub> = <b>${(1 - Math.cos(a)).toFixed(3)}</b>`;
    }
  }

  // ---------- Plots ----------

  // Legend below the x-axis title, at a fixed pixel offset whatever the plot height
  function legendBelow(id) {
    const h = document.getElementById(id).clientHeight || 340;
    return { legend: { y: -62 / Math.max(120, h - 66) } };
  }

  function updatePlots() {
    state.lastPlot = performance.now();
    const ink = T.css("--text"), surface = T.css("--bg-elev"), soft = T.css("--bg-soft"), muted = T.css("--text-muted");
    const ex = exactPlaq(state.beta), sigma = -Math.log(ex);

    // History of the average plaquette
    const n = state.hist.length, off = state.histOffset;
    const xs = new Array(n);
    for (let i = 0; i < n; i++) xs[i] = off + i + 1;
    const xEnd = Math.max(off + n, THERM + 10);
    const shapes = [], annotations = [];
    if (off < THERM) {
      shapes.push({ type: "rect", xref: "x", yref: "paper", x0: off, x1: THERM + 0.5, y0: 0, y1: 1, fillcolor: soft, line: { width: 0 }, layer: "below" });
      annotations.push({ xref: "x", yref: "paper", x: (off + THERM) / 2, y: 1, yanchor: "top", showarrow: false, text: "thermalization", font: { color: muted, size: 11 } });
    }
    Plotly.react("plaq-plot", [
      { x: xs, y: state.hist, mode: "lines", name: "Each sweep", line: { color: T.series(0), width: 2 },
        hovertemplate: "sweep %{x}<br>⟨cos θ<sub>P</sub>⟩ = %{y:.4f}<extra></extra>" },
      { x: [off, xEnd], y: [ex, ex], mode: "lines", name: "Exact I<sub>1</sub>(β)/I<sub>0</sub>(β)", line: { color: ink, width: 2, dash: "dash" },
        hovertemplate: "exact %{y:.5f}<extra></extra>" },
    ], T.layout({
      ...legendBelow("plaq-plot"),
      uirevision: state.run,
      xaxis: { title: { text: "Monte Carlo sweep" } },
      yaxis: { title: { text: "⟨cos θ<sub>P</sub>⟩ over the lattice" } },
      shapes, annotations,
    }), T.config);

    // Readouts for the plaquette
    const m = state.meas.plaq;
    $("plaq-exact").textContent = fmt(ex, 5);
    $("plaq-n").textContent = m.length ? `${m.length}` : "0";
    if (m.length >= 2) {
      const jk = T.jackknife(blocks(m));
      $("plaq-meas").textContent = fmtErr(jk.value, jk.error);
    } else $("plaq-meas").textContent = "–";

    // Area law
    $("sigma-exact").textContent = fmt(sigma, 4);
    const shown = [];
    let slope = NaN, slopeErr = NaN;
    if (m.length >= 10) {
      const binned = state.meas.loops.map((arr) => blocks(arr));
      SHAPES.forEach(([r, t], i) => {
        const jk = T.jackknife(binned[i], (b) => -Math.log(T.mean(b)));
        if (Number.isFinite(jk.value) && Number.isFinite(jk.error) && jk.error < MAX_ERR) {
          shown.push({ i, r, t, A: r * t, y: jk.value, e: jk.error });
        }
      });
      if (shown.length) {
        // Weighted least-squares slope through the origin; error from a jackknife over the same blocks
        const w = shown.map((p) => 1 / Math.max(p.e, 1e-9) ** 2);
        const fit = (ys) => { let num = 0, den = 0; shown.forEach((p, k) => { num += w[k] * p.A * ys[k]; den += w[k] * p.A * p.A; }); return num / den; };
        slope = fit(shown.map((p) => p.y));
        const nb = binned[0].length, sl = [];
        for (let b = 0; b < nb; b++) {
          const ys = shown.map((p) => { const arr = binned[p.i]; let s = 0; for (let j = 0; j < nb; j++) if (j !== b) s += arr[j]; return -Math.log(s / (nb - 1)); });
          if (ys.every(Number.isFinite)) sl.push(fit(ys));
        }
        if (sl.length === nb) {
          const mu = T.mean(sl);
          slopeErr = Math.sqrt(((nb - 1) / nb) * sl.reduce((acc, v) => acc + (v - mu) ** 2, 0));
        }
      }
    }
    const aMax = Math.max(6, ...shown.map((p) => p.A)) + 1;
    // Two shapes share area 4 (1x4 and 2x2): nudge them apart so both stay visible
    const nudge = (p) => (p.A === 4 ? (p.r === 1 ? -0.12 : 0.12) : 0);
    Plotly.react("area-plot", [
      { x: shown.map((p) => p.A + nudge(p)), y: shown.map((p) => p.y), mode: "markers", name: "Monte Carlo",
        marker: { color: T.series(0), size: 10, line: { color: surface, width: 2 } },
        error_y: { type: "data", array: shown.map((p) => p.e), visible: true, color: T.series(0), thickness: 1.5, width: 0 },
        customdata: shown.map((p) => [`${p.r}×${p.t}`, p.A, fmtErr(p.y, p.e)]),
        hovertemplate: "%{customdata[0]} loop, area %{customdata[1]}<br>−ln⟨W⟩ = %{customdata[2]}<extra></extra>" },
      { x: [0, aMax], y: [0, sigma * aMax], mode: "lines", name: "Exact σA", line: { color: ink, width: 2, dash: "dash" },
        hovertemplate: "exact: σA = %{y:.3f} at A = %{x}<extra></extra>" },
    ], T.layout({
      ...legendBelow("area-plot"),
      uirevision: state.run,
      xaxis: { title: { text: "Loop area A = R·T (lattice units)" }, range: [0, aMax], dtick: aMax > 14 ? 2 : 1 },
      yaxis: { title: { text: "−ln⟨W(R,T)⟩" }, rangemode: "tozero" },
    }), T.config);

    $("sigma-fit").textContent = fmtErr(slope, slopeErr);
    $("shapes-shown").textContent = m.length >= 10 ? `${shown.length} of ${SHAPES.length}` : "–";
    const hidden = SHAPES.length - shown.length;
    let note;
    if (state.sinceReset <= THERM) note = `Thermalizing: ${state.sinceReset} of ${THERM} sweeps done. Measurements start after that.`;
    else if (m.length < 10) note = "Collecting the first measurements…";
    else if (hidden) note = `${hidden} larger loop shape${hidden === 1 ? " is" : "s are"} hidden: their ⟨W⟩ is still lost in the noise (error on −ln⟨W⟩ above ${MAX_ERR}). More sweeps, or a larger β, bring them in.`;
    else note = "All 15 loop shapes are resolved.";
    $("area-note").textContent = note;
  }

  // ---------- Gauge transformation ----------

  function cosPlaquettes() { return Float64Array.from(state.sim.plaqAngles(), Math.cos); }

  function startGauge() {
    if (state.gauge) return;
    const sim = state.sim, N = sim.N;
    const alpha = new Float64Array(N * N);
    for (let i = 0; i < alpha.length; i++) alpha[i] = Math.PI * (2 * sim.rand() - 1);
    state.gauge = { alpha, base: sim.th.slice(), t: 0, before: cosPlaquettes(), loopBefore: Math.cos(sim.loopAngle(state.loop.x, state.loop.y, state.loop.R, state.loop.T)) };
    $("gauge-status").textContent = "Applying a random gauge transformation…";
    if (T.reducedMotion) { applyGauge(1); finishGauge(); draw(); } else loop.start();
  }

  // theta_mu(x) -> theta_mu(x) + s * (alpha(x) - alpha(x + mu))
  function applyGauge(s) {
    const { alpha, base } = state.gauge, sim = state.sim, N = sim.N, th = sim.th;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x, a = alpha[i];
        th[2 * i] = base[2 * i] + s * (a - alpha[y * N + (x + 1) % N]);
        th[2 * i + 1] = base[2 * i + 1] + s * (a - alpha[((y + 1) % N) * N + x]);
      }
    }
  }

  function finishGauge() {
    const g = state.gauge, sim = state.sim;
    for (let i = 0; i < sim.th.length; i++) sim.th[i] = wrap(sim.th[i]);
    const after = cosPlaquettes();
    let maxDiff = 0;
    for (let i = 0; i < after.length; i++) maxDiff = Math.max(maxDiff, Math.abs(after[i] - g.before[i]));
    const loopAfter = Math.cos(sim.loopAngle(state.loop.x, state.loop.y, state.loop.R, state.loop.T));
    maxDiff = Math.max(maxDiff, Math.abs(loopAfter - g.loopBefore));
    state.gauge = null;
    $("gauge-status").textContent =
      `Done. Every link angle changed, but the largest change in any plaquette or in the highlighted loop was ${maxDiff.toExponential(1)}, which is floating-point rounding.`;
    state.lastGaugeDiff = maxDiff;
  }

  // ---------- Animation loop ----------

  const loop = T.loop((dt) => {
    if (state.gauge) {
      const g = state.gauge;
      g.t += dt;
      const u = Math.min(g.t / 1.2, 1);
      applyGauge(u * u * (3 - 2 * u));
      if (u >= 1) finishGauge();
      draw();
    } else if (state.playing) {
      state.acc += dt * state.speed;
      let n = Math.floor(state.acc);
      state.acc -= n;
      n = Math.min(n, 8); // never more than 8 sweeps in one frame
      for (let i = 0; i < n; i++) doSweep();
      if (n) {
        draw();
        if (performance.now() - state.lastPlot > 350) updatePlots();
      }
    }
    if (!state.playing && !state.gauge) { updatePlots(); return false; }
    return true;
  });

  function setPlaying(on) {
    state.playing = on;
    const b = $("play");
    b.textContent = on ? "Pause" : "Play";
    b.setAttribute("aria-pressed", String(on));
    if (on) { state.acc = 0; loop.start(); }
  }

  // ---------- Controls ----------

  function clampLoop() {
    const N = state.sim ? state.sim.N : 24, l = state.loop;
    l.x = Math.max(0, Math.min(N - l.R, l.x));
    l.y = Math.max(0, Math.min(N - l.T, l.y));
  }

  function placeLoop(p) {
    state.loop.x = Math.round(p.x - state.loop.R / 2);
    state.loop.y = Math.round(p.y - state.loop.T / 2);
    state.loopPlaced = true;
    clampLoop();
    draw();
  }

  function toLattice(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left - geom.pad) / geom.s, y: state.sim.N - (ev.clientY - r.top - geom.pad) / geom.s };
  }

  T.bindRange("beta", (v) => v.toFixed(2), (v) => {
    state.beta = v;
    resetMeasurements();
    draw();
    updatePlots();
  });
  T.bindRange("speed", (v) => String(v), (v) => { state.speed = v; });

  for (const id of ["loopR", "loopT"]) {
    const sel = $(id);
    for (let k = 1; k <= RMAX; k++) sel.add(new Option(String(k), String(k)));
    sel.value = "2";
    sel.addEventListener("change", () => {
      state.loop[id === "loopR" ? "R" : "T"] = +sel.value;
      clampLoop();
      draw();
    });
  }

  $("size").addEventListener("change", (e) => { newLattice(+e.target.value); updatePlots(); });
  $("play").addEventListener("click", () => setPlaying(!state.playing));
  $("step").addEventListener("click", () => {
    if (state.gauge) return;
    doSweep(); draw(); updatePlots();
  });
  $("hot").addEventListener("click", () => { state.start = "hot"; state.sim.hot(); resetMeasurements(); draw(); updatePlots(); });
  $("cold").addEventListener("click", () => { state.start = "cold"; state.sim.cold(); resetMeasurements(); draw(); updatePlots(); });
  $("gauge").addEventListener("click", startGauge);

  canvas.addEventListener("pointermove", (ev) => {
    const p = toLattice(ev), N = state.sim.N;
    state.hover = p.x >= 0 && p.x < N && p.y >= 0 && p.y < N ? { x: Math.floor(p.x), y: Math.floor(p.y) } : null;
    if (state.dragging) placeLoop(p); else draw();
  });
  canvas.addEventListener("pointerleave", () => { state.hover = null; draw(); });
  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "touch") return; // touch: a tap moves the loop (click below), swipes still scroll the page
    state.dragging = true;
    canvas.setPointerCapture(ev.pointerId);
    placeLoop(toLattice(ev));
  });
  canvas.addEventListener("pointerup", () => { state.dragging = false; });
  canvas.addEventListener("click", (ev) => placeLoop(toLattice(ev)));
  canvas.addEventListener("keydown", (ev) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (!d) return;
    ev.preventDefault();
    state.loop.x += d[0]; state.loop.y += d[1]; state.loopPlaced = true;
    clampLoop(); draw();
  });

  T.onTheme(() => { refreshColors(); draw(); updatePlots(); });
  if ("ResizeObserver" in window) {
    let lastW = 0;
    new ResizeObserver(() => { const w = canvas.parentElement.clientWidth; if (w !== lastW) { lastW = w; resize(); } }).observe(canvas.parentElement);
  } else window.addEventListener("resize", resize);

  // ---------- Start ----------

  refreshColors();
  const initialN = canvas.parentElement.clientWidth < 420 ? 16 : 24;
  $("size").value = String(initialN);
  state.beta = parseFloat($("beta").value);
  state.speed = parseFloat($("speed").value);
  newLattice(initialN);
  updatePlots();
  setPlaying(!T.reducedMotion);
})();
