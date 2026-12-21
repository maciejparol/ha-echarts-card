interface Example {
  id: string;
  title: string;
  description: string;
  wide?: boolean;
  config: Record<string, unknown>;
}

export const EXAMPLES: Example[] = [
  {
    id: "power",
    title: "Live power",
    description:
      "A glowing area with a pulse at the latest value, extremes marked. Tap a value to go to the Energy dashboard, hold it for more info.",
    wide: true,
    config: {
      title: "House power",
      graph_span: "24h",
      group: "home",
      tap_action: { action: "navigate", navigation_path: "/energy" },
      hold_action: { action: "more-info" },
      series: [
        {
          entity: "sensor.power",
          name: "Consumption",
          type: "area",
          show: { extremas: true },
        },
        {
          entity: "sensor.solar_power",
          name: "Solar",
          type: "area",
          color: "#F59E0B",
        },
      ],
    },
  },
  {
    id: "climate",
    title: "Two units, two axes",
    description:
      "Temperature and humidity, each on its own axis, chosen by unit. Humidity is dashed, to tell them apart without the colors.",
    config: {
      title: "Living room",
      graph_span: "48h",
      series: [
        { entity: "sensor.living_room_temperature", name: "Temperature" },
        {
          entity: "sensor.humidity",
          color: "#06B6D4",
          curve: "stepline",
          stroke_width: 1.5,
          stroke_dash: [6, 3],
        },
      ],
    },
  },
  {
    id: "rooms",
    title: "Many series",
    description:
      "The header as a table, with a row for each room, in place of the large values and the legend.",
    config: {
      title: "Power by room",
      graph_span: "12h",
      header: { mode: "table" },
      show: { legend: false },
      series: [
        { entity: "sensor.kitchen_power", name: "Kitchen" },
        { entity: "sensor.living_room_power", name: "Living room" },
        { entity: "sensor.office_power", name: "Office" },
        { entity: "sensor.bedroom_power", name: "Bedroom" },
        { entity: "sensor.laundry_power", name: "Laundry" },
      ],
    },
  },
  {
    id: "marks",
    title: "Marked periods",
    description:
      "The room's temperature with the hours the heat pump was heating shaded in, and the target as a line.",
    wide: true,
    config: {
      title: "Living room heating",
      graph_span: "24h",
      mark_areas: [
        {
          entity: "climate.heat_pump",
          state: "heating",
          name: "Heating",
          color: "#EF4444",
        },
      ],
      mark_lines: [{ value: 21.5, name: "Target", color: "#F59E0B" }],
      series: [{ entity: "sensor.living_room_temperature", name: "Temperature" }],
    },
  },
  {
    id: "band",
    title: "Min–max band",
    description:
      "Each day's minimum and maximum from long-term statistics, with the mean.",
    config: {
      title: "Outdoor temperature",
      graph_span: "30d",
      series: [
        {
          entity: "sensor.outdoor_temperature",
          name: "Range",
          type: "band",
          statistics: { period: "day" },
        },
        {
          entity: "sensor.outdoor_temperature",
          name: "Mean",
          statistics: { type: "mean", period: "day" },
          show: { in_header: false, pulse: false },
        },
      ],
    },
  },
  {
    id: "between",
    title: "Between two entities",
    description:
      "The gap between two sensors as a band; a third is a click in the legend away.",
    config: {
      title: "Indoors and outdoors",
      graph_span: "24h",
      series: [
        {
          entity: "sensor.outdoor_temperature",
          upper: "sensor.living_room_temperature",
          name: "Difference",
        },
        {
          entity: "sensor.humidity",
          name: "Humidity",
          show: { hidden_by_default: true, in_header: false },
        },
      ],
    },
  },
  {
    id: "co2",
    title: "Color thresholds",
    description: "The line changes color where it crosses a threshold.",
    config: {
      title: "Air quality",
      graph_span: "24h",
      yaxis: [{ min: "~400", max: "~1400" }],
      series: [
        {
          entity: "sensor.co2",
          type: "area",
          color_threshold: [
            { value: 0, color: "#10B981" },
            { value: 800, color: "#F59E0B" },
            { value: 1100, color: "#EF4444" },
          ],
        },
      ],
    },
  },
  {
    id: "columns",
    title: "Compared with yesterday",
    description:
      "Energy per hour from statistics, with yesterday's hours dashed over them and the change in the tooltip.",
    config: {
      title: "Energy per hour",
      graph_span: "24h",
      span: { start: "day" },
      series: [
        {
          entity: "sensor.energy",
          name: "Today",
          type: "column",
          statistics: { type: "change", period: "hour" },
          compare: { offset: "1d", name: "Yesterday" },
        },
      ],
    },
  },
  {
    id: "periods",
    title: "Switching periods",
    description:
      "Buttons for the day, week, month and year, and arrows to the one before. The columns become hours, days or months to suit.",
    wide: true,
    config: {
      title: "Energy used",
      range_selector: {
        presets: ["today", "this_week", "this_month", "this_year"],
        default: "this_month",
        navigation: true,
      },
      series: [
        {
          entity: "sensor.home_energy",
          name: "Energy",
          type: "column",
          statistics: { type: "change" },
          aggregate: "sum",
        },
      ],
      header: { show_trend: false },
    },
  },
  {
    id: "earlier",
    title: "Compared with two periods",
    description:
      "Today's power over yesterday's and last week's, with the change so far in the header, and the lowest, average and highest of the day.",
    config: {
      title: "Power today",
      graph_span: "24h",
      span: { start: "day" },
      series: [
        {
          entity: "sensor.power",
          name: "Power",
          type: "area",
          compare: ["1span", "1w"],
          show: { header_stats: ["min", "time_avg", "max"], chart_stats: ["time_avg"] },
        },
      ],
    },
  },
  {
    id: "cost",
    title: "Calculated from other series",
    description:
      "What each hour cost: the energy of the hour times its price, against yesterday.",
    config: {
      title: "Cost today",
      graph_span: "24h",
      span: { start: "day" },
      series: [
        {
          entity: "sensor.home_energy",
          id: "energy",
          statistics: { type: "change", period: "hour" },
          show: { in_chart: false, in_header: false },
        },
        {
          entity: "sensor.electricity_price",
          id: "price",
          show: { in_chart: false, in_header: false },
        },
        {
          formula: "energy * price",
          name: "Cost",
          unit: "PLN",
          type: "column",
          aggregate: "sum",
          float_precision: 2,
          compare: "1d",
        },
      ],
    },
  },
  {
    id: "shares",
    title: "Shares of a whole",
    description:
      "Each day's average power split by what drew it, as shares of 100%; the tooltip shows each share with its power, and the day's total.",
    config: {
      title: "Where the power went",
      graph_span: "14d",
      span: { end: "day" },
      stack_type: "percent",
      all_series_config: {
        type: "column",
        stack: "power",
        statistics: { type: "mean", period: "day" },
      },
      series: [
        { entity: "sensor.heat_pump_power", name: "Heat pump", color: "#EF4444" },
        { entity: "sensor.power", name: "Appliances", color: "#F59E0B" },
        { entity: "sensor.house_power", name: "Rest of the house", color: "#3B82F6" },
      ],
    },
  },
  {
    id: "donut",
    title: "Donut",
    description: "Current power by room, with the total in the middle.",
    config: {
      title: "Power by room",
      chart_type: "donut",
      series: [
        { entity: "sensor.kitchen_power" },
        { entity: "sensor.living_room_power" },
        { entity: "sensor.office_power" },
        { entity: "sensor.bedroom_power" },
        { entity: "sensor.laundry_power" },
      ],
    },
  },
  {
    id: "limits",
    title: "Colors that follow another entity",
    description: "Red from the target temperature up, wherever the target is set.",
    config: {
      graph_span: "24h",
      mark_lines: [{ entity: "input_number.target_temperature", color: "#EF4444" }],
      series: [
        {
          entity: "sensor.living_room_temperature",
          name: "Living room",
          color_threshold: [
            { value: 0, color: "#3B82F6" },
            { entity: "input_number.target_temperature", color: "#EF4444" },
          ],
        },
      ],
    },
  },
  {
    id: "gauge",
    title: "Gauge",
    description: "A gradient arc whose color follows thresholds.",
    config: {
      chart_type: "gauge",
      series: [
        {
          entity: "sensor.cpu",
          name: "Processor",
          color_threshold: [
            { value: 0, color: "#10B981" },
            { value: 60, color: "#F59E0B" },
            { value: 85, color: "#EF4444" },
          ],
        },
      ],
    },
  },
  {
    id: "rings",
    title: "Activity rings",
    description: "Several gauges as concentric rings, values in the legend.",
    config: {
      title: "Batteries",
      chart_type: "gauge",
      series: [
        { entity: "sensor.phone_battery" },
        { entity: "sensor.car_battery" },
        { entity: "sensor.watch_battery" },
      ],
    },
  },
  {
    id: "heatmap",
    title: "Hour-by-day heatmap",
    description: "When energy is used, from hourly statistics; chosen automatically.",
    wide: true,
    config: {
      title: "Energy by hour",
      chart_type: "heatmap",
      graph_span: "7d",
      span: { end: "day" },
      series: [{ entity: "sensor.energy", color: "#8B5CF6" }],
    },
  },
  {
    id: "calendar",
    title: "Calendar",
    description:
      "A year of daily totals, like a contribution graph, with the title as on Home Assistant's own cards.",
    wide: true,
    config: {
      title: "Daily energy",
      header: { standard_format: true },
      chart_type: "calendar",
      graph_span: "26w",
      series: [{ entity: "sensor.energy", color: "#10B981" }],
    },
  },
  {
    id: "timeline",
    title: "State timeline",
    description: "Who was home, the lights and the heat pump, as bars of states.",
    wide: true,
    config: {
      title: "Today at home",
      chart_type: "timeline",
      graph_span: "24h",
      group: "home",
      series: [
        { entity: "binary_sensor.anna_home", state_colors: { on: "#3B82F6" } },
        { entity: "binary_sensor.tom_home", state_colors: { on: "#EC4899" } },
        { entity: "light.living_room", state_colors: { on: "#F59E0B" } },
        {
          entity: "climate.heat_pump",
          state_colors: { heating: "#EF4444", defrosting: "#06B6D4" },
        },
      ],
    },
  },
  {
    id: "sankey",
    title: "Energy flow",
    description: "Where today's energy came from and went, as a sankey.",
    config: {
      title: "Energy today",
      chart_type: "sankey",
      series: [
        {
          entity: "sensor.grid_energy_today",
          name: "House",
          source: "Grid",
          color: "#8B5CF6",
        },
        { entity: "sensor.solar_energy_today", name: "House", source: "Solar" },
        { entity: "sensor.heat_pump_energy_today", source: "House", color: "#EF4444" },
        { entity: "sensor.ev_energy_today", source: "House", color: "#10B981" },
        { entity: "sensor.other_energy_today", source: "House", color: "#06B6D4" },
      ],
    },
  },
  {
    id: "energy",
    title: "Energy dashboard",
    description:
      "Yesterday's sources and devices, read from the Energy dashboard's settings.",
    config: {
      title: "Energy yesterday",
      energy_dashboard: true,
      graph_span: "1d",
      span: { start: "day", offset: "-1d" },
    },
  },
  {
    id: "radar",
    title: "Radar",
    description: "Power of every room at a glance.",
    config: {
      title: "Rooms",
      chart_type: "radar",
      series: [
        { entity: "sensor.kitchen_power", name: "Kitchen" },
        { entity: "sensor.living_room_power", name: "Living" },
        { entity: "sensor.office_power", name: "Office" },
        { entity: "sensor.bedroom_power", name: "Bedroom" },
        { entity: "sensor.laundry_power", name: "Laundry" },
      ],
    },
  },
  {
    id: "xy",
    title: "Correlation",
    description:
      "Heat pump power against the outdoor temperature, hour by hour, with a trend line.",
    config: {
      title: "Heating curve",
      chart_type: "xy",
      graph_span: "14d",
      series: [
        { entity: "sensor.outdoor_temperature", name: "Outdoor" },
        { entity: "sensor.heat_pump_power", name: "Heat pump", color: "#EF4444" },
      ],
    },
  },
  {
    id: "histogram",
    title: "Distribution",
    description: "How warm the living room was over a week, as a share of the time.",
    config: {
      title: "Living room temperature",
      chart_type: "histogram",
      graph_span: "7d",
      bin_size: 0.25,
      series: [
        {
          entity: "sensor.living_room_temperature",
          name: "Living room",
          color_threshold: [
            { value: 0, color: "#06B6D4" },
            { value: 20.5, color: "#10B981" },
            { value: 22, color: "#F97316" },
          ],
        },
      ],
    },
  },
  {
    id: "time-in-range",
    title: "Time in range",
    description: "How much of the day the air was good, fair or poor, by threshold.",
    config: {
      title: "Air today",
      chart_type: "time_in_range",
      graph_span: "24h",
      series: [
        {
          entity: "sensor.co2",
          name: "CO₂",
          color_threshold: [
            { value: 0, color: "#10B981", name: "Good" },
            { value: 800, color: "#F59E0B", name: "Fair" },
            { value: 1100, color: "#EF4444", name: "Poor" },
          ],
        },
        {
          entity: "sensor.humidity",
          color_threshold: [
            { value: 0, color: "#F59E0B", name: "Dry" },
            { value: 40, color: "#10B981", name: "Good" },
            { value: 55, color: "#3B82F6", name: "Humid" },
          ],
        },
      ],
    },
  },
  {
    id: "boxplot",
    title: "Daily boxes",
    description:
      "Each day's outdoor temperature: the middle half in the box, the median across it, the extremes at the whiskers.",
    wide: true,
    config: {
      title: "Outdoor temperature by day",
      graph_span: "14d",
      span: { end: "day" },
      series: [
        { entity: "sensor.outdoor_temperature", name: "Outdoor", type: "boxplot" },
      ],
    },
  },
  {
    id: "forecast",
    title: "Weather forecast",
    description:
      "Temperature and rain for the next two days, from the forecast of a weather entity.",
    wide: true,
    config: {
      title: "Next two days",
      series: [
        {
          entity: "weather.home",
          name: "Rain",
          forecast: "hourly",
          attribute: "precipitation",
          type: "column",
          color: "#3B82F6",
        },
        {
          entity: "weather.home",
          name: "Temperature",
          forecast: "hourly",
          color: "#F97316",
          show: { weather_icons: true },
        },
      ],
    },
  },
  {
    id: "prices",
    title: "Dynamic prices",
    description:
      "Today's and tomorrow's hourly prices from the entity's attributes, the current hour marked.",
    wide: true,
    config: {
      title: "Electricity price",
      graph_span: "48h",
      span: { start: "day" },
      series: [
        {
          entity: "sensor.electricity_price",
          name: "Price",
          type: "column",
          data_attribute: ["raw_today", "raw_tomorrow"],
          float_precision: 2,
          color_threshold: [
            { value: 0, color: "#10B981" },
            { value: 0.45, color: "#F59E0B" },
            { value: 0.75, color: "#EF4444" },
          ],
        },
      ],
    },
  },
  {
    id: "wind",
    title: "Wind rose",
    description: "Where the wind blew from over a week, and how hard.",
    config: {
      title: "Wind",
      chart_type: "wind_rose",
      graph_span: "7d",
      series: [{ entity: "sensor.wind_direction" }, { entity: "sensor.wind_speed" }],
    },
  },
  {
    id: "treemap",
    title: "Treemap",
    description:
      "The house's power by floor and room; what no meter covers is left as other.",
    config: {
      title: "Where the power goes",
      chart_type: "treemap",
      series: [
        { entity: "sensor.house_power", color: "#3B82F6" },
        { entity: "sensor.kitchen_power", source: ["House", "Ground floor"] },
        { entity: "sensor.living_room_power", source: ["House", "Ground floor"] },
        { entity: "sensor.laundry_power", source: ["House", "Ground floor"] },
        { entity: "sensor.office_power", source: ["House", "First floor"] },
        { entity: "sensor.bedroom_power", source: ["House", "First floor"] },
      ],
    },
  },
  {
    id: "overlays",
    title: "Averages and trends",
    description:
      "A week outdoors with its daily moving average, the trend and the range of the middle 80%.",
    wide: true,
    config: {
      title: "Outdoor, this week",
      graph_span: "7d",
      series: [
        {
          entity: "sensor.outdoor_temperature",
          name: "Outdoor",
          moving_average: "24h",
          trendline: true,
          percentiles: [10, 90],
        },
      ],
    },
  },
  {
    id: "zoom",
    title: "Zoom and toolbox",
    description:
      "A week of power with a slider to zoom; the toolbox saves it as an image, shows its data as a table or downloads a CSV.",
    wide: true,
    config: {
      title: "A week of power",
      graph_span: "7d",
      show: { zoom: "slider", toolbox: true },
      series: [
        {
          entity: "sensor.power",
          type: "column",
          group_by: { func: "avg", duration: "1h" },
          color: "#3B82F6",
        },
      ],
    },
  },
  {
    id: "sunburst",
    title: "Sunburst",
    description: "The same rooms as rings, from the house outwards.",
    config: {
      title: "Power by floor",
      chart_type: "sunburst",
      series: [
        { entity: "sensor.house_power", color: "#8B5CF6" },
        { entity: "sensor.kitchen_power", source: ["House", "Ground floor"] },
        { entity: "sensor.living_room_power", source: ["House", "Ground floor"] },
        { entity: "sensor.laundry_power", source: ["House", "Ground floor"] },
        { entity: "sensor.office_power", source: ["House", "First floor"] },
        { entity: "sensor.bedroom_power", source: ["House", "First floor"] },
      ],
    },
  },
];
