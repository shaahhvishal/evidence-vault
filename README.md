# EvidenceVault

Multi-tenant digital evidence management platform on AWS: case management, evidence upload, tamper-evident chain of custody, and expiring external share links.

## Architecture

```
Next.js (static export) ── CloudFront + OAC ── S3 (web)
        │
        ▼
API Gateway (HTTP API, Cognito JWT) ── Lambda: NestJS API ── PostgreSQL (Prisma)
        │                                   │        │
        │ presigned PUT/GET                 │        └── DynamoDB AuditEvents (hash chain)
        ▼                                   ▼
S3 evidence bucket (versioned, SSE)    SQS jobs ── Lambda: worker (SHA-256) ── DLQ + alarms
```

- **Auth:** Cognito user pool with a `custom:tenantId` claim and role groups (`ADMIN`, `CASE_MANAGER`, `ATTORNEY`, `READ_ONLY`). Every query is scoped by tenant.
- **Uploads:** the browser uploads straight to S3 with presigned URLs. On completion, the API enqueues a job, and the worker streams the object, computes SHA-256, and marks the evidence `READY`.
- **Chain of custody:** each audit event stores `eventHash = SHA256(prevHash + canonicalJson(payload))` in DynamoDB, keyed by `(evidenceId, seq)`, so any edited or removed event breaks verification.
- **Sharing:**
  - Share tokens are random, and only their hashes are stored.
  - Each link has an expiry, a download cap and revocation, and is scoped to specific evidence.
  - The public routes are the only routes without the JWT authorizer.
- **Retention:** legal hold and retention dates block soft-delete.
- **Ops:**
  - The DLQ takes failed jobs after 3 tries.
  - Alarms cover DLQ depth, queue age and API errors.
  - Log retention is 14 days, and there is a $25/month budget.

## Layout

| Path | What |
|---|---|
| `apps/api` | NestJS API on Lambda (`@codegenie/serverless-express`) |
| `apps/worker` | SQS worker (hashing, audit events) |
| `packages/shared` | Zod schemas, types, and the hash-chain utility shared by both |
| `prisma/schema.prisma` | Postgres schema: cases, evidence, share links |
| `infra` | AWS CDK stack |
| `apps/web` | Next.js 15 static-export frontend (rebuilt, see Recovery notes). `out-recovered/` is the original built site, kept for reference |

## Run

```bash
pnpm install
pnpm db:generate
cp .env.example .env    # set DATABASE_URL
pnpm build              # builds apps/web to apps/web/out (needs the NEXT_PUBLIC_* vars)
DATABASE_URL=... pnpm --filter infra cdk deploy
```

## Recovery notes

This repo was rebuilt in Nov 2026 from the deployed Lambda bundles and the CloudFormation template.

**Recovered exactly from the deployed source maps:**
- `apps/api/src`
- `apps/worker/src`
- `packages/shared/src/{schemas,utils}`
- `prisma/schema.prisma`

**Reconstructed:**
- `infra/` was rewritten from `infra/deployed-template.json`, with one change: the evidence bucket's CORS no longer allows `*`.
- `packages/shared/src/types` was rebuilt from usage, because type-only code doesn't survive bundling.
- The package manifests use the dependency versions found in the bundles.

**Rebuilt from the built output (not recovered verbatim):** `apps/web`. The original frontend source was lost; only the built static site survived (kept in `apps/web/out-recovered`). The source was rewritten by reading the compiled page chunks and RSC payloads, so component structure, class names and file layout may differ from the original. The prerendered HTML of every page matches the original build, and `next build` produces the same route files.

Frontend config is read from `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COGNITO_USER_POOL_ID` and `NEXT_PUBLIC_COGNITO_CLIENT_ID`; set `NEXT_PUBLIC_AUTH_MODE=stub` for local dev against an API running with `AUTH_MODE=stub` (see `apps/web/.env.example`). These are inlined at build time, so build with the real values before deploying.

**Before redeploying:**
- Copy the generated Prisma client (with the `linux-arm64-openssl-3.0.x` engine) into each `dist/node_modules`.
- Move the Lambdas off `nodejs20.x`, which is deprecated.
