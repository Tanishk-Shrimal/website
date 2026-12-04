# Tanishk Shrimal

Personal academic website of Tanishk Shrimal, a PhD student at the Institute of Mathematical Sciences, Chennai. My research focuses on lattice QCD, hadron scattering and exotic hadrons.

**[Visit the website](https://tanishk-shrimal.github.io/website/)** · [Publications](https://tanishk-shrimal.github.io/website/publications.html) · [INSPIRE-HEP](https://inspirehep.net/authors/2915230) · [ORCID](https://orcid.org/0009-0008-9568-0294)

## Interactive projects

Educational models and calculators accompany the research pages. Their assumptions and scope are documented alongside each tool.

| Project | Description |
| --- | --- |
| [How a neural network learns](https://tanishk-shrimal.github.io/website/projects/neural-network/) | Decision boundaries, hidden features, gradient descent and generalization. |
| [Learning a distribution with normalizing flows](https://tanishk-shrimal.github.io/website/projects/normalizing-flows/) | Invertible maps, density estimation and Metropolis-corrected sampling. |
| [Lüscher’s quantization condition](https://tanishk-shrimal.github.io/website/projects/luscher-qc/) | Scattering amplitudes, finite-volume spectra and bound states. |
| [From correlators to energy levels](https://tanishk-shrimal.github.io/website/projects/correlators-gevp/) | Effective masses, statistical noise and the generalized eigenvalue problem. |
| [Wilson loops and confinement](https://tanishk-shrimal.github.io/website/projects/wilson-loops/) | A two-dimensional U(1) simulation illustrating gauge invariance and the area law. |

## Local preview

The site uses HTML, CSS and JavaScript, with no build step or package installation. From the repository root, run:

```sh
python3 -m http.server 8000
```

Open [localhost:8000](http://localhost:8000) in a browser. Python is only needed to serve this local preview; the interactive calculations run in the browser.

## Repository structure

- `index.html`: research overview and recent publications.
- `publications.html`: publication list, updated from INSPIRE-HEP with a static fallback.
- `talks.html`: conference presentations and academic background.
- `projects/`: interactive tools, with an HTML page and JavaScript for each project.
- `assets/`: shared styles, navigation, publication rendering and bundled libraries.
- `404.html`: custom error page for GitHub Pages.

The site is published from the root of the `main` branch using GitHub Pages. Internal links use relative paths to support the `/website/` project URL.

## Numerical checks

The learning projects use small numerical models implemented in browser JavaScript. After starting the local preview, open [the numerical checks](http://localhost:8000/tests/learning-math.html) to verify gradients, inverse maps, likelihood training and sampling statistics.

## Acknowledgements

Interactive charts use [Plotly.js](https://github.com/plotly/plotly.js). Its license is included in [assets/vendor/PLOTLY-LICENSE.txt](assets/vendor/PLOTLY-LICENSE.txt). Publication metadata is provided by [INSPIRE-HEP](https://inspirehep.net/).
