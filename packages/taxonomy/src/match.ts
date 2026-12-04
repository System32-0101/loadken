const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lowercase and without accents, the way taxonomy words are written. */
export const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Builds a pattern from words: "+" is a space, "#" a number and a trailing "*" any ending. */
export function wordPattern(words: string): RegExp {
  const alternatives = words
    .trim()
    .split(/\s+/)
    .map((word) => {
      const open = word.endsWith("*");
      const text = (open ? word.slice(0, -1) : word)
        .split("+")
        .map(escapeRegExp)
        .join("\\s+")
        .replace("#", "\\d+\\s*");
      return open ? `${text}\\w*` : text;
    });
  return new RegExp(`(?<!\\w)(?:${alternatives.join("|")})(?!\\w)`, "g");
}
