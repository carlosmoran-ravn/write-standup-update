import type { Entry, Report } from "./clockify.mts";
import { labelDay } from "./dates.mts";

const ticketPattern = /\b[A-Z][A-Z0-9]+-\d+\b/;

export function ticketOf({ description, task, project }: Entry): string {
  return description.match(ticketPattern)?.[0]
    ?? task?.match(ticketPattern)?.[0]
    ?? project?.match(ticketPattern)?.[0]
    ?? "";
}

function describe(entry: Entry): string {
  const description = entry.description.trim() || "(no description)";
  const context: string[] = [];
  if (entry.project) context.push(`project: ${entry.project}`);
  if (entry.task) context.push(`task: ${entry.task}`);
  if (entry.tags.length) context.push(`tags: ${entry.tags.join(", ")}`);
  return context.length ? `${description}  (${context.join("; ")})` : description;
}

function formatDuration(ms: number): string {
  const minutes = Math.sign(ms) * Math.round(Math.abs(ms) / 60_000);
  return `${Math.trunc(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}m`;
}

interface Group {
  ticket: string;
  duration: number;
  descriptions: Set<string>;
}

export function formatReport({ first, last, entries, timeZone, now }: Report): string {
  const multiDay = first !== last;
  const rows: string[] = [];
  const groups = new Map<string, Group>();
  let total = 0;

  for (const entry of entries) {
    const start = timeZone.at(entry.start);
    const end = entry.end === null ? "running" : timeZone.at(entry.end).time;
    const duration = (entry.end ?? now) - entry.start;
    const prefix = multiDay ? `${start.date} ` : "";
    rows.push(`${prefix}${start.time}-${end.padEnd(7)} ${formatDuration(duration).padStart(6)}  ${describe(entry)}`);
    total += duration;

    const description = entry.description.trim();
    const ticket = ticketOf(entry);
    const key = ticket || `\0${description}`;
    let group = groups.get(key);
    if (!group) {
      group = { ticket, duration: 0, descriptions: new Set() };
      groups.set(key, group);
    }
    group.duration += duration;
    if (description) group.descriptions.add(description);
  }

  const span = multiDay ? `${labelDay(first)} to ${labelDay(last)}` : labelDay(first);
  const lines = [`Clockify entries for ${span} (${timeZone.name}): ${formatDuration(total)} tracked`, ""];
  if (!rows.length) return [...lines, "No time entries.", ""].join("\n");
  lines.push(...rows);

  const tickets: string[] = [];
  const other: string[] = [];
  for (const { ticket, duration, descriptions } of groups.values()) {
    const label = (ticket || "-").padEnd(10);
    const summary = `${label} ${formatDuration(duration).padStart(6)}  `;
    const description = [...descriptions].join(" | ");
    if (ticket) {
      tickets.push(summary + description);
    } else {
      other.push(summary + (description || "(no description)"));
    }
  }
  if (tickets.length) lines.push("", "By ticket:", ...tickets);
  if (other.length) lines.push("", "No ticket ID:", ...other);
  return [...lines, ""].join("\n");
}
