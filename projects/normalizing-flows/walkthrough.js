(function () {
  "use strict";
  const A = FlowLab, M = LearningMath, $ = (id) => document.getElementById(id);
  const manual = ["transform", "m-before-panel", "m-after-panel", "m-area-card", "m-factor-card"];
  const fit = ["learn", "f-goal-panel", "f-current-panel", "f-count-card", "f-error-card", "f-curve-panel"];
  const samples = ["sampling", "mc-hist-panel"];
  const defaults = { guided: true, manualDensity: false, manualGrid: false, inspectPoints: false,
    compareBase: false, trainingCurve: false, referenceLine: false, mcSeries: ["raw"] };
  function move(g, presentation = {}, params = {}) {
    g.context = { acted: false }; A.present({ ...defaults, ...presentation }); A.setManual(params);
  }
  function learn(g, target, { preserve = false, prefix = 6, view = "density", compareBase = false } = {}) {
    g.context = { acted: false };
    const same = $("f-target").value === target && A.state.flow.layers === 6;
    A.configure({ target, layers: 6, rate: 0.003, prefix, view }, { ...defaults, compareBase }, !(preserve && same));
    g.context.beforeLoss = A.state.flow.nll(A.state.validation);
  }
  function sampling(g, series, preserve = false) {
    learn(g, "doublewell", { preserve: true }); $("sampling").open = true;
    if (!preserve || !A.state.sampler) A.proposal(false);
    A.present({ mcSeries: series });
  }
  function fitFeedback(g) {
    if (!g.context.acted) return "The map starts as an unchanged Gaussian cloud. No learning runs until you press the button.";
    const before = g.context.beforeLoss, after = A.state.flow.nll(A.state.validation);
    return `After ${A.state.updates} learning steps, error on new examples is ${after.toFixed(3)}, compared with ${before.toFixed(3)} at the start of this step. ${after < before ? "The fit has improved; still compare both pictures for regions it misses." : "This run has not reduced that error yet. More updates do not guarantee a better fit at every instant."}`;
  }
  const steps = [
    {
      title: "Start with a cloud of random points", views: ["transform", "m-before-panel"],
      explain: "We want a way to generate random examples with a chosen shape. A normalizing flow starts with a simple cloud of random points and learns how to move them into that shape.",
      task: "Look at the cloud: points are common near the centre and rarer near the edges. Next, you will move these same points without adding or deleting any.",
      watch: "Each point has two numbers: a horizontal and a vertical position. The two colours help you follow the original points; they are not classes to predict.",
      word: ["Gaussian:", "the familiar bell-shaped distribution. This is its two-dimensional cloud of points."],
      enter(g) { move(g); },
      actions: [{ label: "Try moving the cloud", run(g) { g.enter(1, true); } }],
      feedback() { return "Unlike the neural-network classification lesson, this lesson generates positions rather than predicting a blue or orange label."; },
    },
    {
      title: "Stretch the cloud", views: manual,
      explain: "The two pictures begin with exactly the same points. A transformation is a rule that moves every point. Here it will stretch only the horizontal positions.",
      task: "Press Stretch horizontally. Compare the starting cloud on the left with the moved cloud on the right. Repeating the button shows the same transformation again.",
      watch: "The grid squares get wider. The same probability is spread over more area, so the background becomes less concentrated.",
      word: ["Probability density:", "how concentrated the probability is around a position. It is not the probability of one exact point."],
      enter(g) { move(g, { manualDensity: true, manualGrid: true }); },
      actions: [{ label: "Stretch horizontally", run() { A.setManual({ sx: 0.6 }); } }],
      feedback(g) { return g.context.acted ? `An area is now ${Math.exp(A.manual().sx).toFixed(2)} times as large. Density at its corresponding points is multiplied by ${Math.exp(-A.manual().sx).toFixed(2)}. No points were removed.` : "Before the stretch, area and density multipliers are both 1: the two pictures agree."; },
    },
    {
      title: "Compress the cloud", views: manual,
      explain: "Now start again from the original cloud and squeeze it in both directions. A smaller region must hold the same probability as before.",
      task: "Press Compress both directions. Read the area ratio and density multiplier, then compare the two pictures.",
      watch: "Points crowd together and the density becomes more concentrated. The density multiplier is the reciprocal of the area ratio.",
      word: ["Area ratio:", "the size of a small region after the move divided by its size before the move."],
      enter(g) { move(g, { manualDensity: true, manualGrid: true }); },
      actions: [{ label: "Compress both directions", run() { A.setManual({ sx: -0.6, sy: -0.3 }); } }],
      feedback(g) { return g.context.acted ? "The area shrinks to about 0.41 of its original size. Corresponding density grows by about 2.46 times. This bookkeeping keeps total probability equal to 1." : "Both pictures are reset to the original cloud. Compression will change the right-hand picture only."; },
    },
    {
      title: "Bend without losing track of probability", views: manual,
      explain: "A useful map can do more than stretch a cloud. This move pushes each point up or down by an amount that depends on its horizontal position, creating a curved shape.",
      task: "Press Bend into a curve. Follow a vertical grid line from the starting picture to the moved picture.",
      watch: "The cloud bends, but the local area ratio stays 1. A shape can change without changing density at corresponding points.",
      word: ["Transformation:", "a rule applied consistently to every point, rather than moving individual dots by hand."],
      enter(g) { move(g, { manualDensity: true, manualGrid: true }); },
      actions: [{ label: "Bend into a curve", run() { A.setManual({ bend: 0.4 }); } }],
      feedback(g) { return g.context.acted ? "The area and density multipliers remain 1. The grid is curved, yet the map still tells us exactly where each original point went." : "This starts from the original cloud again. The previous compression is not carried into this example."; },
    },
    {
      title: "Undo the transformation", views: ["transform", "m-before-panel", "m-after-panel"],
      explain: "A flow uses transformations that can be undone. For this curve, the inverse move subtracts exactly the vertical displacement that the forward move added.",
      task: "Press Undo the bend. The left picture will show the bent cloud and the right picture will show the recovered starting cloud.",
      watch: "The recovered points and straight grid match the starting cloud from the first step. You can repeat the forward and inverse moves.",
      word: ["Invertible:", "every moved point has one original position, which we can recover."],
      enter(g) { move(g, { manualDensity: true, manualGrid: true }, { bend: 0.4 }); },
      actions: [
        { label: "Undo the bend", run() { A.setManual({ bend: 0.4 }, true); } },
        { label: "Show the forward bend again", run() { A.setManual({ bend: 0.4 }); } },
      ],
      feedback(g) { return !g.context.acted ? "The pictures currently show the forward move: original cloud to bent cloud." : $("m-direction").value === "inverse" ? "The inverse recovers the original positions, up to tiny computer-rounding errors. Recovering them checks the inverse; it does not test whether a learned shape matches a goal." : "The forward move is shown again. Undo the bend to reverse the direction of the comparison."; },
    },
    {
      title: "Let the model learn the movement", views: fit,
      explain: "So far we chose the movement ourselves. Now the left picture supplies examples of a curved shape, and a model containing six invertible transformations learns how to generate similar points.",
      task: "Train for 300 steps. Each update adjusts the transformations using a small group of examples. The button stops automatically; repeat it if you want to continue.",
      watch: "The generated points on the right should approach the desired shape on the left. The error graph checks separate examples that never adjust the model; lower is better.",
      word: ["Normalizing flow:", "a sequence of invertible transformations that turns a simple distribution into a learned one while keeping its density calculable."],
      enter(g) { learn(g, "banana"); },
      actions: [{ label: "Train for 300 steps", run: () => A.runFor(300), running: "Adjusting the transformations. Watch the generated cloud and fit error below; press Pause to stop early." }],
      feedback: fitFeedback,
    },
    {
      title: "Apply the learned moves one at a time", views: ["learn", "f-goal-panel", "f-current-panel", "f-layer-control"],
      explain: "The model combines six transformations. We now keep the learned weights fixed and show how those transformations move the starting cloud, one after another.",
      task: "Press Apply the next transformation, or move the slider below from 0 to 6. If you skipped training, use Train this example first.",
      watch: "At 0 the two clouds agree. Each notch applies one more learned move. The grid shows how the complete shape is built, and moving the slider does not train the model.",
      word: ["Layer:", "one transformation in the sequence. Several simple transformations combine into a more flexible map."],
      enter(g) { learn(g, "banana", { preserve: true, prefix: 0, view: "grid", compareBase: true }); },
      actions: [
        { label: "Apply the next transformation", run() { const field = $("f-prefix"); field.value = (+field.value + 1) % 7; field.dispatchEvent(new Event("input")); } },
        { label: "Train this example first", async run() { if (!(await A.runFor(600)).completed) return; $("f-prefix").value = 0; $("f-prefix").dispatchEvent(new Event("input")); } },
      ],
      feedback() { const count = +$("f-prefix").value; return `${count} of 6 transformations applied to the displayed cloud. The model has completed ${A.state.updates} learning steps. ${A.state.updates ? "The weights are retained when you move this slider." : "This model has not been trained yet, so its transformations initially leave the cloud unchanged."} This completes the main lesson; Monte Carlo sampling is an optional application.`; },
    },
    {
      title: "Learn a shape with two likely regions", views: fit,
      explain: "In this optional application, the desired distribution has two equally likely regions, called wells. We will use a trained flow to suggest positions for a sampler.",
      task: "Train for 1,000 steps. Check that generated points reach both wells, then continue to inspect the suggestions.",
      watch: "Both wells matter: a model that produces points in only one well misses half of the desired probability. Learning error alone is not a complete coverage check.",
      word: ["Proposal:", "a suggestion for the sampler’s next position. A suggestion is not automatically a sample from the desired distribution."],
      enter(g) { learn(g, "doublewell"); },
      actions: [{ label: "Train the two-well proposal", run: () => A.runFor(1000) }],
      feedback: fitFeedback,
    },
    {
      title: "Look at the raw suggestions", views: samples,
      explain: "Freeze the flow so that its suggestions follow a fixed distribution throughout sampling. The graph counts horizontal positions: the dotted line is the desired shape, and the coloured line will show the raw suggestions.",
      task: "Generate 2,000 suggestions. If you skipped the previous fit, these come from the untrained flow. More suggestions make the comparison less noisy but do not train or correct the model.",
      watch: "The raw suggestions follow what the flow learned. A mismatch with the dotted line shows why a learned model is an approximation.",
      word: ["Histogram:", "counts of positions grouped into intervals and scaled into a density curve."],
      enter(g) { sampling(g, ["raw"]); },
      actions: [{ label: "Generate 2,000 suggestions", run: () => A.sampleFor(2000) }],
      feedback(g) { return !g.context.acted ? `The proposal has ${A.state.updates} learning steps. Its weights will stay fixed during this experiment.` : `${A.state.sampler?.raw.length || 0} raw suggestions are displayed after warmup. They come from the frozen proposal; this graph does not yet show the accept / reject result.`; },
    },
    {
      title: "Reveal the accept / reject correction", views: samples,
      explain: "For each suggestion, a Metropolis–Hastings rule uses the desired density and the proposal density to decide whether to move there. If the suggestion is rejected, the sampler records its previous position again.",
      task: "Reveal the corrected samples from the same run. If there is no run yet, the button first generates one. Compare the new curve with both the dotted target and the raw suggestions.",
      watch: "The correction accounts for an imperfect proposal. A finite run still has sampling noise, and correction does not guarantee that both wells will be explored quickly.",
      word: ["Markov chain:", "a sequence of sampled positions where each next position depends on the current one. Repeated positions after rejection belong in that sequence."],
      enter(g) { sampling(g, ["raw"], true); },
      actions: [{ label: "Reveal corrected samples", async run() { if (!A.state.sampler?.raw.length && !(await A.sampleFor(2000)).completed) return; A.present({ mcSeries: ["raw", "corrected"] }); } }],
      feedback(g) { if (!g.context.acted) return "Only the raw suggestions are shown. The button reveals the accept / reject result without retraining the flow."; const s = A.state.sampler?.stats().flow; return s?.n ? `${s.n} chain positions include repeated positions after rejection. ${(100 * s.acceptance).toFixed(1)}% of suggestions were accepted, and ${(100 * s.occupancy).toFixed(1)}% of retained positions are in the right well (target: 50%).` : "No samples have been retained yet. Run the action again to finish generating them."; },
    },
    {
      title: "Check that the sampler explores both wells", views: [...samples, "mc-summary", "mc-memory-panel"],
      explain: "A chain can accept many suggestions while staying in the same well. Compare the corrected flow with a local walk that makes small moves. Both chains start in the right well.",
      task: "Try a deliberately poor proposal that almost never suggests the left well. Then rerun with the learned flow. Each button starts fresh chains and retains 2,000 positions after 300 warmup proposals.",
      watch: "The desired right-well fraction is 50%. Count well changes as well as accepted suggestions. In the memory graph, values near 1 mean the chain stays correlated with its earlier well.",
      word: ["Mixing:", "how effectively a chain explores the distribution rather than staying in one region. High acceptance alone does not establish good mixing."],
      enter(g) { sampling(g, ["local", "raw", "corrected"], true); },
      actions: [
        { label: "Try the poor proposal", run() { A.proposal(true); return A.sampleFor(2000); } },
        { label: "Rerun with the learned flow", run() { A.proposal(false); return A.sampleFor(2000); } },
      ],
      feedback(g) { const s = A.state.sampler?.stats().flow; if (!g.context.acted || !s?.n) return "Check coverage before trusting a sampler. The local walk and independent suggestions use equal proposal counts, rather than equal computing time."; return `The corrected proposal chain changed wells ${s.transitions} times; ${(100 * s.occupancy).toFixed(1)}% of its positions are in the right well. ${s.transitions === 0 ? "It never left that well in this run. Acceptance cannot correct a region that is effectively never proposed; the memory estimate remains unresolved." : "Compare with the target of 50% and with the local walk. A finite run cannot establish convergence on its own."}`; },
    },
  ];
  const guide = new LearningGuide({ host: "flow-guide", footer: "flow-guide-footer", steps, coreCount: 7,
    capture: () => A.snapshot(), restore: (saved) => A.restore(saved),
    stop: () => A.stop(), refresh: () => A.refresh(), event: "learning:flow-update",
    explore() { A.present({ guided: false, manualDensity: true, manualGrid: true, inspectPoints: true,
      compareBase: false, trainingCurve: true, referenceLine: true, mcSeries: ["local", "corrected", "raw"] }); },
  });
  guide.enter(location.hash === "#sampling" ? 7 : location.hash === "#learn" ? 5 : 0);
  globalThis.FlowGuide = guide;
})();
