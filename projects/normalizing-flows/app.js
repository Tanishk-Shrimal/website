(function () {
  "use strict";
  const M = LearningMath, V = LearningView, $ = (id) => document.getElementById(id);
  const random = M.rng(41), latent = Array.from({ length: 320 }, () => [random.gauss(), random.gauss()]);
  const manualPlanes = [new V.Plane($("m-base"), 4), new V.Plane($("m-mapped"), 4)];
  const targetPlane = new V.Plane($("f-target-canvas"), 3.6), modelPlane = new V.Plane($("f-model-canvas"), 3.6);
  const fields = { target: $("f-target"), layers: $("f-layers"), rate: $("f-rate"), prefix: $("f-prefix"), view: $("f-view") };
  const state = { seed: 23, weightSeed: 31, updates: 0, flow: null, train: [], validation: [], history: [], lastLoss: null, reference: 0,
    lastDraw: 0, selected: [0.7, -0.3], sampler: null, samplerUpdate: 0, lastSampleDraw: 0, manualPoint: [0.8, 0.4] };
  const MAX_UPDATES = 3000;
  const manualParams = () => ({ sx: +$("m-sx").value, sy: +$("m-sy").value, shear: +$("m-shear").value, bend: +$("m-bend").value });
  const tagged = (zs, transform) => zs.map((z) => ({ x: transform(z), color: Tools.series(z[0] > 0 ? 1 : 0) }));

  function drawManual() {
    const p = manualParams(), inverse = $("m-direction").value === "inverse";
    for (const key of ["sx", "sy", "shear", "bend"]) $("m-" + key + "-value").textContent = p[key].toFixed(2);
    const forward = (z) => M.manualForward(z, p).x, det = Math.exp(p.sx + p.sy), mapped = latent.map(forward);
    const baseDensity = (z) => Math.exp(M.normalLog(z));
    const mappedDensity = (x) => Math.exp(M.normalLog(M.manualInverse(x, p))) / det;
    const maximum = Math.max(1, 1 / det) / (2 * Math.PI), selectedX = forward(state.manualPoint);
    manualPlanes.forEach((plane, i) => {
      const isBase = inverse ? i === 1 : i === 0;
      plane.begin(); plane.field(isBase ? baseDensity : mappedDensity, { density: true, maximum });
      plane.grid(isBase ? (z) => z : forward);
      plane.points(tagged(latent, isBase ? (z) => z : forward), { size: 2 });
      plane.selected(isBase ? state.manualPoint : selectedX); plane.finish(isBase ? "z₁" : "x₁", isBase ? "z₂" : "x₂");
    });
    $("m-left-title").textContent = inverse ? "Transformed samples: inverse input" : "Base Gaussian";
    $("m-right-title").textContent = inverse ? "Recovered Gaussian coordinates" : "Transformed distribution";
    $("m-area").textContent = det.toFixed(3);
    $("m-base-density").textContent = baseDensity(state.manualPoint).toFixed(4);
    $("m-density").textContent = mappedDensity(selectedX).toFixed(4);
    let error = 0;
    for (const z of latent) { const back = M.manualInverse(forward(z), p); error = Math.max(error, Math.hypot(back[0] - z[0], back[1] - z[1])); }
    $("m-error").textContent = error.toExponential(1);
    const outside = mapped.filter((x) => Math.abs(x[0]) > 4 || Math.abs(x[1]) > 4).length;
    $("m-clipping").textContent = `${outside} of ${latent.length} mapped samples lie outside the displayed square. Background intensity shows density; point colours follow the original sign of z₁.`;
  }
  manualPlanes.forEach((plane, i) => plane.onPick((x) => {
    const isBase = $("m-direction").value === "inverse" ? i === 1 : i === 0;
    state.manualPoint = isBase ? x : M.manualInverse(x, manualParams()); drawManual();
  }));
  for (const id of ["m-sx", "m-sy", "m-shear", "m-bend"]) $(id).addEventListener("input", drawManual);
  $("m-direction").addEventListener("change", drawManual);
  document.querySelectorAll("[data-map]").forEach((button) => button.addEventListener("click", () => {
    const p = { sx: 0, sy: 0, shear: 0, bend: 0 };
    if (button.dataset.map === "compress") { p.sx = -0.6; p.sy = -0.3; }
    if (button.dataset.map === "shear") p.shear = 0.8;
    if (button.dataset.map === "bend") p.bend = 0.4;
    for (const key of Object.keys(p)) $("m-" + key).value = p[key];
    $("m-direction").value = "forward"; drawManual();
  }));

  function samplerButtons() {
    const enabled = fields.target.value === "doublewell" && !training.running;
    $("mc-run").disabled = !enabled; $("mc-step").disabled = !enabled || sampling.running;
    $("mc-run").textContent = sampling.running ? "Pause" : state.sampler?.corrected.length >= 8000 ? "Sample again" : "Run sampling";
    $("mc-run").setAttribute("aria-pressed", String(sampling.running));
  }
  function setTraining(on) {
    if (on) { sampling.stop(); clearSampler(); training.start(); } else training.stop();
    $("f-train").textContent = on ? "Pause" : state.updates >= MAX_UPDATES ? "Train again" : state.updates ? "Resume" : "Train";
    $("f-train").setAttribute("aria-pressed", String(on)); $("f-step").disabled = on;
    samplerButtons();
    if ($("sampling").open) drawSampling();
  }
  function densityMaximum(target, count) {
    let maximum = 0.15;
    for (let i = 0; i < 25; i++) for (let j = 0; j < 25; j++) {
      const x = [-target.range + i * 2 * target.range / 24, -target.range + j * 2 * target.range / 24];
      maximum = Math.max(maximum, Math.exp(target.logpdf(x)), Math.exp(state.flow.logprob(x, count)));
    }
    return maximum;
  }
  function drawLearning() {
    if (!state.flow) return;
    const target = M.targets[fields.target.value], count = +fields.prefix.value, mode = fields.view.value;
    $("f-prefix-value").textContent = `${count} / ${state.flow.layers}`;
    targetPlane.range = modelPlane.range = target.range;
    const maximum = densityMaximum(target, count);
    targetPlane.begin(); targetPlane.field((x) => Math.exp(target.logpdf(x)), { density: true, maximum });
    targetPlane.points(state.train.slice(0, 220).map((x) => ({ x, color: Tools.css("--text-muted") })), { size: 1.7 }); targetPlane.finish();
    const forward = (z) => state.flow.forward(z, count).x;
    modelPlane.begin();
    if (mode === "inverse") {
      modelPlane.field((z) => Math.exp(M.normalLog(z)), { density: true, maximum: 1 / (2 * Math.PI) });
      modelPlane.grid();
      modelPlane.points(tagged(latent, (z) => state.flow.inverse(forward(z), count).z), { size: 2 }); modelPlane.selected(state.selected);
      modelPlane.finish("z₁", "z₂");
      $("f-model-title").textContent = "Inverse reconstruction";
      $("f-model-caption").textContent = "The model’s own samples mapped back to z. Recovering a Gaussian checks the inverse, not the target fit.";
    } else {
      if (mode === "density") modelPlane.field((x) => Math.exp(state.flow.logprob(x, count)), { density: true, maximum, n: 40 });
      else modelPlane.grid(forward);
      modelPlane.points(tagged(latent, forward), { size: 2 }); modelPlane.selected(forward(state.selected)); modelPlane.finish();
      $("f-model-title").textContent = `Model after ${count} of ${state.flow.layers} layers`;
      $("f-model-caption").textContent = mode === "density" ? "Generated samples and evaluated density. Both density panels use the same colour scale." : "The same latent grid and coloured samples after the selected coupling layers.";
    }
    $("f-target-caption").textContent = `${target.label}: exact density and example samples.`;
    let error = 0;
    for (const z of latent.slice(0, 48)) { const back = state.flow.inverse(forward(z), count).z; error = Math.max(error, Math.hypot(back[0] - z[0], back[1] - z[1])); }
    const validation = state.flow.nll(state.validation);
    const point = { update: state.updates, train: state.lastLoss ?? state.flow.nll(state.train.slice(0, 128)), validation };
    if (state.history.at(-1)?.update === state.updates) state.history[state.history.length - 1] = point; else state.history.push(point);
    $("f-updates").textContent = state.updates; $("f-nll").textContent = validation.toFixed(3);
    $("f-reference").textContent = state.reference.toFixed(3); $("f-error").textContent = error.toExponential(1);
    $("f-logdet").textContent = state.flow.forward(state.selected, count).logdet.toFixed(3);
    V.lossPlot("f-loss-plot", [
      { name: "Training batch", x: state.history.map((h) => h.update), y: state.history.map((h) => h.train) },
      { name: "Validation", x: state.history.map((h) => h.update), y: state.history.map((h) => h.validation) },
    ], { x: "Training update", y: "Negative log-likelihood", reference: state.reference });
    state.lastDraw = performance.now();
  }
  modelPlane.onPick((x) => { state.selected = fields.view.value === "inverse" ? x : state.flow.inverse(x, +fields.prefix.value).z; drawLearning(); });

  function resetFlow(data = false) {
    setTraining(false);
    if (data) {
      const target = M.targets[fields.target.value], r = M.rng(state.seed), v = M.rng(911);
      state.train = Array.from({ length: 2048 }, () => target.sample(r));
      state.validation = Array.from({ length: 512 }, () => target.sample(v));
      state.reference = -state.validation.reduce((s, x) => s + target.logpdf(x), 0) / state.validation.length;
    }
    state.flow = new M.Flow(+fields.layers.value, 8, state.weightSeed);
    state.updates = 0; state.history = []; state.lastLoss = null; state.batchRng = M.rng(state.seed + 1000);
    fields.prefix.max = fields.layers.value; fields.prefix.value = fields.layers.value;
    clearSampler(); drawLearning();
    $("f-status").textContent = "Flow reset to the identity map. Press Train to fit the target density.";
  }
  function trainUpdates(n) {
    for (let i = 0; i < n; i++) {
      const batch = Array.from({ length: 64 }, () => state.train[Math.floor(state.batchRng() * state.train.length)]);
      state.lastLoss = state.flow.train(batch, +fields.rate.value); state.updates++;
    }
  }
  const training = Tools.loop(() => {
    try {
      const start = performance.now();
      for (let i = 0; i < 3 && state.updates < MAX_UPDATES; i++) { trainUpdates(1); if (performance.now() - start > 8) break; }
      if (performance.now() - state.lastDraw > 350 || state.updates >= MAX_UPDATES) drawLearning();
      if (state.updates >= MAX_UPDATES) { setTraining(false); $("f-status").textContent = "Reached 3,000 updates. Inspect the density, individual layers or sampling experiment."; return false; }
    } catch (error) { setTraining(false); $("f-status").textContent = error.message; return false; }
    return true;
  });
  $("f-train").addEventListener("click", () => {
    if (state.updates >= MAX_UPDATES) { state.weightSeed++; resetFlow(); }
    setTraining(!training.running);
    $("f-status").textContent = training.running ? "Training the complete flow. Sampling is paused while its proposal changes." : "Paused. The current flow is retained.";
    if (!training.running) drawLearning();
  });
  $("f-step").addEventListener("click", () => { clearSampler(); trainUpdates(1); drawLearning(); $("f-status").textContent = "Completed one mini-batch update."; });
  $("f-reset").addEventListener("click", () => { state.weightSeed++; resetFlow(); });
  $("f-data").addEventListener("click", () => { state.seed++; resetFlow(true); });
  fields.target.addEventListener("change", () => resetFlow(true)); fields.layers.addEventListener("change", () => resetFlow());
  fields.prefix.addEventListener("input", drawLearning); fields.view.addEventListener("change", drawLearning);
  function prepareLesson(kind) {
    fields.target.value = kind; fields.layers.value = "6"; fields.rate.value = "0.003"; state.seed = 23; state.weightSeed = 31;
    resetFlow(true);
    const prompts = {
      banana: "A curved density cannot be produced by a single global scale and shift. Train the flow, then inspect the layers that bend the coordinate grid.",
      mixture: "A useful sampler needs to cover both modes. Compare the target and generated samples during training; a low average loss alone does not prove every region is represented well.",
      doublewell: "Train on the double-well density, then run the Monte Carlo experiment below. Compare the raw proposal with its Metropolis-corrected chain.",
    };
    $("f-prompt").textContent = prompts[kind];
    if (kind === "doublewell") $("sampling").open = true;
  }
  document.querySelectorAll("[data-flow-lesson]").forEach((button) => button.addEventListener("click", () => prepareLesson(button.dataset.flowLesson)));

  function clearSampler() {
    sampling.stop(); state.sampler = null; samplerButtons(); drawSampling();
  }
  function ensureSampler() {
    if (!state.sampler) {
      state.sampler = new M.Samplers(state.flow, { missed: $("mc-proposal").value === "missed", localStep: +$("mc-width").value, seed: 53 });
      state.samplerUpdate = state.updates;
    }
  }
  function histogram(xs) {
    const n = 48, range = 3.2, w = 2 * range / n, bins = new Array(n).fill(0);
    for (const x of xs) { const b = Math.floor((x + range) / w); if (b >= 0 && b < n) bins[b]++; }
    return { x: bins.map((_, i) => -range + (i + 0.5) * w), y: bins.map((v) => xs.length ? v / (xs.length * w) : 0) };
  }
  function drawSampling() {
    const s = state.sampler, stats = s?.stats();
    for (const key of ["local", "flow"]) {
      const v = stats?.[key];
      $("mc-" + key + "-n").textContent = v?.n || 0;
      $("mc-" + key + "-accept").textContent = v?.n ? `${(100 * v.acceptance).toFixed(1)}%` : "—";
      $("mc-" + key + "-well").textContent = v?.n ? `${(100 * v.occupancy).toFixed(1)}%` : "—";
      $("mc-" + key + "-changes").textContent = v?.transitions || 0;
      $("mc-" + key + "-ess").textContent = v?.ess ? v.ess.toFixed(0) : "Unresolved";
    }
    if (fields.target.value !== "doublewell") $("mc-status").textContent = "Select the double-well target before starting this experiment.";
    else if (training.running) $("mc-status").textContent = "Pause flow training before drawing samples from a fixed proposal.";
    else if (!s) $("mc-status").textContent = "Ready. Both chains will start in the right well; the first 300 proposals are discarded.";
    else if (s.steps < s.burn) $("mc-status").textContent = `Warmup: ${s.steps} / ${s.burn} proposals.`;
    else $("mc-status").textContent = `${s.corrected.length} / ${s.max} samples retained. ${s.missed ? "Using the deliberately poor Gaussian proposal." : `Flow frozen at training update ${state.samplerUpdate}.`} Target right-well probability: 50%.`;
    if (!$("sampling").open) return;
    const xs = Array.from({ length: 241 }, (_, i) => -3.2 + i * 6.4 / 240);
    const traces = [{ x: xs, y: xs.map(M.targets.doublewell.marginal), name: "Target", mode: "lines", line: { color: Tools.css("--text"), width: 2, dash: "dot" } }];
    for (const [key, name, index] of [["local", "Local Metropolis", 0], ["corrected", "Independent MH", 1], ["raw", "Raw proposal", 2]]) {
      const h = histogram(s?.[key] || []);
      traces.push({ ...h, name, mode: "lines", line: { color: Tools.series(index), width: 1.7, shape: "hv" } });
    }
    const layout = { margin: { l: 52, r: 12, t: 14, b: 120 }, legend: { xref: "container", yref: "container", x: 0.02, y: 0.02, yanchor: "bottom", font: { size: 12 } } };
    Plotly.react("mc-density-plot", traces, Tools.layout({ ...layout, xaxis: { title: { text: "First coordinate x" }, range: [-3.2, 3.2] }, yaxis: { title: { text: "Probability density" }, rangemode: "tozero" } }), Tools.config);
    const corr = [];
    for (const [key, name, index] of [["local", "Local Metropolis", 0], ["flow", "Independent MH", 1]]) {
      const a = stats?.[key].acf || [];
      if (a.length) corr.push({ x: a.map((_, i) => i + 1), y: a, name, mode: "lines", line: { color: Tools.series(index), width: 2 } });
    }
    Plotly.react("mc-acf-plot", corr, Tools.layout({ ...layout, xaxis: { title: { text: "Lag (proposals)" }, range: [0, 100] }, yaxis: { title: { text: "Well-indicator correlation" }, range: [-0.15, 1.05] },
      annotations: corr.length ? [] : [{ x: 0.5, y: 0.5, xref: "paper", yref: "paper", text: "Well changes needed<br>to estimate autocorrelation", showarrow: false, font: { color: Tools.css("--text-muted"), size: 13 } }] }), Tools.config);
    state.lastSampleDraw = performance.now();
  }
  const sampling = Tools.loop(() => {
    state.sampler.step(60);
    if (performance.now() - state.lastSampleDraw > 300 || state.sampler.corrected.length >= 8000) drawSampling();
    if (state.sampler.corrected.length >= 8000) { sampling.stop(); samplerButtons(); drawSampling(); return false; }
    return true;
  });
  $("mc-run").addEventListener("click", () => {
    if (sampling.running) { sampling.stop(); samplerButtons(); drawSampling(); return; }
    if (state.sampler?.corrected.length >= 8000) clearSampler();
    ensureSampler(); sampling.start(); samplerButtons(); drawSampling();
  });
  $("mc-step").addEventListener("click", () => { ensureSampler(); state.sampler.step(100); drawSampling(); });
  $("mc-reset").addEventListener("click", clearSampler);
  $("mc-proposal").addEventListener("change", clearSampler);
  $("mc-width").addEventListener("input", () => { $("mc-width-value").textContent = (+$("mc-width").value).toFixed(2); clearSampler(); });
  $("mc-prepare").addEventListener("click", () => { prepareLesson("doublewell"); $("learn").scrollIntoView({ behavior: Tools.reducedMotion ? "instant" : "smooth" }); });
  $("sampling").addEventListener("toggle", () => { if (!$("sampling").open) { sampling.stop(); samplerButtons(); } else requestAnimationFrame(drawSampling); });
  $("sampling-link").addEventListener("click", () => { $("sampling").open = true; });
  Tools.onTheme(() => { drawManual(); drawLearning(); drawSampling(); });
  let width = 0, timer = null;
  new ResizeObserver(() => {
    const next = modelPlane.canvas.clientWidth;
    if (next !== width) { width = next; clearTimeout(timer); timer = setTimeout(() => { drawManual(); drawLearning(); drawSampling(); }, 100); }
  }).observe(modelPlane.canvas.parentElement);
  drawManual(); resetFlow(true);
  if (location.hash === "#sampling") $("sampling").open = true;
  globalThis.FlowLab = { get state() { return state; }, trainUpdates(n) { setTraining(false); clearSampler(); trainUpdates(n); drawLearning(); }, sampleSteps(n) { ensureSampler(); state.sampler.step(n); drawSampling(); } };
})();
