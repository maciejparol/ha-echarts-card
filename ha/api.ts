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

const answerIn = (event: MessageEvent): Answer =>
  JSON.parse(String(event.data)) as Answer;

export const connect = (url: string, token: string): Promise<Session> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url.replace("http", "ws")}/api/websocket`);
    let last = 0;
    const session: Session = {
      call: (message) =>
        new Promise((done, failed) => {
          last += 1;
          const id = last;
          const listen = (event: MessageEvent) => {
            const answer = answerIn(event);
            if (answer.id !== id) return;
            socket.removeEventListener("message", listen);
            if (answer.success) done(answer.result);
            else {
              failed(
                new Error(`${message.type}: ${answer.error?.message ?? "failed"}`),
              );
            }
          };
          socket.addEventListener("message", listen);
          socket.send(JSON.stringify({ id, ...message }));
        }),
      close: () => {
        socket.close();
      },
    };
    socket.addEventListener("error", () => {
      reject(new Error(`No websocket at ${url}`));
    });
    socket.addEventListener("message", (event) => {
      const { type } = answerIn(event);
      if (type === "auth_required") {
        socket.send(JSON.stringify({ type: "auth", access_token: token }));
      } else if (type === "auth_ok") {
        resolve(session);
      } else if (type === "auth_invalid") {
        reject(new Error("Home Assistant refused the token"));
      }
    });
  });
