import { afterEach, expect, spyOn, test } from "bun:test";
import { searchSkills } from "../src/index.ts";

const fetchSpy = spyOn(globalThis, "fetch");
afterEach(() => fetchSpy.mockReset());

const skill = (skillId: string, installs = 5000, source = "owner/repo") => ({
  skillId,
  installs,
  source,
});

const SKILL_MD = "---\nname: seo\ndescription: Improve SEO\n---\n";

/** Answers as skills.sh would. What is not given fails. */
function answer(skills: object[], { audits, files }: { audits?: object; files?: object[] } = {}) {
  fetchSpy.mockImplementation((async (url: string) => {
    const body = url.includes("/search?")
      ? { skills }
      : url.includes("/audit?")
        ? audits
        : files && { files };
    return body ? Response.json(body) : new Response("", { status: 500 });
  }) as unknown as typeof fetch);
}

test("offers popular skills that are not installed, with description and risk", async () => {
  answer([skill("seo"), skill("installed"), skill("unpopular", 3)], {
    audits: { seo: { snyk: { risk: "medium" }, socket: { risk: "safe" } } },
    files: [{ path: "SKILL.md", contents: SKILL_MD }],
  });

  expect(await searchSkills("seo", ["installed"])).toEqual([
    {
      name: "seo",
      source: "owner/repo",
      installs: 5000,
      description: "Improve SEO",
      risk: "medium",
    },
  ]);
});

test("leaves out skills that any audit finds dangerous", async () => {
  answer([skill("bad"), skill("good")], {
    audits: {
      bad: { snyk: { risk: "high" }, socket: { risk: "safe" } },
      good: { snyk: { risk: "low" } },
    },
  });
  expect(await searchSkills("x", [])).toMatchObject([{ name: "good", risk: "low" }]);
});

test("leaves out names that could change the install command", async () => {
  answer([skill("a; rm -rf ~"), skill("--all"), skill("ok", 5000, "owner/$(curl x)")]);
  expect(await searchSkills("x", [])).toEqual([]);
});

test("still offers a skill when its description and audits are not available", async () => {
  answer([skill("seo")]);
  expect(await searchSkills("seo", [])).toMatchObject([
    { name: "seo", description: "", risk: "unknown" },
  ]);
});
