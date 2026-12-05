// The parts of ECharts the card uses; tree-shaking leaves out the rest.
import {
  BarChart,
  CustomChart,
  EffectScatterChart,
  GaugeChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
} from "echarts/charts";
import {
  AriaComponent,
  CalendarComponent,
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GraphicComponent,
  GridComponent,
  LegendScrollComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  PolarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  VisualMapPiecewiseComponent,
} from "echarts/components";
import { init, use, type EChartsCoreOption } from "echarts/core";
import { LabelLayout, UniversalTransition } from "echarts/features";
import { CanvasRenderer, SVGRenderer } from "echarts/renderers";

use([
  BarChart,
  CustomChart,
  EffectScatterChart,
  GaugeChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
  AriaComponent,
  CalendarComponent,
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GraphicComponent,
  GridComponent,
  LegendScrollComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  PolarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  VisualMapPiecewiseComponent,
  LabelLayout,
  UniversalTransition,
  CanvasRenderer,
  SVGRenderer,
]);

export type Option = EChartsCoreOption;

/** What a click on the chart tells: which series and which item. */
export interface ChartClick {
  seriesId?: string;
  dataIndex?: number;
  data?: unknown;
}

/** The slice of an ECharts instance the card uses, which tests replace. */
export interface Chart {
  setOption(
    option: Option,
    settings?: { notMerge?: boolean; replaceMerge?: string[] },
  ): void;
  resize(): void;
  dispose(): void;
  on(event: "click", handler: (params: ChartClick) => void): void;
}

export const createChart = (
  element: HTMLElement,
  renderer: "canvas" | "svg",
): Chart => {
  const chart = init(element, undefined, { renderer });
  return {
    setOption: (option, settings) => {
      chart.setOption(option, settings);
    },
    resize: () => {
      chart.resize();
    },
    dispose: () => {
      chart.dispose();
    },
    on: (event, handler) => {
      chart.on(event, (params: unknown) => {
        handler(params as ChartClick);
      });
    },
  };
};
