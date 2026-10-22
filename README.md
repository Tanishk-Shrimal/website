# Tanishk Shrimal — personal website

A plain HTML/CSS/JS site. There is no build step and nothing to install. Every page is a normal `.html` file you can open and edit, in VS Code with Claude or anywhere else.

```
index.html                      About + research (home)
publications.html               Auto-updates from INSPIRE-HEP on every page load
talks.html                      Talks & CV
projects/index.html             Landing page for interactive tools
projects/finite-volume-levels/  Example interactive app (Plotly)
assets/css/style.css            All styling; colors are tokens at the top (light + dark)
assets/js/main.js               Shared nav, footer, dark-mode toggle (edit NAV here)
assets/js/publications.js       INSPIRE fetch
assets/vendor/                  Plotly (bundled locally, no CDN needed)
404.html                        Not-found page
.nojekyll                       Tells GitHub Pages to serve files as-is
```

## Preview it locally

```bash
cd website
python3 -m http.server 8000
# open http://localhost:8000
```

(Double-clicking the HTML files also mostly works. A local server is closer to how GitHub Pages behaves, though.)

## Put it online with GitHub Pages (free)

1. **Create the repository.** On GitHub, click **New repository** and name it exactly
   `<your-username>.github.io`. Make it **Public**.
2. **Upload the files.** Either:
   - *Web upload:* on the empty repo page click **uploading an existing file**, drag in **the contents of this folder** (not the folder itself) and commit. The hidden `.nojekyll` file may not drag across, which is fine because the site works without it. Or:
   - *Git:*
     ```bash
     cd website
     git init -b main
     git add .
     git commit -m "Initial site"
     git remote add origin https://github.com/<your-username>/<your-username>.github.io.git
     git push -u origin main
     ```
3. **Turn on Pages.** In the repo, go to **Settings → Pages**, set **Source** to *Deploy from a branch*, set **Branch** to `main` and the folder to `/ (root)`, then **Save**.
4. After about a minute the site is live at `https://<your-username>.github.io`.
   From then on, every `git push` updates it automatically.

**Optional custom domain:** buy a domain (for example `tanishkshrimal.com`), enter it under Settings → Pages → Custom domain, and add the DNS records GitHub shows you. Then tick **Enforce HTTPS**.

## Things to fill in

- `assets/cv.pdf`: put your CV here. The button on *Talks & CV* already links to it.
- GitHub link: in `index.html`, search for `TODO`, put in your username and uncomment the link.
- Photo (optional): save it as `assets/photo.jpg` and swap the `TS` avatar in `index.html` (see the comment there).
- Earlier education: in `talks.html`, copy the `<li>` block under *Education & positions*.
- Slides: put them in `assets/slides/` and uncomment the *Slides* link in `talks.html`.

## Adding interactive plots and web apps later

The site is set up so each tool is a self-contained folder under `projects/`:

1. Copy `projects/finite-volume-levels/` to `projects/<new-tool>/`.
2. Edit its `index.html` and `app.js`. Keep `data-root="../../"` on `<body>` so the nav and theme still work.
3. Add a card for it in `projects/index.html`.

Which approach to use depends on the tool:

| What you want | How | Hosting |
|---|---|---|
| Interactive plots of your results (spectra, amplitudes, phase shifts) | Plotly.js (already bundled). Export your data as JSON/CSV from Python, put it next to the page and `fetch()` it. | This site |
| Plots made in Python | Save a Plotly figure as an HTML snippet (`fig.write_html(..., include_plotlyjs=False, full_html=False)`) and paste it into a page | This site |
| Run real Python (numpy/scipy) in the browser | [Pyodide](https://pyodide.org) or PyScript. Good for small calculators, e.g. evaluating a quantization condition | This site |
| A full Python dashboard (Streamlit, Dash, Panel) | Deploy it on Hugging Face Spaces or Streamlit Community Cloud, then embed it in a page with an `<iframe>` | External, free tier |
| Heavy computation or a backend | A small API (e.g. FastAPI) on Render/Fly.io, called from a page with `fetch()` | External |

Panel can also convert a dashboard to run fully in the browser (`panel convert app.py --to pyodide-worker`). The output drops straight into a `projects/` folder.

## Updating publications

There is nothing to do. `publications.js` queries INSPIRE (`a Tanishk.Shrimal.1`) every time the page loads. The papers written into `publications.html` are only a fallback in case INSPIRE is unreachable, so update them now and then.

## Changing the look

All colors live at the top of `assets/css/style.css`. There is one block for light mode and one for dark mode. Change `--accent` to change the highlight color everywhere.
# website
# website
# website
# website
# website
