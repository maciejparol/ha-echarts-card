# Contributing

Thanks for helping. The most valuable contributions are charts that look
wrong or empty, with the card's YAML and a screenshot. Questions and ideas
are best asked in [Discussions](https://github.com/maciejparol/ha-echarts-card/discussions),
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
| `pnpm run demo`            | The live demo at http://localhost:8000, or the next free port, rebuilt on every change. The quickest way to see a change.     |
| `pnpm run check`           | Everything CI checks: formatting, lint, types and tests.                                                                      |
| `pnpm test`                | The tests; `pnpm run coverage` with coverage.                                                                                 |
| `pnpm run format`          | Format everything with Prettier.                                                                                              |
| `pnpm run build` / `watch` | Bundle the card and its editor into `dist/` once, or on every change.                                                         |
| `mise run dev`             | Home Assistant at http://localhost:8123 with the card, demo sensors and a dashboard of examples (**ECharts** in the sidebar). |
| `mise run screenshots`     | Take the README's screenshots from the demo.                                                                                  |
| `pnpm run visual:docker`   | The visual tests, in the same Linux container as CI. `pnpm run visual:update` takes their screenshots again.                  |
| `mise run test:docker`     | The tests in a container, with nothing installed locally.                                                                     |
| `pnpm run test:ha`         | The built card in a real Home Assistant in Docker. See [Tests in Home Assistant](#tests-in-home-assistant).                   |
| `pnpm run bench`           | How long each step from the history to the chart takes. See [Performance](#performance).                                      |
| `pnpm run bench:browser`   | The card in Chromium: time to the first chart, CPU at rest, per update and per pointer move, and memory.                      |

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

| File                            |                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `src/card.ts`                   | The element: loading, live updates, the header, the chart's lifecycle.              |
| `src/config.ts`                 | Checks the YAML and fills in the defaults; errors are shown on the card.            |
| `src/data/`                     | History and statistics from the websocket, `group_by`, and what each series draws.  |
| `src/options/`                  | One builder per family of chart types, turning the data into ECharts options.       |
| `src/range.ts`                  | The presets and arrows of `range_selector`: their windows, options and texts.       |
| `src/editor.ts`, `src/form.ts`  | The visual editor: its fields, and the configuration as they show and change it.    |
| `src/theme.ts`, `src/format.ts` | Colors from the Home Assistant theme; numbers and dates in the user's language.     |
| `src/echarts.ts`                | The parts of ECharts that are bundled.                                              |
| `src/layer.ts`                  | The pointer, its dots and the pulse, over the chart so that it is not drawn again.  |
| `src/curtain.ts`                | Uncovers lines and areas when a card opens, so that they are drawn only once.       |
| `src/editor-index.ts`           | The visual editor, a file of its own that the card loads when it is edited.         |
| `ha/`                           | The tests in a real Home Assistant: how it is set up, and its dashboard.            |
| `demo/`                         | The live demo, on a mocked Home Assistant.                                          |
| `src/tools/`                    | The configuration check, also in the editor's file, the JSON schema and `llms.txt`. |

New ECharts chart types or components have to be registered in
`src/echarts.ts`, or they are left out of the bundle. Register only what an
option builder uses: `pnpm run build` prints the size and fails past the
gzipped budget in `build.mjs`.

## Generated files

`pnpm run tools` writes `bin/echarts-card-check.mjs`, `echarts-card.schema.json`,
`llms.txt` and `llms-full.txt`. Commit them: pre-commit runs the check from
the repository, and the site serves the rest. `pnpm run check` and CI fail
when one is out of date.

The schema follows the types in `src/types.ts`, so TypeScript reports an
option that it misses. Its descriptions come from the option tables in the
README, and the tests fail if an option has no row there or a row names an
option the card does not have.

## Translations

The card's own texts are in `src/locales/` and the visual editor's in
`src/locales/editor/`, a file per language, and the rest comes from Home
Assistant. To add a language, copy `en.ts` in both folders to its code, such
as `pt.ts`, translate the texts and add it to `TEXTS` in `src/localize.ts`
and `src/editor-localize.ts`.
Leave the YAML in the examples as it is: `24h`, `-1d` and `|+5|` are what the
user types. TypeScript reports a missing text, and the tests a blank one or
a changed example. Fixes to a translation are welcome from anyone who speaks
the language.

## Visual tests

Every example of the demo is compared with its screenshot in
`visual/screenshots/`, in light theme and, for a few, in dark: at a fixed
time, with reduced motion, in UTC and in English, so that only a change in
the card changes a picture. Fonts and anti-aliasing differ between systems,
so the screenshots are taken in Playwright's Linux container, the one CI
runs them in, on arm64 like CI's runner; Docker is all that is needed on an
arm64 machine, such as a Mac with Apple silicon. On x86, where Docker would
have to emulate arm64 and the browser crashes, use the **Visual baselines**
workflow instead. New examples are tested as soon as they are in
`demo/gallery.ts`.

The same run opens the demo in WebKit too, and checks that every example is
drawn, without comparing pictures.

When a test fails, CI keeps the report with the expected, actual and
differing pictures as the run's `visual-differences` artifact. If the change
is meant, take the screenshots again with `pnpm run visual:update` and
commit them, or run the **Visual baselines** workflow, which proposes them
in a pull request.

## Tests in Home Assistant

`pnpm run test:ha` starts Home Assistant in Docker, on a free port and with
nothing kept afterwards, fills it with states, statistics and an Energy
dashboard, and opens the built card in Chromium and in WebKit, the engine of
Safari and of the companion app on iOS. It checks that charts are drawn, that a
new state arrives, that the visual editor opens and that the card follows the
Energy date picker. The first time, install the browsers with
`pnpm exec playwright install chromium webkit`.

`HA_VERSION` picks the version: `current`, the default, is the one in
`compose.yaml`, `oldest` the one that `hacs.json` asks for, and anything else is
a tag of the image, such as `beta`. CI runs the oldest and the current one for
every pull request, and the beta every Thursday, in the **Home Assistant beta**
workflow. When the oldest supported version changes, change it in `hacs.json`
and in the READMEs.

## Performance

`pnpm run bench` times each step from the history to the chart's option in
Node, for a day and for a week of readings every second: reading the history,
computing a line, computing it again after a new state, and building the
chart with and without overlays. Compare its numbers before and after a
change; Vitest's module loader adds a little time of its own.

`pnpm run bench:browser` builds the card and draws it in Chromium with a
mocked Home Assistant, in nine scenarios from one line to twelve cards at
once. It prints the time to the first chart, the CPU spent loading, at rest,
per live update and per pointer move, and the memory left after garbage
collection. Name scenarios to run only those, such as
`pnpm run bench:browser B D`. Add `--gpu` to draw with the graphics card, as
browsers do on most devices; without it Chromium draws in software, which is
far slower and shows how much the chart repaints. It counts the page's main
thread only: what the browser spends on animations, such as the pulse, is in
its other processes.

With `--gpu` on an Apple silicon Mac, every scenario shows its first chart in
about 0.3 s or less, spends about 100 ms of CPU or less per update and about
5 ms per pointer move, and nothing at rest. Without it a pointer move stays
under 10 ms: nothing on the chart itself may be drawn again for it.

## Pull requests

- Branch names set the label, which sets the release notes and the version:
  `feat/…` (minor), `fix/…`, `docs/…`, `chore/…`, `breaking/…` (major).
- Add tests for new behaviour and run `pnpm run check`.
- New options go into the README's configuration reference, and into the
  demo if they show.
- Visible changes: a screenshot in light and dark themes, and the visual
  tests' screenshots taken again.

## Releases

Every push to `main` updates a draft release, with the card built from that
commit, its SBOM and a provenance attestation, and notes from the merged
pull requests. Publishing the draft tags it and makes it available in HACS.
After that a pull request sets the new version in the README's pre-commit
example; merge it.
The **Screenshots** workflow (run it by hand) retakes the README's images
from the demo and proposes them in a pull request.
