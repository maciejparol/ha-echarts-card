import type { Preset, RangeSelector } from "./types";
import type { Span } from "./span";

export interface Turn {
  range: RangeSelector;
  preset: Preset;
  steps: number;
  held?: Span;
  picked?: Span;
  window?: Preset["window"];
}

interface Follower {
  readonly leads: boolean;
  follow(turn: Turn): void;
}

interface Group {
  members: Set<Follower>;
  turn?: Turn;
}

const groups = new Map<string, Group>();

export const joinGroup = (name: string, member: Follower): Turn | undefined => {
  const group = groups.get(name) ?? { members: new Set() };
  group.members.add(member);
  groups.set(name, group);
  return group.turn;
};

export const leaveGroup = (name: string, member: Follower): void => {
  const group = groups.get(name);
  if (!group) return;
  group.members.delete(member);
  if (group.members.size === 0) groups.delete(name);
  else if (![...group.members].some(({ leads }) => leads)) group.turn = undefined;
};

export const turnGroup = (name: string, from: Follower, turn: Turn): void => {
  const group = groups.get(name);
  if (!group) return;
  group.turn = turn;
  for (const member of group.members) if (member !== from) member.follow(turn);
};
