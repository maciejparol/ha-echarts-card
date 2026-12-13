import { addUnits, startOf } from "./span";

const PART =
  /\[([^\]]*)\]|L{1,2}|ll|Y{4}|YY|Q|M{1,4}|D{1,2}|d{3,4}|W{1,2}|H{1,2}|h{1,2}|m{1,2}|A|a/g;

const DAY = 86_400_000;

const weekOf = (at: number): number => {
  const thursday = addUnits(startOf(at, "week"), "day", 3);
  const days = Math.round((thursday - startOf(thursday, "year")) / DAY);
  return 1 + Math.floor(days / 7);
};

const two = (value: number): string => String(value).padStart(2, "0");

export const formatPattern = (pattern: string, at: number, lang: string): string => {
  const date = new Date(at);
  const local = (options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(lang, options).format(date);
  const hour = date.getHours();
  const half = hour % 12 || 12;
  const parts: Readonly<Record<string, () => string>> = {
    YYYY: () => String(date.getFullYear()),
    YY: () => two(date.getFullYear() % 100),
    Q: () => String(Math.floor(date.getMonth() / 3) + 1),
    MMMM: () => local({ month: "long" }),
    MMM: () => local({ month: "short" }),
    MM: () => two(date.getMonth() + 1),
    M: () => String(date.getMonth() + 1),
    DD: () => two(date.getDate()),
    D: () => String(date.getDate()),
    dddd: () => local({ weekday: "long" }),
    ddd: () => local({ weekday: "short" }),
    WW: () => two(weekOf(at)),
    W: () => String(weekOf(at)),
    HH: () => two(hour),
    H: () => String(hour),
    hh: () => two(half),
    h: () => String(half),
    mm: () => two(date.getMinutes()),
    m: () => String(date.getMinutes()),
    A: () => (hour < 12 ? "AM" : "PM"),
    a: () => (hour < 12 ? "am" : "pm"),
    L: () => local({ dateStyle: "short" }),
    LL: () => local({ dateStyle: "long" }),
    ll: () => local({ dateStyle: "medium" }),
  };
  return pattern.replace(
    PART,
    (part, literal: string | undefined) => literal ?? parts[part]?.() ?? part,
  );
};
