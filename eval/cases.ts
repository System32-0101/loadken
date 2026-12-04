import type { ResourceId } from "./catalog.ts";

export interface Case {
  id: string;
  /** Folder in eval/fixtures. */
  fixture: "nest-mongoose" | "next-shop";
  prompt: string;
  /** Must be selected. Empty when the prompt needs no resources. */
  required: ResourceId[];
  /** Fine to select, not missed when absent. */
  relevant?: ResourceId[];
  /** Must never be selected. */
  forbidden?: ResourceId[];
}

export const cases: Case[] = [
  {
    id: "jwt-auth-es",
    fixture: "nest-mongoose",
    prompt: "Implementa autenticación JWT con refresh tokens",
    required: ["skill:nestjs-auth"],
    relevant: ["docs:nestjs", "docs:mongoose", "skill:api-security", "skill:jest-testing"],
    forbidden: ["skill:vitest-testing", "docs:nextjs"],
  },
  {
    id: "order-schema-en",
    fixture: "nest-mongoose",
    prompt: "Design the schema for orders and add the indexes we need",
    required: ["skill:mongodb-schema"],
    relevant: ["docs:mongoose"],
    forbidden: ["skill:tailwind-design"],
  },
  {
    id: "service-tests-es",
    fixture: "nest-mongoose",
    prompt: "Añade tests al servicio de usuarios",
    required: ["skill:jest-testing"],
    relevant: ["docs:nestjs"],
    forbidden: ["skill:vitest-testing"],
  },
  {
    id: "typo-es",
    fixture: "nest-mongoose",
    prompt: "Corrige la errata del README",
    required: [],
  },
  {
    id: "slow-list-en",
    fixture: "next-shop",
    prompt: "The product list is slow when I type in the search box",
    required: ["skill:react-performance"],
    relevant: ["docs:nextjs"],
    forbidden: ["skill:seo-audit"],
  },
  {
    id: "google-es",
    fixture: "next-shop",
    prompt: "La tienda no aparece en Google, revisa qué falla",
    required: ["skill:seo-audit"],
    relevant: ["docs:nextjs"],
  },
  {
    id: "landing-es",
    fixture: "next-shop",
    prompt: "Crea una landing para la campaña de Navidad, con textos que vendan",
    required: ["skill:landing-copy", "skill:tailwind-design"],
    relevant: ["docs:nextjs", "skill:seo-audit"],
  },
  {
    id: "thanks-en",
    fixture: "next-shop",
    prompt: "Thanks, that works. Commit it",
    required: [],
  },
];
