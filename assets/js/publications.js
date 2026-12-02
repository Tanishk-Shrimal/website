/* Live publication list from the INSPIRE-HEP REST API.
   Fills the element with id="pub-list". Optional attributes on it:
     data-limit="2"   show only the newest N records
     data-compact     title + venue only (used on the home page)
   If the request fails (offline, API down), the static list in the HTML stays visible. */

(function () {
  const AUTHOR_BAI = "Tanishk.Shrimal.1";
  const MY_SURNAME = "Shrimal";
  const API =
    "https://inspirehep.net/api/literature?sort=mostrecent&size=100&q=" +
    encodeURIComponent("a " + AUTHOR_BAI) +
    "&fields=" +
    [
      "control_number", "titles", "authors.full_name", "author_count", "arxiv_eprints",
      "dois", "publication_info", "citation_count", "document_type", "preprint_date", "abstracts",
    ].join(",");

  const list = document.getElementById("pub-list");
  const status = document.getElementById("pub-status");
  if (!list) return;
  const limit = parseInt(list.dataset.limit, 10) || Infinity;
  const compact = "compact" in list.dataset;
  const setStatus = (msg) => { if (status) status.textContent = msg; };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Minimal LaTeX -> HTML for titles and abstracts: "$T_{cc}^+$", "$D^{(*)}D_s^{(*)}$", "$cc\bar u\bar s$", "$m_\pi\sim280$"
  const SYMBOLS = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", eta: "η", theta: "θ", kappa: "κ", lambda: "λ", Lambda: "Λ",
    mu: "μ", nu: "ν", pi: "π", rho: "ρ", sigma: "σ", Sigma: "Σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Omega: "Ω", Xi: "Ξ", xi: "ξ", Delta: "Δ", Gamma: "Γ",
    sim: "∼", approx: "≈", simeq: "≃", times: "×", pm: "±", le: "≤", leq: "≤", ge: "≥", geq: "≥", ll: "≪", gg: "≫",
    to: "→", rightarrow: "→", infty: "∞", ell: "ℓ", prime: "′", ast: "*", cdot: "·", dagger: "†", star: "⋆",
  };
  function texToHtml(tex) {
    let s = esc(tex);
    s = s.replace(/\\(?:mathrm|text|textrm|rm)\s*\{([^}]*)\}/g, "$1");
    s = s.replace(/\\(?:bar|overline)\s*\{([^}]*)\}/g, (_, x) => x.split("").map((ch) => ch + "̄").join(""));
    s = s.replace(/\\(?:bar|overline)\s*([A-Za-z])/g, "$1̄");
    s = s.replace(/\\[,;:! ]|~/g, "&thinsp;");
    s = s.replace(/\\([A-Za-z]+)\s?/g, (m, name) => SYMBOLS[name] || name);
    s = s.replace(/_\{([^}]*)\}/g, "<sub>$1</sub>").replace(/\^\{([^}]*)\}/g, "<sup>$1</sup>");
    s = s.replace(/_([^\s<{&])/g, "<sub>$1</sub>").replace(/\^([^\s<{&])/g, "<sup>$1</sup>");
    s = s.replace(/<sup>([^<]*)<\/sup><sub>([^<]*)<\/sub>/g, "<sub>$2</sub><sup>$1</sup>"); // D^{(*)}_s -> D_s^{(*)}
    s = s.replace(/(\d),(?=[A-Za-z])/g, "$1&thinsp;"); // "280,MeV": INSPIRE sometimes drops the backslash of \,
    s = s.replace(/[{}]/g, "");
    return s;
  }
  function renderTex(t) {
    return t.split(/(\$[^$]+\$)/g).map((part) =>
      part.length > 1 && part.startsWith("$") && part.endsWith("$") ? texToHtml(part.slice(1, -1)) : esc(part)
    ).join("");
  }

  // Journal-supplied titles can arrive as MathML or flattened text ("T+ccTcc+"); the arXiv one is clean LaTeX.
  function pickTitle(m) {
    const titles = m.titles || [];
    const t = titles.find((x) => x.source === "arXiv") || titles[0];
    return (t && t.title) || "Untitled";
  }

  function niceName(full) {
    const [last, first] = full.split(",").map((x) => x.trim());
    if (!first) return full;
    // Some records swap the parts ("M., Padmanath"): keep the initial in front
    return /^[A-Z]\.$/.test(last) ? `${last} ${first}` : `${first} ${last}`;
  }

  function venue(m) {
    const p = (m.publication_info || []).find((x) => x.journal_title);
    if (!p) return m.arxiv_eprints ? "Preprint" : "";
    const page = p.artid || p.page_start || "";
    const head = [p.journal_title.replace(/\./g, ". ").trim(), p.journal_volume].filter(Boolean).join(" ");
    return head + (page ? `, ${page}` : "") + (p.year ? ` (${p.year})` : "");
  }

  function render(hits) {
    if (!hits.length) return;
    list.innerHTML = hits.slice(0, limit).map(({ metadata: m }) => {
      const title = renderTex(pickTitle(m));
      const types = m.document_type || [];
      const kind = types.includes("conference paper") ? "Proceedings" : types.includes("thesis") ? "Thesis" : "";
      const arxiv = m.arxiv_eprints && m.arxiv_eprints[0] && m.arxiv_eprints[0].value;
      const doi = m.dois && m.dois[0] && m.dois[0].value;
      const inspire = `https://inspirehep.net/literature/${m.control_number}`;
      const tag = kind ? ` <span class="tag">${kind}</span>` : "";

      if (compact) {
        const href = arxiv ? `https://arxiv.org/abs/${esc(arxiv)}` : inspire;
        return `
        <div class="pub">
          <div class="pub-title"><a href="${href}" target="_blank" rel="noopener">${title}</a></div>
          <div class="pub-venue muted">${esc(venue(m))}${arxiv ? ` · arXiv:${esc(arxiv)}` : ""}${tag}</div>
        </div>`;
      }

      const authors = (m.authors || []).map((a) => niceName(a.full_name));
      const shown = authors.slice(0, 10).map((n) =>
        n.includes(MY_SURNAME) ? `<span class="me">${esc(n)}</span>` : esc(n)).join(", ");
      const more = (m.author_count || authors.length) > 10 ? " et al." : "";
      const cites = m.citation_count || 0;
      const abstract = m.abstracts && m.abstracts[0] && m.abstracts[0].value;
      return `
        <article class="pub">
          <div class="pub-title">${title}</div>
          <div class="pub-authors">${shown}${more}</div>
          <div class="pub-venue">${esc(venue(m))}${tag}${cites ? `
            <span class="muted small">· ${cites} citation${cites === 1 ? "" : "s"}</span>` : ""}</div>
          <div class="pub-links">
            ${arxiv ? `<a href="https://arxiv.org/abs/${esc(arxiv)}" target="_blank" rel="noopener">arXiv:${esc(arxiv)}</a>` : ""}
            ${arxiv ? `<a href="https://arxiv.org/pdf/${esc(arxiv)}" target="_blank" rel="noopener">PDF</a>` : ""}
            ${doi ? `<a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">DOI</a>` : ""}
            <a href="${inspire}" target="_blank" rel="noopener">INSPIRE</a>
            <a href="https://inspirehep.net/api/literature/${m.control_number}?format=bibtex" target="_blank" rel="noopener">BibTeX</a>
          </div>
          ${abstract ? `<details class="pub-abstract"><summary>Abstract</summary><p>${renderTex(abstract)}</p></details>` : ""}
        </article>`;
    }).join("");
  }

  setStatus("Loading publications from INSPIRE-HEP…");
  fetch(API, { headers: { Accept: "application/json" } })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => {
      const hits = (data.hits && data.hits.hits) || [];
      render(hits);
      const cites = hits.reduce((n, h) => n + (h.metadata.citation_count || 0), 0);
      setStatus(`${hits.length} publication${hits.length === 1 ? "" : "s"} · ${cites} citation${cites === 1 ? "" : "s"} · Source: INSPIRE-HEP`);
    })
    .catch(() => { setStatus("Selected publications · INSPIRE-HEP updates are currently unavailable."); });
})();
