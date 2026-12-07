/* Numerical models shared by the learning demonstrations. No DOM dependencies. */
(function (global) {
  "use strict";
  const LOG2PI = Math.log(2 * Math.PI);
  const sigmoid = (x) => x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
  const softplus = (x) => Math.max(0, x) + Math.log1p(Math.exp(-Math.abs(x)));
  function rng(seed = 1) {
    let a = seed >>> 0, spare = null;
    const r = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.gauss = () => {
      if (spare !== null) { const x = spare; spare = null; return x; }
      const u = Math.max(Number.MIN_VALUE, r()), v = 2 * Math.PI * r();
      const s = Math.sqrt(-2 * Math.log(u));
      spare = s * Math.sin(v); return s * Math.cos(v);
    };
    r.snapshot = () => ({ a, spare });
    r.restore = (saved) => { a = saved.a >>> 0; spare = saved.spare; };
    return r;
  }

  class DenseNet {
    constructor(inputs, hidden, outputs, random = rng(1), zeroOutput = false) {
      this.inputs = inputs; this.hidden = hidden; this.outputs = outputs;
      this.ow = hidden ? hidden * (inputs + 1) : 0;
      this.ob = this.ow + outputs * (hidden || inputs);
      this.p = new Float64Array(this.ob + outputs);
      this.g = new Float64Array(this.p.length);
      this.weight = new Uint8Array(this.p.length);
      if (hidden) {
        for (let i = 0; i < hidden * inputs; i++) {
          this.p[i] = random.gauss() * Math.sqrt(2 / (inputs + hidden)); this.weight[i] = 1;
        }
      }
      for (let i = this.ow; i < this.ob; i++) {
        this.p[i] = zeroOutput ? 0 : random.gauss() / Math.sqrt(hidden || inputs);
        this.weight[i] = 1;
      }
    }
    forward(input) {
      const h = new Float64Array(this.hidden), output = new Float64Array(this.outputs), p = this.p;
      for (let j = 0; j < this.hidden; j++) {
        let v = p[this.hidden * this.inputs + j];
        for (let i = 0; i < this.inputs; i++) v += p[j * this.inputs + i] * input[i];
        h[j] = Math.tanh(v);
      }
      const features = this.hidden ? h : input;
      for (let o = 0; o < this.outputs; o++) {
        let v = p[this.ob + o];
        for (let j = 0; j < features.length; j++) v += p[this.ow + o * features.length + j] * features[j];
        output[o] = v;
      }
      return { input, h, output };
    }
    backward(c, dOutput) {
      const f = this.hidden ? c.h : c.input, df = new Float64Array(f.length);
      for (let o = 0; o < this.outputs; o++) {
        this.g[this.ob + o] += dOutput[o];
        for (let j = 0; j < f.length; j++) {
          const k = this.ow + o * f.length + j;
          this.g[k] += dOutput[o] * f[j]; df[j] += dOutput[o] * this.p[k];
        }
      }
      if (!this.hidden) return df;
      const dx = new Float64Array(this.inputs);
      for (let j = 0; j < this.hidden; j++) {
        const d = df[j] * (1 - c.h[j] ** 2);
        this.g[this.hidden * this.inputs + j] += d;
        for (let i = 0; i < this.inputs; i++) {
          const k = j * this.inputs + i;
          this.g[k] += d * c.input[i]; dx[i] += d * this.p[k];
        }
      }
      return dx;
    }
    zeroGrad() { this.g.fill(0); }
    step(rate, divisor = 1, decay = 0, adam = null) {
      let norm2 = 0;
      for (let i = 0; i < this.p.length; i++) {
        this.g[i] = this.g[i] / divisor + decay * this.p[i] * this.weight[i];
        norm2 += this.g[i] ** 2;
      }
      if (!Number.isFinite(norm2)) throw new Error("The gradient is not finite. Reduce the learning rate and reset the model.");
      const clip = Math.min(1, 10 / Math.max(1e-12, Math.sqrt(norm2)));
      if (adam) adam.t++;
      for (let i = 0; i < this.p.length; i++) {
        let d = this.g[i] * clip;
        if (adam) {
          adam.m[i] = 0.9 * adam.m[i] + 0.1 * d;
          adam.v[i] = 0.999 * adam.v[i] + 0.001 * d * d;
          d = (adam.m[i] / (1 - 0.9 ** adam.t)) / (Math.sqrt(adam.v[i] / (1 - 0.999 ** adam.t)) + 1e-8);
        }
        this.p[i] -= rate * d;
      }
    }
  }
  const adamState = (n) => ({ m: new Float64Array(n), v: new Float64Array(n), t: 0 });

  function classificationData(kind, n, labelNoise = 0, seed = 1) {
    const r = rng(seed), data = [];
    for (let i = 0; i < n; i++) {
      let y = i % 2, x;
      if (kind === "clouds") x = [(y ? 0.85 : -0.85) + 0.35 * r.gauss(), 0.7 * r.gauss()];
      else if (kind === "xor") {
        x = [3.2 * (r() - 0.5), 3.2 * (r() - 0.5)]; y = +(x[0] * x[1] > 0);
      } else {
        const a = Math.PI * r();
        x = y ? [1 - Math.cos(a), 0.5 - Math.sin(a)] : [Math.cos(a), Math.sin(a)];
        x = [(x[0] - 0.5) * 1.1 + 0.1 * r.gauss(), (x[1] - 0.25) * 1.3 + 0.1 * r.gauss()];
      }
      const cleanY = y;
      if (r() < labelNoise) y = 1 - y;
      data.push({ x, y, cleanY });
    }
    return data;
  }
  function classifierLoss(net, data, gradient = false) {
    if (gradient) net.zeroGrad();
    let loss = 0, correct = 0;
    for (const d of data) {
      const c = net.forward(d.x), a = c.output[0], p = sigmoid(a);
      loss += softplus(a) - d.y * a; correct += +(+(p >= 0.5) === d.y);
      if (gradient) net.backward(c, [p - d.y]);
    }
    return { loss: loss / data.length, accuracy: correct / data.length };
  }

  class Flow {
    constructor(layers = 6, hidden = 8, seed = 1) {
      const r = rng(seed);
      this.nets = Array.from({ length: layers }, () => new DenseNet(1, hidden, 2, r, true));
      this.adam = this.nets.map((n) => adamState(n.p.length));
      this.scale = 1.3;
    }
    get layers() { return this.nets.length; }
    forward(z, count = this.layers) {
      let x = [...z], logdet = 0;
      for (let i = 0; i < count; i++) {
        const a = i % 2, b = 1 - a, c = this.nets[i].forward([x[a] / 2]);
        const s = this.scale * Math.tanh(c.output[0]);
        x[b] = x[b] * Math.exp(s) + c.output[1]; logdet += s;
      }
      return { x, logdet };
    }
    inverse(x, count = this.layers, keep = false) {
      let z = [...x], logdet = 0;
      const caches = [];
      for (let i = count - 1; i >= 0; i--) {
        const a = i % 2, b = 1 - a, c = this.nets[i].forward([z[a] / 2]);
        const tanh = Math.tanh(c.output[0]), s = this.scale * tanh, invScale = Math.exp(-s);
        z[b] = (z[b] - c.output[1]) * invScale; logdet += s;
        if (keep) caches.push({ i, a, b, c, tanh, invScale, outB: z[b] });
      }
      return { z, logdet, caches };
    }
    logprob(x, count = this.layers) {
      const r = this.inverse(x, count);
      return -0.5 * (r.z[0] ** 2 + r.z[1] ** 2) - LOG2PI - r.logdet;
    }
    nll(data) { let s = 0; for (const x of data) s -= this.logprob(x); return s / data.length; }
    lossAndGrad(data) {
      this.nets.forEach((n) => n.zeroGrad());
      let loss = 0;
      for (const x of data) {
        const r = this.inverse(x, this.layers, true);
        loss += 0.5 * (r.z[0] ** 2 + r.z[1] ** 2) + LOG2PI + r.logdet;
        let d = [...r.z];
        for (let j = r.caches.length - 1; j >= 0; j--) {
          const c = r.caches[j], db = d[c.b];
          const ds = (1 - db * c.outB) * this.scale * (1 - c.tanh ** 2);
          const dt = -db * c.invScale;
          const dc = this.nets[c.i].backward(c.c, [ds, dt])[0] / 2;
          d[c.a] += dc; d[c.b] = db * c.invScale;
        }
      }
      return loss / data.length;
    }
    train(data, rate = 0.004) {
      const loss = this.lossAndGrad(data);
      this.nets.forEach((net, i) => net.step(rate, data.length, 0, this.adam[i]));
      return loss;
    }
    clone() {
      const copy = new Flow(this.layers, this.nets[0].hidden);
      copy.scale = this.scale;
      this.nets.forEach((n, i) => copy.nets[i].p.set(n.p));
      return copy;
    }
  }

  function manualForward(z, p) {
    const x = Math.exp(p.sx) * z[0];
    return { x: [x, Math.exp(p.sy) * z[1] + p.shear * x + p.bend * (x * x - 1)], logdet: p.sx + p.sy };
  }
  function manualInverse(x, p) {
    return [x[0] * Math.exp(-p.sx), (x[1] - p.shear * x[0] - p.bend * (x[0] ** 2 - 1)) * Math.exp(-p.sy)];
  }
  const normalLog = (z) => -LOG2PI - 0.5 * (z[0] ** 2 + z[1] ** 2);
  function integrate(fn, lo, hi, n = 2400) {
    const h = (hi - lo) / n;
    let s = fn(lo) + fn(hi);
    for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * fn(lo + i * h);
    return s * h / 3;
  }
  const barrier = 6, wellZ = integrate((x) => Math.exp(-barrier * (x * x - 1) ** 2), -4, 4);
  const wellAction = (x) => barrier * (x[0] * x[0] - 1) ** 2 + 0.5 * (x[1] / 0.55) ** 2;
  const targets = {
    banana: {
      label: "Banana", range: 3.6,
      sample(r) { const x = r.gauss(); return [x, 0.6 * r.gauss() + 0.65 * (x * x - 1)]; },
      logpdf(x) { return normalLog([x[0], (x[1] - 0.65 * (x[0] ** 2 - 1)) / 0.6]) - Math.log(0.6); },
    },
    mixture: {
      label: "Two Gaussian modes", range: 3.6,
      sample(r) { return [(r() < 0.5 ? -1.5 : 1.5) + 0.45 * r.gauss(), 0.65 * r.gauss()]; },
      logpdf(x) {
        const a = normalLog([(x[0] + 1.5) / 0.45, x[1] / 0.65]), b = normalLog([(x[0] - 1.5) / 0.45, x[1] / 0.65]);
        const m = Math.max(a, b);
        return m + Math.log(Math.exp(a - m) + Math.exp(b - m)) - Math.log(2 * 0.45 * 0.65);
      },
    },
    doublewell: {
      label: "Double-well Boltzmann density", range: 3,
      sample(r) {
        let x;
        do { x = r.gauss(); } while (Math.log(Math.max(Number.MIN_VALUE, r())) > -barrier * (x * x - 1) ** 2 + 0.5 * x * x - (0.5 + 1 / (16 * barrier)));
        return [x, 0.55 * r.gauss()];
      },
      logpdf(x) { return -wellAction(x) - Math.log(wellZ) - Math.log(0.55) - 0.5 * LOG2PI; },
      marginal(x) { return Math.exp(-barrier * (x * x - 1) ** 2) / wellZ; },
    },
  };
  function wellStats(xs, accepted = 0) {
    const n = xs.length;
    if (!n) return { n: 0, acceptance: 0, occupancy: NaN, transitions: 0, acf: [], ess: null };
    const b = xs.map((x) => +(x > 0)), mean = b.reduce((s, x) => s + x, 0) / n;
    let transitions = 0;
    for (let i = 1; i < n; i++) transitions += +(b[i] !== b[i - 1]);
    const variance = mean * (1 - mean), acf = [];
    if (variance > 1e-12 && n >= 20) {
      for (let lag = 1; lag <= Math.min(100, Math.floor(n / 4)); lag++) {
        let s = 0;
        for (let i = 0; i < n - lag; i++) s += (b[i] - mean) * (b[i + lag] - mean);
        acf.push(s / (n * variance));
      }
    }
    let tau = 1;
    for (let k = 0; k + 1 < acf.length; k += 2) {
      const pair = acf[k] + acf[k + 1];
      if (pair <= 0) break;
      tau += 2 * pair;
    }
    return { n, acceptance: accepted / n, occupancy: mean, transitions, acf, ess: acf.length ? Math.min(n, n / Math.max(1, tau)) : null };
  }
  class Samplers {
    constructor(flow, { missed = false, seed = 19, localStep = 0.25, burn = 300, max = 8000 } = {}) {
      this.flow = flow.clone(); this.missed = missed; this.r = rng(seed);
      this.localStep = localStep; this.burn = burn; this.max = max;
      this.localPoint = [1, 0]; this.flowPoint = [1, 0]; this.steps = 0;
      this.local = []; this.corrected = []; this.raw = []; this.localAccepted = 0; this.flowAccepted = 0;
    }
    proposalLog(x) {
      return this.missed ? normalLog([(x[0] - 1) / 0.25, x[1] / 0.55]) - Math.log(0.25 * 0.55) : this.flow.logprob(x);
    }
    step(n = 100) {
      const r = this.r;
      for (let i = 0; i < n && this.steps < this.burn + this.max; i++) {
        const y = [this.localPoint[0] + this.localStep * r.gauss(), this.localPoint[1] + this.localStep * r.gauss()];
        const acceptLocal = Math.log(Math.max(Number.MIN_VALUE, r())) < wellAction(this.localPoint) - wellAction(y);
        if (acceptLocal) this.localPoint = y;
        const z = [r.gauss(), r.gauss()];
        const proposal = this.missed ? [1 + 0.25 * z[0], 0.55 * z[1]] : this.flow.forward(z).x;
        const ratio = wellAction(this.flowPoint) - wellAction(proposal) + this.proposalLog(this.flowPoint) - this.proposalLog(proposal);
        const acceptFlow = Math.log(Math.max(Number.MIN_VALUE, r())) < ratio;
        if (acceptFlow) this.flowPoint = proposal;
        this.steps++;
        if (this.steps > this.burn) {
          this.local.push(this.localPoint[0]); this.corrected.push(this.flowPoint[0]); this.raw.push(proposal[0]);
          this.localAccepted += +acceptLocal; this.flowAccepted += +acceptFlow;
        }
      }
    }
    stats() { return { local: wellStats(this.local, this.localAccepted), flow: wellStats(this.corrected, this.flowAccepted) }; }
  }
  global.LearningMath = { rng, sigmoid, softplus, DenseNet, Flow, classificationData, classifierLoss,
    manualForward, manualInverse, normalLog, integrate, targets, wellAction, wellStats, Samplers };
})(globalThis);
