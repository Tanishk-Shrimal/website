/* Property and numerical checks for the shared models; run from learning-math.html. */
globalThis.runLearningChecks = async function () {
  const M = LearningMath, results = [], r = M.rng(73);
  const check = (name, ok, detail = {}) => results.push({ name, ok: !!ok, detail });
  const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));
  const repeatable = M.rng(91);
  repeatable.gauss(); // Save with a cached Gaussian as well as the uniform-generator state.
  const randomCheckpoint = repeatable.snapshot();
  const sequence = () => [repeatable(), repeatable.gauss(), repeatable.gauss(), repeatable(), repeatable.gauss()];
  const expectedSequence = sequence(); repeatable.restore(randomCheckpoint);
  const restoredSequence = sequence();
  check("Random checkpoint restores uniform and Gaussian draws exactly", expectedSequence.every((x, i) => x === restoredSequence[i]));
  function derivative(parameters, index, fn) {
    const saved = parameters[index], h = 1e-5;
    parameters[index] = saved + h; const a = fn();
    parameters[index] = saved - h; const b = fn(); parameters[index] = saved;
    return (a - b) / (2 * h);
  }
  const data = M.classificationData("xor", 40, 0, 13), net = new M.DenseNet(2, 5, 1, M.rng(9));
  M.classifierLoss(net, data, true);
  const analytic = Array.from(net.g, (v) => v / data.length);
  let error = 0;
  for (let i = 0; i < net.p.length; i++) error = Math.max(error, Math.abs(analytic[i] - derivative(net.p, i, () => M.classifierLoss(net, data).loss)));
  check("Classifier backpropagation matches finite differences", error < 2e-7, { maxAbsoluteError: error });
  const flow = new M.Flow(4, 5, 17);
  flow.nets.forEach((n) => { for (let i = 0; i < n.p.length; i++) n.p[i] += 0.15 * r.gauss(); });
  const examples = Array.from({ length: 12 }, () => M.targets.banana.sample(r));
  flow.lossAndGrad(examples);
  const gradients = flow.nets.map((n) => Array.from(n.g, (v) => v / examples.length));
  error = 0;
  for (let layer = 0; layer < flow.layers; layer++) {
    const n = flow.nets[layer];
    for (let i = 0; i < n.p.length; i += 2) error = Math.max(error, Math.abs(gradients[layer][i] - derivative(n.p, i, () => flow.nll(examples))));
  }
  check("Flow likelihood gradient includes the Jacobian", error < 2e-6, { maxAbsoluteError: error });
  let inverseError = 0, jacobianError = 0, densityError = 0;
  for (let k = 0; k <= flow.layers; k++) for (let trial = 0; trial < 8; trial++) {
    const z = [r.gauss(), r.gauss()], f = flow.forward(z, k), back = flow.inverse(f.x, k), h = 1e-5;
    inverseError = Math.max(inverseError, Math.hypot(z[0] - back.z[0], z[1] - back.z[1]));
    const a = flow.forward([z[0] + h, z[1]], k).x, b = flow.forward([z[0] - h, z[1]], k).x;
    const c = flow.forward([z[0], z[1] + h], k).x, d = flow.forward([z[0], z[1] - h], k).x;
    const det = ((a[0] - b[0]) * (c[1] - d[1]) - (c[0] - d[0]) * (a[1] - b[1])) / (4 * h * h);
    jacobianError = Math.max(jacobianError, Math.abs(Math.log(Math.abs(det)) - f.logdet));
    densityError = Math.max(densityError, Math.abs(flow.logprob(f.x, k) + f.logdet - M.normalLog(z)));
  }
  check("Every flow prefix is invertible", inverseError < 1e-10, { maxError: inverseError });
  check("Analytic log determinant matches the numerical Jacobian", jacobianError < 1e-7, { maxError: jacobianError });
  check("Forward and inverse density conventions agree", densityError < 1e-10, { maxError: densityError });
  const p = { sx: -0.6, sy: 0.2, shear: 0.8, bend: 0.4 }, z = [0.7, -1.2], f = M.manualForward(z, p), back = M.manualInverse(f.x, p);
  check("Manual transformation preserves point identity", Math.hypot(back[0] - z[0], back[1] - z[1]) < 1e-12 && Math.abs(f.logdet - p.sx - p.sy) < 1e-12);
  const norm = M.integrate(M.targets.doublewell.marginal, -4, 4);
  check("Double-well density is normalized", Math.abs(norm - 1) < 1e-10, { integral: norm });
  await yieldFrame();
  const classifier = new M.DenseNet(2, 8, 1, M.rng(11)), train = M.classificationData("xor", 128, 0, 17), test = M.classificationData("xor", 512, 0, 9137);
  const before = M.classifierLoss(classifier, test);
  for (let i = 0; i < 2200; i++) { M.classifierLoss(classifier, train, true); classifier.step(0.316, train.length, 0.001); }
  const after = M.classifierLoss(classifier, test);
  check("Nonlinear classifier learns held-out XOR", after.accuracy > 0.85 && after.loss < before.loss, { before, after });
  const ratePeaks = [];
  for (const rate of [0.1, 10]) {
    const n = new M.DenseNet(2, 8, 1, M.rng(11)); let peak = 0;
    for (let i = 0; i < 100; i++) { peak = Math.max(peak, M.classifierLoss(n, train, true).loss); n.step(rate, train.length); }
    ratePeaks.push(peak);
  }
  check("Excessive-rate lesson exhibits a real loss spike", ratePeaks[1] > 2 * ratePeaks[0], { lowRatePeak: ratePeaks[0], highRatePeak: ratePeaks[1] });
  const overfit = new M.DenseNet(2, 32, 1, M.rng(11)), noisy = M.classificationData("moons", 16, 0.3, 17), clean = M.classificationData("moons", 512, 0, 9137);
  for (let i = 0; i < 8000; i++) { M.classifierLoss(overfit, noisy, true); overfit.step(10 ** -0.5, noisy.length); }
  const trainLoss = M.classifierLoss(overfit, noisy).loss, testLoss = M.classifierLoss(overfit, clean).loss;
  check("Generalization lesson exposes fitting of corrupted labels", testLoss > trainLoss + 0.2, { trainLoss, testLoss });
  await yieldFrame();
  const learner = new M.Flow(6, 8, 31), tr = M.rng(23), vr = M.rng(911), br = M.rng(1023);
  const pool = Array.from({ length: 2048 }, () => M.targets.banana.sample(tr)), validation = Array.from({ length: 512 }, () => M.targets.banana.sample(vr));
  const nllBefore = learner.nll(validation);
  for (let i = 0; i < 800; i++) {
    learner.train(Array.from({ length: 64 }, () => pool[Math.floor(br() * pool.length)]), 0.003);
    if (i % 200 === 0) await yieldFrame();
  }
  const nllAfter = learner.nll(validation);
  check("Flow training improves independent validation likelihood", nllAfter < nllBefore - 0.2, { before: nllBefore, after: nllAfter });
  for (const kind of ["mixture", "doublewell"]) {
    const model = new M.Flow(6, 8, 31), random = M.rng(23), vr = M.rng(911), br = M.rng(1023);
    const pool = Array.from({ length: 2048 }, () => M.targets[kind].sample(random)), val = Array.from({ length: 512 }, () => M.targets[kind].sample(vr));
    const before = model.nll(val);
    for (let i = 0; i < 1200; i++) { model.train(Array.from({ length: 64 }, () => pool[Math.floor(br() * pool.length)]), 0.003); if (i % 200 === 0) await yieldFrame(); }
    const after = model.nll(val), samples = Array.from({ length: 2000 }, () => model.forward([random.gauss(), random.gauss()]).x);
    const positive = samples.filter(x => x[0] > 0).length / samples.length;
    check("Flow learns the " + kind + " target without abandoning a mode", after < before - 0.2 && positive > 0.3 && positive < 0.7, { before, after, rightFraction: positive });
  }
  const identity = new M.Flow(2, 4), chains = new M.Samplers(identity, { seed: 53, max: 10000 });
  chains.step(10300);
  const stats = chains.stats(), fourth = (xs) => xs.reduce((s, x) => s + x ** 4, 0) / xs.length;
  const exactFourth = M.integrate((x) => x ** 4 * M.targets.doublewell.marginal(x), -4, 4);
  check("Metropolis correction recovers symmetric well occupancy", Math.abs(stats.flow.occupancy - 0.5) < 0.08, { fraction: stats.flow.occupancy, accepted: stats.flow.acceptance });
  check("Corrected samples follow the target rather than the raw proposal", Math.abs(fourth(chains.corrected) - exactFourth) < 0.12 && fourth(chains.raw) > 2, { correctedFourth: fourth(chains.corrected), rawFourth: fourth(chains.raw), exactFourth });
  const poor = new M.Samplers(identity, { missed: true, seed: 53, max: 2000 }); poor.step(2300);
  const bad = poor.stats().flow;
  check("Unexplored well does not produce a misleading ESS", bad.transitions === 0 && bad.ess === null, { transitions: bad.transitions, ess: bad.ess });
  return results;
};
