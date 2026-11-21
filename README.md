# EvidenceVault

A multi-tenant digital evidence management platform on AWS, in the spirit of Axon Evidence: law-firm and agency teams upload case evidence, every action is written to a tamper-evident chain of custody, and evidence can be handed to outside parties through expiring, download-capped share links.

**Live demo:** https://d13eeizap40oox.cloudfront.net/login

## What it does

- **Cases and evidence.** Open and close cases, attach files, and see each item's status (`UPLOADING`, `PROCESSING`, `READY`, `QUARANTINED`, `DELETED`), size, content type and SHA-256.
- **Chain of custody.** Every meaningful event on a piece of evidence (upload, ready, viewed, downloaded, shared, share accessed or revoked, legal hold changed, deleted) is appended to an audit log. Each entry is hashed together with the previous one, so editing or removing any entry breaks verification. The UI has a **Verify Chain** button that replays the whole chain and reports the first bad sequence number.
- **Integrity at ingest.** A background worker streams each uploaded object from S3, computes its SHA-256 and only then marks it `READY`.
- **Legal hold and retention.** Evidence under legal hold, or inside its retention period, cannot be deleted. Deletes are soft deletes and are themselves audited.
- **Controlled external sharing.** Create a link scoped to specific evidence items with an expiry and a download cap, and revoke it at any time. Recipients need no account; they get a public page with preview and download. Only a hash of the share token is stored.
- **Multi-tenancy.** Every user belongs to a tenant, and every database query is scoped by it.
- **Roles.** Users are placed in Cognito groups `ADMIN`, `CASE_MANAGER`, `ATTORNEY` or `READ_ONLY`. Users are created by an admin only (no self sign-up).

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

### Request flow: uploading evidence

1. The browser asks the API to initiate an upload; the API creates an `UPLOADING` evidence row and returns a presigned S3 `PUT` URL.
2. The browser uploads the file **directly to S3**, so large files never pass through Lambda.
3. The browser calls `complete`; the API records `UPLOAD_COMPLETED` and enqueues a job on SQS.
4. The worker Lambda streams the object, computes SHA-256, stores it on the evidence row, appends `EVIDENCE_READY` to the audit chain and flips the status to `READY`. Failed jobs go to a dead-letter queue after 3 tries.

### Chain of custody

Audit events live in DynamoDB, keyed by `(evidenceId, seq)`. Each event stores:

```
eventHash = SHA256(prevHash + canonicalJson({ evidenceId, seq, eventTime, eventType, actor, details }))
```

The first event chains from the literal `GENESIS`. Canonical JSON sorts keys at every level so the hash is stable. Verification walks the chain from `seq 1`, checking that each `prevHash` matches the previous `eventHash` and that each `eventHash` recomputes. Any edited, reordered or deleted event is detected. The hash function lives in `packages/shared` and is used by both the API and the worker.

### Access control

- **Authentication:** a Cognito user pool (email sign-in, SRP) issues JWTs. API Gateway validates them with a JWT authorizer on every route except the three public share routes.
- **Tenant isolation:** the API reads `custom:tenantId`, `sub` and `cognito:groups` from the token into a request context, and every query is filtered by tenant.
- **Roles:** the Cognito groups travel in the request context as `roles`. Per-route enforcement of those roles (for example making `READ_ONLY` truly read-only at the API) is not implemented yet; today the roles are carried and available but only tenant scoping is enforced.
- **Share links:** random tokens, stored hashed, with expiry, download cap, per-evidence scope and revocation. These are the only unauthenticated routes (`/public/shares/...`).
- **Evidence bucket:** versioned, server-side encrypted, private; access is only through short-lived presigned URLs.

### Operations

- DLQ depth, queue age and API error alarms; 14-day log retention; a $25/month budget.
- Local development can run the API with `AUTH_MODE=stub` (`x-tenant-id`, `x-user-id`, `x-roles` headers) and the web app with `NEXT_PUBLIC_AUTH_MODE=stub`.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 15 (App Router, static export), React 19, TypeScript, Tailwind, shadcn/Radix UI |
| API | NestJS 11 on Lambda (`@codegenie/serverless-express`), Zod validation |
| Worker | SQS-triggered Lambda |
| Data | PostgreSQL on Neon via Prisma (cases, evidence, share links); DynamoDB (audit chain) |
| Storage / delivery | S3, CloudFront with OAC |
| Auth | Cognito user pool with `custom:tenantId` and role groups |
| Infra | AWS CDK (TypeScript) |
| Monorepo | pnpm workspaces |

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js frontend |
| `apps/api` | NestJS API on Lambda |
| `apps/worker` | SQS worker (hashing, audit events) |
| `packages/shared` | Zod schemas, types, and the hash-chain utility shared by the API and worker |
| `prisma/schema.prisma` | Postgres schema: cases, evidence, share links |
| `infra` | AWS CDK stack |

## Run

```bash
pnpm install
pnpm db:generate
cp .env.example .env    # set DATABASE_URL
pnpm build              # builds apps/web to apps/web/out (needs the NEXT_PUBLIC_* vars)
DATABASE_URL=... pnpm --filter infra cdk deploy
```

The frontend reads `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COGNITO_USER_POOL_ID` and `NEXT_PUBLIC_COGNITO_CLIENT_ID` (see `apps/web/.env.example`). They are inlined at build time, so build with the real values before deploying.

### Deployment notes

- Copy the generated Prisma client (with the `linux-arm64-openssl-3.0.x` engine) into each Lambda's `dist/node_modules`.
- Move the Lambdas off `nodejs20.x`, which is deprecated.
