/* Decorative background for the home-page hero: a small 2D U(1) lattice gauge field,
   updated by Metropolis a few links at a time. Each plaquette is shaded by its action
   density 1 - cos(theta_P), so the "vacuum" shimmers slowly. Pauses when off-screen,
   and draws a single still frame for prefers-reduced-motion. */
(function () {
  const hero = document.querySelector(".hero");
  const canvas = document.createElement("canvas");
  if (!hero || !canvas.getContext) return;
  canvas.className = "hero-canvas";
  canvas.setAttribute("aria-hidden", "true");
  hero.prepend(canvas);
  hero.classList.add("has-canvas");
  const ctx = canvas.getContext("2d");

  const CELL = 32, BETA = 1.1, STEP = 1.4, UPDATES_PER_FRAME = 40, EASE = 0.06;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let nx = 0, ny = 0, theta = null, shade = null, w = 0, h = 0, dpr = 1;

  const idx = (x, y, mu) => 2 * (((y + ny) % ny) * nx + ((x + nx) % nx)) + mu;
  const plaq = (x, y) => theta[idx(x, y, 0)] + theta[idx(x + 1, y, 1)] - theta[idx(x, y + 1, 0)] - theta[idx(x, y, 1)];
  // Action of the two plaquettes that contain link (x, y, mu)
  const local = (x, y, mu) => mu === 0
    ? 2 - Math.cos(plaq(x, y)) - Math.cos(plaq(x, y - 1))
    : 2 - Math.cos(plaq(x, y)) - Math.cos(plaq(x - 1, y));

  function resize() {
    const r = hero.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const nnx = Math.ceil(w / CELL) + 1, nny = Math.ceil(h / CELL) + 1;
    if (nnx !== nx || nny !== ny) {
      nx = nnx; ny = nny;
      theta = new Float64Array(2 * nx * ny).map(() => (Math.random() - 0.5) * 2 * Math.PI);
      shade = new Float64Array(nx * ny);
      update(nx * ny * 20); // thermalize
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) shade[y * nx + x] = 1 - Math.cos(plaq(x, y));
    }
    draw();
  }

  function update(n) {
    for (let k = 0; k < n; k++) {
      const x = (Math.random() * nx) | 0, y = (Math.random() * ny) | 0, mu = Math.random() < 0.5 ? 0 : 1;
      const i = idx(x, y, mu), old = theta[i];
      const s0 = local(x, y, mu);
      theta[i] = old + (Math.random() - 0.5) * STEP;
      const dS = BETA * (local(x, y, mu) - s0);
      if (dS > 0 && Math.random() > Math.exp(-dS)) theta[i] = old;
    }
  }

  function draw() {
    const cs = getComputedStyle(document.documentElement);
    const fill = cs.getPropertyValue("--accent").trim() || "#3b5bdb";
    const line = cs.getPropertyValue("--grid-line").trim() || "rgba(59,91,219,0.08)";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = fill;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x;
      shade[k] += (1 - Math.cos(plaq(x, y)) - shade[k]) * EASE;
      ctx.globalAlpha = Math.min(0.12, 0.045 * shade[k]);
      ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= nx; x++) { ctx.moveTo(x * CELL + 0.5, 0); ctx.lineTo(x * CELL + 0.5, h); }
    for (let y = 0; y <= ny; y++) { ctx.moveTo(0, y * CELL + 0.5); ctx.lineTo(w, y * CELL + 0.5); }
    ctx.stroke();
  }

  let visible = true, raf = null, last = 0;
  function frame(t) {
    raf = null;
    if (!visible || document.hidden) return;
    if (t - last > 33) { last = t; update(UPDATES_PER_FRAME); draw(); }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!still && !raf) raf = requestAnimationFrame(frame); };

  resize();
  new ResizeObserver(resize).observe(hero);
  document.addEventListener("themechange", draw);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); }).observe(hero);
  document.addEventListener("visibilitychange", start);
  start();
})();
