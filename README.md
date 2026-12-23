<div align="center">

<img alt="ECharts Card: charts for Home Assistant" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/hero.svg" width="100%">

# ECharts Card for Home Assistant

**Dashboard charts built on [Apache ECharts](https://echarts.apache.org).**
History and long-term statistics as glowing lines, areas, columns and min–max
bands; gauges and activity rings; donuts; hour-by-day heatmaps; calendars;
state timelines; energy flows.

[![CI](https://github.com/maciejparol/ha-echarts-card/actions/workflows/ci.yml/badge.svg)](https://github.com/maciejparol/ha-echarts-card/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/maciejparol/ha-echarts-card?sort=semver)](https://github.com/maciejparol/ha-echarts-card/releases)
[![HACS](https://img.shields.io/badge/HACS-default-41BDF5.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maciejparol&repository=ha-echarts-card&category=plugin)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2025.6%2B-18BCF2.svg)](https://www.home-assistant.io/)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/maciejparol/ha-echarts-card/badge)](https://scorecard.dev/viewer/?uri=github.com/maciejparol/ha-echarts-card)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[▶ Live demo](https://maciejparol.github.io/ha-echarts-card/)** — every chart type, running in your browser, YAML included

**In the default HACS store:** search for **ECharts Card**, no custom repository needed

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maciejparol&repository=ha-echarts-card&category=plugin)

</div>

> 🇵🇱 **Po polsku:** instrukcja jest w [README.pl.md](README.pl.md).

## Contents

- [What it does](#what-it-does)
- [Gallery](#gallery)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Chart types](#chart-types)
- [Configuration reference](#configuration-reference)
- [Visual editor](#visual-editor)
- [Checking configurations](#checking-configurations)
- [Where the data comes from](#where-the-data-comes-from)
- [Moving from apexcharts-card](#moving-from-apexcharts-card)
- [Recipes](#recipes)
- [FAQ](#faq)
- [Contributing](#contributing)

## What it does

- **Charts over time** from history, long-term statistics, attributes or your
  own JavaScript: lines, areas, columns, points, min–max bands and box plots,
  grouped, stacked or as shares of 100%, with an axis per unit.
- **Shares and levels**: donuts, pies and roses with the total in the middle,
  gauges, activity rings and radars.
- **Patterns**: hour-by-day heatmaps, calendars, histograms, time in range and
  wind roses.
- **Flows and structure**: sankeys of energy, treemaps and sunbursts of the
  house by floor and room.
- **Relations**: one sensor against another with a trend line, and any series
  against yesterday or last week with the change in the tooltip.
- **States**: timelines of who was home, lights and HVAC modes.
- **Context**: shaded periods from another entity, such as heating or cheap
  hours, reference lines, colors at thresholds, moving averages, trend lines
  and percentiles.
- **Exploring**: buttons and arrows to switch periods, zoom with pinch and
  Ctrl + scroll, a cursor and zoom shared between cards, the Energy
  dashboard's date picker, the data as a table and as CSV.
- **At home in Home Assistant**: your theme, light and dark, live; numbers,
  dates and the time zone of your profile; tap, hold and double tap actions;
  a visual editor; no motion when the system asks for less.
- **Light on Home Assistant**: new states are added as they arrive, without a
  request for each, and cards out of view wait with drawing.

## Gallery

These come from the [live demo](https://maciejparol.github.io/ha-echarts-card/),
where you can hover, zoom and copy each card's YAML.

|                                                                                                                                                                                                                    |                                                                                                                                                                                                     |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img alt="An area chart of house power with a glowing line, extremes and a pulsing latest value" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/power-light.png"> |                 <img alt="Temperature and humidity on two axes" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/climate-light.png">                 |
|                                                                                    **Live power** — area, glow, extremes, pulse                                                                                    |                                                                                       **Two units, two axes**                                                                                       |
|          <img alt="A month of outdoor temperature as a daily min–max band with the mean" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/band-light.png">          |         <img alt="CO2 that turns from green to amber to red at thresholds" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/co2-light.png">          |
|                                                                                          **Min–max band** from statistics                                                                                          |                                                                                        **Color thresholds**                                                                                         |
|                 <img alt="A donut of power by room with the total in the middle" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/donut-light.png">                 |                      <img alt="A gauge with a gradient arc" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/gauge-light.png">                       |
|                                                                                                     **Donut**                                                                                                      |                                                                                              **Gauge**                                                                                              |
|                          <img alt="Battery levels as concentric rings" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/rings-light.png">                           | <img alt="Today's energy flowing from grid and solar to the house and its loads" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/sankey-light.png"> |
|                                                                                                 **Activity rings**                                                                                                 |                                                                                      **Energy flow (sankey)**                                                                                       |
|             <img alt="Energy per hour as columns, with yesterday dashed over them" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/columns-light.png">             |                     <img alt="Power of every room on a radar" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/radar-light.png">                     |
|                                                                                             **Columns vs. yesterday**                                                                                              |                                                                                              **Radar**                                                                                              |
|     <img alt="Heat pump power against the outdoor temperature, hour by hour, with a trend line" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/xy-light.png">     |  <img alt="How warm the living room was over a week, as a share of the time" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/histogram-light.png">  |
|                                                                                                  **Correlation**                                                                                                   |                                                                                          **Distribution**                                                                                           |
|           <img alt="The share of the day CO2 and humidity spent in each range" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/time-in-range-light.png">           |           <img alt="Where the wind blew from over a week, and how hard" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/wind-light.png">            |
|                                                                                                 **Time in range**                                                                                                  |                                                                                            **Wind rose**                                                                                            |
|    <img alt="The house's power by floor and room, with what no meter covers left as other" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/treemap-light.png">     |      <img alt="Power by floor and room as rings, from the house outwards" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/sunburst-light.png">      |
|                                                                                                    **Treemap**                                                                                                     |                                                                                            **Sunburst**                                                                                             |

<img alt="A week of energy as an hour-by-day heatmap" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/heatmap-light.png">

<img alt="A timeline of who was home, a light and a heat pump's modes" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/timeline-light.png">

<img alt="Half a year of daily energy as a calendar" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/calendar-light.png">

<img alt="A room's temperature with the hours the heat pump was heating shaded in, and the target as a line" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/marks-light.png">

<img alt="A week outdoors with its daily moving average, the trend and the range of the middle 80%" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/overlays-light.png">

<img alt="Each day's outdoor temperature as a box: the middle half, the median and the extremes" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/boxplot-light.png">

<img alt="Today's and tomorrow's hourly electricity prices colored by level, with the current hour marked" src="https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/docs/images/screenshots/prices-light.png">

## Installation

You need Home Assistant 2025.6 or newer. On 2025.6 the visual editor shows
the series as YAML; 2025.7 and later give each series its own form.

The card runs in browsers from 2022 on: Chrome and Edge 93, Firefox 92,
Safari 15.4. The companion app on iPhone and iPad draws with the system's
Safari engine, so it needs iOS or iPadOS 15.4; on Android it uses the system
WebView, which the Play Store keeps up to date. Older devices, such as an iPad
that stays on iOS 12, can't run it.

### HACS (recommended)

The card is in the default [HACS](https://hacs.xyz) store, so there is no
repository to add by hand.

1. In HACS, search for **ECharts Card**, or click the **Open in HACS** button
   above.
2. Open the card and click **Download**.
3. Reload the browser. HACS adds the dashboard resource itself.

### Manually

1. Download `echarts-card.js` and `echarts-card-editor.js` from the
   [latest release](https://github.com/maciejparol/ha-echarts-card/releases/latest)
   into `config/www/`. The second file is the visual editor, loaded only when
   you edit a card.
2. In **Settings → Dashboards → ⋮ → Resources**, add `/local/echarts-card.js`
   as a **JavaScript module**. The editor needs no resource of its own.
3. Reload the browser.

Every release is built by GitHub Actions from the tagged commit, with a
[build provenance attestation](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations)
and an SPDX SBOM. To check a download:

```sh
gh attestation verify echarts-card.js --repo maciejparol/ha-echarts-card
```

## Quick start

Add a card, pick **ECharts Card**, or paste:

```yaml
type: custom:echarts-card
title: House power
graph_span: 24h
series:
  - entity: sensor.power
    type: area
    show:
      extremas: true
  - entity: sensor.solar_power
    type: area
    color: "#F59E0B"
```

The header shows each series' latest value and how it changed over the
window; click a value, a slice or a ring to open the entity. Lines grow live
as states change, and the window slides with the clock.

With many series, `header: { mode: table }` gives each a row instead of a
large value, `mode: compact` puts names and values side by side, and
`size: small` makes all of it smaller.

## Chart types

Set `chart_type`. Every type takes the same `series` list.

| `chart_type`           | Shows                                      | Each series gives           | Notes                                                                 |
| ---------------------- | ------------------------------------------ | --------------------------- | --------------------------------------------------------------------- |
| `line` (default)       | Values over time                           | Its history or statistics   | Series `type`: `line`, `area`, `column`, `scatter`, `band`, `boxplot` |
| `donut`, `pie`, `rose` | Shares of a whole                          | One value                   | The donut shows the total in the middle                               |
| `gauge`                | One gauge, or rings for several            | One value                   | `min`, `max` and `color_threshold` per series                         |
| `radar`                | Values around a circle                     | One value                   | Shared scale, or `max` per series                                     |
| `heatmap`              | A value per hour of every day              | Hourly statistics           | Chosen automatically; `graph_span` 7d by default                      |
| `calendar`             | A value per day, like a contribution graph | Daily statistics            | `graph_span` 365d by default                                          |
| `timeline`             | States as colored bars                     | Its history, as text        | For binary sensors, lights, climate, persons…                         |
| `sankey`               | Flows between nodes                        | One value: the flow into it | `source` names the node it flows from                                 |
| `xy`                   | One value against another                  | Hourly statistics           | The first series is the x-axis; a trend line for the rest             |
| `histogram`            | How often each value occurred              | Its history                 | As a share of the time; `bin_size` sets the bars' width               |
| `time_in_range`        | The time between thresholds                | Its history                 | A bar per series, split by its `color_threshold`                      |
| `wind_rose`            | Where the wind blew from, and how hard     | Its history                 | The first series is the direction, the second the speed               |
| `treemap`, `sunburst`  | Parts of parts of a whole                  | One value                   | `source` names the group a series belongs to                          |

"One value" is the current state, or an `aggregate` of the window such as
`max` or `delta` (see below). `radialBar` is another name for `gauge`, and
`scatter` is `line` with scatter series.

### Gauge and rings

```yaml
type: custom:echarts-card
chart_type: gauge
series:
  - entity: sensor.cpu
    name: Processor
    max: 100
    color_threshold:
      - { value: 0, color: "#10B981" }
      - { value: 60, color: "#F59E0B" }
      - { value: 85, color: "#EF4444" }
```

With several series, the gauge becomes concentric rings with their values
in a legend.

### Hour-by-day heatmap

```yaml
type: custom:echarts-card
title: Energy by hour
chart_type: heatmap
graph_span: 7d
span:
  end: day
series:
  - entity: sensor.energy
```

Heatmaps and calendars load long-term statistics by themselves: the hourly
or daily **change** of totals such as energy meters, and the **mean** of
measurements such as temperatures. Entities without statistics fall back to
their history. Each draws one series: another series in the same card is an
error, unless it is only in the header (`show: { in_chart: false }`).

### State timeline

```yaml
type: custom:echarts-card
title: At home
chart_type: timeline
graph_span: 24h
series:
  - entity: person.anna
    state_colors: { home: "#3B82F6" }
  - entity: light.living_room
  - entity: climate.heat_pump
    attribute: hvac_action
    state_colors: { heating: "#EF4444", idle: "var(--disabled-color)" }
```

"On" states take the series' color, "off" states a faint grey, others a
color of their own. States are shown in your language.

### Energy flow

```yaml
type: custom:echarts-card
title: Energy today
chart_type: sankey
series:
  - entity: sensor.grid_energy_today
    name: House
    source: Grid
  - entity: sensor.solar_energy_today
    name: House
    source: Solar
  - entity: sensor.heat_pump_energy_today
    source: House
  - entity: sensor.ev_charger_energy_today
    source: House
```

Each series is a flow from `source` into the node with the series' name. A
node that nothing flows through is left out until something does. To leave out
small flows too, set the smallest one to show, such as `min_flow: 0.1`.

A negative value is drawn by its size, in the same direction. For a battery
whose power is negative while it charges, add a series for each direction; the
one at zero is left out:

```yaml
series:
  - entity: sensor.battery_power
    name: House
    source: Battery
    transform: return Math.max(x, 0);
  - entity: sensor.battery_power
    name: Battery
    source: House
    transform: return Math.max(-x, 0);
```

#### From the Energy dashboard

```yaml
type: custom:echarts-card
title: Energy
energy_dashboard: true
```

The card reads what you set up in **Settings → Dashboards → Energy** and draws
it for today: the grid, solar panels and batteries on one side, and what you
return, store and use on the other. Every device gets a flow of its own, under
the device that includes it if you chose one. What no device measured is
**Untracked**, and beyond the 20 largest devices the rest is one flow. No
`series` are needed; if there are any, they are not used.

Energy is divided between the flows the way Home Assistant does it, from
hourly statistics, or daily and monthly ones for longer windows. So the last
hour shows only once it is over. Gas and water are left out.

For another window, set `graph_span` and `span`, or let buttons change it:

```yaml
type: custom:echarts-card
energy_dashboard: true
min_flow: 0.1
range_selector:
  navigation: true
  presets: [today, this_week, this_month, this_year]
```

On an Energy dashboard, `energy_date_selection: true` follows its date picker
instead.

### Correlation

```yaml
type: custom:echarts-card
title: Heating curve
chart_type: xy
graph_span: 14d
series:
  - entity: sensor.outdoor_temperature # the x-axis
  - entity: sensor.heat_pump_power
```

Each series after the first is drawn against it: a point for every hour,
from long-term statistics, with a straight line fitted through them. Its
tooltip gives the slope, such as −105 W/°C, and R², how well the line fits
(1 is perfectly). Entities without statistics are paired by their history,
each value with the first series' value at that moment. `trendline: false`
leaves the line out.

### Distribution and time in range

```yaml
type: custom:echarts-card
title: Air today
chart_type: time_in_range
series:
  - entity: sensor.co2
    color_threshold:
      - { value: 0, color: "#10B981", name: Good }
      - { value: 800, color: "#F59E0B", name: Fair }
      - { value: 1100, color: "#EF4444", name: Poor }
```

Both count time, not readings: a value that held for an hour weighs as much
as an hour of values reported every minute. A `histogram` splits the values
into about 14 bars of a round width, or `bin_size` wide, colored by
`color_threshold` when there is one. `time_in_range` needs a
`color_threshold`; each range is named by its `name`, or by its edges.

### Treemap and sunburst

```yaml
type: custom:echarts-card
title: Where the power goes
chart_type: treemap # or sunburst
series:
  - entity: sensor.house_power
    name: House
  - entity: sensor.kitchen_power
    source: [House, Ground floor]
  - entity: sensor.office_power
    source: [House, First floor]
```

`source` names the group a series belongs to: a series' name, or a group of
its own, such as a floor without a meter. A list names the groups from the
top down. The same name can stand in two places, such as a bathroom on each
floor: `source: [First floor, Bathroom]` says which one. When a series
measures more than the series inside it, the rest is shown as **Other**.
The sunburst shows the total in the middle.

### Wind rose

```yaml
type: custom:echarts-card
title: Wind
chart_type: wind_rose
graph_span: 7d
series:
  - entity: sensor.wind_direction # degrees, or N, NNE, NE…
  - entity: sensor.wind_speed
```

The share of the time the wind blew from each of 16 directions, split into
five speeds of a round width, or into the ranges of the speed's
`color_threshold`. Without a speed, only the directions are counted. For a
weather entity, use `attribute: wind_bearing` and `attribute: wind_speed`.

## Configuration reference

Durations are written as `90s`, `30min` (or `30m`), `6h`, `2d`, `1w`,
`1month`, `1y`, and combined, as in `1h30min`. Months and years are those of
the calendar: `1month` from 1 February ends on 1 March, and `1y` covers a
leap year too. For a fixed length, write days, such as `30d`. Colors are any
CSS color or a theme variable such as `var(--red-color)`.

### Card

| Option                                           | Default           | Description                                                                                                                                                                                 |
| ------------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`                                          |                   | The card's title.                                                                                                                                                                           |
| `chart_type`                                     | `line`            | See [chart types](#chart-types).                                                                                                                                                            |
| `graph_span`                                     | `24h`             | How much time the chart shows.                                                                                                                                                              |
| `span.start`                                     |                   | Start at the beginning of the current `minute`, `hour`, `day`, `week`, `month` or `year`. Weeks start on the day set in your Home Assistant profile; `isoWeek` always starts on Monday.     |
| `span.end`                                       |                   | End at the end of the current one of those. Use `start` or `end`, not both.                                                                                                                 |
| `span.offset`                                    |                   | Move the whole window, e.g. `-1d` for yesterday.                                                                                                                                            |
| `range_selector.presets`                         |                   | Buttons to switch the chart between periods, such as `[today, this_week, this_month]`. See [switching periods](#switching-periods).                                                         |
| `range_selector.default`                         | the first preset  | The name of the preset shown first.                                                                                                                                                         |
| `range_selector.navigation`                      | `false`           | `true`: arrows to the period before and after, with what is shown between them. See [switching periods](#switching-periods).                                                                |
| `range_selector.step`                            | the `graph_span`  | With `navigation`: how far the arrows go, such as `1d`.                                                                                                                                     |
| `range_selector.show_range`                      | `true`            | With `navigation`: the text between the arrows.                                                                                                                                             |
| `range_selector.max`                             | `0`               | With `navigation`: how many steps past now the arrows may go, such as for forecasts.                                                                                                        |
| `range_selector.type`                            | `buttons`         | `buttons` or `dropdown`.                                                                                                                                                                    |
| `range_selector.position`                        | `top`             | `top`: above the chart, `header`: next to the title, or `bottom`: below the chart.                                                                                                          |
| `range_selector.align`                           | `end`             | Where the presets go: `start`, `center` or `end`.                                                                                                                                           |
| `range_selector.adapt_period`                    | `true`            | In line charts, the built-in presets give series with `statistics` or `group_by` buckets to suit the period.                                                                                |
| `range_selector.shared`                          | `false`           | Share the period with the cards of the same `group`. See [one period for many cards](#one-period-for-many-cards).                                                                           |
| `update_interval`                                | `15min`           | How often to load what was recorded since. New states are added live in between, so it matters most for statistics and generators.                                                          |
| `height`                                         | depends           | In pixels, or any CSS length. In sections dashboards the card also follows the rows you give it.                                                                                            |
| `renderer`                                       | `canvas`          | `canvas`, or `svg` for crisper text on some screens.                                                                                                                                        |
| `colors`                                         | built in          | A list of colors for the series, in order.                                                                                                                                                  |
| `series`                                         | **required**      | The [series](#series).                                                                                                                                                                      |
| `all_series_config`                              |                   | Options applied to every series, unless the series sets its own.                                                                                                                            |
| `yaxis`                                          | one per unit      | The [y-axes](#y-axes).                                                                                                                                                                      |
| `stacked`                                        | `false`           | Stack the series that have no `stack` of their own: columns on columns, areas on areas and lines on lines, each unit by itself.                                                             |
| `stack_type`                                     | `normal`          | `percent` (or `100%`): each stack as shares of its whole, on an axis from 0 to 100%.                                                                                                        |
| `mark_areas`                                     |                   | Periods to shade in, from another entity. See [marks](#marked-periods-and-reference-lines).                                                                                                 |
| `mark_lines`                                     |                   | Horizontal lines at a value or at an entity's state. See [marks](#marked-periods-and-reference-lines).                                                                                      |
| `header.show`                                    | auto              | Shown when there is a title or states to show.                                                                                                                                              |
| `header.title`                                   | `title`           |                                                                                                                                                                                             |
| `header.standard_format`                         | `false`           | The title, not the values, as on Home Assistant's own cards: larger, and as your theme styles it.                                                                                           |
| `header.mode`                                    | `stacked`         | `stacked`: the name under a large value, `compact`: both on one line, or `table`: a row for each series.                                                                                    |
| `header.size`                                    | `medium`          | The title and the values `small`, `medium` or `large`. With `standard_format`, the title keeps its own size.                                                                                |
| `header.show_states`                             | `true` for `line` | Each series' value in the header.                                                                                                                                                           |
| `header.colorize_states`                         | `true`            | Values in the series' color.                                                                                                                                                                |
| `header.show_trend`                              | auto              | How much the value changed over the window: ▲ 1.2 °C. With `compare`, against the same moment of the earlier period; `window` keeps to the window. Shown unless `header.mode` is `compact`. |
| `show.legend`                                    | auto              | Shown for more than one series.                                                                                                                                                             |
| `show.zoom`                                      | `false`           | `true`: zoom with pinch or Ctrl + scroll and drag to pan. `slider`: also a slider below. Draws every point, for zooming in.                                                                 |
| `show.now_marker`                                | auto              | A line at the current time; shown when the window reaches into the future.                                                                                                                  |
| `show.toolbox`                                   | `false`           | Buttons to zoom, reset, save the chart as an image, show its data as a table and download it as CSV.                                                                                        |
| `show.grid_lines`                                | `true`            |                                                                                                                                                                                             |
| `show.stack_total`                               | `true`            | A **Total** row for each stack in the tooltip.                                                                                                                                              |
| `show.background`                                | `true`            | `false` takes the card's background, border and shadow away, so the chart sits on the dashboard itself.                                                                                     |
| `effects.glow`                                   | `true`            | A soft glow under lines and rings.                                                                                                                                                          |
| `effects.gradient`                               | `true`            | Gradient fills; flat colors otherwise.                                                                                                                                                      |
| `effects.pulse`                                  | `true`            | A pulse at the latest value of lines; a still dot with reduced motion.                                                                                                                      |
| `effects.animation`                              | `true`            | Off by itself, with the pulse, when the system asks for reduced motion.                                                                                                                     |
| `effects.live_animation`                         | `false`           | Lines, columns and gauges glide to each new value instead of being drawn there at once. Smoother, but [heavier for the processor](#faq).                                                    |
| `hours_12`                                       | your profile      | Force a 12- or 24-hour clock.                                                                                                                                                               |
| `group`                                          |                   | Cards with the same `group` share their cursor and zoom: hover one and the others show the same moment. They can share [their period](#one-period-for-many-cards) too.                      |
| `energy_date_selection`                          | `false`           | On an Energy dashboard, show the period picked in its date picker instead of `graph_span`. See [below](#on-the-energy-dashboard).                                                           |
| `collection_key`                                 | the dashboard's   | The date picker to follow, when it has a `collection_key` of its own: the same one as on the picker.                                                                                        |
| `tap_action`, `hold_action`, `double_tap_action` | more info         | [Actions](https://www.home-assistant.io/dashboards/actions/) for the title, and for every series that sets none of its own.                                                                 |
| `bin_size`                                       | auto              | Histograms: the width of each bar, in the series' unit.                                                                                                                                     |
| `min_flow`                                       | `0`               | Sankeys: leave out flows smaller than this, in the series' unit.                                                                                                                            |
| `energy_dashboard`                               | `false`           | Sankeys: draw the sources and devices of the Energy dashboard instead of `series`. See [below](#from-the-energy-dashboard).                                                                 |
| `echarts_options`                                |                   | Any [ECharts option](https://echarts.apache.org/en/option.html), merged over the card's. See [below](#echarts_options).                                                                     |

### Switching periods

```yaml
type: custom:echarts-card
title: Energy used
range_selector:
  default: this_week
  navigation: true
  presets:
    - today
    - this_week
    - name: this_month
      icon: mdi:calendar-month
    - name: this_year
      config:
        title: Energy this year
series:
  - entity: sensor.energy
    type: column
    statistics: { type: change }
```

The built-in presets take the place of the card's `graph_span` and `span`:

| Preset                                                | Shows                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------ |
| `today`, `this_week`, `this_month`, `this_year`       | The whole day, week, month or year; what is still to come is empty |
| `yesterday`, `last_week`, `last_month`, `last_year`   | The one before                                                     |
| `last_` and a duration, such as `last_24h`, `last_7d` | As much time, up to now                                            |
| `calendar`                                            | Any days you pick; before that, the card's own window              |

Weeks start on the first day of the week in your Home Assistant profile.
Weekly long-term statistics always start on Monday.

In line charts they also set `statistics.period` and `group_by.duration` of
the series that have them: 5 minutes for up to 6 hours, an hour for up to
2 days, a day for up to 2 months, and a month beyond. `adapt_period: false`
leaves them as they are.

A preset can also be a mapping:

| Key           | Description                                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | A built-in preset to start from, or a name of your own for the card as it is.                                                                                  |
| `label`       | The text of the button. Built-in presets have one in your language.                                                                                            |
| `icon`        | An icon for the button instead of the text.                                                                                                                    |
| `range_label` | The text between the arrows, with the start of the period in braces, as in `Week {W}`, or a function of its start and end as `EVAL:(start, end, hass) => "…"`. |
| `config`      | The options of the card to change. Lists and `span` replace the card's; the rest is merged into it.                                                            |

In a `range_label`, what is in braces becomes the date and the rest stays as
you wrote it: `Week {W}, {YYYY}` gives "Week 49, 2026". Braces take the letters
of moment.js, one or several: `YYYY`, `YY`, `Q`, `MMMM` to `M`, `DD`, `D`,
`dddd`, `ddd`, `WW`, `W`, `HH`, `H`, `hh`, `h`, `mm`, `m`, `A`, `a`, `L`, `LL`
and `ll`, as in `{D MMMM}`. A text that starts with a brace needs quotes in
YAML: `"{YYYY}"`. Patterns without braces, such as `[Week] W`, still work.

Under `config`, `all_series_config` goes over every series, and `series`
changes single ones, picked by `entity` (and `attribute`) or by `index`,
where `0` is the first:

```yaml
range_selector:
  presets:
    - name: Live
    - name: this_year
      label: 12 months
      range_label: "{YYYY}"
      config:
        all_series_config: { type: column }
        series:
          - entity: sensor.energy
            color: "#F59E0B"
          - index: 1
            show: { in_chart: false }
```

With `navigation`, the arrows go one period back or forth, by the calendar:
from March to February, whatever their length. Click the text between them,
or the preset once more, to come back to now. `step`, `show_range` and `max`
change how they work, and stay in place when `navigation` is `false`:

```yaml
range_selector:
  navigation: true
  step: 1d
  show_range: false
  max: 2
  presets: [last_24h, last_7d]
```

Written under `navigation`, as in `navigation: { step: 1d }`, they work too.

A period that has ended is loaded once and then left as it is, and donuts and
gauges show the last value in it. The card opens on its default again when
the page is reloaded.

To follow the date picker of Home Assistant's Energy dashboard instead, use
[`energy_date_selection`](#on-the-energy-dashboard). One card takes one or
the other.

### One period for many cards

Cards with the same `group` share a period when their `range_selector` has
`shared: true`; cards in the group without a `range_selector` follow. A card
without `series` is a bar of its own that drives the others:

```yaml
type: custom:echarts-card
group: energy
range_selector:
  presets: [today, this_week, this_month, calendar]
  navigation: true
---
type: custom:echarts-card
group: energy
series:
  - entity: sensor.energy
    type: column
    statistics: { type: change }
```

A `range_selector` that is not shared keeps its own period, and cards with
`energy_date_selection` keep to the Energy dashboard's. The options in a
preset's `config` stay with the card they are written in, except its
`graph_span` and `span`.

### Series

| Option                                           | Default           | Description                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity`                                         | **required**      | An entity, or a [statistic without one](#statistics-without-an-entity), such as `opower:energy`. Not with a `formula`.                                                                                                                                                                                          |
| `formula`                                        |                   | Instead of an `entity`: a [calculation from other series](#calculations-between-series), such as `energy * price`.                                                                                                                                                                                              |
| `id`                                             |                   | A name for this series in formulas: one word, such as `price`.                                                                                                                                                                                                                                                  |
| `name`                                           | friendly name     | A text, or parts as in Home Assistant's own cards, e.g. `[{ type: area }, { type: entity }]`. See [names](#names-from-home-assistant).                                                                                                                                                                          |
| `attribute`                                      |                   | Show an attribute instead of the state.                                                                                                                                                                                                                                                                         |
| `type`                                           | `line`            | `line`, `area`, `column`, `scatter`, `band` (minimum to maximum, from statistics) or `boxplot` (a box per day, or per `group_by.duration`).                                                                                                                                                                     |
| `curve`                                          | `smooth`          | `smooth`, `straight` or `stepline`.                                                                                                                                                                                                                                                                             |
| `color`                                          | palette           | Any CSS color, `var(--…)`, or a Home Assistant color name such as `red` or `primary`, as the color picker gives.                                                                                                                                                                                                |
| `opacity`                                        |                   | Of areas, columns and bands.                                                                                                                                                                                                                                                                                    |
| `stroke_width`                                   | `2`               |                                                                                                                                                                                                                                                                                                                 |
| `stroke_dash`                                    | `0`               | Dash a line or the edge of an area: how long the dashes and the gaps are, e.g. `5`, or a list of both, e.g. `[8, 4]`. See [recipes](#dashed-and-dotted-lines).                                                                                                                                                  |
| `stack`, `stack_group`                           |                   | Series with the same `stack` are stacked, each point on the time it belongs to; see `stacked` and `stack_type`. `stack_group` is another name for it.                                                                                                                                                           |
| `unit`                                           | the entity's      |                                                                                                                                                                                                                                                                                                                 |
| `yaxis_id`                                       |                   | The `id` of the y-axis to use.                                                                                                                                                                                                                                                                                  |
| `offset`                                         |                   | Shift this series in time, e.g. `-1d` to compare with yesterday.                                                                                                                                                                                                                                                |
| `compare`                                        |                   | Add this series from earlier, dashed: `1d`, `1w`, or `1span` for the period before the one shown. Or `{ offset, name, color }`, or a list of them. The header and the tooltip tell the change. See [recipes](#today-against-yesterday). Charts over time only.                                                  |
| `upper`                                          |                   | Fill a [band up to another entity](#a-band-between-two-entities), or `{ entity, attribute }`. Charts over time only.                                                                                                                                                                                            |
| `tap_action`, `hold_action`, `double_tap_action` | the card's        | [Actions](https://www.home-assistant.io/dashboards/actions/) for the series' value in the header and its data in the chart.                                                                                                                                                                                     |
| `group_by.func`                                  | `avg`             | `avg`, `min`, `max`, `first`, `last`, `sum`, `median`, `delta`, `diff`, `count`, `time_avg` or `increase`. See [below](#averages-over-time-and-counters).                                                                                                                                                       |
| `group_by.duration`                              | `1h`              | The length of each group. Whole days, months and years follow the calendar, so a day stays midnight to midnight when the clocks change.                                                                                                                                                                         |
| `group_by.fill`                                  | `last`            | Empty groups: `last` value, `zero` or `null` (a gap, quoted or not). Sums and counts fill with zero.                                                                                                                                                                                                            |
| `statistics`                                     |                   | Use long-term statistics: `true`, or `type` (`mean`, `min`, `max`, `sum`, `state`, `change`), `period` (`5minute`, `hour`, `day`, `week`, `month`) and `align` (`start`, `middle`, `end`). Without it, a line chart starts with them where the history does not reach. See [below](#where-the-data-comes-from). |
| `history_only`                                   | `false`           | `true`: draw only what the recorder keeps, without starting with statistics, and leave the `statistics` of the series unused. Bands and statistics without an entity need theirs and ignore it.                                                                                                                 |
| `transform`                                      |                   | JavaScript turning each state `x` into a number, with `hass` and `entity` at hand: `return x === "on" ? 1 : 0;`                                                                                                                                                                                                 |
| `forecast`                                       |                   | The forecast of a weather entity: `hourly`, `daily` or `twice_daily`. Draws the `temperature`, or another `attribute` of it. See [recipes](#a-weather-forecast).                                                                                                                                                |
| `data_generator`                                 |                   | JavaScript returning the points instead of the history. See [recipes](#points-from-javascript-with-data_generator).                                                                                                                                                                                             |
| `data_attribute`                                 |                   | Read the points from a list in this attribute, or in several, such as `[raw_today, raw_tomorrow]`. See [recipes](#dynamic-electricity-prices).                                                                                                                                                                  |
| `data_keys`                                      | found             | The keys of the time and the value in each item of that list: `{ time: start, value: price }`.                                                                                                                                                                                                                  |
| `invert`                                         | `false`           | Negate the values.                                                                                                                                                                                                                                                                                              |
| `float_precision`                                | the entity's      | Decimals shown.                                                                                                                                                                                                                                                                                                 |
| `color_threshold`                                |                   | A list of `{ value, color }`: the color from each value up. An `entity` instead of the `value` follows [another entity](#colors-that-follow-another-entity). A `name` names the range for time in range.                                                                                                        |
| `aggregate`                                      | latest            | The one value of donuts, gauges, radars, sankeys and the header: any `group_by` function, over the window.                                                                                                                                                                                                      |
| `min`, `max`                                     | `0`, `100`        | The range of gauges and radars. An entity instead of a number follows it, see [below](#a-gauge-whose-range-follows-an-entity).                                                                                                                                                                                  |
| `source`                                         |                   | Sankeys: the node this series flows from. Treemaps and sunbursts: the group it belongs to, or a list of groups from the top down.                                                                                                                                                                               |
| `state_colors`                                   |                   | Timelines: a color per state.                                                                                                                                                                                                                                                                                   |
| `extend_to`                                      | `now`             | Draw the last state until `now`, the `end` of the window, or not (`false`).                                                                                                                                                                                                                                     |
| `trendline`                                      | `true` for `xy`   | A straight line fitted through the points; over time, labelled with how fast the value changes: ▲ 0.2 °C/d.                                                                                                                                                                                                     |
| `moving_average`                                 |                   | A smooth line of the average over the time before each point, e.g. `24h`; the series fades behind it.                                                                                                                                                                                                           |
| `percentiles`                                    |                   | Lines at these percentiles of the window, e.g. `[10, 50, 90]`, with the range between the outer ones shaded.                                                                                                                                                                                                    |
| `show.in_header`                                 | `true` for `line` |                                                                                                                                                                                                                                                                                                                 |
| `show.in_chart`                                  | `true`            | `false` keeps a series in the header only.                                                                                                                                                                                                                                                                      |
| `show.in_legend`                                 | `true`            |                                                                                                                                                                                                                                                                                                                 |
| `show.in_tooltip`                                | `true`            | `false` leaves the series out of the tooltip. Charts over time only.                                                                                                                                                                                                                                            |
| `show.hidden_by_default`                         | `false`           | `true` hides the series until its name in the legend is clicked.                                                                                                                                                                                                                                                |
| `show.weather_icons`                             | `false`           | For a [forecast](#a-weather-forecast): a row of weather icons above the chart.                                                                                                                                                                                                                                  |
| `show.legend_value`                              | `false`           | The latest value next to the name in the legend.                                                                                                                                                                                                                                                                |
| `show.extremas`                                  | `false`           | Mark the minimum and the maximum, with their values kept inside the plot. `min` or `max` marks only that one; `time`, `min+time` and `max+time` add when it was.                                                                                                                                                |
| `show.datalabels`                                | `false`           | Write every value on the chart.                                                                                                                                                                                                                                                                                 |
| `show.pulse`                                     | `effects.pulse`   |                                                                                                                                                                                                                                                                                                                 |
| `show.header_stats`                              |                   | Values over the window under the state in the header: any of `min`, `max`, `avg`, `time_avg`, `median`, `sum`, `diff`, `range`, or a percentile such as `p95`. Bands have `min`, `max` and `range`.                                                                                                             |
| `show.chart_stats`                               |                   | Lines across the chart at any of `min`, `max`, `avg`, `time_avg`, `median`, or a percentile such as `p95`. Not for stacks, bands and box plots.                                                                                                                                                                 |
| `echarts`                                        |                   | ECharts options for this series only, e.g. `{ markArea: … }`.                                                                                                                                                                                                                                                   |

### Averages over time and counters

Many sensors report when their value changes, not at even intervals. `avg`
counts every state the same, so a minute with sixty states weighs as much as
an hour with sixty. `time_avg` weighs each state by how long it lasted, as
Home Assistant's long-term statistics do, and leaves out the time an entity
was unavailable.

`delta` is the last value less the first, `diff` the last less the one before
the group. Both go wrong when a counter starts again from zero, such as a
daily energy meter. `increase` adds up what the counter gained, through its
resets: a drop of more than 10% is a reset, a smaller one is taken off.

```yaml
series:
  - entity: sensor.power
    group_by: { func: time_avg, duration: 1h }
  - entity: sensor.energy_today
    type: column
    group_by: { func: increase, duration: 1h }
```

### Names from Home Assistant

A name can be put together from what Home Assistant knows about the entity,
in the same format as in its own cards. It then follows when you rename the
entity or move it to another area:

```yaml
all_series_config:
  name:
    - type: area
    - type: entity
series:
  - entity: sensor.living_room_temperature
  - entity: sensor.bedroom_temperature
    name:
      - type: text
        text: Upstairs
      - type: area
```

The parts are `entity`, `device`, `parent_device`, `area`, `floor` and
`text`, joined with a space; those an entity does not have are left out.
`mark_areas` and `mark_lines` take such names too. This needs Home Assistant
2025.11 or later; before that, the card shows the friendly name.

### Y-axes

Without `yaxis`, each unit gets its own axis, alternating left and right.
To set them yourself:

```yaml
yaxis:
  - id: power
    min: 0
    max: "~3000" # 3000, unless the data go higher
    decimals: 0
  - id: price
    opposite: true
    min: "|-0.05|" # 0.05 below the lowest value
    name: PLN/kWh
series:
  - entity: sensor.power
    yaxis_id: power
  - entity: sensor.energy_price
    yaxis_id: price
```

| Option         | Description                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | What series refer to in `yaxis_id`.                                                                                                                                                      |
| `min`, `max`   | A number; `~N`, which the data may go past; `\|+N\|` or `\|-N\|`, that far beyond the data; an entity with the number, such as `input_number.limit` or `~input_number.limit`; or `auto`. |
| `decimals`     | Of the labels.                                                                                                                                                                           |
| `opposite`     | On the right.                                                                                                                                                                            |
| `log`          | A logarithmic scale.                                                                                                                                                                     |
| `name`, `unit` | The axis title.                                                                                                                                                                          |
| `show`         | `false` hides the axis.                                                                                                                                                                  |

### Marked periods and reference lines

On charts over time, shade in when something else was going on, and draw
the levels that matter:

```yaml
mark_areas:
  - entity: climate.heat_pump
    attribute: hvac_action
    state: heating
    name: Heating
    color: "#EF4444"
  - entity: sensor.electricity_price
    below: 0.4
    name: Cheap
    color: "#10B981"
mark_lines:
  - entity: climate.living_room
    attribute: temperature
    name: Target
  - value: 25
    name: Too warm
    color: "#EF4444"
series:
  - entity: sensor.living_room_temperature
```

Each area is in the legend, where a click hides it, and the tooltip says
which areas the cursor is in. Lines follow their entity live and sit on the
axis of their unit, or of one it converts to: a limit in W is drawn at its
place on a chart in kW. The axis stretches to show them unless its `min` and
`max` are fixed.

| Option                         | Description                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `mark_areas[].entity`          | The entity whose history marks the periods.                                       |
| `mark_areas[].attribute`       | Its attribute instead of its state.                                               |
| `mark_areas[].state`           | One state or a list. Without it, active states count: `on`, `home`, `heating`, …. |
| `mark_areas[].above`, `.below` | Numeric states past these instead.                                                |
| `mark_areas[].name`, `.color`  | Its name in the legend and the tooltip, and its color.                            |
| `mark_lines[].value`           | A fixed value.                                                                    |
| `mark_lines[].entity`          | Or an entity's state, as it is now.                                               |
| `mark_lines[].attribute`       | Its attribute instead, e.g. a thermostat's `temperature`.                         |
| `mark_lines[].name`, `.color`  | The label, which ends with the value.                                             |
| `mark_lines[].yaxis_id`        | The axis; by default the one of the entity's unit, or the first.                  |
| `mark_lines[].extend_to`       | Draw the line to the `end` of the window (default), or until `now`.               |

### echarts_options

Anything the card does not cover, ECharts probably does. `echarts_options`
is merged over what the card builds: objects key by key, lists item by item
(so `series: [{…}]` changes the first series). Strings starting with
`EVAL:` become JavaScript, for formatters:

```yaml
echarts_options:
  grid: { left: 40 }
  yAxis:
    - axisLabel:
        formatter: "EVAL:(value) => value / 1000 + ' kW'"
  series:
    - markArea:
        itemStyle: { color: "rgba(239, 68, 68, 0.08)" }
        data:
          - - { yAxis: 25 }
            - { yAxis: 40 }
```

Per series, the same goes into `echarts:`.

The buttons of `show.toolbox` move the same way. Below the chart, with room
left for them:

```yaml
show: { toolbox: true }
echarts_options:
  toolbox: { top: auto, bottom: 0 }
  grid: { top: 12, bottom: 52 }
```

On the left: `toolbox: { left: 0, right: auto }`.

## Visual editor

Every option has a field in the card editor: the title, the chart and its
series first, then sections for the window, the period buttons, the header,
display, effects, y-axes, marks, interactions and advanced options. Raw
ECharts options, `all_series_config`, state colors and the `config` of a
preset are fields for YAML.

A new card offers templates first: energy today against yesterday, day by day or
by hour of the week, what it cost, electricity prices, solar and consumption,
where energy flows, comfort in a room, a month of temperature, when it was
heating, air quality, the weather forecast, who was home, and battery levels.
Only those that suit your
entities are in the list. A template fills in ordinary options, which you can
change as you like. The list is gone once you do, so it never writes over a
card you have set up.

The options of a series are in groups: look, calculations, data from elsewhere
and interactions. They are only in the form, the YAML stays flat. Before Home
Assistant 2026.6, which cannot open them, the form is one long list.

The editor writes only what you change, and leaves the rest of the YAML as
you wrote it. A name made of parts is shown as JSON. Before Home Assistant
2026.5, [statistics without an entity](#statistics-without-an-entity) can only
be added in YAML.

## Checking configurations

While you edit a card, in the visual editor or in YAML, its preview lists under
the chart the options that do not exist and the values that are not allowed.

For whole files there is a checker. `bin/echarts-card-check.mjs` finds every
`custom:echarts-card` in your YAML and JSON files and checks it as the card
reads it. It reports:

- options that do not exist, with the one you probably meant;
- values that are not allowed;
- durations, entity ids and actions that are written wrong;
- JavaScript that does not compile;
- a `yaxis_id` that no axis has;
- options of other cards that have another name here.

It is one file, and it needs only Node.js 20 or newer:

```sh
curl -fsSLO https://raw.githubusercontent.com/maciejparol/ha-echarts-card/main/bin/echarts-card-check.mjs
node echarts-card-check.mjs config/dashboards
```

```text
dashboards/energy.yaml:12:9: grap_span is not an option. Did you mean graph_span?
dashboards/energy.yaml:18:21: series[1].group_by.func: "average" is not valid. Did you mean avg?
2 problems found in 14 cards in 3 files.
```

It takes files and folders, and `--json` prints the problems as JSON. It
exits with 1 when it finds a problem. It accepts what other tools fill in
later:

- templates of decluttering-card (`[[name]]`) and config-template-card
  (`${…}`);
- Home Assistant's `!include` and `!secret`;
- fragments merged with `<<:` or repeated with `*`;
- the series that auto-entities fills in.

Dashboards made in the UI are stored in `.storage/lovelace*`. Name those
files to check them.

**With [pre-commit](https://pre-commit.com/)**, every commit is checked:

```yaml
repos:
  - repo: https://github.com/maciejparol/ha-echarts-card
    rev: v0.15.0
    hooks:
      - id: echarts-card-check
```

**In VS Code**, the [YAML extension](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml)
and the [JSON schema](https://maciejparol.github.io/ha-echarts-card/echarts-card.schema.json)
complete and describe every option, and underline what is wrong. They do this
only in cards of this type:

```json
{
  "yaml.schemas": {
    "https://maciejparol.github.io/ha-echarts-card/echarts-card.schema.json": "dashboards/*.yaml"
  },
  "yaml.customTags": ["!include scalar", "!include_dir_list scalar", "!secret scalar"]
}
```

**For AI assistants**, [llms.txt](https://maciejparol.github.io/ha-echarts-card/llms.txt)
and the [full reference](https://maciejparol.github.io/ha-echarts-card/llms-full.txt)
give a language model every option, chart type and recipe, so the
configurations it writes work.

## Where the data comes from

- **History** (`history/history_during_period`): what the recorder keeps,
  usually the last 10 days. Loaded once; then every `update_interval` only
  what was recorded since, and new states are added as they arrive.
- **Long-term statistics** (`recorder/statistics_during_period`): hourly,
  daily, weekly and monthly means, minimums, maximums and changes, kept
  forever for sensors with a `state_class`. Use them for anything longer than
  a few days. Home Assistant keeps 5-minute ones only as long as the history,
  so with `period: 5minute` the card shows hourly values before that. A
  `change` over 5 minutes is far smaller than one over an hour, so such a
  series is then hourly throughout. Statistics
  [without an entity](#statistics-without-an-entity) work too.
- **Both**, in line charts whose window starts before the history does: the
  card starts with statistics by itself and goes on with every recorded state.
  They are hourly, or daily in a window of more than 100 days: means of
  measurements, and the state of totals such as energy meters. So a peak
  shorter than an hour shows only as far back as the history goes, unless the
  series has `group_by` with `min` or `max`. It needs a `state_class`, works for
  lines, areas, columns and scatter, and leaves out attributes and series that
  add up or count states. `history_only: true` turns it off.
- **The current state**, for donuts, gauges, radars and sankeys, which then
  load no history at all.
- **A list in an attribute**, in `data_attribute`: prices, solar forecasts
  and the like, read again whenever the entity changes.
- **The forecast of a weather entity**, in `forecast`, loaded again every
  `update_interval`.
- **Other series**, in a `formula`.
- **Your own JavaScript**, in `data_generator`.

Everything runs in your browser; the card sends nothing anywhere else.

## Moving from apexcharts-card

ECharts Card is an alternative to
[apexcharts-card](https://github.com/RomRider/apexcharts-card), built
separately on another chart library. Many of its options have the same names,
so a configuration can move over: change the type, rename `apex_config` to
`echarts_options`, and go through this table. Options the card does not know
are ignored; the [configuration check](#checking-configurations) names them.

| apexcharts-card                                                                                                                                                                                               | ECharts Card                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `type: custom:apexcharts-card`                                                                                                                                                                                | `type: custom:echarts-card`                                                        |
| `chart_type: line`, `scatter`, `pie`, `donut`, `timeline`                                                                                                                                                     | the same                                                                           |
| `chart_type: radialBar`                                                                                                                                                                                       | `chart_type: gauge` (or keep `radialBar`)                                          |
| `graph_span`, `span.start`, `span.end`, `span.offset`, `update_interval`                                                                                                                                      | the same                                                                           |
| `range_selector` with the built-in presets, `energy_date_selection: true`                                                                                                                                     | the same                                                                           |
| `header.show`, `title`, `standard_format`, `show_states`, `colorize_states`, `mode`, `size`                                                                                                                   | the same                                                                           |
| `series`: `entity`, `name`, `attribute`, `type`, `curve`, `color`, `opacity`, `stroke_width`, `stroke_dash`, `unit`, `offset`, `invert`, `float_precision`, `yaxis_id`, `group_by`, `statistics`, `transform` | the same                                                                           |
| `series.show`: `in_header`, `in_chart`, `in_legend`, `legend_value`, `extremas`, `datalabels`                                                                                                                 | the same                                                                           |
| `stacked`, `series.stack_group`                                                                                                                                                                               | the same                                                                           |
| `apex_config.chart.stackType: "100%"`                                                                                                                                                                         | `stack_type: percent`                                                              |
| `type: rangeArea` with `statistics`                                                                                                                                                                           | `type: band`                                                                       |
| `curve: monotoneCubic`                                                                                                                                                                                        | `curve: smooth` (already monotone)                                                 |
| `group_by.func: raw`                                                                                                                                                                                          | leave `group_by` out                                                               |
| `compare: true`                                                                                                                                                                                               | `compare` with how far back, such as `1d`                                          |
| `state_map` with a `color`                                                                                                                                                                                    | `state_colors`                                                                     |
| `show.in_header: before_now` and similar                                                                                                                                                                      | `aggregate`                                                                        |
| `header_actions`, `header.title_actions`                                                                                                                                                                      | `tap_action`, `hold_action` and `double_tap_action`, on the series and on the card |
| `experimental.color_threshold` + `color_threshold`                                                                                                                                                            | `color_threshold`                                                                  |
| `color_list`                                                                                                                                                                                                  | `colors`                                                                           |
| `yaxis` with `min: ~0`, `max: \|+5\|`                                                                                                                                                                         | the same                                                                           |
| `yaxis.apex_config`                                                                                                                                                                                           | `echarts_options.yAxis`                                                            |
| `now: { show: true }`                                                                                                                                                                                         | `show.now_marker: true`                                                            |
| `zoom: true`                                                                                                                                                                                                  | `show.zoom: true`                                                                  |
| `brush`                                                                                                                                                                                                       | `show.zoom: slider`                                                                |
| `show.header_stats`, `show.chart_stats`                                                                                                                                                                       | the same, without `first`, `last` and `diff_pct`                                   |
| `sync.group`                                                                                                                                                                                                  | `group`, for the cursor and the zoom                                               |
| `apex_config`                                                                                                                                                                                                 | `echarts_options` ([ECharts names](https://echarts.apache.org/en/option.html))     |
| `data_generator` with `(entity, start, end, hass, moment)`                                                                                                                                                    | `(entity, start, end, hass, series)`; use `Date` instead of `moment`               |
| `cache`, `downsample`, `locale`, `update_delay`, `section_mode`                                                                                                                                               | not needed                                                                         |

Some things have no counterpart here: `[[[ ]]]` code in any option,
`config_templates`, candlesticks
and `time_delta`. A window longer than the recorder keeps
[starts with statistics](#where-the-data-comes-from) by itself.

## Recipes

### Today against yesterday

```yaml
type: custom:echarts-card
graph_span: 24h
span: { start: day }
series:
  - entity: sensor.power
    type: area
    compare: 1d
```

The same series from a day earlier is drawn dashed in its color, named
"Power (yesterday)" in your language, and runs on past now, so you see
what the rest of the day looked like. The header tells
the change against the same moment: at noon, today so far against yesterday
until noon. A day's, week's or month's `change` from statistics is compared
up to the last whole hour. Hover for both values and the change:
▲ 120 W · 15%. Over columns, the earlier period is a dashed step over each
column. For a series of its own, styled any way, shift a copy with
`offset: -1d` instead.

Give a list to compare with more than one, fainter the further down the
list. `1span` is one `graph_span` back, so with a `range_selector` it is the
day before today, or the week before this week:

```yaml
type: custom:echarts-card
range_selector: { presets: [today, this_week, this_month] }
series:
  - entity: sensor.energy
    type: column
    statistics: { type: change }
    aggregate: sum
    compare: [1span, { offset: 1y, name: A year ago }]
```

### Energy per day, as columns

```yaml
type: custom:echarts-card
graph_span: 14d
span: { end: day }
series:
  - entity: sensor.energy
    type: column
    statistics: { type: change, period: day }
    show: { datalabels: true }
```

### Where the energy went, day by day

```yaml
type: custom:echarts-card
graph_span: 30d
span: { end: day }
stack_type: percent
all_series_config:
  type: column
  stack: energy
  statistics: { type: change, period: day }
series:
  - entity: sensor.washer_energy
    name: Washer
  - entity: sensor.dryer_energy
    name: Dryer
  - entity: sensor.server_rack_energy
    name: Server rack
```

Each day's column fills to 100%. The tooltip shows each share with its
energy, and the day's total underneath. Leave `stack_type` out to stack the
energy itself.

### Statistics without an entity

```yaml
type: custom:echarts-card
title: Electricity from the supplier
graph_span: 30d
span: { end: day }
series:
  - entity: opower:elec_account_123_energy_consumption
    type: column
    statistics: { period: day }
```

Some integrations, such as Opower or Tibber, write long-term statistics
without making an entity for them. Their ids have a colon instead of a dot;
find yours in **Developer tools → Statistics**, or in the list of entities in
the visual editor, from Home Assistant 2026.5. Use one as the `entity` of a
series: its name and unit come from the statistic, `statistics` is on by
itself, and shows the `change` of what adds up, such as energy, and the
`mean` of the rest. Suppliers often send them a day or two late, so pick a
`graph_span` longer than that.

What needs a state does not take them: `attribute`, `data_attribute`,
`mark_areas`, `mark_lines` and the `timeline` chart. A tap on them opens no
more info, as there is none. In a donut or a gauge add `aggregate: sum` for
the total of the window; without it you see the latest hour.

### A month of temperature, minimum to maximum

```yaml
type: custom:echarts-card
graph_span: 30d
series:
  - entity: sensor.outdoor_temperature
    name: Range
    type: band
    statistics: { period: day }
  - entity: sensor.outdoor_temperature
    name: Mean
    statistics: { type: mean, period: day }
```

### Calculations between series

What each hour cost, from a meter and a price that changes:

```yaml
type: custom:echarts-card
title: Cost today
graph_span: 24h
span: { start: day }
series:
  - entity: sensor.energy
    id: energy
    statistics: { type: change, period: hour }
    show: { in_chart: false, in_header: false }
  - entity: sensor.electricity_price
    id: price
    show: { in_chart: false, in_header: false }
  - formula: energy * price
    name: Cost
    unit: EUR
    type: column
    aggregate: sum
```

Give the series you calculate with an `id`, and use the ids in the `formula` of
another, with `+`, `-`, `*`, `/`, brackets, numbers, and `min(a, b)`,
`max(a, b)` and `abs(a)`. A formula can use the series of another formula. It
has no entity, so set its `name` and `unit`.

- **Statistics and `group_by`** come in hours or days, and so does the
  formula. Anything else, such as the price above, is averaged over each of
  them, by how long each value lasted. If the lengths differ, the longest
  counts: changes and sums are added up, others averaged. For costs, keep the
  energy hourly, and add up days with `group_by: { func: sum, duration: 1d }`
  on the formula. A `range_selector` turns to daily data for weeks and months by
  itself; `adapt_period: false` in it keeps the hours.
- **States** alone are calculated anew whenever one of them changes.
- **In donuts, gauges and other charts of one value**, the formula takes the
  values the series show. With `aggregate` or `group_by`, it is calculated
  over time first.

Where a value is missing, or divided by zero, there is a gap. `compare` works
too; the header tells the change so far if the formula's values are shorter
than a day. `statistics`, `offset`, `transform` and the like go on the series
that the formula uses. Not for timelines and wind roses.

The rest of the house, as what no other meter covers:

```yaml
type: custom:echarts-card
chart_type: donut
series:
  - entity: sensor.power
    id: house
    show: { in_chart: false }
  - entity: sensor.heat_pump_power
    id: heat_pump
  - entity: sensor.ev_charger_power
    id: car
  - formula: max(house - heat_pump - car, 0)
    name: The rest
    unit: W
```

### A band between two entities

```yaml
type: custom:echarts-card
series:
  - entity: sensor.bedroom_temperature
    upper: sensor.living_room_temperature
    name: Indoors
```

The band covers what is between the two at every moment, whichever is higher.
The other options of the series, such as `transform` or `group_by`, apply to
both. Two attributes of one entity work too, such as the range a thermostat
keeps:

```yaml
type: custom:echarts-card
series:
  - entity: climate.home
    attribute: target_temp_low
    upper: { attribute: target_temp_high }
    name: Target
  - entity: sensor.living_room_temperature
```

### Dynamic electricity prices

```yaml
type: custom:echarts-card
title: Electricity price
graph_span: 48h
span: { start: day }
series:
  - entity: sensor.nordpool
    type: column
    data_attribute: [raw_today, raw_tomorrow]
    color_threshold:
      - { value: 0, color: "#10B981" }
      - { value: 0.45, color: "#F59E0B" }
      - { value: 0.75, color: "#EF4444" }
```

Integrations such as Nord Pool, ENTSO-e, Tibber and Solcast keep their
hourly prices or forecasts as a list in an attribute. `data_attribute` reads
it, with each item's time from `start`, `startsAt`, `period_start`, `time`
and the like, and its value from `value`, `price`, `total` or `pv_estimate`;
`data_keys` names others. Lists of `[time, value]` pairs work too.

Columns of such periods stand over their whole hour; once the list reaches
into the future, the hours gone by fade and the current one is outlined.
The header shows the current hour's value, in its threshold's color.

### Tap, hold and double tap

```yaml
type: custom:echarts-card
title: Power
tap_action:
  action: navigate
  navigation_path: /energy
series:
  - entity: sensor.power
    hold_action:
      action: more-info
  - entity: switch.heat_pump
    double_tap_action:
      action: toggle
```

The same actions as Home Assistant's own cards: `more-info`, `toggle`,
`navigate`, `url`, `perform-action`, `assist` or `none`. They work on the
values in the header and on the series in the chart; the card's own apply to
its title and to the series without any. Without actions, a tap opens more
info.

### Showing one series, from the header or another card

The card adds actions of its own: `toggle-series`, `isolate-series`,
`show-series` and `hide-series`. As the card's `tap_action`, they act on the
series that is tapped; tap an isolated one again to bring the others back:

```yaml
type: custom:echarts-card
tap_action: { action: isolate-series }
hold_action: { action: more-info }
series:
  - entity: sensor.living_room_temperature
  - entity: sensor.bedroom_temperature
```

Any other card with Home Assistant's `fire-dom-event` can do the same:

```yaml
type: button
name: Living room
tap_action:
  action: fire-dom-event
  echarts_card:
    action: isolate-series
    group: climate
    series:
      - entity: sensor.living_room_temperature
```

`series` picks by `entity`, with `attribute` if need be, or by `index`, `0`
being the first. Without `group`, it acts on every ECharts Card on the page;
`show-series` without `series` shows them all. What is hidden is forgotten
when the page is reloaded.

### On the Energy dashboard

```yaml
type: custom:echarts-card
energy_date_selection: true
series:
  - entity: sensor.energy
    type: column
    statistics: true
```

Pick today, a week or a year in the dashboard's date picker and the card
loads that period, as Home Assistant's own energy cards do. Statistics
follow its length: hours up to two days, days up to five weeks, months
beyond, unless the series sets its own `statistics.period`. Without a date
picker on the dashboard the card keeps to its `graph_span`.

The card follows the dashboard's date picker. When the picker has a
`collection_key`, give the card the same one:

```yaml
- type: energy-date-selection
  collection_key: energy_solar
- type: custom:echarts-card
  energy_date_selection: true
  collection_key: energy_solar
  series:
    - entity: sensor.energy
      type: column
      statistics: true
```

### Charts that move together

```yaml
- type: custom:echarts-card
  title: Power
  group: home
  series:
    - entity: sensor.power
- type: custom:echarts-card
  title: At home
  chart_type: timeline
  group: home
  series:
    - entity: person.anna
```

Hover one and every chart with a time axis in the same `group` shows the
same moment, with its own tooltip; zoom one with `show.zoom` and the others
follow. Cards of a group work best with the same `graph_span`.

### Averages, trends and percentiles

```yaml
type: custom:echarts-card
graph_span: 7d
series:
  - entity: sensor.outdoor_temperature
    moving_average: 24h
    trendline: true
    percentiles: [10, 90]
```

The daily average smooths out day and night, the dashed trend says how fast
the week warmed or cooled, and the shaded range is where the temperature
was 80% of the time. Each value counts for as long as it held, so a sensor
that reports more often when it changes does not tip the scales; columns
count alike. All three hide with the series when you click it in the
legend, and the tooltip adds the average at the cursor.

### Colors that follow another entity

```yaml
type: custom:echarts-card
series:
  - entity: sensor.living_room_temperature
    color_threshold:
      - { value: 0, color: "#3B82F6" }
      - { entity: climate.living_room, attribute: temperature, color: "#EF4444" }
```

A threshold takes a `value`, or an `entity` and, if needed, its `attribute`.
`transform` changes what it reads, such as to 80% of a limit:

```yaml
type: custom:echarts-card
chart_type: gauge
series:
  - entity: sensor.power
    max: 5000
    color_threshold:
      - { value: 0, color: "#10B981" }
      - entity: input_number.power_limit
        transform: return x * 0.8;
        color: "#F59E0B"
      - { entity: input_number.power_limit, color: "#EF4444" }
```

The whole chart takes the entity's current value, the past too. A threshold is
left out while its entity has no number.

### A gauge whose range follows an entity

`min` and `max` of a series take an entity's id instead of a number, or an
`entity` with, if needed, its `attribute` and a `transform`. Here the gauge
ends at 120% of the month's peak:

```yaml
type: custom:echarts-card
chart_type: gauge
series:
  - entity: sensor.power
    max:
      entity: sensor.peak_power
      transform: return x * 1.2;
    color_threshold:
      - { value: 0, color: "#10B981" }
      - entity: sensor.peak_power
        transform: return x * 0.8;
        color: "#F59E0B"
      - { entity: sensor.peak_power, color: "#EF4444" }
```

While the entity has no number, the gauge uses the default, `0` or `100`.

### Dashed and dotted lines

```yaml
type: custom:echarts-card
series:
  - entity: sensor.power
  - entity: sensor.power_forecast
    stroke_dash: [8, 4]
  - entity: sensor.power_limit
    stroke_dash: [2, 4]
```

The lengths are in pixels, a dash and then a gap. Dashes as long as the line
is wide, here `2`, look like dots; make them longer along with
`stroke_width`.

### Each day as a box

```yaml
type: custom:echarts-card
graph_span: 14d
span: { end: day }
series:
  - entity: sensor.outdoor_temperature
    type: boxplot
```

From the history, each box spans the middle half of the day's values, with
the median across it and the extremes at the whiskers; `group_by.duration`
sets another period, such as `6h`. With `statistics: true` the boxes come
from long-term statistics instead, for as far back as they go: a bar from
the minimum to the maximum, with the mean as a dot.

### A weather forecast

```yaml
type: custom:echarts-card
title: Next two days
series:
  - entity: weather.home
    name: Temperature
    forecast: hourly
    show: { weather_icons: true }
  - entity: weather.home
    name: Rain
    forecast: hourly
    attribute: precipitation
    type: column
```

`attribute` can be `temperature` (the default), `templow`,
`apparent_temperature`, `dew_point`, `humidity`, `precipitation`,
`precipitation_probability`, `pressure`, `wind_speed`, `wind_gust_speed`,
`wind_bearing`, `cloud_coverage` or `uv_index`; which of them are there, and
whether the forecast is `hourly`, `daily` or `twice_daily`, depends on the
weather integration. Units come from the entity.

When every series is a forecast, the card shows the next 48 hours, or 7 days
when one of them is `daily` or `twice_daily`, unless `graph_span` or `span` say
otherwise. A band shows the lowest to the highest temperature of each day:

```yaml
type: custom:echarts-card
title: This week
series:
  - entity: weather.home
    forecast: daily
    type: band
```

`show.weather_icons` draws the conditions above the chart, as many as fit, and
names them in the tooltip. One series is enough.

Next to a sensor, the forecast goes on where the measurements end:

```yaml
type: custom:echarts-card
graph_span: 48h
span: { start: day }
series:
  - entity: sensor.outdoor_temperature
    name: Measured
  - entity: weather.home
    name: Forecast
    forecast: hourly
    stroke_dash: 5
```

### Points from JavaScript with data_generator

```yaml
type: custom:echarts-card
graph_span: 24h
series:
  - entity: sensor.outdoor_temperature
    name: Sine
    unit: °C
    data_generator: |
      const points = [];
      for (let at = start.getTime(); at <= end.getTime(); at += 900000) {
        points.push([at, 10 + 5 * Math.sin(at / 13750987)]);
      }
      return points;
```

The code gets `entity`, `start`, `end`, `hass` and `series`, may be
asynchronous, such as to ask Home Assistant with `await hass.callWS(…)`, and
returns `[time, value]` pairs.

### Binary sensors as a 0/1 step line

```yaml
series:
  - entity: binary_sensor.window
    curve: stepline
    type: area
    transform: "return x === 'on' ? 1 : 0;"
```

### A full-height card in a sections dashboard

Leave `height` out and give the card rows in the layout tab: the chart
fills them.

## FAQ

**The chart is empty.** The entity needs history in the window: check
**History** for it. For `statistics`, heatmaps and calendars it needs a
`state_class`. An entity that does not exist is named on the card.

**One series is missing.** The reason is under the chart: its entity does not
exist, or loading or calculating it failed. The other series are drawn without
it, and what failed to load is asked for again every minute.

**Can I see older data than the recorder keeps?** Yes. Line charts start with
long-term statistics, which are kept forever, where the history does not reach;
the entity needs a `state_class`. For the energy used per day or month, set
`statistics: { type: change }`.

**Is it heavy?** About 360 KiB gzipped, all chart types included, and the
visual editor is a file of its own, loaded only when you edit: the card
bundles only the parts of ECharts it uses, and the build fails if it grows
past its budget. Cards further down the page load
their data at once, but are drawn only as they come near the view. The history is loaded once and then kept up to date from
the states Home Assistant already sends to the browser, with only what is new
asked for again. Long lines are drawn from the first, last, lowest and
highest reading under each pixel of the screen: a week of readings every
second looks as it would with all of them, every peak included, and is drawn
again in about 25 ms. The pulse and the pointer are on a light layer over the
chart, which stays as it is under them, so moving the pointer is as smooth
without a graphics card, and cards out of view wait with drawing until you
scroll to them. When a card opens, its lines are drawn once and then
uncovered from left to right. The pulse takes about 2% of one processor core; a chart
without it (`effects: { pulse: false }`) takes nothing at rest.

**Should I turn on `effects.live_animation`?** With it, lines, columns and gauges glide
to each new value for about half a second; without it, they are drawn there at
once. For a line the difference is small: you see it mostly when a value
jumps, or on the column that is still growing. The chart is drawn again for
every frame of it, so twelve cards with a day of readings every minute take
about 550 ms of processor time per update instead of 45 ms without a graphics
card, and about 160 ms instead of 45 ms with one. Leave it off on wall tablets
and on dashboards with many cards. The animation when a card opens, the pulse
and donuts do not depend on it, series of more than 1500 points never
glide, and `effects.animation: false` turns it off too.

**Can I get the numbers behind a chart?** Turn on `show.toolbox`. Its table
button lists every value in the window, newest first, in your language and
units; Escape closes it. The CSV button downloads them all, a column per
series, with ISO 8601 times in UTC and plain numbers, ready for a
spreadsheet. Shaded periods and the values drawn on top, such as moving
averages, are left out.

**Which languages?** The card's own texts and the visual editor are in
English, Polish, German, Spanish, French, Italian and Dutch, as set in your
profile; other languages get English. Names, states, numbers and dates come
from Home Assistant, in every language it has. A new language is one file:
see [CONTRIBUTING.md](CONTRIBUTING.md#translations).

**Can I use any ECharts feature?** Through `echarts_options` and a series'
`echarts`, yes. If you find yourself writing the same options often, open
an issue: it may deserve an option of its own.

**Which version do I run?** The browser console shows `ECHARTS-CARD` with it.

## Contributing

Ideas, bug reports and pull requests are welcome; see
[CONTRIBUTING.md](CONTRIBUTING.md). Try changes in the demo with
`pnpm run demo`, or in a real Home Assistant with `mise run dev`. Every pull
request is compared, card by card, with screenshots of the demo, so a change
in how a chart looks shows in review.

ECharts Card is not affiliated with the Apache Software Foundation. Apache
ECharts is licensed under the Apache License 2.0; the card's own code under
the [MIT license](LICENSE).
