/* Shared navigation, footer and persistent color theme. */

(function () {
  const NAV = [
    { href: "index.html", label: "About" },
    { href: "publications.html", label: "Publications" },
    { href: "talks.html", label: "Talks & CV" },
    { href: "projects/index.html", label: "Projects" },
  ];

  // Profile links shown in the footer
  const PROFILES = [
    { href: "https://inspirehep.net/authors/2915230", label: "INSPIRE" },
    { href: "https://orcid.org/0009-0008-9568-0294", label: "ORCID" },
    { href: "https://github.com/Tanishk-Shrimal", label: "GitHub" },
  ];

  const root = document.body.dataset.root || "";
  const here = location.pathname.replace(/\/$/, "/index.html");

  const isCurrent = (href) => {
    const target = new URL(root + href, location.href).pathname;
    if (here === target) return true;
    // Treat any page under projects/ as part of "Projects"
    return href.startsWith("projects/") && here.includes("/projects/");
  };

  const ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    logo: '<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--accent)"/><g stroke="#fff" stroke-opacity=".55" stroke-width="1.4"><path d="M8 8v16M16 8v16M24 8v16M8 8h16M8 16h16M8 24h16"/></g><g fill="#fff"><circle cx="8" cy="8" r="2"/><circle cx="16" cy="16" r="2.6"/><circle cx="24" cy="24" r="2"/></g></svg>',
  };

  // ----- Header -----
  const header = document.getElementById("site-header");
  if (header) {
    header.className = "site-header";
    const main = document.querySelector("main");
    if (main && !main.id) main.id = "main";
    header.innerHTML = `
      <a class="skip-link" href="#main">Skip to content</a>
      <nav class="container nav" aria-label="Main">
        <a class="brand" href="${root}index.html">${ICONS.logo}<span>Tanishk Shrimal</span></a>
        <div class="nav-right">
          <ul class="nav-links" id="nav-links">
            ${NAV.map((n) => `<li><a href="${root}${n.href}"${isCurrent(n.href) ? ' aria-current="page"' : ""}>${n.label}</a></li>`).join("")}
          </ul>
          <button class="icon-btn" id="theme-toggle" type="button" aria-label="Toggle dark mode"></button>
          <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-links">${ICONS.menu}</button>
        </div>
      </nav>`;

    // Absolute href, so the link still works on pages that set a <base> (404.html)
    header.querySelector(".skip-link").href = location.href.split("#")[0] + "#main";

    const menuBtn = document.getElementById("menu-btn");
    const links = document.getElementById("nav-links");
    const setOpen = (open) => {
      links.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    menuBtn.addEventListener("click", () => setOpen(!links.classList.contains("open")));
    links.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && links.classList.contains("open")) { setOpen(false); menuBtn.focus(); }
    });
    document.addEventListener("click", (e) => {
      if (links.classList.contains("open") && !header.contains(e.target)) setOpen(false);
    });
  }

  // ----- Theme -----
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const stored = () => { try { return localStorage.getItem("theme"); } catch (e) { return null; } };
  const current = () => stored() || (media.matches ? "dark" : "light");

  function apply(theme, persist) {
    document.documentElement.dataset.theme = theme;
    if (persist) { try { localStorage.setItem("theme", theme); } catch (e) { /* ignore */ } }
    const btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.innerHTML = theme === "dark" ? ICONS.sun : ICONS.moon;
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      btn.title = btn.getAttribute("aria-label");
    }
    // Let interactive pages (plots) restyle themselves
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
  }

  apply(current(), false);
  const toggle = document.getElementById("theme-toggle");
  if (toggle) toggle.addEventListener("click", () => apply(current() === "dark" ? "light" : "dark", true));
  media.addEventListener("change", () => { if (!stored()) apply(current(), false); });

  // ----- Footer -----
  const footer = document.getElementById("site-footer");
  if (footer) {
    footer.className = "site-footer";
    footer.innerHTML = `
      <div class="container">
        <span>© ${new Date().getFullYear()} Tanishk Shrimal · Institute of Mathematical Sciences, Chennai</span>
        <span class="footer-links">
          <a href="mailto:tanishks@imsc.res.in">tanishks@imsc.res.in</a>
          ${PROFILES.map((p) => `<a href="${p.href}" target="_blank" rel="noopener">${p.label}</a>`).join("")}
        </span>
      </div>`;
  }
})();
