# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

### SEO-Genius (`artifacts/seo-genius`)
- React + Vite frontend at `/` (previewPath: `/`)
- Full SEO content engine dashboard
- Two-panel layout: sidebar inputs + content preview
- Live SEO score checker (keyword in title, first 100 words, H2s)
- Copy to clipboard functionality
- Dark theme with teal accent colors

### API Server (`artifacts/api-server`)
- Express 5 backend at `/api`
- `POST /api/generate` — calls NVIDIA API (google/gemma-3-27b-it model) with SEO system prompt
- Uses `NVIDIA_API_KEY` secret and optional `NVIDIA_MODEL` env var
- System prompt enforces: hook intro, 1-2% keyword density, short paragraphs, H2/H3 structure, CTA
