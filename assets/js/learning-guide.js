/* Shared navigation and action handling for the guided learning pages. */
(function (global) {
  "use strict";
  class LearningGuide {
    constructor({ host, footer, steps, coreCount = steps.length, stop, explore, refresh, event }) {
      this.host = document.getElementById(host); this.footer = document.getElementById(footer);
      this.steps = steps; this.coreCount = coreCount; this.stop = stop; this.explore = explore; this.refresh = refresh;
      this.index = 0; this.generation = 0; this.busy = false; this.mode = "guided"; this.context = {};
      this.host.innerHTML = `
        <div class="walkthrough-heading"><p class="walkthrough-count"></p><button class="btn guide-mode" type="button">Open full playground</button></div>
        <label class="walkthrough-picker">Choose a step <select class="guide-picker"></select></label>
        <progress class="guide-progress" aria-label="Lesson progress"></progress>
        <h2 class="guide-title" tabindex="-1"></h2><p class="guide-explanation"></p>
        <div class="guide-instruction"><h3>Your action</h3><p class="guide-task"></p><div class="btn-row guide-actions"></div></div>
        <p class="guide-watch"><strong>Watch for:</strong> <span></span></p>
        <p class="guide-word"><strong></strong> <span></span></p>
        <p class="guide-feedback" role="status" aria-live="polite"></p>`;
      this.footer.innerHTML = `<button class="btn guide-prev" type="button">Previous step</button><p class="guide-footer-note"></p><button class="btn primary guide-next" type="button">Next step</button>`;
      this.results = document.getElementById("lesson-results");
      this.results.tabIndex = -1;
      this.feedback = this.host.querySelector(".guide-feedback");
      const back = document.createElement("button"); back.type = "button"; back.className = "btn guide-return guided-only"; back.textContent = "↑ Back to this step’s actions";
      back.addEventListener("click", () => { this.host.scrollIntoView({ block: "start", behavior: "instant" }); this.host.querySelector(".guide-title").focus({ preventScroll: true }); });
      this.results.prepend(this.feedback); this.results.prepend(back);
      const picture = document.createElement("button"); picture.type = "button"; picture.className = "btn guide-picture-link"; picture.textContent = "View the picture ↓";
      picture.addEventListener("click", () => { this.results.scrollIntoView({ block: "start", behavior: "instant" }); this.results.focus({ preventScroll: true }); }); this.host.append(picture);
      this.picker = this.host.querySelector(".guide-picker");
      let group = this.picker;
      steps.forEach((step, i) => {
        if (i === coreCount) { group = document.createElement("optgroup"); group.label = "Optional Monte Carlo application"; this.picker.append(group); }
        const option = new Option(`${i < coreCount ? i + 1 : "Bonus " + (i - coreCount + 1)}. ${step.title}`, i); group.append(option);
      });
      this.picker.addEventListener("change", () => this.enter(+this.picker.value, true));
      this.host.querySelector(".guide-mode").addEventListener("click", () => {
        if (this.mode === "guided") this.openPlayground(); else this.enter(0, true);
      });
      this.footer.querySelector(".guide-prev").addEventListener("click", () => this.enter(this.index - 1, true));
      this.footer.querySelector(".guide-next").addEventListener("click", () => {
        if (this.index + 1 < steps.length) this.enter(this.index + 1, true); else this.openPlayground();
      });
      document.addEventListener(event, () => this.update());
    }
    show(ids) {
      document.querySelectorAll("[data-lesson-view]").forEach((node) => { node.hidden = !ids.includes(node.id); });
      this.layout();
    }
    layout() {
      document.querySelectorAll(".learning-panels").forEach((panel) => {
        const count = [...panel.children].filter((node) => !node.hidden).length;
        panel.hidden = !count; panel.classList.toggle("one-panel", count === 1);
      });
      document.querySelectorAll(".learning-metrics").forEach((node) => { node.hidden = [...node.children].every((child) => child.hidden); });
    }
    enter(index, focus = false) {
      if (index < 0 || index >= this.steps.length) return;
      this.generation++; this.entering = true; this.busy = false; this.stop(); this.mode = "guided"; this.index = index;
      document.body.classList.add("guided-lesson"); document.body.classList.remove("full-playground");
      this.feedback.hidden = false;
      this.footer.hidden = false; this.host.classList.remove("playground-heading");
      this.host.querySelector(".guide-mode").textContent = "Open full playground";
      const step = this.steps[index]; this.picker.value = index;
      this.host.querySelector(".walkthrough-count").textContent = index < this.coreCount ? `Step ${index + 1} of ${this.coreCount}` : `Optional application · ${index - this.coreCount + 1} of ${this.steps.length - this.coreCount}`;
      const progress = this.host.querySelector(".guide-progress"); progress.max = index < this.coreCount ? this.coreCount : this.steps.length - this.coreCount;
      progress.value = index < this.coreCount ? index + 1 : index - this.coreCount + 1;
      this.host.querySelector(".guide-title").textContent = step.title;
      this.host.querySelector(".guide-explanation").textContent = step.explain;
      this.host.querySelector(".guide-task").textContent = step.task;
      this.host.querySelector(".guide-watch span").textContent = step.watch;
      this.host.querySelector(".guide-word").hidden = !step.word;
      this.host.querySelector(".guide-word strong").textContent = step.word?.[0] || "";
      this.host.querySelector(".guide-word span").textContent = step.word?.[1] || "";
      this.feedback.textContent = "";
      this.show(step.views); step.enter(this);
      this.renderActions();
      this.footer.querySelector(".guide-prev").disabled = index === 0;
      this.footer.querySelector(".guide-next").textContent = index + 1 === this.coreCount && index + 1 < this.steps.length ? "Optional: Monte Carlo sampling" : index + 1 === this.steps.length ? "Finish and explore freely" : "Next step";
      this.footer.querySelector(".guide-footer-note").textContent = index < this.coreCount ? "Move at your own pace. You can repeat any action." : "This application is optional. The full playground is always available above.";
      this.entering = false; this.update();
      requestAnimationFrame(() => { this.refresh(); if (focus) { this.host.scrollIntoView({ block: "start", behavior: Tools.reducedMotion ? "instant" : "smooth" }); this.host.querySelector(".guide-title").focus({ preventScroll: true }); } });
    }
    renderActions() {
      const area = this.host.querySelector(".guide-actions"); area.replaceChildren();
      (this.steps[this.index].actions || []).forEach((action, i) => {
        const button = document.createElement("button"); button.type = "button"; button.className = "btn" + (i === 0 ? " primary" : "");
        button.textContent = action.label; button.dataset.guideAction = i;
        button.addEventListener("click", () => this.run(action, button)); area.append(button);
      });
    }
    async run(action, button) {
      if (this.busy) { this.stop(); return; }
      const generation = this.generation;
      this.context.acted = true; this.context.error = null; this.busy = true;
      this.host.querySelectorAll(".guide-actions button").forEach((b) => { b.disabled = b !== button; });
      button.textContent = "Pause"; button.setAttribute("aria-pressed", "true");
      this.feedback.textContent = action.running || "Working through this action. Watch the picture; press Pause to stop.";
      try {
        const pending = action.run(this);
        if (generation === this.generation && matchMedia("(max-width: 900px)").matches) this.results.scrollIntoView({ block: "start", behavior: "instant" });
        await pending;
      }
      catch (error) { if (generation === this.generation) this.context.error = error.message; }
      finally {
        if (generation === this.generation && this.mode === "guided") { this.busy = false; this.renderActions(); this.update(); }
      }
    }
    update() {
      if (this.mode !== "guided" || this.busy || this.entering) return;
      const text = this.context.error || this.steps[this.index].feedback(this);
      const node = this.feedback;
      if (node.textContent !== text) node.textContent = text;
    }
    openPlayground() {
      this.generation++; this.busy = false; this.stop(); this.mode = "playground";
      document.body.classList.remove("guided-lesson"); document.body.classList.add("full-playground");
      this.feedback.hidden = true;
      document.querySelectorAll("[data-lesson-view]").forEach((node) => { node.hidden = false; }); this.layout();
      this.footer.hidden = true; this.host.classList.add("playground-heading");
      this.host.querySelector(".guide-mode").textContent = "Restart guided lesson";
      this.host.querySelector(".walkthrough-count").textContent = "Full playground · all controls available";
      this.explore(); requestAnimationFrame(() => this.refresh());
    }
  }
  global.LearningGuide = LearningGuide;
})(globalThis);
