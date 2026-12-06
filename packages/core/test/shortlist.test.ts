import { expect, test } from "bun:test";
import { type ProjectProfile, shortlist } from "../src/index.ts";

const next: ProjectProfile = {
  packageManager: "pnpm",
  dependencies: { next: "15.0.0", react: "19.0.0", tailwindcss: "4.0.0", jest: "30.0.0" },
  signals: [],
};

const resources = [
  { id: "skill:react-components", description: "Build React components, forms and dialogs" },
  { id: "skill:accessibility", description: "Keyboard, contrast and screen reader support" },
  { id: "skill:jest-testing", description: "Write unit and integration tests with Jest" },
  { id: "skill:tailwind-design", description: "Build responsive interfaces with Tailwind CSS" },
  { id: "skill:cli-design", description: "Design command-line flags, help and error messages" },
  { id: "docs:commander", description: "Commander documentation" },
];
const ids = (prompt: string) => shortlist(prompt, next, resources).map(({ id }) => id);

test("the task comes first, and the area it happens in does not bring every skill for it", () => {
  const selected = ids("Write a test for the header menu");
  expect(selected[0]).toBe("skill:jest-testing");
  expect(selected).not.toContain("skill:accessibility");
});

test("skills for a technology the project uses count as its own, alternatives or not", () => {
  expect(ids("Add dark mode")).toContain("skill:tailwind-design");
});

test("leaves out docs for technologies the project does not use", () => {
  expect(ids("Add a --json flag to the command")).not.toContain("docs:commander");
});
