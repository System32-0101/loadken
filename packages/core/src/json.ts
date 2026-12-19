import { readFileSync } from "node:fs";

/**
 * Text without the UTF-8 byte order mark that Windows PowerShell 5.1 and Notepad put at the start
 * of the files they save. JSON.parse fails on it.
 */
export const stripBom = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/** JSON.parse that also accepts text saved with a byte order mark. */
export const parseJson = (text: string) => JSON.parse(stripBom(text));

/** Reads a JSON file, or stdin with 0, whether or not it starts with a byte order mark. */
export const readJson = (path: string | number) => parseJson(readFileSync(path, "utf8"));
