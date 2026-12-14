import { graphic, type ECharts } from "echarts/core";
import { textWidth } from "./labels";

export interface Arc {
  text: string;
  font: string;
  color?: string;
}

interface Layout {
  cx: number;
  cy: number;
  r0: number;
  r: number;
  startAngle: number;
  endAngle: number;
}

interface Sector {
  style: { opacity?: number | null };
}

interface Node {
  dataIndex: number;
  getLayout: () => Layout | undefined;
  getModel: () => { get: (key: string) => unknown };
}

interface Model {
  getSeriesByType: (type: string) => {
    getData: () => {
      tree: { root: { eachNode: (visit: (node: Node) => void) => void } };
      getItemGraphicEl: (index: number) => Sector | undefined;
    };
  }[];
}

interface Letter {
  text: string;
  x: number;
  y: number;
  rotation: number;
}

interface Drawn {
  sector: Sector;
  letters: graphic.Text[];
  opacity: number;
}

const SEPARATE_LETTERS =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}\p{Script=Inherited}]*$/u;
const ABOVE_SECTORS = 3;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const lettersOf = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

export const canBend = (text: string): boolean => SEPARATE_LETTERS.test(text);

export const shorten = (text: string, room: number, font: string): string => {
  if (textWidth(text, font) <= room) return text;
  const letters = lettersOf(text);
  while (letters.length) {
    letters.pop();
    const short = `${letters.join("").trimEnd()}…`;
    if (letters.length && textWidth(short, font) <= room) return short;
  }
  return "";
};

export const bend = (
  { text, font }: Pick<Arc, "text" | "font">,
  { cx, cy, r0, r, startAngle, endAngle }: Layout,
): Letter[] => {
  const radius = (r0 + r) / 2;
  const middle = (startAngle + endAngle) / 2;
  const below = Math.sin(middle) > 1e-6;
  const turn = below ? -1 : 1;
  const half = textWidth(text, font) / 2;
  let before = "";
  let from = 0;
  return lettersOf(text).map((letter) => {
    before += letter;
    const to = textWidth(before, font);
    const angle = middle + (turn * ((from + to) / 2 - half)) / radius;
    from = to;
    return {
      text: letter,
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
      rotation: -(angle + (turn * Math.PI) / 2),
    };
  });
};

export const createArcs = (chart: ECharts): { draw: () => void } => {
  let group: graphic.Group | undefined;
  let drawn: Drawn[] = [];

  const follow = () => {
    for (const name of drawn) {
      const opacity = name.sector.style.opacity ?? 1;
      if (opacity === name.opacity) continue;
      name.opacity = opacity;
      for (const letter of name.letters) letter.setStyle({ opacity });
    }
  };

  return {
    draw: () => {
      const model = (chart as unknown as { getModel: () => Model }).getModel();
      const data = model.getSeriesByType("sunburst")[0]?.getData();
      drawn = [];
      group?.removeAll();
      data?.tree.root.eachNode((node) => {
        const arc = node.getModel().get("arc") as Arc | undefined;
        const layout = node.getLayout();
        const sector = data.getItemGraphicEl(node.dataIndex);
        if (!arc || !layout || !sector) return;
        const letters = bend(arc, layout).map(
          ({ text, ...place }) =>
            new graphic.Text({
              ...place,
              z: ABOVE_SECTORS,
              silent: true,
              style: {
                text,
                font: arc.font,
                fill: arc.color,
                align: "center",
                verticalAlign: "middle",
              },
            }),
        );
        if (!group) {
          group = new graphic.Group({ silent: true });
          chart.getZr().add(group);
          chart.getZr().on("rendered", follow);
        }
        for (const letter of letters) group.add(letter);
        drawn.push({ sector, letters, opacity: 1 });
      });
      follow();
    },
  };
};
