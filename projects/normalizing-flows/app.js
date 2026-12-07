(function () {
  "use strict";
  const M = LearningMath, V = LearningView, $ = (id) => document.getElementById(id);
  const random = M.rng(41), latent = Array.from({ length: 320 }, () => [random.gauss(), random.gauss()]);
  const manualPlanes = [new V.Plane($("m-base"), 4), new V.Plane($("m-mapped"), 4)];
  const targetPlane = new V.Plane($("f-target-canvas"), 3.6), modelPlane = new V.Plane($("f-model-canvas"), 3.6);
  const fields = { target: $("f-target"), layers: $("f-layers"), rate: $("f-rate"), prefix: $("f-prefix"), view: $("f-view") };
  const state = { seed: 23, weightSeed: 31, updates: 0, flow: null, train: [], validation: [], history: [], lastLoss: null, reference: 0,
    lastDraw: 0, selected: [0.7, -0.3], sampler: null, samplerUpdate: 0, lastSampleDraw: 0, manualPoint: [0.8, 0.4], validationLoss: null,
    presentation: { guided: true, manualDensity: false, manualGrid: false, inspectPoints: false, compareBase: false, trainingCurve: false, referenceLine: false, mcSeries: ["local", "corrected", "raw"] } };
  let guidedTrain = null, guidedSamples = null;
  const notify = () => document.dispatchEvent(new CustomEvent("learning:flow-update"));
  const MAX_UPDATES = 3000;
  const manualParams = () => ({ sx: +$("m-sx").value, sy: +$("m-sy").value, shear: +$("m-shear").value, bend: +$("m-bend").value });
  const tagged = (zs, transform) => zs.map((z) => ({ x: transform(z), color: Tools.series(z[0] > 0 ? 1 : 0) }));

  function drawManual() {
    if (!$("transform").offsetParent) return;
    const p = manualParams(), inverse = $("m-direction").value === "inverse";
    for (const key of ["sx", "sy", "shear", "bend"]) $("m-" + key + "-value").textContent = p[key].toFixed(2);
    const forward = (z) => M.manualForward(z, p).x, det = Math.exp(p.sx + p.sy), mapped = latent.map(forward);
    const baseDensity = (z) => Math.exp(M.normalLog(z));
    const mappedDensity = (x) => Math.exp(M.normalLog(M.manualInverse(x, p))) / det;
    const maximum = Math.max(1, 1 / det) / (2 * Math.PI), selectedX = forward(state.manualPoint);
    manualPlanes.forEach((plane, i) => {
      const isBase = inverse ? i === 1 : i === 0;
      plane.begin();
      if (state.presentation.manualDensity) plane.field(isBase ? baseDensity : mappedDensity, { density: true, maximum });
      if (state.presentation.manualGrid) plane.grid(isBase ? (z) => z : forward);
      plane.points(tagged(latent, isBase ? (z) => z : forward), { size: 2 });
      if (state.presentation.inspectPoints) plane.selected(isBase ? state.manualPoint : selectedX);
      plane.canvas.tabIndex = state.presentation.inspectPoints ? 0 : -1;
      plane.canvas.setAttribute("aria-label", `${isBase ? "Original Gaussian cloud" : "The same cloud after transformation"}${state.presentation.inspectPoints ? ". Click or use arrow keys to inspect a point." : ". Point colours follow their original positions."}`);
      plane.finish(state.presentation.guided ? "Horizontal position" : isBase ? "z₁" : "x₁", state.presentation.guided ? "Vertical position" : isBase ? "z₂" : "x₂");
    });
    $("m-left-title").textContent = inverse ? "Cloud before undoing the movement" : "Starting cloud";
    $("m-right-title").textContent = inverse ? "Recovered starting cloud" : "The same points after movement";
    $("m-area").textContent = det.toFixed(3);
    $("m-density-factor").textContent = `${(1 / det).toFixed(2)}×`;
    $("m-base-density").textContent = baseDensity(state.manualPoint).toFixed(4);
    $("m-density").textContent = mappedDensity(selectedX).toFixed(4);
    let error = 0;
    for (const z of latent) { const back = M.manualInverse(forward(z), p); error = Math.max(error, Math.hypot(back[0] - z[0], back[1] - z[1])); }
    $("m-error").textContent = error.toExponential(1);
    const outside = mapped.filter((x) => Math.abs(x[0]) > 4 || Math.abs(x[1]) > 4).length;
    $("m-clipping").textContent = `${outside} of ${latent.length} mapped samples lie outside the displayed square. Background intensity shows density; point colours follow the original sign of z₁.`;
    if (state.presentation.guided) $("m-clipping").textContent = outside ? `${outside} points have moved beyond the edge of this view. They are still part of the cloud.` : "The same points are retained throughout. Their colours are identifiers, not class labels.";
    notify();
  }
  manualPlanes.forEach((plane, i) => plane.onPick((x) => {
    if (!state.presentation.inspectPoints) return;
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
    if (!on && guidedTrain) { const run = guidedTrain; guidedTrain = null; run.resolve({ completed: state.updates >= run.end }); }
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
    if (!state.flow || !$("learn").offsetParent) return;
    const target = M.targets[fields.target.value], count = +fields.prefix.value, mode = fields.view.value;
    $("f-prefix-value").textContent = `${count} / ${state.flow.layers}`;
    targetPlane.range = modelPlane.range = target.range;
    const maximum = densityMaximum(target, count);
    targetPlane.begin();
    if (state.presentation.compareBase) {
      targetPlane.field((x) => Math.exp(M.normalLog(x)), { density: true, maximum: 1 / (2 * Math.PI) });
      targetPlane.grid(); targetPlane.points(tagged(latent, (x) => x), { size: 2 });
    } else {
      targetPlane.field((x) => Math.exp(target.logpdf(x)), { density: true, maximum });
      targetPlane.points(state.train.slice(0, 220).map((x) => ({ x, color: Tools.css("--text-muted") })), { size: 1.7 });
    }
    targetPlane.finish(state.presentation.guided ? "Horizontal position" : "x₁", state.presentation.guided ? "Vertical position" : "x₂");
    const forward = (z) => state.flow.forward(z, count).x;
    modelPlane.begin();
    if (mode === "inverse") {
      modelPlane.field((z) => Math.exp(M.normalLog(z)), { density: true, maximum: 1 / (2 * Math.PI) });
      modelPlane.grid();
      modelPlane.points(tagged(latent, (z) => state.flow.inverse(forward(z), count).z), { size: 2 });
      if (state.presentation.inspectPoints) modelPlane.selected(state.selected);
      modelPlane.finish("z₁", "z₂");
      $("f-model-title").textContent = "Inverse reconstruction";
      $("f-model-caption").textContent = "The model’s own samples mapped back to z. Recovering a Gaussian checks the inverse, not the target fit.";
    } else {
      if (mode === "density") modelPlane.field((x) => Math.exp(state.flow.logprob(x, count)), { density: true, maximum, n: 40 });
      else modelPlane.grid(forward);
      modelPlane.points(tagged(latent, forward), { size: 2 });
      if (state.presentation.inspectPoints) modelPlane.selected(forward(state.selected));
      modelPlane.finish(state.presentation.guided ? "Horizontal position" : "x₁", state.presentation.guided ? "Vertical position" : "x₂");
      $("f-model-title").textContent = state.presentation.guided ? mode === "grid" ? `After ${count} of ${state.flow.layers} transformations` : "The model’s current guess" : `Model after ${count} of ${state.flow.layers} layers`;
      $("f-model-caption").textContent = mode === "density" ? "Generated samples and evaluated density. Both density panels use the same colour scale." : "The same latent grid and coloured samples after the selected coupling layers.";
    }
    $("f-target-caption").textContent = `${target.label}: exact density and example samples.`;
    $("f-target-title").textContent = state.presentation.compareBase ? "Starting Gaussian cloud" : state.presentation.guided ? "Goal: the shape we want to learn" : "Target distribution";
    if (state.presentation.guided) $("f-target-caption").textContent = state.presentation.compareBase ? "These points have not yet passed through the learned transformations." : "Grey dots are examples of the desired distribution. Darker background means more probability in that region.";
    if (state.presentation.guided && mode === "density") $("f-model-caption").textContent = "Coloured dots are generated by the model. Their colours track their original positions, not different classes.";
    modelPlane.canvas.tabIndex = state.presentation.inspectPoints ? 0 : -1;
    modelPlane.canvas.setAttribute("aria-label", `Generated points ${mode === "inverse" ? "after undoing the model’s map" : "after the displayed transformations"}${state.presentation.inspectPoints ? ". Click or use arrow keys to inspect a point." : ". Point colours follow their original positions."}`);
    let error = 0;
    for (const z of latent.slice(0, 48)) { const back = state.flow.inverse(forward(z), count).z; error = Math.max(error, Math.hypot(back[0] - z[0], back[1] - z[1])); }
    const validation = state.flow.nll(state.validation);
    state.validationLoss = validation;
    const point = { update: state.updates, train: state.lastLoss ?? state.flow.nll(state.train.slice(0, 128)), validation };
    if (state.history.at(-1)?.update === state.updates) state.history[state.history.length - 1] = point; else state.history.push(point);
    $("f-updates").textContent = state.updates; $("f-nll").textContent = validation.toFixed(3);
    $("f-reference").textContent = state.reference.toFixed(3); $("f-error").textContent = error.toExponential(1);
    $("f-logdet").textContent = state.flow.forward(state.selected, count).logdet.toFixed(3);
    if ($("f-loss-plot").offsetParent) {
      const traces = [];
      if (state.presentation.trainingCurve) traces.push({ name: "Training batch", x: state.history.map((h) => h.update), y: state.history.map((h) => h.train) });
      traces.push({ name: state.presentation.guided ? "New examples" : "Validation", x: state.history.map((h) => h.update), y: state.history.map((h) => h.validation) });
      V.lossPlot("f-loss-plot", traces, { x: state.presentation.guided ? "Learning step" : "Training update", y: state.presentation.guided ? "Fit error" : "Negative log-likelihood", reference: state.presentation.referenceLine ? state.reference : null });
    }
    state.lastDraw = performance.now(); notify();
  }
  modelPlane.onPick((x) => { if (!state.presentation.inspectPoints) return; state.selected = fields.view.value === "inverse" ? x : state.flow.inverse(x, +fields.prefix.value).z; drawLearning(); });

  function resetFlow(data = false) {
    setTraining(false);
    if (data) {
      const target = M.targets[fields.target.value], r = M.rng(state.seed), v = M.rng(911);
      state.train = Array.from({ length: 2048 }, () => target.sample(r));
      state.validation = Array.from({ length: 512 }, () => target.sample(v));
      state.reference = -state.validation.reduce((s, x) => s + target.logpdf(x), 0) / state.validation.length;
    }
    state.flow = new M.Flow(+fields.layers.value, 8, state.weightSeed);
    state.updates = 0; state.history = []; state.lastLoss = null; state.validationLoss = null; state.batchRng = M.rng(state.seed + 1000);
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
      const start = performance.now(), limit = guidedTrain?.end ?? MAX_UPDATES;
      for (let i = 0; i < 3 && state.updates < limit; i++) { trainUpdates(1); if (performance.now() - start > 8) break; }
      if (performance.now() - state.lastDraw > 350 || state.updates >= limit) drawLearning();
      if (state.updates >= limit) { const guided = !!guidedTrain; setTraining(false); $("f-status").textContent = guided ? "Finished the requested learning steps." : "Reached 3,000 updates. Inspect the density, individual layers or sampling experiment."; return false; }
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
    stopSampling(); state.sampler = null; samplerButtons(); drawSampling();
  }
  function stopSampling() {
    sampling.stop();
    if (guidedSamples) { const run = guidedSamples; guidedSamples = null; run.resolve({ completed: (state.sampler?.corrected.length || 0) >= run.end }); }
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
    if (!$("sampling").open || !$("sampling").offsetParent) { notify(); return; }
    const xs = Array.from({ length: 241 }, (_, i) => -3.2 + i * 6.4 / 240);
    const traces = [{ x: xs, y: xs.map(M.targets.doublewell.marginal), name: "Target", mode: "lines", line: { color: Tools.css("--text"), width: 2, dash: "dot" } }];
    for (const [key, name, index] of [["local", "Local Metropolis", 0], ["corrected", "Independent MH", 1], ["raw", "Raw proposal", 2]]) {
      if (!state.presentation.mcSeries.includes(key)) continue;
      const h = histogram(s?.[key] || []);
      const friendly = { local: "Local walk", corrected: "After accept / reject", raw: "Raw suggestions" };
      traces.push({ ...h, name: state.presentation.guided ? friendly[key] : name, mode: "lines", line: { color: Tools.series(index), width: 1.7, shape: "hv" } });
    }
    if (state.presentation.guided) traces[0].name = "Desired shape";
    const layout = { margin: { l: 52, r: 12, t: 14, b: 120 }, legend: { xref: "container", yref: "container", x: 0.02, y: 0.02, yanchor: "bottom", font: { size: 12 } } };
    if ($("mc-density-plot").offsetParent) Plotly.react("mc-density-plot", traces, Tools.layout({ ...layout, xaxis: { title: { text: "Horizontal position" }, range: [-3.2, 3.2] }, yaxis: { title: { text: "Probability density" }, rangemode: "tozero" } }), Tools.config);
    const corr = [];
    for (const [key, name, index] of [["local", "Local Metropolis", 0], ["flow", "Independent MH", 1]]) {
      const a = stats?.[key].acf || [];
      if (a.length) corr.push({ x: a.map((_, i) => i + 1), y: a, name: state.presentation.guided ? key === "local" ? "Local walk" : "Corrected suggestions" : name, mode: "lines", line: { color: Tools.series(index), width: 2 } });
    }
    if ($("mc-acf-plot").offsetParent) Plotly.react("mc-acf-plot", corr, Tools.layout({ ...layout, xaxis: { title: { text: "Separation between samples" }, range: [0, 100] }, yaxis: { title: { text: state.presentation.guided ? "Memory of the same well" : "Well-indicator correlation" }, range: [-0.15, 1.05] },
      annotations: corr.length ? [] : [{ x: 0.5, y: 0.5, xref: "paper", yref: "paper", text: "Well changes needed<br>to estimate autocorrelation", showarrow: false, font: { color: Tools.css("--text-muted"), size: 13 } }] }), Tools.config);
    state.lastSampleDraw = performance.now(); notify();
  }
  const sampling = Tools.loop(() => {
    const end = guidedSamples?.end ?? 8000;
    state.sampler.step(Math.min(60, state.sampler.burn + end - state.sampler.steps));
    if (performance.now() - state.lastSampleDraw > 300 || state.sampler.corrected.length >= end) drawSampling();
    if (state.sampler.corrected.length >= end) { stopSampling(); samplerButtons(); drawSampling(); return false; }
    return true;
  });
  $("mc-run").addEventListener("click", () => {
    if (sampling.running) { stopSampling(); samplerButtons(); drawSampling(); return; }
    if (state.sampler?.corrected.length >= 8000) clearSampler();
    ensureSampler(); sampling.start(); samplerButtons(); drawSampling();
  });
  $("mc-step").addEventListener("click", () => { ensureSampler(); state.sampler.step(100); drawSampling(); });
  $("mc-reset").addEventListener("click", clearSampler);
  $("mc-proposal").addEventListener("change", clearSampler);
  $("mc-width").addEventListener("input", () => { $("mc-width-value").textContent = (+$("mc-width").value).toFixed(2); clearSampler(); });
  $("mc-prepare").addEventListener("click", () => { prepareLesson("doublewell"); $("learn").scrollIntoView({ behavior: Tools.reducedMotion ? "instant" : "smooth" }); });
  $("sampling").addEventListener("toggle", () => { if (!$("sampling").open) { stopSampling(); samplerButtons(); } else requestAnimationFrame(drawSampling); });
  $("sampling-link").addEventListener("click", () => { $("sampling").open = true; });
  Tools.onTheme(() => { drawManual(); drawLearning(); drawSampling(); });
  let width = 0, timer = null;
  new ResizeObserver(() => {
    const next = modelPlane.canvas.clientWidth;
    if (next !== width) { width = next; clearTimeout(timer); timer = setTimeout(() => { drawManual(); drawLearning(); drawSampling(); }, 100); }
  }).observe(modelPlane.canvas.parentElement);
  drawManual(); resetFlow(true);
  if (location.hash === "#sampling") $("sampling").open = true;
  const historyFields = [...Object.values(fields), ...["m-sx", "m-sy", "m-shear", "m-bend", "m-direction", "mc-proposal", "mc-width"].map($)];
  function restoreFlow(flow) {
    Object.setPrototypeOf(flow, M.Flow.prototype);
    flow.nets.forEach((net) => Object.setPrototypeOf(net, M.DenseNet.prototype));
    return flow;
  }
  globalThis.FlowLab = {
    get state() { return state; }, get running() { return training.running || sampling.running; },
    snapshot() {
      const { batchRng, sampler, lastDraw, lastSampleDraw, ...saved } = state;
      let chain = null;
      if (sampler) { const { r, ...rest } = sampler; chain = { ...rest, random: r.snapshot() }; }
      return structuredClone({ state: saved, batchRandom: batchRng.snapshot(), sampler: chain,
        fields: Object.fromEntries(historyFields.map((node) => [node.id, node.value])),
        samplingOpen: $("sampling").open, status: $("f-status").textContent });
    },
    restore(checkpoint) {
      setTraining(false); stopSampling();
      const saved = structuredClone(checkpoint);
      Object.assign(state, saved.state); restoreFlow(state.flow);
      state.batchRng = M.rng(); state.batchRng.restore(saved.batchRandom);
      state.sampler = saved.sampler;
      if (state.sampler) {
        Object.setPrototypeOf(state.sampler, M.Samplers.prototype); restoreFlow(state.sampler.flow);
        state.sampler.r = M.rng(); state.sampler.r.restore(state.sampler.random); delete state.sampler.random;
      }
      fields.prefix.max = state.flow.layers;
      for (const [id, value] of Object.entries(saved.fields)) $(id).value = value;
      $("sampling").open = saved.samplingOpen; $("f-status").textContent = saved.status;
      $("mc-width-value").textContent = (+$("mc-width").value).toFixed(2);
      setTraining(false); samplerButtons(); drawManual(); drawLearning(); drawSampling();
    },
    trainUpdates(n) { setTraining(false); clearSampler(); trainUpdates(n); drawLearning(); }, sampleSteps(n) { ensureSampler(); state.sampler.step(n); drawSampling(); },
    refresh() { drawManual(); drawLearning(); drawSampling(); },
    stop() { setTraining(false); stopSampling(); samplerButtons(); drawLearning(); drawSampling(); },
    present(options) { Object.assign(state.presentation, options); drawManual(); drawLearning(); drawSampling(); },
    configure(settings = {}, presentation = {}, resetModel = true) {
      setTraining(false); stopSampling(); Object.assign(state.presentation, presentation);
      for (const key of ["target", "layers", "rate", "view"]) if (settings[key] !== undefined) fields[key].value = String(settings[key]);
      if (resetModel) { state.seed = settings.seed ?? 23; state.weightSeed = settings.weightSeed ?? 31; resetFlow(true); }
      if (settings.prefix !== undefined) fields.prefix.value = settings.prefix;
      drawManual(); drawLearning(); drawSampling();
    },
    setManual(params = {}, inverse = false) {
      for (const key of ["sx", "sy", "shear", "bend"]) $("m-" + key).value = params[key] ?? 0;
      $("m-direction").value = inverse ? "inverse" : "forward"; drawManual();
    },
    manual() { return manualParams(); },
    proposal(missed = false) { $("mc-proposal").value = missed ? "missed" : "flow"; clearSampler(); },
    runFor(n) {
      setTraining(false); clearSampler();
      return new Promise((resolve) => { guidedTrain = { end: Math.min(MAX_UPDATES, state.updates + n), resolve }; setTraining(true); });
    },
    sampleFor(n) {
      setTraining(false); stopSampling(); ensureSampler();
      return new Promise((resolve) => { guidedSamples = { end: Math.min(8000, state.sampler.corrected.length + n), resolve }; sampling.start(); samplerButtons(); });
    },
  };
})();
