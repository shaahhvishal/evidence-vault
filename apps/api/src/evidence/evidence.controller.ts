import { Controller, Get, Post, Delete, Param, Query, HttpCode, Headers, Body, Inject } from "@nestjs/common";
import { EvidenceService } from "./evidence.service";
import { DynamoAuditService } from "../audit/dynamo-audit.service";
import { SqsService } from "../queue/sqs.service";
import { PrismaService } from "../prisma/prisma.service";
import { RequestCtx } from "../common/decorators/request-context.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  InitiateUploadSchema,
  CursorPaginationQuerySchema,
  LegalHoldSchema,
  type InitiateUploadInput,
  type TenantContext,
  type LegalHoldInput,
} from "@evidence-vault/shared";

// Simple in-memory LRU for view dedupe (userId+evidenceId+eventType -> timestamp)
const viewDedupe = new Map<string, number>();
const VIEW_DEDUPE_TTL_MS = 60_000;

@Controller()
export class EvidenceController {
  constructor(
    @Inject(EvidenceService) private readonly evidenceService: EvidenceService,
    @Inject(DynamoAuditService) private readonly auditService: DynamoAuditService,
    @Inject(SqsService) private readonly sqsService: SqsService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Post("cases/:caseId/evidence/initiate")
  async initiate(
    @RequestCtx() ctx: TenantContext,
    @Param("caseId") caseId: string,
    @Body(new ZodValidationPipe(InitiateUploadSchema)) body: InitiateUploadInput,
  ) {
    return this.evidenceService.initiate(ctx.tenantId, ctx.userId, caseId, body);
  }

  @Post("evidence/:evidenceId/complete")
  @HttpCode(202)
  async complete(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
  ) {
    return this.evidenceService.complete(ctx.tenantId, ctx.userId, evidenceId);
  }

  @Get("cases/:caseId/evidence")
  async findMany(
    @RequestCtx() ctx: TenantContext,
    @Param("caseId") caseId: string,
    @Query(new ZodValidationPipe(CursorPaginationQuerySchema))
    query: { limit: number; cursor?: string },
  ) {
    return this.evidenceService.findMany(ctx.tenantId, caseId, query.limit, query.cursor);
  }

  @Get("evidence/:evidenceId")
  async findOne(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
    @Headers("x-idempotency-key") idempotencyKey?: string,
  ) {
    const result = await this.evidenceService.findOne(ctx.tenantId, evidenceId);

    // Fire-and-forget: emit VIEWED audit event with dedupe
    this.emitViewEvent(ctx, evidenceId, result.caseId, idempotencyKey);

    return result;
  }

  @Get("evidence/:evidenceId/audit")
  async listAudit(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
    @Query("limit") limitStr?: string,
    @Query("cursor") cursorStr?: string,
  ) {
    // Verify tenant owns this evidence
    await this.evidenceService.findOne(ctx.tenantId, evidenceId);

    const limit = Math.min(Math.max(parseInt(limitStr ?? "50", 10) || 50, 1), 100);
    const cursor = cursorStr ? parseInt(cursorStr, 10) : undefined;

    return this.auditService.listEvents(evidenceId, limit, cursor);
  }

  @Get("evidence/:evidenceId/audit/verify")
  async verifyAudit(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
  ) {
    await this.evidenceService.findOne(ctx.tenantId, evidenceId);
    return this.auditService.verify(evidenceId);
  }

  @Post("evidence/:evidenceId/download")
  @HttpCode(200)
  async download(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
  ) {
    const result = await this.evidenceService.download(ctx.tenantId, evidenceId);

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: ctx.tenantId,
        caseId: result.caseId,
        eventType: "DOWNLOADED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: { filename: result.filename },
      })
      .catch(() => {});

    return { url: result.url, expiresAt: result.expiresAt };
  }

  @Get("evidence/:evidenceId/preview")
  async preview(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
  ) {
    const result = await this.evidenceService.preview(ctx.tenantId, evidenceId);

    this.emitViewEvent(ctx, evidenceId, result.caseId);

    return { url: result.url, expiresAt: result.expiresAt, contentType: result.contentType };
  }

  @Post("evidence/:evidenceId/legal-hold")
  async setLegalHold(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
    @Body(new ZodValidationPipe(LegalHoldSchema)) body: LegalHoldInput,
  ) {
    const evidence = await this.evidenceService.findOne(ctx.tenantId, evidenceId);
    const result = await this.evidenceService.setLegalHold(
      ctx.tenantId,
      evidenceId,
      body.legalHold,
    );

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: ctx.tenantId,
        caseId: evidence.caseId,
        eventType: "LEGAL_HOLD_UPDATED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: { legalHold: body.legalHold },
      })
      .catch(() => {});

    return result;
  }

  @Delete("evidence/:evidenceId")
  async deleteEvidence(
    @RequestCtx() ctx: TenantContext,
    @Param("evidenceId") evidenceId: string,
  ) {
    const result = await this.evidenceService.softDelete(ctx.tenantId, evidenceId);

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: ctx.tenantId,
        caseId: result.caseId,
        eventType: "EVIDENCE_DELETED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: { filename: result.filename },
      })
      .catch(() => {});

    return { deleted: result.deleted };
  }

  private emitViewEvent(
    ctx: TenantContext,
    evidenceId: string,
    caseId: string,
    idempotencyKey?: string,
  ) {
    const dedupeKey = `${ctx.userId}:${evidenceId}:VIEWED`;
    const now = Date.now();
    const last = viewDedupe.get(dedupeKey);
    if (last && now - last < VIEW_DEDUPE_TTL_MS) return;
    viewDedupe.set(dedupeKey, now);

    // Cleanup old entries periodically
    if (viewDedupe.size > 1000) {
      for (const [k, v] of viewDedupe) {
        if (now - v > VIEW_DEDUPE_TTL_MS) viewDedupe.delete(k);
      }
    }

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: ctx.tenantId,
        caseId,
        eventType: "VIEWED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: { ...(idempotencyKey ? { idempotencyKey } : {}) },
      })
      .catch(() => {
        // Fire-and-forget: don't fail reads if SQS is down
      });
  }
}
