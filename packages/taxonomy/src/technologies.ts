import type { Intent } from "./intents.ts";

export interface Technology {
  /** Names people use in prompts, in the same format as intent words. */
  aliases: string;
  /** npm packages that show a project uses it. */
  packages?: string[];
  /** What a prompt that names it is usually about. */
  intents?: Intent[];
  /** Other technologies that come with it. */
  implies?: string[];
  /** Technologies in the same slot replace each other: Jest or Vitest. */
  slot?: "database" | "server" | "ui" | "site" | "data" | "unit-tests" | "language" | "cloud";
}

export const technologies = {
  nestjs: {
    aliases: "nest nestjs",
    packages: ["@nestjs/core"],
    intents: ["backend"],
    slot: "server",
  },
  express: { aliases: "express", packages: ["express"], intents: ["backend"], slot: "server" },
  fastify: { aliases: "fastify", packages: ["fastify"], intents: ["backend"], slot: "server" },
  hono: { aliases: "hono", packages: ["hono"], intents: ["backend"], slot: "server" },
  react: { aliases: "react", packages: ["react"], intents: ["frontend"], slot: "ui" },
  vue: {
    aliases: "vue pinia composition+api",
    packages: ["vue"],
    intents: ["frontend"],
    slot: "ui",
  },
  svelte: { aliases: "svelte runes", packages: ["svelte"], intents: ["frontend"], slot: "ui" },
  nextjs: {
    aliases: "next.js nextjs",
    packages: ["next"],
    intents: ["frontend"],
    implies: ["react"],
    slot: "site",
  },
  nuxt: {
    aliases: "nuxt",
    packages: ["nuxt"],
    intents: ["frontend"],
    implies: ["vue"],
    slot: "site",
  },
  sveltekit: {
    aliases: "sveltekit",
    packages: ["@sveltejs/kit"],
    intents: ["frontend"],
    implies: ["svelte"],
    slot: "site",
  },
  astro: { aliases: "astro", packages: ["astro"], intents: ["frontend"], slot: "site" },
  "react-native": {
    aliases: "react+native expo",
    packages: ["react-native", "expo"],
    intents: ["frontend"],
    implies: ["react"],
    slot: "site",
  },
  supabase: {
    aliases: "supabase",
    packages: ["@supabase/supabase-js", "@supabase/ssr"],
    intents: ["database", "backend"],
    implies: ["postgresql"],
    slot: "data",
  },
  tailwind: { aliases: "tailwind*", packages: ["tailwindcss"], intents: ["frontend"] },
  vite: { aliases: "vite", packages: ["vite"] },
  prisma: {
    aliases: "prisma",
    packages: ["prisma", "@prisma/client"],
    intents: ["database"],
    slot: "data",
  },
  drizzle: { aliases: "drizzle", packages: ["drizzle-orm"], intents: ["database"], slot: "data" },
  mongoose: {
    aliases: "mongoose",
    packages: ["mongoose"],
    intents: ["database"],
    implies: ["mongodb"],
    slot: "data",
  },
  mongodb: {
    aliases: "mongo mongodb",
    packages: ["mongodb"],
    intents: ["database"],
    slot: "database",
  },
  postgresql: {
    aliases: "postgres postgresql",
    packages: ["pg", "postgres"],
    intents: ["database"],
    slot: "database",
  },
  mysql: {
    aliases: "mysql mariadb",
    packages: ["mysql2"],
    intents: ["database"],
    slot: "database",
  },
  jest: { aliases: "jest", packages: ["jest"], intents: ["testing"], slot: "unit-tests" },
  vitest: { aliases: "vitest", packages: ["vitest"], intents: ["testing"], slot: "unit-tests" },
  playwright: { aliases: "playwright", packages: ["@playwright/test"], intents: ["testing"] },
  jwt: { aliases: "jwt", packages: ["jsonwebtoken"], intents: ["security", "backend"] },
  openapi: { aliases: "openapi swagger", intents: ["documentation", "backend"] },
  docker: { aliases: "docker* compose", intents: ["devops"] },
  "github-actions": { aliases: "github+action*", intents: ["devops"] },
  typescript: { aliases: "typescript", packages: ["typescript"] },
  commander: { aliases: "commander", packages: ["commander"] },
  zod: { aliases: "zod", packages: ["zod"] },
  // Languages and clouds are here so that skills for other ones are left out.
  javascript: { aliases: "javascript", slot: "language" },
  python: { aliases: "python django flask fastapi pydantic", slot: "language" },
  golang: { aliases: "golang", slot: "language" },
  java: { aliases: "java spring+boot quarkus", slot: "language" },
  kotlin: { aliases: "kotlin", slot: "language" },
  ruby: { aliases: "ruby rails", slot: "language" },
  php: { aliases: "php laravel symfony", slot: "language" },
  rust: { aliases: "rust cargo", slot: "language" },
  dotnet: { aliases: "dotnet csharp", slot: "language" },
  swift: { aliases: "swift swiftui", slot: "language" },
  azure: { aliases: "azure", packages: ["@azure/identity"], intents: ["devops"], slot: "cloud" },
  aws: { aliases: "aws", packages: ["aws-sdk", "aws-cdk-lib"], intents: ["devops"], slot: "cloud" },
  gcp: { aliases: "gcp google+cloud", packages: ["@google-cloud/storage"], slot: "cloud" },
  cloudflare: { aliases: "cloudflare wrangler", packages: ["wrangler"], slot: "cloud" },
} as const satisfies Record<string, Technology>;

export type TechnologyId = keyof typeof technologies;
