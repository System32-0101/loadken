import type { Resource } from "./catalog.ts";

/**
 * Real skills from skills.sh for stacks other than Node, copied on 2026-12-18 as the search shows
 * them, cut at about 160 characters. With the real catalog, they make the skills of a user who works
 * in several languages. Each comes from the repository in its comment.
 */
export const otherCatalog = [
  // getsentry/skills
  {
    id: "skill:django-perf-review",
    description:
      'Django performance code review. Use when asked to "review Django performance", "find N+1 queries", "optimize Django", "check queryset performance", "database p…',
  },
  {
    id: "skill:django-access-review",
    description:
      "Django access control and IDOR security review. Use when reviewing Django views, DRF viewsets, ORM queries, or any Python/Django code handling user authorizati…",
  },
  // affaan-m/ecc
  {
    id: "skill:django-patterns",
    description:
      "Django architecture patterns, REST API design with DRF, ORM best practices, caching, signals, middleware, and production-grade Django apps. Use when building o…",
  },
  {
    id: "skill:django-celery",
    description:
      "Django + Celery async task patterns — configuration, task design, beat scheduling, retries, canvas workflows, monitoring, and testing. Use when adding backgrou…",
  },
  {
    id: "skill:laravel-security",
    description:
      "Laravel security best practices — authentication, authorization, Eloquent safety, CSRF, XSS prevention, API security, and secure deployment configurations. Use…",
  },
  {
    id: "skill:laravel-patterns",
    description:
      "Laravel architecture patterns, routing/controllers, Eloquent ORM, service layers, queues, events, caching, and API resources for production apps. Use when buil…",
  },
  {
    id: "skill:laravel-tdd",
    description:
      "Laravel testing strategies with PHPUnit, Pest, model factories, HTTP tests, Sanctum authentication testing, mocking, and coverage. Use when writing Laravel tes…",
  },
  {
    id: "skill:rails-patterns",
    description:
      "Ruby on Rails framework patterns for Rails 7.1+ and 8.x apps. Covers the directory contract, skinny controllers with service objects, form objects, query objec…",
  },
  {
    id: "skill:rails-security",
    description:
      "Ruby on Rails security practices for Rails 7.1+ and 8.x apps. Covers production configuration, authentication, authorization, strong parameters, SQL injection,…",
  },
  {
    id: "skill:rust-testing",
    description:
      "Rust testing patterns including unit tests, integration tests, async testing, property-based testing, mocking, and coverage. Follows TDD methodology. Use when …",
  },
  // wshobson/agents
  {
    id: "skill:python-testing-patterns",
    description:
      "Implement comprehensive testing strategies with pytest, fixtures, mocking, and test-driven development. Use when writing Python tests, setting up test suites, …",
  },
  {
    id: "skill:rust-async-patterns",
    description:
      "Master Rust async programming with Tokio, async traits, error handling, and concurrent patterns. Use when building async Rust applications, implementing concur…",
  },
  // samber/cc-skills-golang
  {
    id: "skill:golang-testing",
    description:
      "Production-ready Golang tests — table-driven tests, testify suites and mocks, parallel tests, fuzzing, fixtures, goroutine leak detection with goleak, snapshot…",
  },
  {
    id: "skill:golang-error-handling",
    description:
      "Idiomatic Golang error handling — creation, wrapping with %w, errors.Is/As, errors.Join, custom error types, sentinel errors, panic/recover, the single handlin…",
  },
  {
    id: "skill:golang-code-style",
    description:
      "Golang code style conventions — line length and breaking, variable declarations, control flow clarity, when comments help vs hurt. Use when writing or reviewin…",
  },
  // apollographql/skills
  {
    id: "skill:rust-best-practices",
    description:
      "Guide for writing idiomatic Rust code based on Apollo GraphQL's best practices handbook. Use this skill when: (1) writing new Rust code or functions, (2) revie…",
  },
  // jeffallan/claude-skills
  {
    id: "skill:php-pro",
    description:
      "Use when building PHP applications with modern PHP 8.3+ features, Laravel, or Symfony frameworks. Invokes strict typing, PHPStan level 9, async patterns with S…",
  },
  // wispbit-ai/skills
  {
    id: "skill:sqlalchemy-alembic-expert-best-practices-code-review",
    description:
      "SQLAlchemy ORM and Alembic migration best practices for building safe, performant database schemas. This skill should be used when writing, reviewing, or refac…",
  },
] as const satisfies readonly Resource[];
