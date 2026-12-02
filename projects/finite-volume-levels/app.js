/* Free two-meson energy levels in a cubic box (rest frame). */
(function () {
  const HBARC = 197.3269804; // MeV fm

  // Physical masses in MeV (PDG). Replace with lattice values via the inputs on the page.
  const CHANNELS = [
    { id: "D0Ds", label: "D⁰ Dₛ⁺", m1: 1864.84, m2: 1968.35 },
    { id: "DpDs", label: "D⁺ Dₛ⁺", m1: 1869.66, m2: 1968.35 },
    { id: "D0Dss", label: "D⁰ Dₛ*⁺", m1: 1864.84, m2: 2112.2 },
    { id: "Ds0Ds", label: "D*⁰ Dₛ⁺", m1: 2006.85, m2: 1968.35 },
    { id: "Ds0Dss", label: "D*⁰ Dₛ*⁺", m1: 2006.85, m2: 2112.2 },
    { id: "custom", label: "Custom masses", m1: null, m2: null },
  ];

  // n² shells with their number of integer vectors (multiplicity), n² ≤ 9
  const SHELLS = (() => {
    const count = {};
    for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) for (let z = -3; z <= 3; z++) {
      const n2 = x * x + y * y + z * z;
      if (n2 <= 9) count[n2] = (count[n2] || 0) + 1;
    }
    return Object.keys(count).map(Number).sort((a, b) => a - b).map((n2) => ({ n2, mult: count[n2] }));
  })();

  const $ = (id) => document.getElementById(id);
  const sel = $("channel"), m1In = $("m1"), m2In = $("m2"), Lin = $("L"), yIn = $("yaxis");

  sel.innerHTML = CHANNELS.map((c) => `<option value="${c.id}">${c.label}</option>`).join("");
  function loadChannel() {
    const c = CHANNELS.find((x) => x.id === sel.value);
    if (c.m1) { m1In.value = c.m1; m2In.value = c.m2; }
  }
  loadChannel();

  const energy = (m1, m2, n2, L) => {
    const p = (2 * Math.PI * HBARC / L) * Math.sqrt(n2);
    return { p, E: Math.sqrt(m1 * m1 + p * p) + Math.sqrt(m2 * m2 + p * p) };
  };

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function layout(rel) {
    const text = cssVar("--text"), muted = cssVar("--text-muted"), grid = cssVar("--border");
    return {
      margin: { l: 64, r: 16, t: 30, b: 130 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: cssVar("--font-sans") || "system-ui", color: text, size: 13 },
      xaxis: { title: { text: "L (fm)" }, gridcolor: grid, zerolinecolor: grid, color: muted, range: [1.5, 6] },
      yaxis: { title: { text: rel ? "E − (m₁+m₂)  (MeV)" : "E  (MeV)" }, gridcolor: grid, zerolinecolor: grid, color: muted },
      // Reserve space below the axes for a legend that wraps on narrow screens.
      legend: { orientation: "h", xref: "container", yref: "container", x: 0.02, y: 0.02, xanchor: "left", yanchor: "bottom", font: { color: muted } },
      modebar: { bgcolor: "rgba(0,0,0,0)", color: muted, activecolor: cssVar("--accent") },
      hovermode: "x unified",
      shapes: [{
        type: "line", xref: "x", yref: "paper", x0: +Lin.value, x1: +Lin.value, y0: 0, y1: 1,
        line: { color: cssVar("--accent"), width: 1.5, dash: "dot" },
      }],
    };
  }

  const PALETTE = ["#3b5bdb", "#e8590c", "#2b8a3e", "#c2255c", "#7048e8", "#0c8599", "#a17a00", "#868e96", "#d6336c"];

  function compute() {
    const m1 = parseFloat(m1In.value), m2 = parseFloat(m2In.value);
    if (!(m1 > 0 && m2 > 0)) return null;
    const rel = yIn.value === "rel";
    const thr = m1 + m2;
    const Ls = []; for (let L = 1.5; L <= 6.0001; L += 0.02) Ls.push(+L.toFixed(2));
    const traces = SHELLS.map((s, i) => ({
      x: Ls,
      y: Ls.map((L) => energy(m1, m2, s.n2, L).E - (rel ? thr : 0)),
      name: `n² = ${s.n2}`,
      mode: "lines",
      line: { width: 2, color: PALETTE[i % PALETTE.length] },
      hovertemplate: "%{y:.1f} MeV<extra>n² = " + s.n2 + "</extra>",
    }));
    return { traces, rel, m1, m2, thr };
  }

  function renderTable(m1, m2, thr) {
    const L = +Lin.value;
    $("Lval").textContent = L.toFixed(2);
    $("levels").querySelector("tbody").innerHTML = SHELLS.map((s) => {
      const { p, E } = energy(m1, m2, s.n2, L);
      return `<tr><td>${s.n2}</td><td>${s.mult}</td><td>${p.toFixed(1)}</td><td>${E.toFixed(1)}</td><td>${(E - thr).toFixed(1)}</td></tr>`;
    }).join("");
  }

  function draw() {
    const r = compute();
    if (!r) return;
    Plotly.react("plot", r.traces, layout(r.rel), {
      responsive: true, displaylogo: false, modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d"],
    });
    renderTable(r.m1, r.m2, r.thr);
  }

  function moveMarker() {
    const r = compute();
    if (!r) return;
    Plotly.relayout("plot", { "shapes[0].x0": +Lin.value, "shapes[0].x1": +Lin.value });
    renderTable(r.m1, r.m2, r.thr);
  }

  sel.addEventListener("change", () => { loadChannel(); draw(); });
  [m1In, m2In].forEach((el) => el.addEventListener("input", () => { sel.value = "custom"; draw(); }));
  yIn.addEventListener("change", draw);
  Lin.addEventListener("input", moveMarker);
  document.addEventListener("themechange", () => { if (window.Plotly) draw(); });

  draw();
})();
