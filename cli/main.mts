import { loadReport } from "./clockify.mts";
import type { DateOptions } from "./dates.mts";
import { formatReport } from "./report.mts";

const usage = `Usage: node main.mts [options]

  -date DAY    Report one day. Defaults to the previous working day.
  -from DAY    Start an inclusive range that runs through today by default.
  -to DAY      End the range. Requires -from.
  -env PATH    Read the API key from this file after checking the environment.
  -h, --help   Show this help.

DAY is YYYY-MM-DD, today, or yesterday.
`;

function parseArgs(args: string[]): (DateOptions & { env?: string }) | null {
  const options: DateOptions & { env?: string } = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-") || arg === "-" || arg === "--") break;

    const separator = arg.indexOf("=");
    const flag = (separator === -1 ? arg : arg.slice(0, separator)).replace(/^--?/, "");
    if (flag === "h" || flag === "help") return null;
    if (flag !== "date" && flag !== "from" && flag !== "to" && flag !== "env") {
      throw new Error(`unknown option ${arg}`);
    }
    const value = separator === -1 ? args[++i] : arg.slice(separator + 1);
    if (value === undefined) throw new Error(`missing value for -${flag}`);
    options[flag] = value;
  }
  return options;
}

try {
  const options = parseArgs(process.argv.slice(2));
  process.stdout.write(options === null ? usage : formatReport(await loadReport(options)));
} catch (error) {
  console.error(`clockify: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
