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
Premium AI-powered SEO content engine. Claude-style UI with left sidebar (history, settings) and main content preview panel.

**Frontend** (`artifacts/seo-genius`): React + Vite + Tailwind, zinc/emerald dark theme, glassmorphism.
- `src/components/dashboard.tsx` — main UI: history sidebar, settings (keyword, tone, density sliders, word count, advanced), streaming fetch, SEO score, export
- `src/index.css` — theme tokens + `.key-takeaways` prose box styling

**Backend** (`artifacts/api-server`): Express 5, streams from NVIDIA API.
- `src/routes/generate.ts` — `/generate` (non-streaming) + `/generate-stream` (SSE, stream:true, max_tokens 8192) sharing `buildMessages()` helper
- NVIDIA endpoint: `https://integrate.api.nvidia.com/v1/chat/completions`, model `meta/llama-3.1-8b-instruct`
- System prompt: 2026 Editorial Standards — Information Gain, E-E-A-T, Golden Paragraph, Key Takeaways HTML block, author byline, JSON-LD schema

**Key features:**
- Target word count slider (300–5000) with bracket enforcement (±20 words)
- SSE streaming with real-time word count and cycling SEO puns
- Primary/Secondary keyword density sliders with stuffing warnings (>1.5%)
- Competitor URL gap analyzer field
- Content brief textarea (merged into prompt as mandatory facts)
- Live SEO health score (6-factor check: H1, first-100, H2, density, table, list)
- History in `localStorage` (`seo-genius-history`, max 10 items)
- Export: Copy HTML, Download .DOCX, Download .PDF (print dialog)

**API spec**: `lib/api-spec/openapi.yaml` includes `targetWordCount` (integer). Run `pnpm --filter @workspace/api-spec run codegen` after spec changes.

### API Server (`artifacts/api-server`)
- Express 5 backend at `/api`
- Routes: `POST /api/generate` (non-streaming), `POST /api/generate-stream` (SSE)
- Uses `NVIDIA_API_KEY` secret and optional `NVIDIA_MODEL` env var (default: `meta/llama-3.1-8b-instruct`)
- `keepAliveTimeout` set to 150s for long-running generation requests
