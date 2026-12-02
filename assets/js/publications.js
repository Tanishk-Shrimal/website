/* Live publication list from the INSPIRE-HEP REST API.
   If the request fails (offline, API down), the static list in publications.html stays visible. */

(function () {
  const AUTHOR_BAI = "Tanishk.Shrimal.1";
  const MY_SURNAME = "Shrimal";
  const API =
    "https://inspirehep.net/api/literature?sort=mostrecent&size=100&q=" +
    encodeURIComponent("a " + AUTHOR_BAI) +
    "&fields=" +
    [
      "control_number", "titles", "authors.full_name", "author_count", "arxiv_eprints",
      "dois", "publication_info", "citation_count", "document_type", "preprint_date",
    ].join(",");

  const list = document.getElementById("pub-list");
  const status = document.getElementById("pub-status");
  if (!list) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Minimal LaTeX -> HTML for titles like "$T_{cc}^+$", "$D^{(*)}D_s^{(*)}$", "$cc\bar u\bar s$"
  const GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", eta: "η", theta: "θ", lambda: "λ", Lambda: "Λ", mu: "μ", nu: "ν", pi: "π", rho: "ρ", sigma: "σ", Sigma: "Σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω", Omega: "Ω", Xi: "Ξ", xi: "ξ" };
  function texToHtml(tex) {
    let s = esc(tex);
    s = s.replace(/\\(?:bar|overline)\s*\{([^}]*)\}/g, (_, x) => x.split("").map((ch) => ch + "̄").join(""));
    s = s.replace(/\\(?:bar|overline)\s*([A-Za-z])/g, "$1̄");
    s = s.replace(/\\(to|rightarrow)\b/g, "→");
    s = s.replace(/\\([A-Za-z]+)/g, (m, name) => GREEK[name] || name);
    s = s.replace(/\\mathrm\{([^}]*)\}|\\text\{([^}]*)\}/g, (_, a, b) => a || b);
    s = s.replace(/_\{([^}]*)\}/g, "<sub>$1</sub>").replace(/\^\{([^}]*)\}/g, "<sup>$1</sup>");
    s = s.replace(/_([^\s<{])/g, "<sub>$1</sub>").replace(/\^([^\s<{])/g, "<sup>$1</sup>");
    s = s.replace(/[{}]/g, "").replace(/\\,|~/g, "&thinsp;");
    return '<span class="math">' + s + "</span>";
  }
  function renderTitle(t) {
    return t.split(/(\$[^$]+\$)/g).map((part) =>
      part.startsWith("$") && part.endsWith("$") ? texToHtml(part.slice(1, -1)) : esc(part)
    ).join("");
  }

  function niceName(full) {
    const [last, first] = full.split(",").map((x) => x.trim());
    return first ? `${first} ${last}` : full;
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
    list.innerHTML = hits.map(({ metadata: m }) => {
      const title = renderTitle((m.titles && m.titles[0] && m.titles[0].title) || "Untitled");
      const authors = (m.authors || []).map((a) => niceName(a.full_name));
      const shown = authors.slice(0, 10).map((n) =>
        n.includes(MY_SURNAME) ? `<span class="me">${esc(n)}</span>` : esc(n)).join(", ");
      const more = (m.author_count || authors.length) > 10 ? " et al." : "";
      const types = m.document_type || [];
      const kind = types.includes("conference paper") ? "Proceedings" : types.includes("thesis") ? "Thesis" : "";
      const arxiv = m.arxiv_eprints && m.arxiv_eprints[0] && m.arxiv_eprints[0].value;
      const doi = m.dois && m.dois[0] && m.dois[0].value;
      const cites = m.citation_count || 0;
      return `
        <article class="pub">
          <div class="pub-title">${title}</div>
          <div class="pub-authors">${shown}${more}</div>
          <div class="pub-venue">${esc(venue(m))}${kind ? ` <span class="tag" style="margin-left:6px">${kind}</span>` : ""}
            <span class="muted small" style="margin-left:6px">· ${cites} citation${cites === 1 ? "" : "s"}</span></div>
          <div class="pub-links">
            ${arxiv ? `<a href="https://arxiv.org/abs/${esc(arxiv)}" target="_blank" rel="noopener">arXiv:${esc(arxiv)}</a>` : ""}
            ${doi ? `<a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">DOI</a>` : ""}
            <a href="https://inspirehep.net/literature/${m.control_number}" target="_blank" rel="noopener">INSPIRE</a>
            <a href="https://inspirehep.net/api/literature/${m.control_number}?format=bibtex" target="_blank" rel="noopener">BibTeX</a>
          </div>
        </article>`;
    }).join("");
  }

  status.textContent = "Loading publications from INSPIRE-HEP…";
  fetch(API, { headers: { Accept: "application/json" } })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => {
      const hits = (data.hits && data.hits.hits) || [];
      render(hits);
      status.textContent = `${hits.length} publication${hits.length === 1 ? "" : "s"} · Source: INSPIRE-HEP`;
    })
    .catch(() => { status.textContent = "Selected publications · INSPIRE-HEP updates are currently unavailable."; });
})();
