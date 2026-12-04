(function () {
  "use strict";
  const M = LearningMath, V = LearningView, $ = (id) => document.getElementById(id);
  const fields = { kind: $("nn-dataset"), hidden: $("nn-model"), count: $("nn-count"), rate: $("nn-rate"), noise: $("nn-noise"), decay: $("nn-decay") };
  const plane = new V.Plane($("nn-boundary"), 2.2), MAX_EPOCH = 8000;
  const state = { seed: 17, weightSeed: 11, epoch: 0, net: null, train: [], test: [], history: [], lastDraw: 0, metrics: null };
  const presets = {
    free: { kind: "moons", hidden: "8", count: "128", rate: "-0.5", noise: "0", decay: "0.001", prompt: "Start training and watch the boundary move. Which regions are supported by examples, and where is the network extrapolating?" },
    nonlinear: { kind: "xor", hidden: "0", count: "128", rate: "-0.5", noise: "0", decay: "0.001", prompt: "Can a straight boundary separate opposite quadrants? Train this linear model, then choose 8 hidden units and train on the same examples." },
    rate: { kind: "xor", hidden: "8", count: "128", rate: "1", noise: "0", decay: "0", prompt: "Train with η = 10 and look for early spikes in the loss. Re-select this experiment to restore the same initial weights, lower η to about 0.1, and compare. Large steps can overshoot even if the model eventually recovers." },
    generalization: { kind: "moons", hidden: "32", count: "16", rate: "-0.5", noise: "0.3", decay: "0", prompt: "Some training labels are deliberately wrong. Does fitting them improve predictions on clean held-out data? Train longer, then try more examples or an L2 penalty." },
  };
  function labels() {
    $("nn-rate-value").textContent = (10 ** +fields.rate.value).toPrecision(2);
    $("nn-noise-value").textContent = `${Math.round(100 * +fields.noise.value)}%`;
  }
  function setPlaying(on) {
    if (on) animation.start(); else animation.stop();
    $("nn-train").textContent = on ? "Pause" : state.epoch >= MAX_EPOCH ? "Train again" : state.epoch ? "Resume" : "Train";
    $("nn-train").setAttribute("aria-pressed", String(on)); $("nn-step").disabled = on;
  }
  function record() {
    const train = M.classifierLoss(state.net, state.train), test = M.classifierLoss(state.net, state.test);
    state.metrics = { train, test };
    const point = { epoch: state.epoch, train: train.loss, test: test.loss };
    if (state.history.at(-1)?.epoch === state.epoch) state.history[state.history.length - 1] = point;
    else state.history.push(point);
    $("nn-epoch").textContent = state.epoch;
    $("nn-train-accuracy").textContent = `${(100 * train.accuracy).toFixed(1)}%`;
    $("nn-test-accuracy").textContent = `${(100 * test.accuracy).toFixed(1)}%`;
    $("nn-loss").textContent = `${train.loss.toFixed(3)} / ${test.loss.toFixed(3)}`;
  }
  function drawNeurons() {
    const host = $("nn-neurons"), count = Math.min(8, state.net.hidden);
    if (host.children.length !== count) {
      host.replaceChildren();
      for (let j = 0; j < count; j++) {
        const tile = document.createElement("figure"); tile.className = "neuron-tile";
        tile.innerHTML = `<canvas width="64" height="64" role="img" aria-label="Activation of hidden unit ${j + 1}"></canvas><figcaption>Unit ${j + 1}</figcaption>`; host.append(tile);
      }
    }
    const neg = Tools.hexToRgb(Tools.css("--series-1")), mid = Tools.hexToRgb(Tools.css("--bg-elev")), pos = Tools.hexToRgb(Tools.css("--series-2"));
    for (let j = 0; j < count; j++) {
      const canvas = host.children[j].querySelector("canvas"), ctx = canvas.getContext("2d"), image = ctx.createImageData(64, 64);
      for (let iy = 0; iy < 64; iy++) for (let ix = 0; ix < 64; ix++) {
        const h = state.net.forward([-2.2 + (ix + 0.5) * 4.4 / 64, 2.2 - (iy + 0.5) * 4.4 / 64]).h[j];
        const c = V.blend(mid, h < 0 ? neg : pos, Math.abs(h)), k = 4 * (iy * 64 + ix);
        for (let d = 0; d < 3; d++) image.data[k + d] = c[d]; image.data[k + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    }
    $("nn-feature-note").textContent = !count ? "The linear model has no hidden units: its score is a weighted sum of the two input coordinates."
      : state.net.hidden > count ? `Showing the first ${count} of ${state.net.hidden} hidden units.` : `All ${count} hidden units are shown. The network uses tanh activations.`;
  }
  function draw() {
    record(); plane.begin(); plane.field((x) => M.sigmoid(state.net.forward(x).output[0]));
    if ($("nn-show-test").checked) plane.points(state.test.map((d) => ({ ...d, test: true })), { classified: true, size: 2.3 });
    plane.points(state.train, { classified: true, size: 3.5 }); plane.finish();
    V.lossPlot("nn-loss-plot", [
      { name: "Training", x: state.history.map((p) => p.epoch), y: state.history.map((p) => p.train) },
      { name: "Held out", x: state.history.map((p) => p.epoch), y: state.history.map((p) => p.test) },
    ]);
    drawNeurons(); state.lastDraw = performance.now();
  }
  function reset(data = false) {
    setPlaying(false); labels();
    if (data) {
      state.train = M.classificationData(fields.kind.value, +fields.count.value, +fields.noise.value, state.seed);
      state.test = M.classificationData(fields.kind.value, 512, 0, 9137);
    }
    state.net = new M.DenseNet(2, +fields.hidden.value, 1, M.rng(state.weightSeed));
    state.epoch = 0; state.history = []; draw();
    $("nn-status").textContent = "Model reset. Press Train or take one epoch at a time.";
  }
  function trainEpochs(n) {
    for (let i = 0; i < n; i++) {
      M.classifierLoss(state.net, state.train, true);
      state.net.step(10 ** +fields.rate.value, state.train.length, +fields.decay.value);
      state.epoch++;
      if (state.epoch <= 40 || state.epoch % 10 === 0) record();
    }
  }
  const animation = Tools.loop(() => {
    try {
      const start = performance.now();
      for (let j = 0; j < 12 && state.epoch < MAX_EPOCH; j++) {
        trainEpochs(1); if (performance.now() - start > 7) break;
      }
      if (performance.now() - state.lastDraw > 160 || state.epoch >= MAX_EPOCH) draw();
      if (state.epoch >= MAX_EPOCH) { setPlaying(false); $("nn-status").textContent = "Reached 8,000 epochs. Inspect the fit or start again with new weights."; return false; }
    } catch (error) { setPlaying(false); $("nn-status").textContent = error.message; return false; }
    return true;
  });
  $("nn-train").addEventListener("click", () => {
    if (state.epoch >= MAX_EPOCH) { state.weightSeed++; reset(); }
    setPlaying(!animation.running);
    $("nn-status").textContent = animation.running ? "Training. Pause at any point to inspect the predictions and hidden units." : "Paused. The current weights and examples are retained.";
    if (!animation.running) draw();
  });
  $("nn-step").addEventListener("click", () => { trainEpochs(1); draw(); $("nn-status").textContent = "Completed one full-batch gradient-descent update."; });
  $("nn-reset").addEventListener("click", () => { state.weightSeed++; reset(); });
  $("nn-data").addEventListener("click", () => { state.seed++; reset(true); });
  for (const key of ["kind", "count", "noise"]) fields[key].addEventListener(key === "noise" ? "input" : "change", () => reset(true));
  fields.hidden.addEventListener("change", () => reset());
  fields.rate.addEventListener("input", labels);
  fields.decay.addEventListener("change", () => { $("nn-status").textContent = "Penalty changed. Displayed losses still measure prediction error alone."; });
  $("nn-show-test").addEventListener("change", draw);
  document.querySelectorAll("[data-lesson]").forEach((button) => button.addEventListener("click", () => {
    const preset = presets[button.dataset.lesson];
    for (const key of Object.keys(fields)) fields[key].value = preset[key];
    state.seed = 17; state.weightSeed = 11; reset(true); $("nn-prompt").textContent = preset.prompt;
    document.querySelectorAll("[data-lesson]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  }));
  Tools.onTheme(draw);
  let lastWidth = 0;
  new ResizeObserver(() => { const w = plane.canvas.clientWidth; if (w !== lastWidth) { lastWidth = w; if (state.net) draw(); } }).observe(plane.canvas.parentElement);
  reset(true);
  globalThis.NeuralLab = { get state() { return state; }, trainEpochs(n) { setPlaying(false); trainEpochs(n); draw(); } };
})();
