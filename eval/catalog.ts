export interface Resource {
  id: `${"skill" | "docs"}:${string}`;
  description: string;
}

// Made-up resources, so results do not change when a real skill does.
export const catalog = [
  {
    id: "skill:nestjs-auth",
    description: "JWT authentication, guards and refresh tokens in NestJS",
  },
  {
    id: "skill:nestjs-modules",
    description: "Structure NestJS modules, controllers and providers",
  },
  { id: "skill:mongodb-schema", description: "Design MongoDB schemas and indexes" },
  { id: "skill:jest-testing", description: "Write unit and integration tests with Jest" },
  { id: "skill:vitest-testing", description: "Write unit and component tests with Vitest" },
  { id: "skill:api-security", description: "Review HTTP APIs for common vulnerabilities" },
  { id: "skill:react-performance", description: "Find and fix slow React renders" },
  { id: "skill:tailwind-design", description: "Build responsive interfaces with Tailwind CSS" },
  {
    id: "skill:seo-audit",
    description: "Audit metadata, sitemaps and structured data for search engines",
  },
  { id: "skill:docker-deploy", description: "Package and deploy services with Docker" },
  { id: "skill:landing-copy", description: "Write marketing copy for landing pages" },
  { id: "docs:nestjs", description: "NestJS framework documentation" },
  { id: "docs:mongoose", description: "Mongoose ODM documentation" },
  { id: "docs:nextjs", description: "Next.js framework documentation" },
] as const satisfies readonly Resource[];

export type ResourceId = (typeof catalog)[number]["id"];
