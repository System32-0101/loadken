import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { isCancel, MultiSelectPrompt, SelectPrompt } from "@clack/core";

const { stdout } = process;
const hasColor = stdout.isTTY && !process.env.NO_COLOR;

// The website's yellow, or the closest one in terminals with 256 colors.
// Always a background with dark text, so it also reads well on light terminals.
const MARKER =
  hasColor && stdout.getColorDepth() === 24
    ? "\x1b[48;2;251;255;40;38;2;16;19;18m"
    : "\x1b[48;5;227;38;5;233m";

const style = (code: string, text: string) => (hasColor && text ? `${code}${text}\x1b[0m` : text);

/** Highlighter stroke. As on the website, it means "Loadken picked this". */
export const mark = (text: string) => style(MARKER, text);
export const dim = (text: string) => style("\x1b[2m", text);

/** Clickable in terminals that support links, underlined text in the rest. */
export const link = (text: string, url: string) =>
  hasColor ? `\x1b]8;;${url}\x07${style("\x1b[2;4m", text)}\x1b]8;;\x07` : text;

/** Prints a line while a highlighter runs over its first words. */
export async function printMarked(text: string, rest = "") {
  const padded = ` ${text} `;
  if (hasColor) {
    for (let end = 1; end < padded.length; end++) {
      stdout.write(`\r  ${mark(padded.slice(0, end))}${padded.slice(end)}`);
      await sleep(25);
    }
    stdout.write("\r");
  }
  stdout.write(`  ${mark(padded)} ${rest}\n`);
}

/** A fact with its name aligned in a column. */
export const fact = (name: string, value: string) => `${dim(name.padEnd(10))} ${value}`;
export const printFact = (name: string, value: string) => console.log(`  ${fact(name, value)}`);

/** Frames lines so that they stand out. Returns the rows. */
export function box(lines: string[]): string[] {
  const length = (line: string) => stripVTControlCharacters(line).length;
  const width = Math.max(...lines.map(length));
  const edge = "─".repeat(width + 4);
  return [
    `╭${edge}╮`,
    ...lines.map((line) => `│  ${line}${" ".repeat(width - length(line))}  │`),
    `╰${edge}╯`,
  ];
}

/** Prints lines in a box, or on their own in a terminal too narrow for it. */
export function printBox(lines: string[]) {
  const rows = box(lines);
  const isNarrow = stdout.columns < `  ${rows[0]}`.length;
  console.log(`\n${(isNarrow ? lines : rows).map((row) => `  ${row}`).join("\n")}\n`);
}

export interface Choice<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

const MAX_ROWS = 10;

/** Draws a question. Long lists scroll with the cursor. */
function draw(
  question: string,
  options: Choice[],
  cursor: number,
  keys: string,
  chosen?: string[],
) {
  const width = Math.max(...options.map(({ label }) => label.length));
  const start = Math.max(0, Math.min(cursor - MAX_ROWS / 2, options.length - MAX_ROWS));
  const rows = options.slice(start, start + MAX_ROWS).map(({ value, label, hint = "" }, index) => {
    const isCurrent = start + index === cursor;
    const isMarked = chosen ? chosen.includes(value) : isCurrent;
    const box = chosen ? `${isMarked ? "◼" : "◻"} ` : "";
    const text = ` ${label} `;
    const space = " ".repeat(width - label.length);
    return `  ${isCurrent ? "›" : " "} ${box}${isMarked ? mark(text) : text}${space} ${dim(hint)}`;
  });
  return [`\n  ${question}\n`, ...rows, dim(`\n  ↑↓ move   ${keys}`)].join("\n");
}

const isDone = (state: string) => state === "submit" || state === "cancel";

/** Asks for any number of choices. Null when the user cancels. */
export async function choose<T extends string>(
  question: string,
  options: Choice<T>[],
  initialValues: T[],
): Promise<T[] | null> {
  const answer = await new MultiSelectPrompt<Choice<T>>({
    options,
    initialValues,
    required: false,
    render() {
      const keys = "space select   enter confirm";
      return isDone(this.state) ? "" : draw(question, options, this.cursor, keys, this.value ?? []);
    },
  }).prompt();
  return isCancel(answer) ? null : (answer ?? []);
}

/** Asks for one choice. Null when the user cancels. */
export async function pick<T extends string>(
  question: string,
  options: Choice<T>[],
  initialValue?: T,
): Promise<T | null> {
  const answer = await new SelectPrompt<Choice<T>>({
    options,
    ...(initialValue !== undefined && { initialValue }),
    render() {
      return isDone(this.state) ? "" : draw(question, options, this.cursor, "enter confirm");
    },
  }).prompt();
  return isCancel(answer) ? null : (answer ?? null);
}
