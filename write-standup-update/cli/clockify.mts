import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { addDays, ProfileTimeZone, resolveRange } from "./dates.mts";
import type { DateOptions, DateRange } from "./dates.mts";

const baseUrl = "https://api.clockify.me/api/v1";
const pageSize = 200;
const keyNames = ["CLOCKIFY_API_KEY", "CLOCKYFY_API_KEY"];

interface User {
  id: string;
  activeWorkspace?: string;
  defaultWorkspace?: string;
  settings?: { timeZone?: string };
}

interface ApiEntry {
  description?: string | null;
  timeInterval: { start: string; end?: string | null };
  project?: { name: string } | null;
  task?: { name: string } | null;
  tags?: { name: string }[] | null;
}

export interface Entry {
  description: string;
  start: number;
  end: number | null;
  project?: string;
  task?: string;
  tags: string[];
}

export interface Report extends DateRange {
  timeZone: ProfileTimeZone;
  entries: Entry[];
  now: number;
}

function keyFrom(values: Record<string, string | undefined>): string | undefined {
  return keyNames.map((name) => values[name]).find(Boolean);
}

async function apiKey(envPath?: string): Promise<string> {
  const envKey = keyFrom(process.env);
  if (envKey) return envKey;

  const paths = envPath ? [envPath] : [fileURLToPath(new URL(".env", import.meta.url)), ".env"];
  for (const path of paths) {
    let contents: string;
    try {
      contents = await readFile(path, "utf8");
    } catch (error) {
      if (!envPath && (error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    const key = keyFrom(parseEnv(contents));
    if (key) return key;
  }
  throw new Error(`no API key: set ${keyNames.join(" or ")} in the environment or a .env (looked in ${paths.join(", ")})`);
}

async function certificateBundle(): Promise<Buffer | undefined> {
  const path = process.env.SSL_CERT_FILE;
  if (!path) return undefined;
  const ca = await readFile(path).catch((error: Error) => {
    throw new Error(`SSL_CERT_FILE: ${error.message}`, { cause: error });
  });
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) {
    throw new Error(`SSL_CERT_FILE ${path}: no PEM certificates`);
  }
  return ca;
}

async function getJson<T>(path: string, key: string, ca?: Buffer, query?: URLSearchParams): Promise<T> {
  const url = new URL(baseUrl + path);
  if (query) url.search = query.toString();
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, {
      headers: { "X-Api-Key": key },
      signal: AbortSignal.timeout(20_000),
      ca,
    }, resolve).on("error", reject);
  });

  response.setEncoding("utf8");
  let body = "";
  for await (const chunk of response) {
    body += chunk;
    if (response.statusCode !== 200 && body.length >= 512) break;
  }
  if (response.statusCode !== 200) {
    throw new Error(`GET ${path}: ${response.statusCode} ${response.statusMessage}: ${body.slice(0, 512).trim()}`);
  }
  return JSON.parse(body) as T;
}

function apiTime(instant: number): string {
  return new Date(instant).toISOString().replace(".000Z", "Z");
}

function parseEntry({ description, timeInterval, project, task, tags }: ApiEntry): Entry {
  const start = Date.parse(timeInterval.start);
  const end = timeInterval.end == null ? null : Date.parse(timeInterval.end);
  if (!Number.isFinite(start) || (end != null && !Number.isFinite(end))) {
    throw new Error("Clockify returned an invalid time entry timestamp");
  }
  return {
    description: description ?? "",
    start,
    end,
    project: project?.name,
    task: task?.name,
    tags: tags?.map(({ name }) => name) ?? [],
  };
}

export async function loadReport(options: DateOptions & { env?: string }, now = Date.now()): Promise<Report> {
  const key = await apiKey(options.env);
  const ca = await certificateBundle();
  const user = await getJson<User>("/user", key, ca);
  const timeZone = new ProfileTimeZone(user.settings?.timeZone);
  const range = resolveRange(options, timeZone.at(now).date);
  const workspace = user.activeWorkspace || user.defaultWorkspace;
  if (!workspace || !user.id) throw new Error("Clockify profile is missing a workspace or user ID");

  const path = `/workspaces/${encodeURIComponent(workspace)}/user/${encodeURIComponent(user.id)}/time-entries`;
  const query = new URLSearchParams({
    start: apiTime(timeZone.startOfDay(range.first)),
    end: apiTime(timeZone.startOfDay(addDays(range.last, 1)) - 1000),
    hydrated: "true",
    "page-size": String(pageSize),
  });
  const entries: Entry[] = [];
  for (let page = 1; ; page++) {
    query.set("page", String(page));
    const batch = await getJson<ApiEntry[] | null>(path, key, ca, query) ?? [];
    entries.push(...batch.map(parseEntry));
    if (batch.length < pageSize) break;
  }
  entries.sort((a, b) => a.start - b.start);
  return { ...range, entries, timeZone, now };
}
