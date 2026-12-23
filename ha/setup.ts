import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  connect,
  postForm,
  postJson,
  setState,
  type Session,
  type Tokens,
} from "./api";
import { CONFIG, DASHBOARD, ENERGY, LIGHT, PEAK, POWER } from "./dashboard";

const run = promisify(execFile);
const HOUR = 3_600_000;
const DAYS = 4;
const START_MS = 180_000;
const LOG = "test-results/home-assistant.log";

const pathOf = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFile(pathOf(path), "utf8");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const docker = async (...args: string[]): Promise<string> => {
  const { stdout } = await run("docker", args, { maxBuffer: 2 ** 26 });
  return stdout.trim();
};

const versionOf = async (wanted: string): Promise<string> => {
  if (wanted === "oldest") {
    return (JSON.parse(await read("hacs.json")) as { homeassistant: string })
      .homeassistant;
  }
  if (wanted !== "current") return wanted;
  const found = /home-assistant\/home-assistant:(\S+)/.exec(await read("compose.yaml"));
  if (!found?.[1]) throw new Error("compose.yaml names no version of Home Assistant");
  return found[1];
};

const untilUp = async (url: string): Promise<void> => {
  const deadline = Date.now() + START_MS;
  while (Date.now() < deadline) {
    const response = await fetch(`${url}/api/onboarding`).catch(() => undefined);
    if (response?.ok) return;
    await pause(500);
  }
  throw new Error(`Home Assistant did not start in ${START_MS / 1000} s`);
};

const signUp = async (url: string): Promise<Tokens> => {
  const client_id = `${url}/`;
  const { auth_code } = (await postJson(`${url}/api/onboarding/users`, {
    client_id,
    name: "Test",
    username: "test",
    password: "test-only",
    language: "en",
  })) as { auth_code: string };
  const tokens = (await postForm(`${url}/auth/token`, {
    grant_type: "authorization_code",
    code: auth_code,
    client_id,
  })) as Tokens;
  return tokens;
};

const untilRunning = async (session: Session): Promise<void> => {
  const deadline = Date.now() + START_MS;
  while (Date.now() < deadline) {
    const { state } = (await session.call({ type: "get_config" })) as { state: string };
    if (state === "RUNNING") return;
    await pause(500);
  }
  throw new Error("Home Assistant did not finish starting");
};

const importStatistics = async (
  session: Session,
  metadata: Record<string, unknown>,
  added: { mean_type: number; unit_class: string },
  stats: Record<string, unknown>[],
): Promise<void> => {
  const message = { type: "recorder/import_statistics", stats };
  try {
    await session.call({ ...message, metadata: { ...metadata, ...added } });
  } catch {
    await session.call({ ...message, metadata });
  }
};

const fill = async (url: string, token: string, session: Session): Promise<void> => {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  const midnight = Math.floor(now / (24 * HOUR)) * 24 * HOUR;
  const from = midnight - DAYS * 24 * HOUR;
  const hours = Array.from({ length: (now - from) / HOUR }, (_, hour) => ({
    hour,
    start: new Date(from + hour * HOUR).toISOString(),
  }));
  await importStatistics(
    session,
    {
      statistic_id: ENERGY,
      source: "test",
      name: "Test energy",
      unit_of_measurement: "kWh",
      has_mean: false,
      has_sum: true,
    },
    { mean_type: 0, unit_class: "energy" },
    hours.map(({ hour, start }) => ({ start, state: hour + 1, sum: hour + 1 })),
  );

  const power = {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Power",
  };
  await setState(url, token, PEAK, "1000", { ...power, friendly_name: "Peak" });
  for (const [index, state] of ["420", "560", "380", "500"].entries()) {
    await setState(url, token, POWER, state, power);
    await setState(url, token, LIGHT, index % 2 ? "on" : "off", {
      friendly_name: "Light",
    });
    await pause(300);
  }
  await importStatistics(
    session,
    {
      statistic_id: POWER,
      source: "recorder",
      name: null,
      unit_of_measurement: "W",
      has_mean: true,
      has_sum: false,
    },
    { mean_type: 1, unit_class: "power" },
    hours.map(({ hour, start }) => {
      const mean = 450 + 200 * Math.sin(hour / 4);
      return { start, mean, min: mean - 60, max: mean + 60 };
    }),
  );
};

const savePreferences = async (session: Session): Promise<void> => {
  const grid = {
    type: "grid",
    stat_energy_from: ENERGY,
    stat_energy_to: null,
    stat_cost: null,
    entity_energy_price: null,
    number_energy_price: null,
    stat_compensation: null,
    entity_energy_price_export: null,
    number_energy_price_export: null,
    cost_adjustment_day: 0,
  };
  const { stat_energy_from, stat_cost, entity_energy_price, number_energy_price } =
    grid;
  const older = {
    type: "grid",
    flow_from: [
      { stat_energy_from, stat_cost, entity_energy_price, number_energy_price },
    ],
    flow_to: [],
    cost_adjustment_day: 0,
  };
  const save = (source: Record<string, unknown>) =>
    session.call({ type: "energy/save_prefs", energy_sources: [source] });
  await save(grid).catch(() => save(older));
};

const furnish = async (url: string, { access_token }: Tokens): Promise<void> => {
  const session = await connect(url, access_token);
  try {
    await untilRunning(session);
    await fill(url, access_token, session);
    await savePreferences(session);
    await session.call({
      type: "lovelace/resources/create",
      res_type: "module",
      url: "/local/echarts-card/echarts-card.js",
    });
    await session.call({
      type: "lovelace/dashboards/create",
      url_path: DASHBOARD,
      title: "Test",
      mode: "storage",
    });
    await session.call({
      type: "lovelace/config/save",
      url_path: DASHBOARD,
      config: CONFIG,
    });
  } finally {
    session.close();
  }
};

export default async function setup(): Promise<() => Promise<void>> {
  const version = await versionOf(process.env.HA_VERSION ?? "current");
  const container = await docker(
    "create",
    "--publish",
    "127.0.0.1::8123",
    "--volume",
    `${pathOf("ha/configuration.yaml")}:/config/configuration.yaml:ro`,
    "--volume",
    `${pathOf("dist")}:/config/www/echarts-card:ro`,
    `ghcr.io/home-assistant/home-assistant:${version}`,
  );
  const remove = async () => {
    const state = await docker("inspect", "--format", "{{json .State}}", container);
    const { stdout, stderr } = await run("docker", ["logs", container], {
      maxBuffer: 2 ** 26,
    });
    await mkdir(pathOf("test-results"), { recursive: true });
    await writeFile(pathOf(LOG), `${state}\n${stdout}${stderr}`);
    const { Running, ExitCode } = JSON.parse(state) as {
      Running: boolean;
      ExitCode: number;
    };
    if (!Running) {
      console.error(`Home Assistant stopped by itself, with ${ExitCode}; see ${LOG}`);
    }
    await docker("rm", "--force", "--volumes", container);
  };
  try {
    await docker("cp", pathOf("ha/storage"), `${container}:/config/.storage`);
    await docker("start", container);
    const url = `http://${await docker("port", container, "8123/tcp")}`;
    await untilUp(url);
    const tokens = await signUp(url);
    await furnish(url, tokens);
    process.env.HA_URL = url;
    process.env.HA_TOKENS = JSON.stringify(tokens);
    console.info(`Home Assistant ${version} at ${url}`);
  } catch (error) {
    await remove();
    console.error(await read(LOG));
    throw error;
  }
  return remove;
}
