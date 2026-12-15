const dayMs = 86_400_000;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface DateOptions {
  date?: string;
  from?: string;
  to?: string;
}

export interface DateRange {
  first: string;
  last: string;
}

function utcMidnight(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function addDays(day: string, count: number): string {
  return new Date(utcMidnight(day) + count * dayMs).toISOString().split("T")[0];
}

export function labelDay(day: string): string {
  return `${weekdays[new Date(utcMidnight(day)).getUTCDay()]} ${day}`;
}

export function previousWorkday(day: string): string {
  const weekday = new Date(utcMidnight(day)).getUTCDay();
  return addDays(day, weekday === 1 ? -3 : weekday === 0 ? -2 : -1);
}

function resolveDay(value: string, today: string): string {
  if (value === "today") return today;
  if (value === "yesterday") return addDays(today, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(utcMidnight(value)) && addDays(value, 0) === value) {
    return value;
  }
  throw new Error(`bad -date ${JSON.stringify(value)}: want YYYY-MM-DD, today or yesterday`);
}

export function resolveRange({ date, from, to }: DateOptions, today: string): DateRange {
  if (!from && !to) {
    const day = date ? resolveDay(date, today) : previousWorkday(today);
    return { first: day, last: day };
  }
  if (date) throw new Error("-date can't be combined with -from or -to");
  if (!from) throw new Error("-to needs -from");

  const first = resolveDay(from, today);
  const last = to ? resolveDay(to, today) : today;
  if (last < first) throw new Error(`-to ${last} is before -from ${first}`);
  return { first, last };
}

function makeFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  });
}

export class ProfileTimeZone {
  readonly name: string;
  private readonly formatter: Intl.DateTimeFormat;

  constructor(profileZone?: string) {
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let name = profileZone || localZone;
    let formatter: Intl.DateTimeFormat;
    try {
      formatter = makeFormatter(name);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      name = localZone;
      formatter = makeFormatter(name);
    }
    this.name = name;
    this.formatter = formatter;
  }

  at(instant: number): { date: string; time: string } {
    const { year, month, day, hour, minute } = this.parts(instant);
    return { date: `${year.padStart(4, "0")}-${month}-${day}`, time: `${hour}:${minute}` };
  }

  startOfDay(day: string): number {
    const midnight = utcMidnight(day);
    const before = this.offsetAt(midnight - dayMs);
    const after = this.offsetAt(midnight + dayMs);
    if (before === after) return midnight - before;

    // At an overlap use the first midnight. At a gap move forward by the offset change.
    const earlier = midnight - Math.max(before, after);
    if (earlier + this.offsetAt(earlier) === midnight) return earlier;
    return midnight - Math.min(before, after);
  }

  private parts(instant: number): Record<string, string> {
    return Object.fromEntries(this.formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
  }

  private offsetAt(instant: number): number {
    const offset = this.parts(instant).timeZoneName.slice(3);
    if (!offset) return 0;
    const [hours, minutes, seconds = 0] = offset.slice(1).split(":").map(Number);
    return (offset[0] === "-" ? -1 : 1) * (hours * 3600 + minutes * 60 + seconds) * 1000;
  }
}
