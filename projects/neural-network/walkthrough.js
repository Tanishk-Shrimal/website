(function () {
  "use strict";
  const A = NeuralLab, $ = (id) => document.getElementById(id);
  const base = { kind: "clouds", hidden: 0, count: 64, rate: -0.5, noise: 0, decay: 0.001, showTest: false };
  const picture = ["nn-picture-panel"], learning = [...picture, "nn-count-card", "nn-train-score-card", "nn-train-error-card", "nn-error-panel"];
  const comparison = [...picture, "nn-count-card", "nn-train-score-card", "nn-test-score-card", "nn-errors-card", "nn-error-panel"];
  const percent = (x) => `${(100 * x).toFixed(1)}%`;
  function setup(g, settings, { preserve = false, predictions = true, testLoss = false, title = null, caption = null } = {}) {
    g.context = { acted: false };
    const s = { ...base, ...settings };
    const same = $("nn-dataset").value === s.kind && +$("nn-model").value === s.hidden && +$("nn-count").value === s.count;
    A.configure(s, { guided: true, predictions, showTestLoss: testLoss, title, caption }, !(preserve && same));
    g.context.beforeLoss = A.state.metrics.train.loss;
  }
  function report(g) {
    const { epoch, metrics } = A.state;
    if (!g.context.acted) return "The model is waiting for your action; no learning runs automatically.";
    const before = g.context.beforeLoss, after = metrics.train.loss;
    const change = after < before - 0.005 ? "fell" : after > before + 0.005 ? "rose" : "changed very little";
    return `After ${epoch} learning steps, ${percent(metrics.train.accuracy)} of the training answers are correct. The error ${change}: ${before.toFixed(3)} before, ${after.toFixed(3)} now.`;
  }
  const steps = [
    {
      title: "Read the examples", views: picture,
      explain: "Each dot is one example, described by two input numbers: its horizontal and vertical positions. Its colour is the answer we want a model to predict.",
      task: "Find the blue and orange groups. Imagine drawing a line that separates them, then show the model’s first guess.",
      watch: "The dots themselves are the data. No model predictions are shown yet.",
      word: ["Model:", "a rule with adjustable numbers, called weights, that turns inputs into a prediction."],
      enter(g) { setup(g, {}, { predictions: false, title: "The labelled examples", caption: "Blue and orange are the known group labels. The model will receive the two coordinates and try to predict the colour." }); },
      actions: [{ label: "Show the model’s first guess", run(g) { g.enter(1, true); } }],
      feedback() { return "Both groups use the same two inputs. The only answer supplied during learning is each training dot’s colour."; },
    },
    {
      title: "Teach a straight boundary", views: learning,
      explain: "The background is now the model’s guess. Blue background predicts the blue group; orange predicts orange. Before learning, the boundary comes from random starting weights.",
      task: "Take one learning step. The model compares its guesses with the dot colours and adjusts its weights. Then try 100 steps to repeat the same operation.",
      watch: "Background colours around the dots should increasingly match their labels. The error graph measures confidence in the correct answer; lower is better.",
      word: ["Learning step:", "one comparison with the training examples followed by a small change to the weights."],
      enter(g) { setup(g, {}, { title: "A straight-line model learning the two groups" }); },
      actions: [
        { label: "One learning step", run: () => A.runFor(1), running: "Comparing the guesses with the labels and changing the weights once." },
        { label: "Train for 100 steps", run: () => A.runFor(100), running: "Repeating the same learning operation. Watch the boundary and error graph; press Pause to stop early." },
      ], feedback: report,
    },
    {
      title: "Find the limit of a straight line", views: learning,
      explain: "The colours now occupy alternating corners. Blue belongs in two opposite corners, and orange in the other two. The model is still restricted to a straight boundary.",
      task: "Train this model for 200 steps. Can any single straight line put both blue corners on one side and both orange corners on the other?",
      watch: "More training can move or rotate the line, but it cannot give this model a curved boundary. Some errors remain because of the model’s shape.",
      word: ["Model capacity:", "the kinds of patterns a model can represent, not how long it has trained."],
      enter(g) { setup(g, { kind: "xor", count: 128 }); },
      actions: [{ label: "Train the straight-line model", run: () => A.runFor(200) }],
      feedback(g) { return report(g) + (g.context.acted ? " The remaining mistakes are a clue that this model is too restricted for the pattern." : ""); },
    },
    {
      title: "Add features that let the boundary bend", views: [...learning, "features"],
      explain: "We keep the same alternating-corner examples and replace the straight-line model with a network containing eight hidden units. Each unit constructs an intermediate feature from the two coordinates.",
      task: "Train the network. Compare its boundary with the previous step, then inspect the small feature panels below the main plot.",
      watch: "The output combines the hidden features, allowing a boundary that bends around more than one region. In the small panels, colour means feature value, not the correct class.",
      word: ["Hidden unit:", "an intermediate computation whose output becomes an input to the final prediction."],
      enter(g) { setup(g, { kind: "xor", count: 128, hidden: 8 }); },
      actions: [{ label: "Train the eight-unit network", run: () => A.runFor(1200) }],
      feedback: report,
    },
    {
      title: "Check answers on new examples", views: comparison,
      explain: "A model may do well on examples it has already used for learning. To check whether its rule transfers, we also keep a separate set of examples out of every weight update.",
      task: "Show the new examples as hollow circles. If you skipped the previous fit, this button will train it first. You can press it again to hide the circles.",
      watch: "Compare the two accuracy scores and the two error curves. The training score and the new-data score answer different questions.",
      word: ["Generalization:", "making useful predictions on examples that were not used to adjust the weights."],
      enter(g) { setup(g, { kind: "xor", count: 128, hidden: 8 }, { preserve: true, testLoss: true }); },
      actions: [{ label: "Show / hide new examples", async run() {
        if (A.state.epoch < 100 && !(await A.runFor(1200)).completed) return;
        $("nn-show-test").checked = !$("nn-show-test").checked; $("nn-show-test").dispatchEvent(new Event("change"));
      } }],
      feedback(g) {
        if (!g.context.acted) return "Solid dots are training examples. The new examples have clean labels and have never contributed to a learning step.";
        const m = A.state.metrics;
        return `Training answers correct: ${percent(m.train.accuracy)}. New answers correct: ${percent(m.test.accuracy)}. ${$("nn-show-test").checked ? "The hollow circles are the new examples." : "The new examples are hidden, but their score is still computed."}`;
      },
    },
    {
      title: "See when a good fit is misleading", views: comparison,
      explain: "This experiment has only 16 training examples, a larger network, and deliberately incorrect labels on about 30% of the training points. The new examples retain clean labels.",
      task: "Train the larger network and compare the two error curves. Then try 128 training examples: this restarts the fit with more data but keeps the same model size and label-noise setting.",
      watch: "Training error can fall while new-data error rises. Learning the accidental or wrong labels is not the same as learning a useful rule.",
      word: ["Overfitting:", "fitting details of the training set that do not transfer to new examples."],
      enter(g) { setup(g, { kind: "moons", hidden: 32, count: 16, noise: 0.3, decay: 0 }, { testLoss: true }); },
      actions: [
        { label: "Fit the small noisy set", run: () => A.runFor(3000) },
        { label: "Try 128 training examples", run(g) { g.context.more = true; A.configure({ ...base, kind: "moons", hidden: 32, count: 128, noise: 0.3, decay: 0 }, { guided: true, predictions: true, showTestLoss: true }); return A.runFor(3000); } },
      ],
      feedback(g) {
        if (!g.context.acted) return "The training colours contain deliberate mistakes. Correctly fitting every one of them is not the goal of a useful predictor.";
        const m = A.state.metrics;
        return `With ${A.state.train.length} training examples, training error is ${m.train.loss.toFixed(3)} and new-data error is ${m.test.loss.toFixed(3)}. ${m.test.loss > m.train.loss + 0.2 ? "The gap is evidence that the fit is capturing details that do not transfer." : "Keep watching both curves as training continues; good training answers alone do not establish generalization."}`;
      },
    },
    {
      title: "Choose the size of a learning step", views: learning,
      explain: "The learning rate controls how far each update moves the weights. We now compare two rates using exactly the same examples and starting weights.",
      task: "Try 100 large steps, then restart with 100 small steps. Each button resets the example so that the learning rate is the only difference.",
      watch: "Large steps produce early spikes in error as the model overshoots, even if it later recovers. Small steps are steadier but may need more updates.",
      word: ["Learning rate:", "the multiplier that sets the size of a weight update."],
      enter(g) { setup(g, { kind: "xor", count: 128, hidden: 8, rate: 1, decay: 0 }); },
      actions: [
        { label: "Try large steps · rate 10", run() { A.configure({ ...base, kind: "xor", count: 128, hidden: 8, rate: 1, decay: 0 }); return A.runFor(100); } },
        { label: "Restart with small steps · rate 0.1", run() { A.configure({ ...base, kind: "xor", count: 128, hidden: 8, rate: -1, decay: 0 }); return A.runFor(100); } },
      ],
      feedback(g) {
        if (!g.context.acted) return "The graph retains the early updates so that overshoot is visible even when the model trains quickly.";
        const peak = Math.max(...A.state.history.map((p) => p.train));
        return `The largest recorded training error is ${peak.toFixed(3)}; the current error is ${A.state.metrics.train.loss.toFixed(3)}. Compare the early part of the graph, not only the final answer. You can now explore all the controls in the full playground.`;
      },
    },
  ];
  const guide = new LearningGuide({ host: "nn-guide", footer: "nn-guide-footer", steps,
    capture: () => A.snapshot(), restore: (saved) => A.restore(saved),
    stop: () => A.stop(), refresh: () => A.refresh(), event: "learning:nn-update",
    explore() { A.present({ guided: false, predictions: true, showTestLoss: true, title: null, caption: null }); },
  });
  guide.enter(0); globalThis.NeuralGuide = guide;
})();
