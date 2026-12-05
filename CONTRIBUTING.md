# Contributing

Thanks for helping. The most valuable contributions are charts that look
wrong or empty, with the card's YAML and a screenshot, and configurations
from apexcharts-card that do not carry over. Questions and ideas are best
asked in [Discussions](https://github.com/maciejparol/ha-echarts-card/discussions),
so that issues stay for bugs. Everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md).

## Setup

The tools are pinned in [`mise.toml`](mise.toml) and [`.nvmrc`](.nvmrc). With
[mise](https://mise.jdx.dev):

```sh
mise install       # Node and pnpm
mise run setup     # dependencies and a first build
```

Without mise, install Node (the version in `.nvmrc`) and
[pnpm](https://pnpm.io/), then `pnpm install`.

Or skip the setup: open the repository in VS Code and choose **Reopen in
Container**, or create a GitHub Codespace. The
[development container](.devcontainer/devcontainer.json) installs the same
tools, the editor extensions and Docker.

## Everyday tasks

| Task                       |                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run demo`            | The live demo at http://localhost:8000, rebuilt on every change. The quickest way to see a change.                            |
| `pnpm run check`           | Everything CI checks: formatting, lint, types and tests.                                                                      |
| `pnpm test`                | The tests; `pnpm run coverage` with coverage.                                                                                 |
| `pnpm run format`          | Format everything with Prettier.                                                                                              |
| `pnpm run build` / `watch` | Bundle `dist/echarts-card.js` once, or on every change.                                                                       |
| `mise run dev`             | Home Assistant at http://localhost:8123 with the card, demo sensors and a dashboard of examples (**ECharts** in the sidebar). |
| `mise run screenshots`     | Take the README's screenshots from the demo.                                                                                  |
| `mise run test:docker`     | The tests in a container, with nothing installed locally.                                                                     |

`mise tasks` lists them all.

## Trying it in Home Assistant

`mise run dev` builds the card and starts Home Assistant in Docker, with
`dist/` served as `/local/echarts-card/` and the dashboard from
`dev/dashboards/echarts.yaml`. Its configuration lives in `.devhome/`
(ignored by git); the first time, create a user at http://localhost:8123.
Run `pnpm run watch` alongside and reload the page after a change. The demo
sensors need a few minutes to build some history, and an hour for
statistics.

## How the card works

| File                            |                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `src/card.ts`                   | The element: loading, live updates, the header, the chart's lifecycle.             |
| `src/config.ts`                 | Checks the YAML and fills in the defaults; errors are shown on the card.           |
| `src/data/`                     | History and statistics from the websocket, `group_by`, and what each series draws. |
| `src/options/`                  | One builder per family of chart types, turning the data into ECharts options.      |
| `src/theme.ts`, `src/format.ts` | Colors from the Home Assistant theme; numbers and dates in the user's language.    |
| `src/echarts.ts`                | The parts of ECharts that are bundled.                                             |
| `demo/`                         | The live demo, on a mocked Home Assistant.                                         |

New ECharts chart types or components have to be registered in
`src/echarts.ts`, or they are left out of the bundle. Register only what an
option builder uses: `pnpm run build` prints the size and fails past the
gzipped budget in `build.mjs`.

## Pull requests

- Branch names set the label, which sets the release notes and the version:
  `feat/…` (minor), `fix/…`, `docs/…`, `chore/…`, `breaking/…` (major).
- Add tests for new behaviour and run `pnpm run check`.
- New options go into the README's configuration reference, and into the
  demo if they show.
- Visible changes: a screenshot in light and dark themes.

## Releases

Every push to `main` updates a draft release, with the card built from that
commit, its SBOM and a provenance attestation, and notes from the merged
pull requests. Publishing the draft tags it and makes it available in HACS.
The **Screenshots** workflow (run it by hand) retakes the README's images
from the demo and proposes them in a pull request.
