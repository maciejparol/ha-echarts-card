export interface Mark {
  x: number;
  y: number;
  color: string;
  border: string;
  size: number;
}

export interface Cursor {
  x: number;
  top: number;
  height: number;
  background: string;
  width: number;
}

export interface Layer {
  cursor(cursor: Cursor | undefined, spots: readonly Mark[]): void;
  beats(beats: readonly Mark[], glideMs: number, enterMs: number): void;
}

interface LineStyle {
  color?: unknown;
  width?: unknown;
  type?: unknown;
}

const DASHES: Readonly<Record<string, readonly number[]>> = {
  dashed: [4, 4],
  dotted: [1, 3],
};

export const strokeOf = (
  style: LineStyle = {},
): Pick<Cursor, "background" | "width"> => {
  const color = typeof style.color === "string" ? style.color : "currentColor";
  const dashes: unknown =
    typeof style.type === "string" ? DASHES[style.type] : style.type;
  const [on = 0, off = on] = Array.isArray(dashes) ? (dashes as number[]) : [];
  return {
    width: typeof style.width === "number" ? style.width : 1,
    background:
      on > 0
        ? `repeating-linear-gradient(${color} 0 ${on}px, transparent ${on}px ${on + off}px)`
        : color,
  };
};

const make = (name: string, rings = 0): HTMLElement => {
  const element = document.createElement("div");
  element.className = name;
  for (let ring = 0; ring < rings; ring += 1)
    element.append(document.createElement("i"));
  return element;
};

const place = (element: HTMLElement, { x, y, color, border, size }: Mark): void => {
  element.style.transform = `translate(${x}px, ${y}px)`;
  element.style.setProperty("--color", color);
  element.style.setProperty("--border", border);
  element.style.setProperty("--size", `${size}px`);
};

export const createLayer = (parent: HTMLElement): Layer => {
  const root = make("live");
  root.setAttribute("aria-hidden", "true");
  const line = make("cursor");
  line.hidden = true;
  root.append(line);
  parent.append(root);
  const spots: HTMLElement[] = [];
  const beats: HTMLElement[] = [];

  const fill = (
    pool: HTMLElement[],
    marks: readonly Mark[],
    create: () => HTMLElement,
  ): void => {
    while (pool.length < marks.length) {
      const element = create();
      pool.push(element);
      root.append(element);
    }
    while (pool.length > marks.length) pool.pop()?.remove();
    marks.forEach((mark, index) => {
      const element = pool[index];
      if (element) place(element, mark);
    });
  };

  return {
    cursor: (cursor, marks) => {
      line.hidden = cursor === undefined;
      if (cursor) {
        line.style.transform = `translate(${cursor.x - cursor.width / 2}px, ${cursor.top}px)`;
        line.style.height = `${cursor.height}px`;
        line.style.width = `${cursor.width}px`;
        line.style.background = cursor.background;
      }
      fill(spots, marks, () => make("spot"));
    },
    beats: (marks, glideMs, enterMs) => {
      root.style.setProperty("--glide", `${glideMs}ms`);
      fill(beats, marks, () => {
        const element = make("beat", 2);
        element.style.setProperty("--enter", `${enterMs}ms`);
        return element;
      });
    },
  };
};
