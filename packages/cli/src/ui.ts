import { setTimeout as sleep } from "node:timers/promises";
import { isCancel, MultiSelectPrompt } from "@clack/core";

const { stdout } = process;
const hasColor = stdout.isTTY && !process.env.NO_COLOR;

// The website's yellow, or the closest one in terminals with 256 colors.
// Always a background with dark text, so it also reads well on light terminals.
const MARKER =
  hasColor && stdout.getColorDepth() === 24
    ? "\x1b[48;2;251;255;40;38;2;16;19;18m"
    : "\x1b[48;5;227;38;5;233m";

const style = (code: string, text: string) => (hasColor && text ? `${code}${text}\x1b[0m` : text);

/** Highlighter stroke. As on the website, it means "Kynter picked this". */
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

export interface Choice {
  value: string;
  label: string;
  hint: string;
}

/** Asks for any number of choices. Null when the user cancels. */
export async function choose(question: string, options: Choice[], initialValues: string[]) {
  const width = Math.max(...options.map(({ label }) => label.length));
  const answer = await new MultiSelectPrompt<Choice>({
    options,
    initialValues,
    required: false,
    render() {
      if (this.state === "submit" || this.state === "cancel") return "";
      const rows = options.map(({ value, label, hint }, index) => {
        const text = ` ${label} `;
        const name = this.value?.includes(value) ? mark(text) : text;
        const box = this.value?.includes(value) ? "◼" : "◻";
        const pointer = index === this.cursor ? "›" : " ";
        return `  ${pointer} ${box} ${name}${" ".repeat(width - label.length)} ${dim(hint)}`;
      });
      return [`\n  ${question}\n`, ...rows, dim("\n  ↑↓ move   space select   enter confirm")].join(
        "\n",
      );
    },
  }).prompt();
  return isCancel(answer) ? null : (answer ?? []);
}
