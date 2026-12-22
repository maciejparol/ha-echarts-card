export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

export type Message = Record<string, unknown> & { type: string };

interface Answer {
  id?: number;
  type: string;
  success?: boolean;
  result?: unknown;
  error?: { message: string };
}

const post = async (url: string, body: string, headers: Record<string, string>) => {
  const response = await fetch(url, { method: "POST", body, headers });
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as unknown;
};

export const postJson = (url: string, body: unknown, token?: string) =>
  post(url, JSON.stringify(body), {
    "content-type": "application/json",
    ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
  });

export const postForm = (url: string, fields: Record<string, string>) =>
  post(url, new URLSearchParams(fields).toString(), {
    "content-type": "application/x-www-form-urlencoded",
  });

export const setState = (
  url: string,
  token: string,
  entity: string,
  state: string,
  attributes: Record<string, unknown> = {},
) => postJson(`${url}/api/states/${entity}`, { state, attributes }, token);

export interface Session {
  call(message: Message): Promise<unknown>;
  close(): void;
}

export const connect = (url: string, token: string): Promise<Session> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url.replace("http", "ws")}/api/websocket`);
    const waiting = new Map<number, (answer: Answer) => void>();
    let last = 0;
    const session: Session = {
      call: (message) =>
        new Promise((done, failed) => {
          last += 1;
          waiting.set(last, ({ success, result, error }) => {
            if (success) done(result);
            else failed(new Error(`${message.type}: ${error?.message ?? "failed"}`));
          });
          socket.send(JSON.stringify({ id: last, ...message }));
        }),
      close: () => {
        socket.close();
      },
    };
    socket.addEventListener("error", () => {
      reject(new Error(`No websocket at ${url}`));
    });
    socket.addEventListener("message", ({ data }) => {
      const answer = JSON.parse(String(data)) as Answer;
      if (answer.type === "auth_required") {
        socket.send(JSON.stringify({ type: "auth", access_token: token }));
      } else if (answer.type === "auth_ok") {
        resolve(session);
      } else if (answer.type === "auth_invalid") {
        reject(new Error("Home Assistant refused the token"));
      } else if (answer.id !== undefined) {
        waiting.get(answer.id)?.(answer);
        waiting.delete(answer.id);
      }
    });
  });
