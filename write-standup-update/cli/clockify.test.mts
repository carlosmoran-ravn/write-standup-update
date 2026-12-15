import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { IncomingMessage } from "node:http";
import https from "node:https";
import type { RequestOptions } from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadReport } from "./clockify.mts";
import type { Entry } from "./clockify.mts";
import { addDays, previousWorkday, ProfileTimeZone, resolveRange } from "./dates.mts";
import { formatReport, ticketOf } from "./report.mts";

test("previous workday skips the weekend", () => {
  for (const [day, previous] of [
    ["2026-11-02", "2026-10-30"],
    ["2026-11-04", "2026-11-03"],
    ["2026-11-07", "2026-11-06"],
    ["2026-11-08", "2026-11-06"],
  ]) {
    assert.equal(previousWorkday(day), previous);
  }
});

test("resolves single dates and inclusive ranges", () => {
  const today = "2026-11-08";
  assert.deepEqual(resolveRange({}, today), { first: "2026-11-06", last: "2026-11-06" });
  assert.deepEqual(resolveRange({ date: "today" }, today), { first: today, last: today });
  assert.deepEqual(resolveRange({ date: "yesterday" }, today), { first: "2026-11-07", last: "2026-11-07" });
  assert.deepEqual(resolveRange({ date: "2026-11-03" }, today), { first: "2026-11-03", last: "2026-11-03" });
  assert.deepEqual(resolveRange({ from: "2026-11-02" }, today), { first: "2026-11-02", last: today });
  assert.deepEqual(resolveRange({ from: "2026-11-02", to: "yesterday" }, today), { first: "2026-11-02", last: "2026-11-07" });

  assert.throws(() => resolveRange({ date: "2026-02-30" }, today), /bad -date/);
  assert.throws(() => resolveRange({ date: "11/03" }, today), /bad -date/);
  assert.throws(() => resolveRange({ from: "11/03" }, today), /bad -date/);
  assert.throws(() => resolveRange({ from: "2026-11-03", to: "11/03" }, today), /bad -date/);
  assert.throws(() => resolveRange({ date: "today", from: "today" }, today), /can't be combined/);
  assert.throws(() => resolveRange({ date: "today", to: "today" }, today), /can't be combined/);
  assert.throws(() => resolveRange({ to: "today" }, today), /needs -from/);
  assert.throws(() => resolveRange({ from: "today", to: "yesterday" }, today), /is before/);
});

test("uses profile midnight across daylight saving changes", () => {
  const zone = new ProfileTimeZone("America/New_York");
  const day = "2026-03-08";
  assert.equal(zone.at(Date.parse("2026-03-08T04:30:00Z")).date, "2026-03-07");
  assert.equal(zone.startOfDay(day), Date.parse("2026-03-08T05:00:00Z"));
  assert.equal(zone.startOfDay(addDays(day, 1)) - 1000, Date.parse("2026-03-09T03:59:59Z"));
  const midnightGap = new ProfileTimeZone("America/Sao_Paulo");
  assert.equal(midnightGap.startOfDay("2018-11-04"), Date.parse("2018-11-04T03:00:00Z"));
});

test("reads a legacy dotenv key and fetches every page in the profile time zone", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "clockify-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const env = join(directory, ".env");
  await writeFile(env, "# Local settings\n\nexport CLOCKYFY_API_KEY = 'fixture-key'\n");

  for (const name of ["CLOCKIFY_API_KEY", "CLOCKYFY_API_KEY", "SSL_CERT_FILE"]) {
    const original = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (original !== undefined) process.env[name] = original;
    });
  }

  const requests: URL[] = [];
  const later = { description: "APP-2 Later", timeInterval: { start: "2026-03-08T12:00:00Z", end: "2026-03-08T13:00:00Z" }, tags: [{ name: "sync" }] };
  const earlier = { description: "APP-1 Earlier", timeInterval: { start: "2026-03-08T06:00:00Z", end: "2026-03-08T07:00:00Z" }, project: { name: "App" } };
  const mock = t.mock.method(https, "get", (url: URL, options: RequestOptions, receive: (response: IncomingMessage) => void) => {
    assert.deepEqual(options.headers, { "X-Api-Key": "fixture-key" });
    requests.push(url);
    const data = url.pathname.endsWith("/user")
      ? { id: "user-1", defaultWorkspace: "workspace-1", settings: { timeZone: "America/New_York" } }
      : url.searchParams.get("page") === "1" ? Array(200).fill(later) : [earlier];
    const response = new IncomingMessage(new Socket());
    response.statusCode = 200;
    response.push(JSON.stringify(data));
    response.push(null);
    receive(response);
    return new EventEmitter();
  });
  syncBuiltinESMExports();
  t.after(() => {
    mock.mock.restore();
    syncBuiltinESMExports();
  });

  const report = await loadReport({ date: "2026-03-08", env }, Date.parse("2026-03-09T04:00:00Z"));
  assert.equal(report.entries.length, 201);
  assert.equal(report.entries[0].description, "APP-1 Earlier");
  assert.equal(report.entries[0].project, "App");
  assert.deepEqual(report.entries[200].tags, ["sync"]);
  assert.deepEqual(requests.map((url) => url.pathname), [
    "/api/v1/user",
    "/api/v1/workspaces/workspace-1/user/user-1/time-entries",
    "/api/v1/workspaces/workspace-1/user/user-1/time-entries",
  ]);
  assert.deepEqual(Object.fromEntries(requests[1].searchParams), {
    start: "2026-03-08T05:00:00Z",
    end: "2026-03-09T03:59:59Z",
    hydrated: "true",
    "page-size": "200",
    page: "1",
  });
  assert.equal(requests[2].searchParams.get("page"), "2");
});

