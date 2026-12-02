/* From correlators to energy levels: a toy Monte Carlo estimate of a correlation matrix,
   single-correlator effective masses, the GEVP and operator overlaps. Lattice units throughout. */
(function () {
  const T = 24;              // time slices t/a = 0..23
  const NMAX = 500;          // configurations in a full ensemble
  const NBINS = 20;          // jackknife bins
  const RHO_T = 0.8;         // AR(1) correlation of the noise between neighbouring time slices
  const F_SHARED = 0.5;      // fraction of the noise variance shared by all matrix elements
  const RATE = 45;           // configurations added per second while playing
  const MAX_ERR = 0.1;       // effective-mass points with larger errors are not drawn (signal lost)
  const E = [0.45, 0.52, 0.70, 0.90];
  const NS = E.length;
  const MAXOP = 4;

  // Noise channels per configuration: one shared channel + one per independent matrix element (i <= j)
  const PIDX = [];
  let nPairs = 0;
  for (let i = 0; i < MAXOP; i++) { PIDX.push([]); }
  for (let i = 0; i < MAXOP; i++) for (let j = i; j < MAXOP; j++) { PIDX[i][j] = PIDX[j][i] = nPairs++; }
  const NCH = 1 + nPairs;

  // Overlaps Z[operator][state]
  const PRESETS = {
    good: [
      [1.00, 0.45, -0.30, 0.20],
      [0.50, -0.90, 0.30, -0.25],
      [-0.20, 0.35, 0.85, 0.40],
      [0.15, -0.20, -0.35, 0.80],
    ],
    missing: [
      [1.00, 0.010, -0.30, 0.20],
      [0.45, -0.015, 0.90, -0.25],
      [-0.25, 0.020, 0.35, 0.85],
      [0.20, -0.010, -0.40, 0.70],
    ],
  };

  const EXP = E.map((e) => Array.from({ length: T }, (_, t) => Math.exp(-e * t)));
  const SUB = "₀₁₂₃₄₅₆₇₈₉";
  const sub = (n) => String(n).split("").map((d) => SUB[+d]).join("");

  const $ = (id) => document.getElementById(id);
  const st = {
    preset: "good", M: 3, eps: 0.06, delta: 0.1, t0: 2,
    seed: 1, zSeed: 1, Z: null, R: null, norm: null,
    cfgs: [], rng: null, carry: 0, lastDraw: 0,
  };

  // ---------- model ----------

  function randomZ(seed) {
    const r = Tools.rng(1000 + seed);
    return Array.from({ length: MAXOP }, (_, i) => Array.from({ length: NS }, (_, n) => {
      const sign = r() < 0.5 ? -1 : 1;
      return i === n ? sign * (0.7 + 0.5 * r()) : (r() - 0.5) * 0.9;
    }));
  }

  function setZ() {
    st.Z = st.preset === "random" ? randomZ(st.zSeed) : PRESETS[st.preset];
    // R = C(0) sets the shape of the shared noise; norm_i = sqrt(C_ii(0)) its scale
    st.R = Array.from({ length: MAXOP }, (_, i) => Array.from({ length: MAXOP }, (_, j) => {
      let c = 0; for (let n = 0; n < NS; n++) c += st.Z[i][n] * st.Z[j][n]; return c;
    }));
    st.norm = st.R.map((row, i) => Math.sqrt(row[i]));
  }

  function newEnsemble() {
    st.rng = Tools.rng(st.seed);
    st.cfgs = [];
  }

  // Unit-variance Gaussian noise, AR(1)-correlated in t, for every channel
  function addConfig() {
    const r = st.rng, c = Math.sqrt(1 - RHO_T * RHO_T);
    const x = new Float64Array(NCH * T);
    for (let ch = 0; ch < NCH; ch++) {
      let v = r.gauss();
      x[ch * T] = v;
      for (let t = 1; t < T; t++) { v = RHO_T * v + c * r.gauss(); x[ch * T + t] = v; }
    }
    st.cfgs.push(x);
  }

  // Correlation matrix (one M*M array per t) for a given average of the unit noise
  function buildC(nz) {
    const M = st.M, Z = st.Z, R = st.R, nm = st.norm;
    const eNoise = E[0] - st.delta, a = Math.sqrt(F_SHARED), b = Math.sqrt(1 - F_SHARED);
    const out = [];
    for (let t = 0; t < T; t++) {
      const C = new Float64Array(M * M);
      const amp = st.eps * Math.exp(-eNoise * t);
      for (let i = 0; i < M; i++) for (let j = i; j < M; j++) {
        let c = 0;
        for (let n = 0; n < NS; n++) c += Z[i][n] * Z[j][n] * EXP[n][t];
        c += amp * (a * nz[t] * R[i][j] + b * nm[i] * nm[j] * nz[(1 + PIDX[i][j]) * T + t]);
        C[i * M + j] = C[j * M + i] = c;
      }
      out.push(C);
    }
    return out;
  }

  // ---------- linear algebra (small symmetric matrices, row-major Float64Array) ----------

  function cholesky(A, m) {
    const L = new Float64Array(m * m);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i * m + j];
        for (let k = 0; k < j; k++) s -= L[i * m + k] * L[j * m + k];
        if (i === j) {
          if (!(s > 1e-14 * Math.abs(A[i * m + i]))) return null;
          L[i * m + i] = Math.sqrt(s);
        } else L[i * m + j] = s / L[j * m + j];
      }
    }
    return L;
  }

  // Solve L X = B for X (B is m x m), forward substitution column by column
  function lsolve(L, B, m) {
    const X = new Float64Array(m * m);
    for (let c = 0; c < m; c++) for (let i = 0; i < m; i++) {
      let s = B[i * m + c];
      for (let k = 0; k < i; k++) s -= L[i * m + k] * X[k * m + c];
      X[i * m + c] = s / L[i * m + i];
    }
    return X;
  }

  // A = L^-1 C L^-T for symmetric C
  function congruence(L, C, m) {
    const Y = lsolve(L, C, m);            // L^-1 C
    const Yt = new Float64Array(m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) Yt[i * m + j] = Y[j * m + i];
    const A = lsolve(L, Yt, m);           // L^-1 (L^-1 C)^T = L^-1 C L^-T
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) A[i * m + j] = A[j * m + i] = 0.5 * (A[i * m + j] + A[j * m + i]);
    return A;
  }

  // Cyclic Jacobi eigen-decomposition; returns eigenvalues and eigenvectors (columns of V)
  function jacobi(A0, m) {
    const a = Float64Array.from(A0), V = new Float64Array(m * m);
    for (let i = 0; i < m; i++) V[i * m + i] = 1;
    for (let sweep = 0; sweep < 100; sweep++) {
      let rotated = false;
      for (let p = 0; p < m - 1; p++) for (let q = p + 1; q < m; q++) {
        const apq = a[p * m + q];
        if (Math.abs(apq) <= 1e-17 * Math.sqrt(Math.abs(a[p * m + p] * a[q * m + q])) || apq === 0) continue;
        rotated = true;
        const theta = (a[q * m + q] - a[p * m + p]) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < m; k++) {
          const akp = a[k * m + p], akq = a[k * m + q];
          a[k * m + p] = c * akp - s * akq; a[k * m + q] = s * akp + c * akq;
        }
        for (let k = 0; k < m; k++) {
          const apk = a[p * m + k], aqk = a[q * m + k];
          a[p * m + k] = c * apk - s * aqk; a[q * m + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < m; k++) {
          const vkp = V[k * m + p], vkq = V[k * m + q];
          V[k * m + p] = c * vkp - s * vkq; V[k * m + q] = s * vkp + c * vkq;
        }
      }
      if (!rotated) break;
    }
    return { vals: Array.from({ length: m }, (_, i) => a[i * m + i]), V };
  }

  // Solve L^T v = w
  function ltsolve(L, w, m) {
    const v = new Float64Array(m);
    for (let i = m - 1; i >= 0; i--) {
      let s = w[i];
      for (let k = i + 1; k < m; k++) s -= L[k * m + i] * v[k];
      v[i] = s / L[i * m + i];
    }
    return v;
  }

  // ---------- analysis of one sample (full mean or a jackknife sample) ----------

  function analyzeSample(C) {
    const M = st.M, t0 = st.t0, tZ = Math.min(t0 + 3, T - 1);
    const meff = new Float64Array(T - 1);
    for (let t = 0; t < T - 1; t++) {
      const r = C[t][0] / C[t + 1][0];
      meff[t] = r > 0 ? Math.log(r) : NaN;
    }
    const L = cholesky(C[t0], M);
    if (!L) return { meff, gevp: null };
    const lam = Array.from({ length: T }, () => null);
    lam[t0] = new Array(M).fill(1);
    let ov = null;
    for (let t = t0 + 1; t < T; t++) {
      const { vals, V } = jacobi(congruence(L, C[t], M), M);
      const order = vals.map((_, k) => k).sort((x, y) => vals[y] - vals[x]);
      lam[t] = order.map((k) => vals[k]);
      if (t === tZ) {
        ov = order.map((k) => {
          const w = new Float64Array(M);
          for (let i = 0; i < M; i++) w[i] = V[i * M + k];
          const v = ltsolve(L, w, M);
          const u = new Float64Array(M);
          for (let i = 0; i < M; i++) { let s = 0; for (let j = 0; j < M; j++) s += C[t][i * M + j] * v[j]; u[i] = Math.abs(s); }
          const mx = Math.max(...u);
          return Array.from(u, (x) => x / mx);
        });
      }
    }
    const gm = Array.from({ length: M }, () => new Float64Array(T - 1).fill(NaN));
    for (let t = t0; t < T - 1; t++) for (let n = 0; n < M; n++) {
      const r = lam[t][n] / lam[t + 1][n];
      gm[n][t] = r > 0 ? Math.log(r) : NaN;
    }
    return { meff, gevp: gm, ov };
  }

  // Jackknife error: central value from the full sample, spread from the leave-one-bin-out samples
  function jkErr(vals) {
    const fin = vals.filter(Number.isFinite);
    if (fin.length < Math.max(2, 0.9 * vals.length)) return NaN;
    const B = fin.length, m = fin.reduce((s, x) => s + x, 0) / B;
    let v = 0; for (const x of fin) v += (x - m) * (x - m);
    return Math.sqrt(((B - 1) / B) * v);
  }

  function analyze() {
    const N = st.cfgs.length;
    if (N < 2) return null;
    const B = Math.min(NBINS, N), len = NCH * T;
    const total = new Float64Array(len), bins = [], counts = [];
    for (let b = 0; b < B; b++) {
      const lo = Math.floor((b * N) / B), hi = Math.floor(((b + 1) * N) / B);
      const s = new Float64Array(len);
      for (let k = lo; k < hi; k++) { const x = st.cfgs[k]; for (let q = 0; q < len; q++) s[q] += x[q]; }
      for (let q = 0; q < len; q++) total[q] += s[q];
      bins.push(s); counts.push(hi - lo);
    }
    const full = analyzeSample(buildC(total.map((x) => x / N)));
    const jk = bins.map((s, b) => {
      const nz = new Float64Array(len), n = N - counts[b];
      for (let q = 0; q < len; q++) nz[q] = (total[q] - s[q]) / n;
      return analyzeSample(buildC(nz));
    });

    const M = st.M, res = { N, B, meff: [], meffErr: [], gevp: null };
    for (let t = 0; t < T - 1; t++) {
      res.meff.push(full.meff[t]);
      res.meffErr.push(jkErr(jk.map((s) => s.meff[t])));
    }
    if (full.gevp) {
      const okJk = jk.filter((s) => s.gevp);
      res.gevp = full.gevp.map((row, n) => Array.from(row));
      res.gevpErr = full.gevp.map((row, n) => Array.from(row, (_, t) => jkErr(okJk.map((s) => s.gevp[n][t]))));
      res.ov = full.ov;
      res.ovErr = full.ov.map((row, n) => row.map((_, i) => jkErr(okJk.filter((s) => s.ov).map((s) => s.ov[n][i]))));
      res.jkFailed = jk.length - okJk.length;
      // Plateau: plain average over t = t0+3 .. t0+8 (error weights would favour the more contaminated early slices)
      const lo = st.t0 + 3, hi = Math.min(st.t0 + 8, T - 2);
      res.window = [lo, hi];
      const plat = (gm, n) => {
        let s = 0, k = 0;
        for (let t = lo; t <= hi; t++) { if (!Number.isFinite(gm[n][t])) return NaN; s += gm[n][t]; k++; }
        return k ? s / k : NaN;
      };
      res.plateau = []; res.plateauErr = [];
      for (let n = 0; n < M; n++) {
        res.plateau.push(plat(full.gevp, n));
        res.plateauErr.push(jkErr(okJk.map((s) => plat(s.gevp, n))));
      }
    }
    return res;
  }

  // ---------- drawing ----------

  const fmtErr = (v, e) => {
    if (!Number.isFinite(v)) return "–";
    if (!Number.isFinite(e) || e < 1e-9) return v.toFixed(5);
    const d = Math.max(0, Math.min(6, 1 - Math.floor(Math.log10(e))));
    return `${v.toFixed(d)}(${Math.round(e * 10 ** d)})`;
  };

  function levelLines(yr) {
    const muted = Tools.css("--text-muted");
    const shown = E.map((e, n) => ({ e, n })).filter(({ e }) => e > yr[0] && e < yr[1]);
    return {
      shapes: shown.map(({ e }) => ({ type: "line", xref: "paper", x0: 0, x1: 1, y0: e, y1: e, layer: "below", line: { color: muted, width: 1, dash: "dash" } })),
      annotations: shown.map(({ e, n }) => ({ xref: "paper", x: 1, xanchor: "right", y: e, yanchor: "bottom", yshift: 1, showarrow: false, text: `E${sub(n)}`, font: { color: muted, size: 11 } })),
    };
  }

  function baseLayout(yr = [0.35, 1.05], dtick = 0.1) {
    const lines = levelLines(yr);
    return Tools.layout({
      margin: { l: 56, r: 12, t: 10, b: 46 },
      xaxis: { title: { text: "t / a" }, range: [-0.5, T - 1.5], dtick: 2, zeroline: false },
      yaxis: { title: { text: "aE<sub>eff</sub>(t)" }, range: yr, dtick, zeroline: false },
      shapes: lines.shapes,
      annotations: lines.annotations,
      showlegend: false,
      hovermode: "closest",
    });
  }

  function errBar(arr, color) {
    return { type: "data", array: arr.map((e) => (Number.isFinite(e) ? e : 0)), visible: true, thickness: 1.5, width: 0, color };
  }

  function drawMeff(res) {
    const ink = Tools.css("--text");
    const ts = [], ys = [], es = [];
    if (res) for (let t = 0; t < T - 1; t++) if (Number.isFinite(res.meff[t]) && res.meffErr[t] <= MAX_ERR) { ts.push(t); ys.push(res.meff[t]); es.push(res.meffErr[t]); }
    const trace = {
      x: ts, y: ys, mode: "markers", type: "scatter", name: "C₁₁",
      marker: { size: 7, color: ink }, error_y: errBar(es, ink), customdata: es,
      hovertemplate: "t/a = %{x}<br>aE<sub>eff</sub> = %{y:.4f} ± %{customdata:.4f}<extra></extra>",
    };
    Plotly.react("meff", [trace], baseLayout([0.4, 0.6], 0.05), Tools.config);
  }

  function drawGevp(res) {
    const M = st.M, layout = baseLayout(), traces = [];
    const muted = Tools.css("--text-muted");
    layout.shapes.push({ type: "line", xref: "x", yref: "paper", x0: st.t0, x1: st.t0, y0: 0, y1: 1, line: { color: muted, width: 1 } });
    layout.annotations.push({ xref: "x", yref: "paper", x: st.t0, y: 1, xanchor: "left", yanchor: "top", xshift: 3, showarrow: false, text: `t${sub(0)}`, font: { color: muted, size: 11 } });
    layout.showlegend = true;
    layout.margin.b = 70;
    layout.legend = { ...layout.legend, y: -0.24 };
    if (res && res.gevp) {
      for (let n = 0; n < M; n++) {
        const col = Tools.series(n), xs = [], ys = [], es = [], cd = [];
        const dx = (n - (M - 1) / 2) * 0.14;
        for (let t = st.t0; t < T - 1; t++) {
          const y = res.gevp[n][t], e = res.gevpErr[n][t];
          if (Number.isFinite(y) && (e <= MAX_ERR || st.eps === 0)) { xs.push(t + dx); ys.push(y); es.push(Number.isFinite(e) ? e : 0); cd.push([t, Number.isFinite(e) ? e : 0]); }
        }
        traces.push({
          x: xs, y: ys, mode: "markers", type: "scatter", name: `Level ${n}`,
          marker: { size: 7, color: col }, error_y: errBar(es, col), customdata: cd,
          hovertemplate: `t/a = %{customdata[0]}<br>aE<sub>eff</sub> = %{y:.4f} ± %{customdata[1]:.4f}<extra>Level ${n}</extra>`,
        });
      }
    } else if (res) {
      layout.annotations.push({ xref: "paper", yref: "paper", x: 0.5, y: 0.5, showarrow: false, text: "GEVP not solvable: C(t₀) is not positive definite", font: { color: Tools.css("--text"), size: 13 } });
    }
    Plotly.react("gevp", traces, layout, Tools.config);
  }

  function nearestState(e) {
    if (!Number.isFinite(e)) return -1;
    let k = 0; for (let n = 1; n < NS; n++) if (Math.abs(E[n] - e) < Math.abs(E[k] - e)) k = n;
    return k;
  }

  function trueOverlap(k) {
    const M = st.M, col = [];
    for (let i = 0; i < M; i++) col.push(Math.abs(st.Z[i][k]));
    const mx = Math.max(...col);
    return col.map((x) => x / mx);
  }

  function drawOverlaps(res) {
    const M = st.M, el = $("overlaps");
    const narrow = el.clientWidth < 560;
    const cols = narrow ? Math.min(2, M) : M, rows = Math.ceil(M / cols);
    el.style.height = (rows === 1 ? 240 : 400) + "px";
    const base = Tools.layout();
    const ink = Tools.css("--text"), muted = Tools.css("--text-muted");
    const layout = Tools.layout({
      grid: { rows, columns: cols, pattern: "independent", xgap: 0.14, ygap: rows > 1 ? 0.32 : 0.2 },
      margin: { l: 40, r: 8, t: 34, b: 30 },
      showlegend: false, bargap: 0.35, barcornerradius: 3, hovermode: "closest", annotations: [],
    });
    const ops = Array.from({ length: M }, (_, i) => `O${sub(i + 1)}`);
    const traces = [];
    for (let n = 0; n < M; n++) {
      const ax = n === 0 ? "" : String(n + 1);
      layout["xaxis" + ax] = { ...base.xaxis, fixedrange: true, showgrid: false };
      layout["yaxis" + ax] = { ...base.yaxis, range: [0, 1.2], dtick: 0.5, fixedrange: true };
      const k = res && res.plateau ? nearestState(res.plateau[n]) : -1;
      const head = k >= 0 ? `Level ${n} · nearest state ${k}` : `Level ${n}`;
      layout.annotations.push({ xref: `x${ax} domain`, yref: `y${ax} domain`, x: 0, y: 1.04, xanchor: "left", yanchor: "bottom", showarrow: false, text: head, font: { color: ink, size: 12 } });
      if (res && res.ov) {
        const col = Tools.series(n);
        traces.push({
          type: "bar", x: ops, y: res.ov[n], xaxis: "x" + ax, yaxis: "y" + ax, name: `Level ${n}`,
          marker: { color: col }, error_y: errBar(res.ovErr[n], ink), customdata: res.ovErr[n].map((e) => (Number.isFinite(e) ? e : 0)),
          hovertemplate: `%{x}: %{y:.3f} ± %{customdata:.3f}<extra>Level ${n}</extra>`,
        });
      }
      if (k >= 0) {
        traces.push({
          type: "scatter", mode: "markers", x: ops, y: trueOverlap(k), xaxis: "x" + ax, yaxis: "y" + ax, name: "True overlap",
          marker: { symbol: "line-ew-open", size: 22, line: { width: 2.5, color: ink }, color: ink },
          hovertemplate: `%{x}: true %{y:.3f}<extra>state ${k}</extra>`,
        });
      }
    }
    if (!res || !res.ov) layout.annotations.push({ xref: "paper", yref: "paper", x: 0.5, y: 0.5, showarrow: false, text: res ? "No GEVP solution" : "Add configurations", font: { color: muted, size: 13 } });
    Plotly.react(el, traces, layout, { ...Tools.config, displayModeBar: false });
  }

  function drawTable(res) {
    const tb = $("levels").querySelector("tbody");
    if (!res || !res.plateau) { tb.innerHTML = `<tr><td colspan="4" class="muted">${res ? "GEVP not solvable for these settings." : "Add configurations to start."}</td></tr>`; $("plateau-note").textContent = ""; return; }
    tb.innerHTML = res.plateau.map((p, n) => {
      const k = nearestState(p);
      return `<tr><td><span class="swatch dot" style="color:${Tools.series(n)}"></span>${n}</td><td class="mono">${fmtErr(p, res.plateauErr[n])}</td><td>${k >= 0 ? k : "–"}</td><td class="mono">${k >= 0 ? E[k].toFixed(2) : "–"}</td></tr>`;
    }).join("");
    $("plateau-note").textContent = `Plateau = average of the GEVP effective mass over t/a = ${res.window[0]}…${res.window[1]} (not a fit). Errors: jackknife with ${res.B} bins.`;
  }

  function drawWarn(res) {
    const w = $("gevp-warn");
    if (res && !res.gevp) {
      w.hidden = false;
      w.textContent = `With ${res.N} configurations the averaged C(t₀) at t₀/a = ${st.t0} is not positive definite, so the GEVP cannot be solved. Add configurations, lower ε or choose a smaller t₀.`;
    } else if (res && res.jkFailed) {
      w.hidden = false;
      w.textContent = `${res.jkFailed} of ${res.B} jackknife samples have a C(t₀) that is not positive definite; their errors are left out. Treat these error bars with care.`;
    } else w.hidden = true;
  }

  // Illustrative "configuration": a smooth periodic random field on a 32x32 grid
  function drawField(k) {
    const cv = $("cfg-canvas"), ctx = cv.getContext("2d"), n = cv.width;
    const r = Tools.rng(7919 * (k + 1) + 104729 * st.seed);
    const waves = [];
    for (let w = 0; w < 8; w++) {
      const kx = Math.floor(r() * 5) - 2, ky = Math.floor(r() * 5) - 2;
      if (!kx && !ky) continue;
      waves.push({ kx, ky, a: r.gauss() / Math.sqrt(kx * kx + ky * ky), ph: 2 * Math.PI * r() });
    }
    const f = new Float64Array(n * n);
    let mx = 1e-9;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (const w of waves) s += w.a * Math.cos((2 * Math.PI * (w.kx * x + w.ky * y)) / n + w.ph);
      s += 0.25 * r.gauss();
      f[y * n + x] = s; mx = Math.max(mx, Math.abs(s));
    }
    const neg = Tools.hexToRgb(Tools.css("--div-neg")), mid = Tools.hexToRgb(Tools.css("--div-mid")), pos = Tools.hexToRgb(Tools.css("--div-pos"));
    const img = ctx.createImageData(n, n);
    for (let q = 0; q < n * n; q++) {
      const v = f[q] / mx, end = v < 0 ? neg : pos, t = Math.min(1, Math.abs(v));
      for (let c = 0; c < 3; c++) img.data[4 * q + c] = Math.round(mid[c] + (end[c] - mid[c]) * t);
      img.data[4 * q + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    $("cfg-label").textContent = `configuration #${k}`;
  }

  function updateCounter() {
    $("ncfg").textContent = `N = ${st.cfgs.length} / ${NMAX} configurations`;
  }

  function redraw() {
    const res = analyze();
    drawMeff(res); drawGevp(res); drawOverlaps(res); drawTable(res); drawWarn(res);
    updateCounter();
    st.lastDraw = performance.now();
  }

  let pending = false;
  function scheduleRedraw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; redraw(); });
  }

  // ---------- animation & controls ----------

  const playBtn = $("play");
  const anim = Tools.loop((dt) => {
    st.carry += dt * RATE;
    let added = false;
    while (st.carry >= 1 && st.cfgs.length < NMAX) { addConfig(); st.carry -= 1; added = true; }
    if (added) drawField(st.cfgs.length);
    if (performance.now() - st.lastDraw > 100) redraw();
    if (st.cfgs.length >= NMAX) { redraw(); setPlaying(false); return false; }
    return true;
  });

  function setPlaying(on) {
    if (on && st.cfgs.length >= NMAX) on = false;
    if (on) { st.carry = 0; anim.start(); } else anim.stop();
    playBtn.textContent = on ? "Pause" : st.cfgs.length >= NMAX ? "Ensemble complete" : "Add configurations";
    playBtn.disabled = !on && st.cfgs.length >= NMAX;
  }

  playBtn.addEventListener("click", () => setPlaying(!anim.running));
  $("reset").addEventListener("click", () => {
    st.seed += 1; newEnsemble();
    for (let k = 0; k < 4; k++) addConfig();
    drawField(st.cfgs.length); redraw();
    setPlaying(!Tools.reducedMotion);
    if (Tools.reducedMotion) { while (st.cfgs.length < NMAX) addConfig(); drawField(NMAX); redraw(); setPlaying(false); }
  });
  $("shuffle").addEventListener("click", () => {
    st.zSeed += 1; st.preset = "random"; $("preset").value = "random"; setZ(); scheduleRedraw();
  });
  $("preset").addEventListener("change", (e) => { st.preset = e.target.value; setZ(); scheduleRedraw(); });
  $("nops").addEventListener("change", (e) => { st.M = +e.target.value; scheduleRedraw(); });
  Tools.bindRange("eps", (v) => v.toFixed(3), (v) => { st.eps = v; scheduleRedraw(); });
  Tools.bindRange("delta", (v) => v.toFixed(3), (v) => { st.delta = v; scheduleRedraw(); });
  Tools.bindRange("t0", (v) => String(v), (v) => { st.t0 = v; scheduleRedraw(); });
  Tools.onTheme(() => { drawField(st.cfgs.length); redraw(); });
  let lastNarrow = null;
  window.addEventListener("resize", () => {
    const narrow = $("overlaps").clientWidth < 560;
    if (narrow !== lastNarrow) { lastNarrow = narrow; scheduleRedraw(); }
  });

  // ---------- start ----------
  st.eps = +$("eps").value; st.delta = +$("delta").value; st.t0 = +$("t0").value;
  st.M = +$("nops").value; st.preset = $("preset").value;
  setZ(); newEnsemble();
  if (Tools.reducedMotion) {
    while (st.cfgs.length < NMAX) addConfig();
    drawField(NMAX); redraw(); setPlaying(false);
  } else {
    for (let k = 0; k < 4; k++) addConfig();
    drawField(st.cfgs.length); redraw();
    setPlaying(true);
  }
})();
