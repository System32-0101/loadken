import { expect, test } from "bun:test";
import { fitsProject, type ProjectProfile, shortlist } from "../src/index.ts";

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
const ids = (prompt: string) => shortlist(prompt, next, resources).suggested.map(({ id }) => id);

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

const vitestProject: ProjectProfile = {
  packageManager: "pnpm",
  dependencies: { react: "19.0.0", vitest: "3.0.0" },
  signals: [],
};
const realLike = [
  { id: "skill:javascript-typescript-jest", description: "Write JavaScript tests with Jest" },
  { id: "skill:vitest", description: "Write unit tests with Vitest" },
  { id: "skill:golang-security", description: "Security best practices for Go services" },
  {
    id: "skill:dependency-audit",
    description: "Audit vulnerable dependencies across npm, pip and cargo",
  },
  { id: "skill:readme", description: "Use when the user says that it works and wants a README" },
];
const picks = (prompt: string) =>
  shortlist(prompt, vitestProject, realLike).suggested.map(({ id }) => id);

test("leaves out skills for an alternative to what the project uses, or another language", () => {
  expect(picks("Write tests for the cart")).toEqual(["skill:vitest"]);
  expect(picks("Fix the security issues")).not.toContain("skill:golang-security");
});

test("languages a description also covers do not leave a skill out", () => {
  expect(picks("npm audit finds 14 vulnerable dependencies")).toContain("skill:dependency-audit");
});

test("common words say nothing about which skill fits", () => {
  expect(picks("Thanks, that works")).toEqual([]);
});

test("warns about a skill for an alternative only when it is about the request", () => {
  const warned = (prompt: string) =>
    shortlist(prompt, vitestProject, realLike).excluded.map(({ id }) => id);
  expect(warned("Write tests for the cart")).toEqual(["skill:javascript-typescript-jest"]);
  expect(warned("Add dark mode")).toEqual([]);
});

test("never warns about another language: a repository can hold more than one", () => {
  const { excluded } = shortlist("Fix the security issues", vitestProject, realLike);
  expect(excluded.map(({ id }) => id)).not.toContain("skill:golang-security");
});

test("a Python API next to a web app keeps its Python skills", () => {
  const mixed: ProjectProfile = { ...vitestProject, signals: ["python"] };
  const api = [{ id: "skill:fastapi-expert", description: "Build APIs with FastAPI and Pydantic" }];
  const { suggested } = shortlist("Add an endpoint that lists the orders", mixed, api);
  expect(suggested.map(({ id }) => id)).toEqual(["skill:fastapi-expert"]);
});

test("a skill named go-something is about Go when its description says so", () => {
  const python: ProjectProfile = { ...vitestProject, dependencies: {}, signals: ["python"] };
  const fitting = fitsProject(python, [
    { id: "skill:fastapi-patterns", description: "Build APIs with FastAPI" },
    { id: "skill:go-gin", description: "Build APIs with Go and Gin" },
    { id: "skill:go-to-market", description: "Go to market plans for a launch" },
    { id: "skill:ready-to-go", description: "Checks before you go live" },
  ]);
  expect(fitting.map(({ id }) => id)).toEqual([
    "skill:fastapi-patterns",
    "skill:go-to-market",
    "skill:ready-to-go",
  ]);
});

test("puts the best skill for each task of the request near the top", () => {
  const writing = [
    { id: "skill:seo-audit", description: "Audit SEO: meta tags, sitemap, ranking" },
    { id: "skill:copywriting", description: "Write page copy, headlines and blog posts" },
    { id: "skill:email-marketing", description: "Plan email marketing and newsletter copy" },
    { id: "skill:marketing-mindset", description: "A marketer's mindset for campaigns and copy" },
  ];
  const { suggested } = shortlist("Improve the SEO and write a new blog post", next, writing);
  expect(
    suggested
      .slice(0, 2)
      .map(({ id }) => id)
      .sort(),
  ).toEqual(["skill:copywriting", "skill:seo-audit"]);
});