function entry(description: string, start: string, end: string | null): Entry {
  return { description, start: Date.parse(start), end: end === null ? null : Date.parse(end), tags: [] };
}

test("extracts the first ticket from the description, task, or project", () => {
  const work = { ...entry("Code review CLAW-1463 filter catalog", "2026-11-03T09:00:00Z", null), task: "BH-12 fix", project: "APP-1" };
  assert.equal(ticketOf(work), "CLAW-1463");
  assert.equal(ticketOf({ ...work, description: "Pairing" }), "BH-12");
  assert.equal(ticketOf({ ...work, description: "Pairing", task: "" }), "APP-1");
  assert.equal(ticketOf({ ...work, description: "utf-8 cleanup", task: "", project: "" }), "");
});

test("groups time by ticket or description and counts a running timer", () => {
  const date = "2026-11-03";
  const at = (time: string) => `${date}T${time}:00Z`;
  const entries = [
    entry("Daily standup", at("09:00"), at("09:15")),
    entry("CLAW-1545 Show what needs attention", at("09:15"), at("11:00")),
    entry("CLAW-1545 Show what needs attention", at("13:00"), at("14:00")),
    entry("Code review CLAW-1463", at("14:00"), at("14:30")),
    entry("CLAW-1559 Polish", at("15:00"), null),
  ];
  const report = formatReport({ first: date, last: date, timeZone: new ProfileTimeZone("UTC"), entries, now: Date.parse(at("15:20")) });
  for (const line of [
    "Tue 2026-11-03 (UTC): 3h50m tracked",
    "15:00-running  0h20m  CLAW-1559 Polish",
    "CLAW-1545   2h45m  CLAW-1545 Show what needs attention",
    "CLAW-1463   0h30m  Code review CLAW-1463",
    "-           0h15m  Daily standup",
  ]) {
    assert.ok(report.split("\n").some((row) => row.endsWith(line)), report);
  }
});

test("prefixes entries with the date for multi-day reports", () => {
  const entries = [
    entry("CLAW-1545 Show what needs attention", "2026-11-02T09:00:00Z", "2026-11-02T10:00:00Z"),
    entry("CLAW-1545 Show what needs attention", "2026-11-06T10:00:00Z", "2026-11-06T12:00:00Z"),
  ];
  const report = formatReport({
    first: "2026-11-02", last: "2026-11-06", timeZone: new ProfileTimeZone("UTC"), entries, now: Date.parse("2026-11-06T12:00:00Z"),
  });
  assert.ok(report.includes("Mon 2026-11-02 to Fri 2026-11-06 (UTC): 3h00m tracked"));
  assert.ok(report.includes("2026-11-02 09:00-10:00    1h00m  CLAW-1545"));
  assert.ok(report.includes("2026-11-06 10:00-12:00    2h00m  CLAW-1545"));
});
