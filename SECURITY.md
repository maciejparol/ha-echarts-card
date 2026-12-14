# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please do not open a public issue. Report it privately through
[the vulnerability report form](https://github.com/maciejparol/ha-echarts-card/security/advisories/new)
(**Security → Report a vulnerability**), with the steps to reproduce it and
the impact you see.

- You will get an answer within 7 days.
- A confirmed vulnerability is fixed, or mitigated, within 30 days.
- The advisory is published together with the fix, crediting you unless you
  prefer otherwise.

## What the card does

The card runs in the browser, inside the Home Assistant frontend. It reads
history and statistics through the frontend's own websocket connection and
sends nothing anywhere else. Names, states and colors shown in tooltips are
escaped.

`transform`, `data_generator` and `EVAL:` strings in `echarts_options` are
JavaScript from the dashboard's configuration, run as written, like in
apexcharts-card. Anyone who can edit a dashboard can already run code in
the browsers that open it; only add code you understand.

## Releases

Releases are built by GitHub Actions from the tagged commit. Each card file
has a build provenance attestation and an SPDX SBOM, signed with GitHub's
OIDC identity rather than a stored key:

```sh
gh attestation verify echarts-card.js --repo maciejparol/ha-echarts-card
```

Workflows use only the token of each run, read-only by default and widened
per job only as far as the job needs; actions are pinned to commits.
