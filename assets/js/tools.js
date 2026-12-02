/* Shared helpers for the interactive tools in projects/<tool>/.
   Load after main.js (and after Plotly, if the page uses it):
     <script src="../../assets/js/tools.js"></script>
   Everything hangs off window.Tools. */

(function () {
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // Categorical series color for slot i (0-based), following the theme.
  const series = (i) => css(`--series-${(i % 8) + 1}`);

  function isObj(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function merge(base, extra) {
    const out = { ...base };
    for (const k in extra) out[k] = isObj(base[k]) && isObj(extra[k]) ? merge(base[k], extra[k]) : extra[k];
    return out;
  }

  // Plotly layout matching the site theme. Pass overrides; nested objects are merged.
  function layout(overrides = {}) {
    const text = css("--text"), muted = css("--text-muted"), grid = css("--border");
    const axis = { gridcolor: grid, zerolinecolor: grid, linecolor: grid, color: muted, tickfont: { color: muted }, title: { font: { color: text, size: 13 } } };
    return merge({
      margin: { l: 60, r: 14, t: 16, b: 50 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: css("--font-sans") || "system-ui", color: text, size: 12.5 },
      xaxis: axis,
      yaxis: axis,
      legend: { orientation: "h", x: 0, y: -0.2, yanchor: "top", font: { color: muted, size: 12 } },
      hoverlabel: { bgcolor: css("--bg-elev"), bordercolor: grid, font: { color: text, family: css("--font-sans") } },
      modebar: { bgcolor: "rgba(0,0,0,0)", color: muted, activecolor: css("--accent") },
    }, overrides);
  }

  const config = {
    responsive: true,
    displaylogo: false,
    modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d", "toggleSpikelines"],
  };

  // Re-run cb whenever the light/dark theme changes (main.js fires "themechange").
  const onTheme = (cb) => document.addEventListener("themechange", () => cb());

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Seeded random numbers (mulberry32) with a Gaussian helper, so runs are reproducible.
  function rng(seed = 1) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    next.gauss = () => {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0, v = 0;
      while (u === 0) u = next();
      v = next();
      const r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
    return next;
  }

  // requestAnimationFrame loop that pauses while the tab is hidden.
  // step(dtSeconds) returns false to stop by itself.
  function loop(step) {
    let id = null, last = 0, running = false;
    const frame = (t) => {
      const dt = last ? Math.min((t - last) / 1000, 0.1) : 0;
      last = t;
      if (step(dt) === false) { stop(); return; }
      if (running) id = requestAnimationFrame(frame);
    };
    function start() { if (running) return; running = true; last = 0; id = requestAnimationFrame(frame); }
    function stop() { running = false; if (id) cancelAnimationFrame(id); id = null; }
    document.addEventListener("visibilitychange", () => { if (document.hidden && running) { stop(); ctl.pausedByHide = true; } else if (!document.hidden && ctl.pausedByHide) { ctl.pausedByHide = false; start(); } });
    const ctl = { start, stop, get running() { return running; }, pausedByHide: false };
    return ctl;
  }

  // Wire a range input to a value label: bindRange("beta", v => v.toFixed(2), v => {...})
  function bindRange(id, fmt, onInput) {
    const el = document.getElementById(id);
    const out = document.getElementById(id + "-val");
    const update = () => { const v = parseFloat(el.value); if (out) out.textContent = fmt(v); if (onInput) onInput(v); };
    el.addEventListener("input", update);
    if (out) out.textContent = fmt(parseFloat(el.value));
    return { el, get value() { return parseFloat(el.value); }, set(v) { el.value = v; update(); } };
  }

  // Mean and jackknife error of fn over samples (array of per-sample values or objects).
  function mean(xs) { let s = 0; for (const x of xs) s += x; return s / xs.length; }
  function jackknife(samples, fn = mean) {
    const n = samples.length;
    const full = fn(samples);
    if (n < 2) return { value: full, error: NaN };
    const vals = [];
    for (let i = 0; i < n; i++) vals.push(fn(samples.slice(0, i).concat(samples.slice(i + 1))));
    const m = mean(vals);
    let v = 0; for (const x of vals) v += (x - m) * (x - m);
    return { value: full, error: Math.sqrt(((n - 1) / n) * v) };
  }

  // Blend two hex colors (t in [0,1]) — for sequential/diverging color scales on canvas.
  function hexToRgb(h) { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map((c) => c + c).join(""); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return `rgb(${A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(",")})`; }

  window.Tools = { css, series, layout, config, onTheme, reducedMotion, rng, loop, bindRange, mean, jackknife, hexToRgb, mix };
})();
