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
  { id: "skill:express-api", description: "Build Express routes, middleware and error handling" },
  { id: "skill:fastify-api", description: "Build Fastify routes, plugins and request validation" },
  { id: "skill:hono-api", description: "Build Hono routes and middleware" },
  { id: "skill:jwt-auth", description: "Token authentication for plain Node.js APIs" },
  { id: "skill:prisma-schema", description: "Design Prisma models and migrations" },
  { id: "skill:drizzle-schema", description: "Design Drizzle tables and migrations" },
  { id: "skill:mongodb-schema", description: "Design MongoDB schemas and indexes" },
  { id: "skill:postgres-tuning", description: "Find slow PostgreSQL queries and missing indexes" },
  { id: "skill:jest-testing", description: "Write unit and integration tests with Jest" },
  { id: "skill:vitest-testing", description: "Write unit and component tests with Vitest" },
  {
    id: "skill:playwright-e2e",
    description: "Write reliable end-to-end browser tests with Playwright",
  },
  { id: "skill:api-security", description: "Review HTTP APIs for common vulnerabilities" },
  { id: "skill:dependency-audit", description: "Triage and fix vulnerable dependencies" },
  { id: "skill:react-components", description: "Build React components, forms and dialogs" },
  { id: "skill:react-performance", description: "Find and fix slow React renders" },
  {
    id: "skill:nextjs-app-router",
    description: "Server components, data fetching and layouts in the Next.js App Router",
  },
  {
    id: "skill:vue-components",
    description: "Build Vue components with the Composition API and Pinia",
  },
  {
    id: "skill:svelte-components",
    description: "Build Svelte 5 components with runes and form actions",
  },
  { id: "skill:astro-pages", description: "Build static pages and sections with Astro" },
  { id: "skill:tailwind-design", description: "Build responsive interfaces with Tailwind CSS" },
  { id: "skill:accessibility", description: "Keyboard, contrast and screen reader support" },
  { id: "skill:web-vitals", description: "Improve page load: LCP, images and bundle size" },
  {
    id: "skill:seo-audit",
    description: "Audit metadata, sitemaps and structured data for search engines",
  },
  { id: "skill:landing-copy", description: "Write marketing copy for landing pages" },
  { id: "skill:email-campaign", description: "Write newsletters and launch emails" },
  { id: "skill:docker-deploy", description: "Package and deploy services with Docker" },
  { id: "skill:github-actions", description: "Write, speed up and fix GitHub Actions workflows" },
  { id: "skill:api-docs", description: "Document HTTP APIs with OpenAPI" },
  { id: "skill:readme-writing", description: "Write a README that gets new people started" },
  { id: "skill:refactoring", description: "Split large functions and remove duplication safely" },
  {
    id: "skill:architecture",
    description: "Compare designs, set module boundaries and record decisions",
  },
  {
    id: "skill:monorepo-setup",
    description: "Organize workspaces and shared packages in a monorepo",
  },
  { id: "skill:node-profiling", description: "Profile Node.js CPU, memory and startup time" },
  { id: "skill:cli-design", description: "Design command-line flags, help and error messages" },
  { id: "docs:nestjs", description: "NestJS documentation" },
  { id: "docs:express", description: "Express documentation" },
  { id: "docs:fastify", description: "Fastify documentation" },
  { id: "docs:hono", description: "Hono documentation" },
  { id: "docs:mongoose", description: "Mongoose documentation" },
  { id: "docs:prisma", description: "Prisma documentation" },
  { id: "docs:drizzle", description: "Drizzle ORM documentation" },
  { id: "docs:nextjs", description: "Next.js documentation" },
  { id: "docs:react", description: "React documentation" },
  { id: "docs:vue", description: "Vue documentation" },
  { id: "docs:nuxt", description: "Nuxt documentation" },
  { id: "docs:astro", description: "Astro documentation" },
  { id: "docs:sveltekit", description: "Svelte and SvelteKit documentation" },
  { id: "docs:tailwind", description: "Tailwind CSS documentation" },
  { id: "docs:vite", description: "Vite documentation" },
  { id: "docs:vitest", description: "Vitest documentation" },
  { id: "docs:jest", description: "Jest documentation" },
  { id: "docs:commander", description: "Commander documentation" },
] as const satisfies readonly Resource[];

export type ResourceId = (typeof catalog)[number]["id"];
