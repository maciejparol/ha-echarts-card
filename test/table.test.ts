import { afterEach, describe, expect, it, vi } from "vitest";
import { buildTimeseries } from "../src/options/timeseries";
import type { Json } from "../src/options/common";
import { csvName, download, tableOf, toCsv } from "../src/table";
import { HOUR, NOW, buildContext, computed } from "./fixtures";

const A = NOW - 2 * HOUR;
const B = NOW - HOUR;

describe("the data table", () => {
  it("puts every series in a column, by time", () => {
    const context = buildContext(
      {
        series: [
          { entity: "sensor.power", name: "Power", unit: "W" },
          { entity: "sensor.solar", name: "Solar", unit: "W" },
        ],
      },
      [
        computed([
          [B, 300],
          [A, 250],
        ]),
        computed([
          [A, 10],
          [NOW, null],
        ]),
      ],
    );
    expect(tableOf(context)).toMatchObject({
      columns: [
        { name: "Power", unit: "W", index: 0 },
        { name: "Solar", unit: "W", index: 1 },
      ],
      rows: [
        { at: A, values: [250, 10] },
        { at: B, values: [300, undefined] },
        { at: NOW, values: [undefined, null] },
      ],
    });
  });

  it("leaves out hidden series and shaded periods, and keeps comparisons", () => {
    const context = buildContext(
      {
        series: [
          { entity: "sensor.power", name: "Power", compare: "1d" },
          { entity: "sensor.hidden", show: { in_chart: false } },
        ],
        mark_areas: [{ entity: "climate.pump", state: "heating" }],
      },
      [computed([[A, 1]]), computed([[A, 2]]), computed([[A, 3]]), computed([[A, 4]])],
    );
    const roles = context.config.series.map((series) => series.role ?? series.entity);
    expect(roles).toEqual(["sensor.power", "sensor.hidden", "compare", "mark_area"]);
    expect(tableOf(context).columns.map((column) => column.index)).toEqual([0, 2]);
    expect(tableOf(context).rows).toEqual([{ at: A, values: [1, 3] }]);
  });

  it("leaves out the point that only carries the latest value on to now", () => {
    const context = buildContext({ series: [{ entity: "sensor.a" }] }, [
      computed(
        [
          [A, 1],
          [B, 2],
          [NOW, 2],
        ],
        { extended: true },
      ),
    ]);
    expect(tableOf(context).rows.map((row) => row.at)).toEqual([A, B]);
  });

  it("gives a band two columns and a box its median", () => {
    const context = buildContext(
      {
        series: [
          { entity: "sensor.out", name: "Out", type: "band" },
          { entity: "sensor.in", name: "In", type: "boxplot" },
        ],
      },
      [
        computed([[A, -2]], { upper: [[A, 4]] }),
        computed([[A, 21]], {
          boxes: [
            { start: A, end: B, min: 20, q1: 20.5, median: 21, q3: 21.5, max: 22 },
          ],
        }),
      ],
    );
    expect(tableOf(context).columns.map((column) => column.name)).toEqual([
      "Out min",
      "Out max",
      "In Median",
    ]);
    expect(tableOf(context).rows).toEqual([{ at: A, values: [-2, 4, 21] }]);
  });
});

describe("the CSV", () => {
  const table = {
    columns: [
      { name: "Power", unit: "W", index: 0, color: "" },
      { name: 'Hall, "main"', unit: undefined, index: 1, color: "" },
      { name: "=cmd()", unit: undefined, index: 2, color: "" },
    ],
    rows: [
      { at: Date.UTC(2026, 11, 5, 10), values: [0.1 + 0.2, -1.5, null] },
      { at: Date.UTC(2026, 11, 5, 11), values: [1200, undefined, 3] },
    ],
  };

  it("is UTF-8 with a mark Excel needs, CRLF lines and ISO times", () => {
    expect(toCsv(table, "Time")).toBe(
      "﻿" +
        'Time,Power (W),"Hall, ""main""",\'=cmd()\r\n' +
        "2026-12-05T10:00:00.000Z,0.3,-1.5,\r\n" +
        "2026-12-05T11:00:00.000Z,1200,,3\r\n",
    );
  });

  it("is named after the card and the day", () => {
    expect(csvName("Living room — Zużycie", NOW)).toBe(
      "living-room-zużycie-2026-12-05.csv",
    );
    expect(csvName(undefined, NOW)).toBe("chart-2026-12-05.csv");
    expect(csvName("!!!", NOW)).toBe("chart-2026-12-05.csv");
  });

  describe("download", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it("saves the file and frees its URL afterwards", async () => {
      vi.useFakeTimers();
      const blobs: Blob[] = [];
      vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
        if (blob instanceof Blob) blobs.push(blob);
        return "blob:csv";
      });
      const revoke = vi
        .spyOn(URL, "revokeObjectURL")
        .mockImplementation(() => undefined);
      const links: HTMLAnchorElement[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        links.push(this);
      });
      download("power.csv", "a,b\r\n");
      expect(links.map((link) => [link.download, link.href])).toEqual([
        ["power.csv", "blob:csv"],
      ]);
      expect(blobs[0]?.type).toBe("text/csv;charset=utf-8");
      expect(await blobs[0]?.text()).toBe("a,b\r\n");
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revoke).toHaveBeenCalledWith("blob:csv");
    });
  });
});

describe("the toolbox", () => {
  it("has a data table and a CSV download, titled in the user's language", () => {
    const context = buildContext(
      { series: [{ entity: "sensor.a" }], show: { toolbox: true } },
      [computed([[A, 1]])],
    );
    const toolbox = buildTimeseries(context).toolbox as Json;
    const feature = toolbox.feature as Record<string, Json>;
    expect(toolbox.show).toBe(true);
    expect(Object.keys(feature)).toEqual([
      "dataZoom",
      "restore",
      "saveAsImage",
      "myTable",
      "myCsv",
    ]);
    expect(feature.dataZoom?.title).toEqual({ zoom: "Zoom", back: "Undo zoom" });
    expect(feature.myTable?.title).toBe("Data table");
    expect(feature.myCsv?.title).toBe("Download CSV");
    (feature.myTable?.onclick as () => void)();
    (feature.myCsv?.onclick as () => void)();
    expect(context.tools.table).toHaveBeenCalledOnce();
    expect(context.tools.csv).toHaveBeenCalledOnce();
  });
});
