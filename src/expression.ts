type Values = ReadonlyMap<string, number | null>;

type Node =
  | { kind: "number"; value: number }
  | { kind: "name"; name: string }
  | { kind: "minus"; of: Node }
  | { kind: "math"; sign: string; left: Node; right: Node }
  | { kind: "call"; name: string; given: Node[] };

export interface Expression {
  names: string[];
  valueOf: (values: Values) => number | null;
  addsUp: (adds: ReadonlySet<string>) => boolean;
}

const FUNCTIONS: Readonly<Record<string, (...values: number[]) => number>> = {
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
};

const TOKEN = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([\p{L}_][\p{L}\p{N}_]*)|([-+*/(),]))/uy;
const NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;

export const isName = (text: string): boolean =>
  NAME.test(text) && !Object.hasOwn(FUNCTIONS, text);

interface Token {
  kind: "number" | "name" | "sign" | "end";
  text: string;
}

const tokensOf = (text: string): Token[] => {
  const tokens: Token[] = [];
  const source = text.trimEnd();
  let at = 0;
  while (at < source.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(source);
    if (!match) {
      throw new Error(`"${source.slice(at).trim().charAt(0)}" is not allowed`);
    }
    const [, number, name, sign] = match;
    if (number !== undefined) tokens.push({ kind: "number", text: number });
    else if (name !== undefined) tokens.push({ kind: "name", text: name });
    else tokens.push({ kind: "sign", text: sign ?? "" });
    at = TOKEN.lastIndex;
  }
  return tokens;
};

const END: Token = { kind: "end", text: "the end" };

const treeOf = (text: string): Node => {
  const tokens = tokensOf(text);
  let at = 0;
  const peek = (): Token => tokens[at] ?? END;
  const isSign = (...signs: string[]): boolean =>
    peek().kind === "sign" && signs.includes(peek().text);
  const next = (): Token => {
    const token = peek();
    at += 1;
    return token;
  };
  const expect = (sign: string): void => {
    if (!isSign(sign)) throw new Error(`"${sign}" is missing before ${said(peek())}`);
    next();
  };
  const said = (token: Token): string =>
    token.kind === "end" ? token.text : `"${token.text}"`;

  const single = (): Node => {
    const token = next();
    if (token.kind === "number") return { kind: "number", value: Number(token.text) };
    if (token.kind === "name") {
      if (!isSign("(")) {
        if (!isName(token.text)) throw new Error(`${token.text} needs brackets`);
        return { kind: "name", name: token.text };
      }
      if (isName(token.text)) {
        throw new Error(
          `there is no function ${token.text}; use one of: ${Object.keys(FUNCTIONS).join(", ")}`,
        );
      }
      next();
      const given = [sum()];
      while (isSign(",")) {
        next();
        given.push(sum());
      }
      expect(")");
      if (token.text === "abs" && given.length > 1) {
        throw new Error("abs takes one value");
      }
      return { kind: "call", name: token.text, given };
    }
    if (token.kind === "sign" && token.text === "-") {
      return { kind: "minus", of: single() };
    }
    if (token.kind === "sign" && token.text === "(") {
      const inside = sum();
      expect(")");
      return inside;
    }
    throw new Error(`a value is missing before ${said(token)}`);
  };
  const chain = (part: () => Node, ...signs: string[]): Node => {
    let left = part();
    while (isSign(...signs)) {
      const sign = next().text;
      left = { kind: "math", sign, left, right: part() };
    }
    return left;
  };
  const product = (): Node => chain(single, "*", "/");
  const sum = (): Node => chain(product, "+", "-");

  const tree = sum();
  if (peek().kind !== "end") {
    throw new Error(`+, -, * or / is missing before ${said(peek())}`);
  }
  return tree;
};

const math = (sign: string, left: number, right: number): number => {
  if (sign === "+") return left + right;
  if (sign === "-") return left - right;
  return sign === "*" ? left * right : left / right;
};

const evaluate = (node: Node, values: Values): number | null => {
  switch (node.kind) {
    case "number":
      return node.value;
    case "name":
      return values.get(node.name) ?? null;
    case "minus": {
      const value = evaluate(node.of, values);
      return value === null ? null : -value;
    }
    case "math": {
      const left = evaluate(node.left, values);
      const right = evaluate(node.right, values);
      return left === null || right === null ? null : math(node.sign, left, right);
    }
    case "call": {
      const given: number[] = [];
      for (const item of node.given) {
        const value = evaluate(item, values);
        if (value === null) return null;
        given.push(value);
      }
      return FUNCTIONS[node.name]?.(...given) ?? null;
    }
  }
};

const addsUp = (node: Node, adds: ReadonlySet<string>): boolean => {
  switch (node.kind) {
    case "number":
      return false;
    case "name":
      return adds.has(node.name);
    case "minus":
      return addsUp(node.of, adds);
    case "math": {
      const left = addsUp(node.left, adds);
      const right = addsUp(node.right, adds);
      if (node.sign === "*") return left !== right;
      return node.sign === "/" ? left && !right : left && right;
    }
    case "call":
      return node.given.every((item) => addsUp(item, adds));
  }
};

const namesIn = (node: Node): string[] => {
  switch (node.kind) {
    case "number":
      return [];
    case "name":
      return [node.name];
    case "minus":
      return namesIn(node.of);
    case "math":
      return [...namesIn(node.left), ...namesIn(node.right)];
    case "call":
      return node.given.flatMap(namesIn);
  }
};

const DIGITS = 12;

export const parseExpression = (text: string): Expression => {
  const tree = treeOf(text);
  return {
    names: [...new Set(namesIn(tree))],
    valueOf: (values) => {
      const value = evaluate(tree, values);
      return value === null || !Number.isFinite(value)
        ? null
        : Number(value.toPrecision(DIGITS));
    },
    addsUp: (adds) => addsUp(tree, adds),
  };
};
