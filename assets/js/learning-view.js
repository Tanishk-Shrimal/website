/* Canvas and chart presentation shared by the two learning projects. */
(function (global) {
  "use strict";
  const color = (name) => Tools.css(name);
  const rgb = (name) => Tools.hexToRgb(color(name));
  const blend = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, u))));
  class Plane {
    constructor(canvas, range = 2.2) { this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.range = range; this.layout(); }
    layout() {
      const scale = 600 / Math.max(240, this.canvas.clientWidth || 500);
      this.scale = scale; this.pad = 44 * scale; this.top = 12 * scale;
      this.size = 600 - this.pad - this.top;
    }
    xy(x) { return [this.pad + (x[0] + this.range) * this.size / (2 * this.range), this.top + (this.range - x[1]) * this.size / (2 * this.range)]; }
    begin() {
      this.layout(); this.ctx.globalAlpha = 1; this.ctx.fillStyle = color("--bg-elev"); this.ctx.fillRect(0, 0, 600, 600);
    }
    field(fn, { density = false, maximum = 1, n = 56 } = {}) {
      const ctx = this.ctx, off = document.createElement("canvas"); off.width = off.height = n;
      const oc = off.getContext("2d"), img = oc.createImageData(n, n);
      const base = rgb("--bg-elev"), first = rgb("--series-1"), second = rgb("--series-2");
      for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
        const x = [-this.range + (ix + 0.5) * 2 * this.range / n, this.range - (iy + 0.5) * 2 * this.range / n];
        const value = fn(x);
        const c = density ? blend(base, first, Math.sqrt(Math.max(0, value) / Math.max(1e-12, maximum)))
          : blend(base, value < 0.5 ? first : second, Math.abs(2 * value - 1) * 0.8);
        const k = 4 * (iy * n + ix);
        for (let j = 0; j < 3; j++) img.data[k + j] = c[j];
        img.data[k + 3] = 255;
      }
      oc.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, this.pad, this.top, this.size, this.size);
    }
    clip(fn) {
      this.ctx.save(); this.ctx.beginPath(); this.ctx.rect(this.pad, this.top, this.size, this.size); this.ctx.clip(); fn(this.ctx); this.ctx.restore();
    }
    grid(map = (x) => x, extent = 2.5) {
      this.clip((c) => {
        c.strokeStyle = color("--text-muted"); c.globalAlpha = 0.35; c.lineWidth = this.scale;
        for (let v = -2; v <= 2.01; v += 0.5) for (let direction = 0; direction < 2; direction++) {
          c.beginPath();
          for (let j = 0; j <= 80; j++) {
            const u = -extent + j * 2 * extent / 80, point = map(direction ? [v, u] : [u, v]);
            const p = this.xy(point); if (j) c.lineTo(...p); else c.moveTo(...p);
          }
          c.stroke();
        }
      });
    }
    points(points, { classified = false, size = 2.8 } = {}) {
      this.clip((c) => {
        c.lineWidth = 1.1 * this.scale;
        for (let i = 0; i < points.length; i++) {
          const d = points[i], point = d.x || d, p = this.xy(point);
          c.beginPath(); c.arc(p[0], p[1], size * this.scale, 0, 2 * Math.PI);
          const shade = d.color || (classified ? Tools.series(d.y ? 1 : 0) : Tools.series(i % 2));
          c.fillStyle = d.test ? color("--bg-elev") : shade; c.strokeStyle = d.test ? shade : color("--bg-elev");
          c.fill(); c.stroke();
        }
      });
    }
    selected(point) {
      this.picked = [...point];
      const p = this.xy(point), c = this.ctx;
      this.clip(() => {
        c.strokeStyle = color("--text"); c.lineWidth = 1.8 * this.scale;
        c.beginPath(); c.arc(p[0], p[1], 6 * this.scale, 0, 2 * Math.PI); c.stroke();
      });
    }
    finish(xLabel = "x₁", yLabel = "x₂") {
      const c = this.ctx, step = this.range > 3 ? 2 : 1;
      c.strokeStyle = color("--border"); c.lineWidth = this.scale; c.strokeRect(this.pad, this.top, this.size, this.size);
      c.fillStyle = color("--text-muted"); c.font = `${12 * this.scale}px system-ui`; c.textAlign = "center";
      for (let v = -Math.floor(this.range / step) * step; v <= this.range; v += step) {
        const p = this.xy([v, v]); c.fillText(String(v), p[0], this.top + this.size + 18 * this.scale);
        c.textAlign = "right"; c.fillText(String(v), this.pad - 7 * this.scale, p[1] + 4 * this.scale); c.textAlign = "center";
      }
      c.fillStyle = color("--text"); c.fillText(xLabel, this.pad + this.size / 2, 600 - 7 * this.scale);
      c.save(); c.translate(13 * this.scale, this.top + this.size / 2); c.rotate(-Math.PI / 2); c.fillText(yLabel, 0, 0); c.restore();
    }
    onPick(fn) {
      this.canvas.tabIndex = 0;
      this.canvas.setAttribute("aria-label", this.canvas.getAttribute("aria-label") + ". Click or use arrow keys to inspect a point.");
      this.canvas.addEventListener("keydown", (event) => {
        const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
        if (!direction) return;
        event.preventDefault();
        const p = this.picked || [0, 0];
        fn(p.map((v, i) => Math.max(-this.range, Math.min(this.range, v + direction[i] * this.range / 20))));
      });
      this.canvas.addEventListener("click", (event) => {
        const b = this.canvas.getBoundingClientRect(), px = (event.clientX - b.left) * 600 / b.width, py = (event.clientY - b.top) * 600 / b.height;
        if (px < this.pad || px > this.pad + this.size || py < this.top || py > this.top + this.size) return;
        fn([(px - this.pad) * 2 * this.range / this.size - this.range, this.range - (py - this.top) * 2 * this.range / this.size]);
      });
    }
  }
  function lossPlot(id, history, { x = "Epoch", y = "Cross-entropy", reference = null } = {}) {
    const traces = history.map((s, i) => ({ x: s.x, y: s.y, name: s.name, mode: "lines", line: { color: Tools.series(i), width: 2 }, hovertemplate: "%{y:.3f}<extra>" + s.name + "</extra>" }));
    const shapes = reference === null ? [] : [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: reference, y1: reference, line: { color: color("--text-muted"), dash: "dot", width: 1.5 } }];
    return Plotly.react(id, traces, Tools.layout({ margin: { l: 54, r: 12, t: 16, b: 88 }, xaxis: { title: { text: x } }, yaxis: { title: { text: y } }, shapes,
      legend: { xref: "container", yref: "container", x: 0.04, y: 0.02, yanchor: "bottom" } }), Tools.config);
  }
  global.LearningView = { Plane, color, blend, lossPlot };
})(globalThis);
