import { color as zcolor } from "echarts/core";
import { textWidth } from "../labels";
import { alpha, readableOn } from "../theme";
import {
  baseOption,
  formatSeriesValue,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";
import { shared } from "./single";

interface TreeNode {
  name: string;
  value: number;
  entity?: string;
  color: string;
  children: TreeNode[];
}

interface Draft {
  name: string;
  value?: number;
  entity?: string;
  color?: string;
  own: boolean;
  children: Draft[];
}

const total = (draft: Draft): number =>
  draft.value ?? draft.children.reduce((sum, child) => sum + total(child), 0);

const SEPARATOR = "\u0000";

const keysOf = (paths: readonly string[][]): string[][] => {
  let ambiguous = new Set<string>();
  const keyed = (path: readonly string[]) => {
    const keys: string[] = [];
    path.forEach((name, position) => {
      const parent = keys[position - 1];
      if (parent === undefined) keys.push(name);
      else if (path[position - 1] === name) keys.push(parent);
      else keys.push(ambiguous.has(name) ? `${parent}${SEPARATOR}${name}` : name);
    });
    return keys;
  };
  for (;;) {
    const parentsOf = new Map<string, Set<string>>();
    for (const path of paths) {
      const keys = keyed(path);
      path.forEach((name, position) => {
        const parent = keys[position - 1];
        if (parent === undefined || path[position - 1] === name) return;
        const known = parentsOf.get(name) ?? new Set<string>();
        known.add(parent);
        parentsOf.set(name, known);
      });
    }
    const next = new Set(
      [...parentsOf].filter(([, parents]) => parents.size > 1).map(([name]) => name),
    );
    if (next.size === ambiguous.size) return paths.map(keyed);
    ambiguous = next;
  }
};

export const hierarchy = (context: BuildContext): TreeNode[] => {
  const { names, colors, theme, t } = context;
  const shown = visible(context);
  const drafts = new Map<string, Draft>();
  const parents = new Map<string, string>();
  const draftOf = (key: string): Draft => {
    let draft = drafts.get(key);
    if (!draft) {
      draft = {
        name: key.slice(key.lastIndexOf(SEPARATOR) + 1),
        own: false,
        children: [],
      };
      drafts.set(key, draft);
    }
    return draft;
  };
  const paths = keysOf(
    shown.map((series) => [
      ...[...series.ancestors, series.source ?? ""].filter(Boolean),
      names[series.index] ?? series.entity,
    ]),
  );
  shown.forEach((series, position) => {
    const path = paths[position] ?? [];
    const draft = draftOf(path.at(-1) ?? series.entity);
    const value = context.data[series.index]?.value ?? null;
    if (value !== null) draft.value = (draft.value ?? 0) + Math.max(value, 0);
    draft.entity ??= series.entity;
    draft.color ??= colors[series.index];
    draft.own ||= series.color !== undefined;
    path.forEach((key, step) => {
      const parent = path[step - 1];
      if (parent !== undefined && parent !== key && !parents.has(key)) {
        parents.set(key, parent);
      }
    });
  });
  for (const [child, parent] of parents) {
    let ancestor: string | undefined = parent;
    const seen = new Set([child]);
    while (ancestor !== undefined && !seen.has(ancestor)) {
      seen.add(ancestor);
      ancestor = parents.get(ancestor);
    }
    if (ancestor === undefined) draftOf(parent).children.push(draftOf(child));
    else parents.delete(child);
  }
  const roots = [...drafts]
    .filter(([key]) => !parents.has(key))
    .map(([, draft]) => draft);

  let extra = shown.length;
  const finish = (
    draft: Draft,
    inherited: string | undefined,
    position: number,
    siblings: number,
  ): TreeNode => {
    let color = draft.own || inherited === undefined ? draft.color : undefined;
    if (!color && inherited !== undefined) {
      color = zcolor.lift(inherited, 0.12 + (0.42 * position) / Math.max(siblings, 1));
    }
    color ??= theme.palette[extra++ % theme.palette.length] ?? theme.primary;
    const children = draft.children.map((child, index) =>
      finish(child, color, index, draft.children.length),
    );
    const sum = children.reduce((all, child) => all + child.value, 0);
    const value = Math.max(draft.value ?? 0, sum);
    if (children.length && value > sum * 1.005) {
      children.push({
        name: t("other"),
        value: value - sum,
        color: alpha(theme.secondary, 0.35),
        children: [],
      });
    }
    return { name: draft.name, value, entity: draft.entity, color, children };
  };
  return roots
    .filter((root) => total(root) > 0)
    .map((root, index) => finish(root, undefined, index, roots.length));
};

const toData = (
  node: TreeNode,
  theme: BuildContext["theme"],
  labels?: (node: TreeNode) => { label: Json; upperLabel: Json },
): Json => {
  const { label, upperLabel } = labels?.(node) ?? {};
  return {
    name: node.name,
    value: node.value,
    entity: node.entity,
    itemStyle: { color: node.color },
    label: { color: readableOn(node.color, theme), ...label },
    upperLabel,
    children: node.children.length
      ? node.children.map((child) => toData(child, theme, labels))
      : undefined,
  };
};

interface TreeParams {
  name?: string;
  value?: number;
  color?: string;
  treePathInfo?: { name: string; value: number | number[] }[];
}

const common = (context: BuildContext, roots: TreeNode[]) => {
  const { theme, fmt } = context;
  const shown = visible(context);
  const unit = shared(
    context,
    shown.map((series) => ({ index: series.index })),
  );
  const sum = roots.reduce((all, root) => all + root.value, 0);
  const format = (value: number) =>
    unit === undefined ? fmt.number(value) : formatSeriesValue(context, unit, value);
  const tooltip = {
    ...tooltipStyle(theme),
    trigger: "item",
    formatter: (params: TreeParams) => {
      const path = (params.treePathInfo ?? [])
        .slice(1, -1)
        .map((step) => step.name)
        .filter(Boolean);
      const value = params.value ?? 0;
      return (
        (path.length ? tooltipTitle(path.join(" › ")) : "") +
        tooltipRow(
          typeof params.color === "string" ? params.color : theme.primary,
          params.name ?? "",
          format(value),
        ) +
        tooltipRow("transparent", "", fmt.percent(sum ? value / sum : 0))
      );
    },
  };
  return { sum, format, tooltip };
};

const TILE_VALUE = 14;
const GROUP_LABEL = 11;
const GROUP_HEIGHT = 22;

export const buildTreemap = (context: BuildContext): Json => {
  const { theme } = context;
  const roots = hierarchy(context);
  const { format, tooltip } = common(context, roots);
  const [only] = roots;
  const top = roots.length === 1 && only?.children.length ? only.children : roots;
  const wide = (text: string, font: string): Json => ({
    rich: { value: { width: Math.ceil(textWidth(text, `${font} ${theme.font}`)) } },
  });
  const labels = ({ value }: TreeNode) => ({
    label: wide(format(value), `700 ${TILE_VALUE}px`),
    upperLabel: wide(`  ${format(value)}`, `600 ${GROUP_LABEL}px`),
  });
  const group = { lineHeight: GROUP_HEIGHT };
  return {
    ...baseOption(context),
    tooltip,
    series: [
      {
        id: "treemap",
        type: "treemap",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        squareRatio: 0.5 * (1 + Math.sqrt(5)),
        data: top.map((root) => toData(root, theme, labels)),
        itemStyle: { borderColor: theme.background, borderWidth: 0, gapWidth: 3 },
        label: {
          show: true,
          fontSize: 12,
          overflow: "truncate",
          formatter: (params: { name?: string; value?: number }) =>
            `{name|${params.name ?? ""}}\n{value|${format(params.value ?? 0)}}`,
          rich: {
            name: { fontSize: 11, lineHeight: 16, opacity: 0.85 },
            value: { fontSize: TILE_VALUE, fontWeight: 700, lineHeight: 18 },
          },
        },
        upperLabel: {
          show: true,
          height: GROUP_HEIGHT,
          color: theme.text,
          textBorderWidth: 0,
          fontSize: GROUP_LABEL,
          fontWeight: 600,
          formatter: (params: { name?: string; value?: number }) =>
            `{name|${params.name ?? ""}}{value|  ${format(params.value ?? 0)}}`,
          rich: { name: group, value: group },
        },
        levels: [
          { itemStyle: { gapWidth: 4, borderRadius: 10 }, upperLabel: { show: false } },
          {
            itemStyle: { gapWidth: 2, borderWidth: 2, borderRadius: 8 },
          },
          { itemStyle: { gapWidth: 2, borderWidth: 2, borderRadius: 6 } },
        ],
        emphasis: { itemStyle: { shadowBlur: 16, shadowColor: "rgba(0,0,0,0.25)" } },
      },
    ],
  };
};

export const buildSunburst = (context: BuildContext): Json => {
  const { theme, t } = context;
  const roots = hierarchy(context);
  const { sum, format, tooltip } = common(context, roots);
  return {
    ...baseOption(context),
    tooltip,
    title: {
      text: format(sum),
      subtext: t("total"),
      left: "center",
      top: "middle",
      itemGap: 2,
      textStyle: { color: theme.text, fontSize: 16, fontWeight: 700 },
      subtextStyle: { color: theme.secondary, fontSize: 10 },
    },
    series: [
      {
        id: "sunburst",
        type: "sunburst",
        radius: ["24%", "94%"],
        nodeClick: false,
        data: roots.map((root) => toData(root, theme)),
        itemStyle: {
          borderColor: theme.background,
          borderWidth: 2,
          borderRadius: 6,
        },
        label: {
          rotate: "radial",
          fontSize: 11,
          minAngle: 12,
          overflow: "truncate",
        },
        emphasis: { focus: "ancestor" },
        animationType: "scale",
        animationEasing: "elasticOut",
      },
    ],
  };
};
