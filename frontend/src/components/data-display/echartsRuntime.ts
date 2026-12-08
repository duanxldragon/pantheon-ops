import * as echartsCore from 'echarts/core';
import {
  BarChart,
  GaugeChart,
  GraphChart,
  LineChart,
  PieChart,
  TreeChart,
} from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

let initialized = false;

export function getEChartsRuntime() {
  if (!initialized) {
    echartsCore.use([
      LineChart,
      BarChart,
      PieChart,
      GaugeChart,
      GraphChart,
      TreeChart,
      GridComponent,
      TooltipComponent,
      LegendComponent,
      DataZoomComponent,
      CanvasRenderer,
    ]);
    initialized = true;
  }
  return echartsCore;
}
