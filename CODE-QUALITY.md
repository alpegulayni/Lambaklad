# GUFA static-site code checks

This repository is a static HTML/CSS/JavaScript site hosted by GitHub Pages. The workflow in `.github/workflows/code-quality.yml` runs on pushes and pull requests targeting `main`.

## Checks included

- Node.js syntax validation for every project `.js` file (excluding assets and dependencies).
- ESLint checks for undefined variables, unreachable code, duplicate keys/cases, constant conditions, and empty blocks.
- Unused variables are warnings initially so existing legacy code does not fail the first CI run.

## Run locally

```bash
npm ci
npm run lint:syntax
npm run lint
```

GitHub Pages remains a static host; these checks run in GitHub Actions and do not require a backend.
