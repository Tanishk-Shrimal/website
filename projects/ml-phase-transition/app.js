/* A neural network finds a phase transition.
   2D Ising Monte Carlo (Metropolis + Wolff) makes the data; a one-hidden-layer network,
   trained only on very cold and very hot configurations, then classifies every temperature. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const INSTANT = params.has("instant"); // test hook: generate and train in one go
  let seed = parseInt(params.get("seed"), 10) || 1;

  const L = 16, N = L * L;
  const TC = 2 / Math.log(1 + Math.SQRT2); // 2.2692 (Onsager)
  const NT = 26, PER_T = 40, NS = NT * PER_T;
  const TEMPS = Array.from({ length: NT }, (_, i) => Math.round(10 + i) / 10); // 1.0, 1.1, ..., 3.5
  const GALLERY_ROWS = 5, CELL = L + 2;
  const SAMPLES_PER_FRAME = 6;
  // Adam step size and L2 penalties: strong on the input weights (no memorising single configurations),
  // weak on the output weights (so the output can become sharp)
  const MAX_EPOCHS = 400, LR = 0.02, L2 = 0.02, L2OUT = 1e-4;

  // Periodic neighbours of site i: right, left, down, up
  const NB = new Int32Array(4 * N);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const i = y * L + x;
    NB[4 * i] = y * L + (x + 1) % L;
    NB[4 * i + 1] = y * L + (x + L - 1) % L;
    NB[4 * i + 2] = ((y + 1) % L) * L + x;
    NB[4 * i + 3] = ((y + L - 1) % L) * L + x;
  }

  // Exact infinite-volume spontaneous magnetization
  const exactAbsM = (T) => (T >= TC ? 0 : Math.pow(1 - Math.pow(Math.sinh(2 / T), -4), 1 / 8));

  // ---------- Monte Carlo ----------

  function metropolisSweep(s, T, rand) {
    const w4 = Math.exp(-4 / T), w8 = Math.exp(-8 / T);
    for (let k = 0; k < N; k++) {
      const i = (rand() * N) | 0;
      const dE = 2 * s[i] * (s[NB[4 * i]] + s[NB[4 * i + 1]] + s[NB[4 * i + 2]] + s[NB[4 * i + 3]]);
      if (dE <= 0 || rand() < (dE === 4 ? w4 : w8)) s[i] = -s[i];
    }
  }

  const stack = new Int32Array(N);
  function wolffStep(s, T, rand) {
    const p = 1 - Math.exp(-2 / T);
    const i0 = (rand() * N) | 0, sv = s[i0];
    let top = 0, size = 1;
    s[i0] = -sv; stack[top++] = i0;
    while (top) {
      const i = stack[--top];
      for (let d = 0; d < 4; d++) {
        const j = NB[4 * i + d];
        if (s[j] === sv && rand() < p) { s[j] = -sv; stack[top++] = j; size++; }
      }
    }
    return size;
  }
  // One "Wolff sweep" = a FIXED number of clusters, about N / (mean cluster size). The count is set
  // beforehand from trial clusters: stopping "once N spins have flipped" would depend on the clusters
  // just drawn and bias the sampled distribution.
  function clustersPerSweep(s, T, rand) {
    let total = 0;
    for (let c = 0; c < 20; c++) total += wolffStep(s, T, rand); // trial clusters are valid updates too
    return Math.max(1, Math.round(N / (total / 20)));
  }
  function wolffSweep(s, T, rand, nClusters) { for (let c = 0; c < nClusters; c++) wolffStep(s, T, rand); }

  function measure(s) {
    let m = 0, e = 0;
    for (let i = 0; i < N; i++) { m += s[i]; e -= s[i] * (s[NB[4 * i]] + s[NB[4 * i + 2]]); }
    return { m: m / N, e: e / N };
  }

  // ---------- Data set ----------

  const X = new Float32Array(NS * N); // spins as ±1, sample a = ti * PER_T + k
  const mSigned = new Float32Array(NS), energy = new Float32Array(NS);
  let nGen = 0, gen = null, generated = false;

  function genOne() {
    const { s, rand } = gen, T = TEMPS[gen.ti];
    // New temperature: equilibrate, starting from the last configuration at the previous T (annealing)
    if (gen.k === 0) {
      for (let r = 0; r < 5; r++) metropolisSweep(s, T, rand);
      gen.nc = clustersPerSweep(s, T, rand);
      for (let r = 0; r < 20; r++) { metropolisSweep(s, T, rand); wolffSweep(s, T, rand, gen.nc); }
    }
    metropolisSweep(s, T, rand); metropolisSweep(s, T, rand); wolffSweep(s, T, rand, gen.nc);
    const a = gen.ti * PER_T + gen.k, off = a * N;
    for (let i = 0; i < N; i++) X[off + i] = s[i];
    const { m, e } = measure(s);
    mSigned[a] = m; energy[a] = e;
    if (gen.k < GALLERY_ROWS) drawGalleryCell(gen.ti, gen.k);
    nGen++;
    if (++gen.k === PER_T) { gen.k = 0; gen.ti++; return true; }
    return false;
  }

  function perT(values, ti) { const out = []; for (let k = 0; k < PER_T; k++) out.push(values[ti * PER_T + k]); return out; }
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = (xs) => { const m = avg(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1)); };

  // ---------- Colors ----------

  const rgb = (name) => Tools.hexToRgb(Tools.css(name));
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function divergingColor(t, c) { return t < 0 ? lerp3(c.mid, c.neg, Math.min(1, -t)) : lerp3(c.mid, c.pos, Math.min(1, t)); }
  const divColors = () => ({ neg: rgb("--div-neg"), mid: rgb("--div-mid"), pos: rgb("--div-pos") });
  const spinColors = () => ({ up: rgb("--text"), down: rgb("--bg-soft") });

  function paintSpins(ctx, x0, y0, src, off, col) {
    const img = ctx.createImageData(L, L);
    for (let i = 0; i < N; i++) {
      const c = src[off + i] > 0 ? col.up : col.down;
      img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255;
    }
    ctx.putImageData(img, x0, y0);
  }

  // ---------- Gallery ----------

  const gallery = $("gallery"), gctx = gallery.getContext("2d");
  gallery.width = NT * CELL - 2; gallery.height = GALLERY_ROWS * CELL - 2;
  let spinCol = spinColors();

  function drawGalleryCell(ti, k) { paintSpins(gctx, ti * CELL, k * CELL, X, (ti * PER_T + k) * N, spinCol); }
  function redrawGallery() {
    spinCol = spinColors();
    gctx.clearRect(0, 0, gallery.width, gallery.height);
    for (let a = 0; a < nGen; a++) { const ti = Math.floor(a / PER_T), k = a % PER_T; if (k < GALLERY_ROWS) drawGalleryCell(ti, k); }
  }
  const colPct = (T) => (((T - 1) / 0.1) * CELL + L / 2) / gallery.width * 100; // centre of the column at T

  function buildGalleryAxis() {
    $("gallery-axis").innerHTML = [1.0, 1.5, 2.0, 3.0, 3.5].map((T) => `<span style="left:${colPct(T)}%">${T.toFixed(1)}</span>`).join("") +
      `<span class="tc" style="left:${colPct(TC)}%">T<sub>c</sub></span>`;
  }

  function updateTrainStrip() {
    const lo = tlo.value, hi = thi.value;
    const left = 0, loEnd = colPct(lo) + (L / 2 + 1) / gallery.width * 100, hiStart = colPct(hi) - (L / 2 + 1) / gallery.width * 100;
    $("train-strip").innerHTML =
      `<i style="left:${left}%;width:${loEnd - left}%"></i><em style="left:0">trained as ordered</em>` +
      `<i style="left:${hiStart}%;width:${100 - hiStart}%"></i><em style="right:0">trained as disordered</em>`;
  }

  // ---------- Plots ----------

  const rgba = (hex, a) => { const c = Tools.hexToRgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  const tcLine = () => ({ type: "line", xref: "x", yref: "paper", x0: TC, x1: TC, y0: 0, y1: 1, line: { color: Tools.css("--text-muted"), width: 1.5, dash: "dot" } });
  const tcLabel = (text) => ({ x: TC, y: 0.03, xref: "x", yref: "paper", text, showarrow: false, xanchor: "right", yanchor: "bottom", xshift: -4, font: { size: 11.5, color: Tools.css("--text-muted") } });
  // Wide plots: legend in the empty top-right corner (both quantities are small at high T).
  // Narrow plots: a row at the bottom of the figure, below the axis title.
  const legendFor = (id) => ($(id).clientWidth >= 520
    ? { legend: { orientation: "v", x: 0.99, xanchor: "right", y: 0.97, yanchor: "top", bgcolor: Tools.css("--bg-elev"), bordercolor: Tools.css("--border"), borderwidth: 1 } }
    : { legend: { orientation: "h", x: 0, xanchor: "left", y: 0, yanchor: "bottom", yref: "container" }, margin: { b: 96 } });
  const xAxisT = { title: { text: "Temperature T (units of J/k<sub>B</sub>)" }, range: [0.95, 3.55], dtick: 0.5 };

  function plotOrder() {
    const done = Math.floor(nGen / PER_T);
    const T = TEMPS.slice(0, done);
    const absm = T.map((_, ti) => perT(mSigned, ti).map(Math.abs));
    const exT = []; for (let t = 1; t <= 3.5001; t += 0.005) exT.push(t);
    const traces = [
      { x: exT, y: exT.map(exactAbsM), name: "Exact, L → ∞", mode: "lines", line: { color: Tools.series(1), width: 2 }, hovertemplate: "T = %{x:.2f}<br>|m| = %{y:.3f}<extra>Exact, L → ∞</extra>" },
      { x: T, y: absm.map(avg), error_y: { type: "data", array: absm.map((v) => sd(v) / Math.sqrt(PER_T)), color: Tools.series(0), thickness: 1.5, width: 0 },
        name: "Monte Carlo, L = 16", mode: "markers", marker: { color: Tools.series(0), size: 8, line: { color: Tools.css("--bg-elev"), width: 1.5 } },
        hovertemplate: "T = %{x:.1f}<br>⟨|m|⟩ = %{y:.3f}<extra>Monte Carlo</extra>" },
    ];
    Plotly.react("plot-m", traces, Tools.layout({
      xaxis: xAxisT, yaxis: { title: { text: "⟨|m|⟩" }, range: [-0.02, 1.05] }, ...legendFor("plot-m"),
      shapes: [tcLine()], annotations: [tcLabel("T<sub>c</sub> = 2.269")],
    }), Tools.config);
  }

  function plotOutput(stats) {
    const lo = tlo.value, hi = thi.value, s1 = Tools.series(0), accentSoft = Tools.css("--accent-soft");
    const win = (x0, x1) => ({ type: "rect", xref: "x", yref: "paper", x0, x1, y0: 0, y1: 1, fillcolor: accentSoft, line: { width: 0 }, layer: "below" });
    const traces = [];
    if (stats) {
      const up = stats.mean.map((m, i) => Math.min(1, m + stats.sd[i])), dn = stats.mean.map((m, i) => Math.max(0, m - stats.sd[i]));
      traces.push(
        { x: TEMPS, y: up, mode: "lines", line: { width: 0 }, hoverinfo: "skip", showlegend: false },
        { x: TEMPS, y: dn, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(s1, 0.18), name: "±1 s.d.", hoverinfo: "skip" },
        { x: TEMPS, y: stats.mean, mode: "lines+markers", line: { color: s1, width: 2 }, marker: { color: s1, size: 6 }, name: "Mean output",
          customdata: stats.sd, hovertemplate: "T = %{x:.1f}<br>P(ordered) = %{y:.3f} ± %{customdata:.3f}<extra></extra>" },
      );
      if (stats.cross) traces.push({ x: [stats.cross], y: [0.5], mode: "markers+text", name: "0.5 crossing", marker: { color: Tools.series(1), size: 10, line: { color: Tools.css("--bg-elev"), width: 2 } },
        text: [stats.cross.toFixed(2)], textposition: "middle right", textfont: { color: Tools.css("--text"), size: 12 }, hovertemplate: "Crossing at T = %{x:.3f}<extra></extra>" });
    }
    Plotly.react("plot-out", traces, Tools.layout({
      xaxis: xAxisT, yaxis: { title: { text: "Network output P(ordered)" }, range: [-0.03, 1.03] },
      shapes: [win(0.95, lo + 0.05), win(hi - 0.05, 3.55), tcLine()],
      annotations: [tcLabel("T<sub>c</sub> = 2.269 (Onsager)")].concat(stats ? [] : [{ x: 0.5, y: 0.5, xref: "paper", yref: "paper", showarrow: false, text: "Train the network to see its output", font: { color: Tools.css("--text-muted") } }]),
      showlegend: !!stats, ...legendFor("plot-out"),
    }), Tools.config);
  }

  function plotLoss() {
    const ep = net.losses.map((_, i) => i + 1);
    Plotly.react("plot-loss", net.losses.length ? [{ x: ep, y: net.losses, mode: "lines", line: { color: Tools.series(0), width: 2 }, hovertemplate: "Epoch %{x}<br>Loss %{y:.4f}<extra></extra>" }] : [],
      Tools.layout({ xaxis: { title: { text: "Epoch" }, range: [0, MAX_EPOCHS] }, yaxis: { title: { text: "Cross-entropy" }, type: "log", tickvals: [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1], ticktext: ["0.005", "0.01", "0.02", "0.05", "0.1", "0.2", "0.5", "1"] }, showlegend: false }), Tools.config);
  }

  // ---------- Network ----------

  // Optional initial settings from the URL, e.g. ?H=1&aug=0&tlo=2.2&thi=2.4
  for (const [key, id] of [["tlo", "tlo"], ["thi", "thi"], ["H", "hidden"]]) if (params.has(key)) $(id).value = params.get(key);
  if (params.get("aug") === "0") $("augment").checked = false;

  const tlo = Tools.bindRange("tlo", (v) => v.toFixed(1), () => { updateTrainStrip(); restartTraining(); });
  const thi = Tools.bindRange("thi", (v) => v.toFixed(1), () => { updateTrainStrip(); restartTraining(); });
  const hidden = Tools.bindRange("hidden", (v) => String(v), () => restartTraining());

  const net = { losses: [], epoch: 0 };
  let trainIdx = [], trainY = [];
  const augment = $("augment");
  augment.addEventListener("change", () => restartTraining());

  // Training batch. With augmentation, every epoch each configuration gets a random lattice
  // translation and a random global spin flip: exact symmetries, so the labels stay valid.
  const XB = new Float32Array(NS * N);
  let augRand = Tools.rng(1);
  function prepareBatch() {
    for (let q = 0; q < trainIdx.length; q++) {
      const src = trainIdx[q] * N, dst = q * N;
      if (!augment.checked) { XB.set(X.subarray(src, src + N), dst); continue; }
      const dx = (augRand() * L) | 0, dy = (augRand() * L) | 0, sg = augRand() < 0.5 ? -1 : 1;
      for (let y = 0; y < L; y++) {
        const row = ((y + dy) % L) * L;
        for (let x = 0; x < L; x++) XB[dst + row + (x + dx) % L] = sg * X[src + y * L + x];
      }
    }
  }

  function buildTrainSet() {
    trainIdx = []; trainY = [];
    for (let ti = 0; ti < NT; ti++) {
      const T = TEMPS[ti], y = T <= tlo.value + 1e-9 ? 1 : T >= thi.value - 1e-9 ? 0 : -1;
      if (y >= 0) for (let k = 0; k < PER_T; k++) { trainIdx.push(ti * PER_T + k); trainY.push(y); }
    }
  }

  let initCount = 0; // every (re)initialisation draws fresh random weights
  function initNet() {
    const H = hidden.value, r = Tools.rng(seed * 7919 + H + 7777 * initCount);
    const W1 = new Float32Array(H * N), b1 = new Float32Array(H), W2 = new Float32Array(H), b2 = new Float32Array(1);
    for (let j = 0; j < W1.length; j++) W1[j] = r.gauss() / Math.sqrt(N);
    for (let k = 0; k < H; k++) W2[k] = r.gauss() / Math.sqrt(H);
    Object.assign(net, { H, W1, b1, W2, b2, t: 0, epoch: 0, losses: [], acc: NaN, h: new Float64Array(H) });
    augRand = Tools.rng(seed * 104729 + H + 7777 * initCount++);
    net.params = [W1, b1, W2, b2];
    net.grads = net.params.map((p) => new Float64Array(p.length));
    net.m1 = net.params.map((p) => new Float64Array(p.length));
    net.m2 = net.params.map((p) => new Float64Array(p.length));
    buildWeightCanvases();
  }

  function forward(src, off) {
    const { H, W1, b1, W2, b2, h } = net;
    let o = b2[0];
    for (let k = 0; k < H; k++) {
      let z = b1[k];
      const wo = k * N;
      for (let i = 0; i < N; i++) z += W1[wo + i] * src[off + i];
      h[k] = 1 / (1 + Math.exp(-z));
      o += W2[k] * h[k];
    }
    return o; // logit
  }
  const sigmoid = (o) => 1 / (1 + Math.exp(-o));

  function trainEpoch() {
    const { H, W1, W2, h } = net, n = trainIdx.length;
    const [gW1, gb1, gW2, gb2] = net.grads;
    net.grads.forEach((g) => g.fill(0));
    prepareBatch();
    let loss = 0, correct = 0;
    for (let q = 0; q < n; q++) {
      const off = q * N, y = trainY[q];
      const o = forward(XB, off), P = sigmoid(o);
      loss += Math.max(o, 0) + Math.log1p(Math.exp(-Math.abs(o))) - y * o; // stable cross-entropy
      if ((P > 0.5) === (y === 1)) correct++;
      const d = (P - y) / n;
      gb2[0] += d;
      for (let k = 0; k < H; k++) {
        gW2[k] += d * h[k];
        const dz = d * W2[k] * h[k] * (1 - h[k]);
        gb1[k] += dz;
        const wo = k * N;
        for (let i = 0; i < N; i++) gW1[wo + i] += dz * XB[off + i];
      }
    }
    let reg = 0;
    for (let j = 0; j < W1.length; j++) { reg += W1[j] * W1[j]; gW1[j] += L2 * W1[j]; }
    let reg2 = 0;
    for (let k = 0; k < H; k++) { reg2 += W2[k] * W2[k]; gW2[k] += L2OUT * W2[k]; }
    // Adam
    net.t++;
    const c1 = 1 - Math.pow(0.9, net.t), c2 = 1 - Math.pow(0.999, net.t);
    net.params.forEach((p, j) => {
      const g = net.grads[j], m = net.m1[j], v = net.m2[j];
      for (let i = 0; i < p.length; i++) {
        m[i] = 0.9 * m[i] + 0.1 * g[i];
        v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
        p[i] -= (LR * m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    });
    net.epoch++;
    net.losses.push(loss / n + 0.5 * (L2 * reg + L2OUT * reg2));
    net.acc = correct / n;
  }

  function evaluate() {
    const mean = [], sdv = [];
    for (let ti = 0; ti < NT; ti++) {
      const ps = [];
      for (let k = 0; k < PER_T; k++) ps.push(sigmoid(forward(X, (ti * PER_T + k) * N)));
      mean.push(avg(ps)); sdv.push(sd(ps));
    }
    let cross = null;
    for (let ti = 0; ti < NT - 1; ti++) {
      if (mean[ti] >= 0.5 && mean[ti + 1] < 0.5) { cross = TEMPS[ti] + 0.1 * (mean[ti] - 0.5) / (mean[ti] - mean[ti + 1]); break; }
    }
    return { mean, sd: sdv, cross };
  }

  // ---------- Weights ----------

  let weightCanvases = [];
  function buildWeightCanvases() {
    const box = $("weights");
    box.innerHTML = "";
    weightCanvases = [];
    for (let k = 0; k < net.H; k++) {
      const fig = document.createElement("figure");
      const c = document.createElement("canvas");
      c.width = L; c.height = L;
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", `Input weights of hidden unit ${k + 1}`);
      const cap = document.createElement("figcaption");
      fig.append(c, cap);
      box.append(fig);
      weightCanvases.push({ ctx: c.getContext("2d"), cap });
    }
  }

  function drawWeights() {
    if (!net.W1) return;
    const { H, W1, W2 } = net, col = divColors();
    // Shared color scale for all units, saturating at the 95th percentile of |w| so single outliers don't wash it out
    const sorted = Array.from(W1, Math.abs).sort((a, b) => a - b);
    const maxAbs = Math.max(1e-12, sorted[Math.floor(0.95 * (sorted.length - 1))]);
    for (let k = 0; k < H; k++) {
      const { ctx, cap } = weightCanvases[k], img = ctx.createImageData(L, L);
      for (let i = 0; i < N; i++) {
        const c = divergingColor(W1[k * N + i] / maxAbs, col);
        img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const w2 = W2[k];
      cap.innerHTML = `unit ${k + 1}<br>output weight <b>${w2 >= 0 ? "+" : "−"}${Math.abs(w2).toFixed(2)}</b>`;
    }
    $("w-scale").textContent = `(full color at ±${maxAbs.toFixed(3)})`;
  }

  // ---------- Training control ----------

  const btnTrain = $("btn-train"), btnReset = $("btn-reset");
  let lastStats = null, frame = 0;

  function refreshTrainingViews() {
    lastStats = net.epoch ? evaluate() : null;
    plotOutput(lastStats);
    plotLoss();
    drawWeights();
    $("r-epoch").textContent = net.epoch;
    $("r-acc").textContent = net.epoch ? (100 * net.acc).toFixed(1) + "%" : "–";
    $("r-cross").textContent = lastStats && lastStats.cross ? "T = " + lastStats.cross.toFixed(2) : "–";
    updateMeter();
  }

  const trainLoop = Tools.loop(() => {
    const perFrame = Math.max(1, Math.round(12 / net.H)); // keep each frame's work roughly constant
    for (let e = 0; e < perFrame && net.epoch < MAX_EPOCHS; e++) trainEpoch();
    const done = net.epoch >= MAX_EPOCHS;
    if (++frame % 4 === 0 || done) refreshTrainingViews();
    if (done) { trainLoop.stop(); setTrainButton(); return false; }
  });

  function setTrainButton() {
    btnTrain.textContent = trainLoop.running ? "Pause" : net.epoch >= MAX_EPOCHS ? "Train again" : net.epoch ? "Resume" : "Train";
  }

  function startTraining() {
    if (!generated) return;
    if (net.epoch >= MAX_EPOCHS) { initNet(); }
    buildTrainSet();
    if (INSTANT) { while (net.epoch < MAX_EPOCHS) trainEpoch(); refreshTrainingViews(); setTrainButton(); return; }
    trainLoop.start();
    setTrainButton();
  }

  function restartTraining() {
    if (!generated) return;
    const wasRunning = trainLoop.running || net.epoch > 0;
    trainLoop.stop();
    initNet();
    buildTrainSet();
    refreshTrainingViews();
    if (wasRunning) startTraining(); else setTrainButton();
  }

  btnTrain.addEventListener("click", () => {
    if (trainLoop.running) { trainLoop.stop(); setTrainButton(); refreshTrainingViews(); } else startTraining();
  });
  btnReset.addEventListener("click", () => { trainLoop.stop(); initNet(); buildTrainSet(); refreshTrainingViews(); setTrainButton(); });

  // ---------- Generation control ----------

  const btnGen = $("btn-gen");
  function setGenStatus() {
    const done = Math.floor(nGen / PER_T);
    $("gen-status").textContent = generated
      ? `${NS} configurations: ${PER_T} at each of ${NT} temperatures.`
      : `Generating… T = ${TEMPS[Math.min(done, NT - 1)].toFixed(1)} (${done}/${NT})`;
  }

  function onGenerated() {
    generated = true;
    setGenStatus();
    plotOrder();
    const ti15 = TEMPS.indexOf(1.5);
    const m15 = avg(perT(mSigned, ti15).map(Math.abs));
    $("m-check").innerHTML = `Check: at T = 1.5 these configurations give ⟨|m|⟩ = ${m15.toFixed(3)}; the exact infinite-lattice value is ${exactAbsM(1.5).toFixed(3)}.`;
    btnGen.disabled = false; btnGen.textContent = "Regenerate (new seed)";
    btnTrain.disabled = false; btnReset.disabled = false;
    setTimeout(runPCA, 0);
    initNet();
    buildTrainSet();
    refreshTrainingViews();
    if (INSTANT || !Tools.reducedMotion) startTraining(); else setTrainButton();
  }

  const genLoop = Tools.loop(() => {
    let tempDone = false;
    for (let k = 0; k < SAMPLES_PER_FRAME && nGen < NS; k++) tempDone = genOne() || tempDone;
    if (tempDone) { plotOrder(); setGenStatus(); }
    if (nGen >= NS) { onGenerated(); return false; }
  });

  function startGeneration() {
    trainLoop.stop();
    generated = false;
    gen = { s: new Int8Array(N).fill(1), rand: Tools.rng(seed), ti: 0, k: 0 };
    nGen = 0;
    gctx.clearRect(0, 0, gallery.width, gallery.height);
    btnGen.disabled = true; btnTrain.disabled = true; btnReset.disabled = true;
    net.losses = []; net.epoch = 0; net.W1 = null;
    $("weights").innerHTML = "";
    plotOutput(null); plotLoss();
    setGenStatus();
    if (INSTANT) { while (nGen < NS) genOne(); onGenerated(); return; }
    genLoop.start();
  }

  btnGen.addEventListener("click", () => { if (generated) seed++; startGeneration(); });

  // ---------- Live simulation ----------

  const liveCanvas = $("live"), lctx = liveCanvas.getContext("2d");
  const live = { s: new Int8Array(N), rand: Tools.rng(seed + 1000), acc: 0, sweeps: 0, nc: 0 };
  const liveT = Tools.bindRange("liveT", (v) => v.toFixed(2), () => { live.nc = 0; });
  const algo = $("algo");
  const btnLive = $("btn-live");

  function randomize() { for (let i = 0; i < N; i++) live.s[i] = live.rand() < 0.5 ? 1 : -1; live.sweeps = 0; drawLive(); }
  function coldStart() { live.s.fill(1); live.sweeps = 0; drawLive(); }

  function updateMeter() {
    const fill = $("meter-fill"), text = $("meter-text"), note = $("live-note");
    if (!net.W1 || !net.epoch) {
      fill.style.width = "0"; text.textContent = "P(ordered) = –";
      note.textContent = "Train the network in step 2 to see its verdict here.";
      return;
    }
    const P = sigmoid(forward(live.s, 0));
    fill.style.width = (100 * P).toFixed(1) + "%";
    text.textContent = "P(ordered) = " + P.toFixed(2);
    $("meter").setAttribute("aria-valuenow", P.toFixed(2));
    note.textContent = "";
  }

  function drawLive() {
    paintSpins(lctx, 0, 0, live.s, 0, spinCol);
    const { m, e } = measure(live.s);
    $("r-m").textContent = (m >= 0 ? "+" : "−") + Math.abs(m).toFixed(2);
    $("r-e").textContent = (e >= 0 ? "+" : "−") + Math.abs(e).toFixed(2);
    $("r-sweeps").textContent = live.sweeps;
    updateMeter();
  }

  const SWEEPS_PER_SECOND = 20;
  const liveLoop = Tools.loop((dt) => {
    live.acc += dt * SWEEPS_PER_SECOND;
    const n = Math.min(4, Math.floor(live.acc));
    live.acc -= n;
    for (let r = 0; r < n; r++) {
      if (algo.value === "wolff") {
        if (!live.nc) live.nc = clustersPerSweep(live.s, liveT.value, live.rand);
        wolffSweep(live.s, liveT.value, live.rand, live.nc);
      } else metropolisSweep(live.s, liveT.value, live.rand);
      live.sweeps++;
    }
    if (n) drawLive();
  });
  const setLiveButton = () => { btnLive.textContent = liveLoop.running ? "Pause" : "Run"; };
  let liveWanted = !Tools.reducedMotion;
  btnLive.addEventListener("click", () => { liveWanted = !liveLoop.running; if (liveWanted) liveLoop.start(); else liveLoop.stop(); setLiveButton(); });
  $("btn-hot").addEventListener("click", randomize);
  $("btn-cold").addEventListener("click", coldStart);

  // Run the live lattice only while it is on screen
  new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting && liveWanted) liveLoop.start(); else liveLoop.stop();
      setLiveButton();
    }
  }).observe(liveCanvas);

  // Painting: drag sets spins to the opposite of the first spin touched
  let paintVal = 0;
  function cellAt(ev) {
    const r = liveCanvas.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - r.left) / r.width) * L), y = Math.floor(((ev.clientY - r.top) / r.height) * L);
    return x >= 0 && x < L && y >= 0 && y < L ? y * L + x : -1;
  }
  function paintAt(ev) {
    const i = cellAt(ev);
    if (i < 0) return;
    for (const j of [i, NB[4 * i], NB[4 * i + 2], NB[4 * NB[4 * i] + 2]]) live.s[j] = paintVal; // 2x2 brush
    drawLive();
  }
  liveCanvas.addEventListener("pointerdown", (ev) => {
    const i = cellAt(ev);
    if (i < 0) return;
    paintVal = -live.s[i];
    liveCanvas.setPointerCapture(ev.pointerId);
    paintAt(ev);
  });
  liveCanvas.addEventListener("pointermove", (ev) => { if (paintVal && liveCanvas.hasPointerCapture(ev.pointerId)) paintAt(ev); });
  liveCanvas.addEventListener("pointerup", () => { paintVal = 0; });

  // ---------- PCA (unsupervised) ----------

  let pca = null;
  function runPCA() {
    const mu = new Float64Array(N);
    for (let a = 0; a < NS; a++) for (let i = 0; i < N; i++) mu[i] += X[a * N + i];
    for (let i = 0; i < N; i++) mu[i] /= NS;
    const project = (v) => {
      const p = new Float64Array(NS);
      for (let a = 0; a < NS; a++) { let s = 0; const off = a * N; for (let i = 0; i < N; i++) s += (X[off + i] - mu[i]) * v[i]; p[a] = s; }
      return p;
    };
    const backProject = (p) => {
      const w = new Float64Array(N);
      for (let a = 0; a < NS; a++) { const off = a * N, pa = p[a]; for (let i = 0; i < N; i++) w[i] += (X[off + i] - mu[i]) * pa; }
      return w;
    };
    const normalize = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s); for (let i = 0; i < v.length; i++) v[i] /= s; return v; };
    const r = Tools.rng(seed + 5);
    const power = (orth) => {
      let v = normalize(Float64Array.from({ length: N }, () => r() - 0.5));
      for (let it = 0; it < 40; it++) {
        v = backProject(project(v));
        if (orth) { let d = 0; for (let i = 0; i < N; i++) d += v[i] * orth[i]; for (let i = 0; i < N; i++) v[i] -= d * orth[i]; }
        normalize(v);
      }
      return v;
    };
    const v1 = power(null);
    if (v1.reduce((a, b) => a + b, 0) < 0) for (let i = 0; i < N; i++) v1[i] = -v1[i];
    const v2 = power(v1);
    const p1 = project(v1), p2 = project(v2);
    let total = 0;
    for (let a = 0; a < NS; a++) for (let i = 0; i < N; i++) { const d = X[a * N + i] - mu[i]; total += d * d; }
    const lam1 = p1.reduce((s, x) => s + x * x, 0);
    const mm = avg(Array.from(mSigned)), pm = avg(Array.from(p1));
    let cov = 0, vm = 0, vp = 0;
    for (let a = 0; a < NS; a++) { const dm = mSigned[a] - mm, dp = p1[a] - pm; cov += dm * dp; vm += dm * dm; vp += dp * dp; }
    pca = { v1, p1, p2, varFrac: lam1 / total, corr: cov / Math.sqrt(vm * vp) };
    drawPCA();
  }

  function drawPCA() {
    if (!pca) return;
    const lo = Tools.css("--seq-lo"), hi = Tools.css("--seq-hi");
    const c0 = Tools.mix(lo, hi, 0.35), c1 = hi;
    const Tsample = Array.from({ length: NS }, (_, a) => TEMPS[Math.floor(a / PER_T)]);
    Plotly.react("plot-pca", [{
      x: Array.from(pca.p1), y: Array.from(pca.p2), mode: "markers", type: "scatter",
      marker: { size: 7, color: Tsample, colorscale: [[0, c0], [1, c1]], cmin: 1, cmax: 3.5, line: { color: Tools.css("--bg-elev"), width: 0.75 },
        colorbar: { title: { text: "T", font: { color: Tools.css("--text") } }, thickness: 10, len: 0.8, outlinewidth: 0, tickfont: { color: Tools.css("--text-muted") } } },
      customdata: Tsample, hovertemplate: "T = %{customdata:.1f}<br>PC1 = %{x:.1f}<br>PC2 = %{y:.1f}<extra></extra>",
    }], Tools.layout({ xaxis: { title: { text: "First principal component (∝ m)" } }, yaxis: { title: { text: "Second principal component" } }, showlegend: false, margin: { r: 10 } }), Tools.config);
    const ctx = $("pc1w").getContext("2d"), img = ctx.createImageData(L, L), col = divColors();
    let maxAbs = 0; for (const w of pca.v1) maxAbs = Math.max(maxAbs, Math.abs(w));
    for (let i = 0; i < N; i++) {
      const c = divergingColor(pca.v1[i] / maxAbs, col);
      img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    $("r-pcvar").textContent = (100 * pca.varFrac).toFixed(0) + "%";
    $("r-pccorr").textContent = pca.corr.toFixed(3);
  }

  // ---------- Theme + start ----------

  Tools.onTheme(() => {
    redrawGallery();
    if (generated) plotOrder();
    refreshTrainingViews();
    drawLive();
    drawPCA();
  });

  buildGalleryAxis();
  updateTrainStrip();
  plotOutput(null);
  plotLoss();
  Plotly.react("plot-m", [], Tools.layout({ xaxis: xAxisT, yaxis: { title: { text: "⟨|m|⟩" }, range: [-0.02, 1.05] }, shapes: [tcLine()] }), Tools.config);
  Plotly.react("plot-pca", [], Tools.layout({ xaxis: { title: { text: "First principal component (∝ m)" } }, yaxis: { title: { text: "Second principal component" } } }), Tools.config);
  randomize();
  setLiveButton();

  if (INSTANT || !Tools.reducedMotion) startGeneration();
  else { setGenStatus(); $("gen-status").textContent = "Press the button to start."; }

  // For automated checks
  window.__ml = { augment, TEMPS, PER_T, mSigned, energy, net, get stats() { return lastStats; }, get pca() { return pca; }, exactAbsM, TC };
})();
