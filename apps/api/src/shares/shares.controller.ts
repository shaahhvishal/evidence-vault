import { Controller, Get, Post, Param, Body, HttpCode, Inject } from "@nestjs/common";
import { SharesService } from "./shares.service";
import { SqsService } from "../queue/sqs.service";
import { RequestCtx } from "../common/decorators/request-context.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  CreateShareSchema,
  type CreateShareInput,
  type TenantContext,
} from "@evidence-vault/shared";

@Controller()
export class SharesController {
  constructor(
    @Inject(SharesService) private readonly sharesService: SharesService,
    @Inject(SqsService) private readonly sqsService: SqsService,
  ) {}

  @Post("cases/:caseId/shares")
  async create(
    @RequestCtx() ctx: TenantContext,
    @Param("caseId") caseId: string,
    @Body(new ZodValidationPipe(CreateShareSchema)) body: CreateShareInput,
  ) {
    const result = await this.sharesService.createShare(
      ctx.tenantId,
      ctx.userId,
      caseId,
      body,
    );

    // Emit audit event on the first evidence in scope
    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId: body.evidenceIds[0]!,
        tenantId: ctx.tenantId,
        caseId,
        eventType: "SHARE_CREATED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: {
          shareId: result.shareId,
          evidenceIds: body.evidenceIds,
          maxDownloads: body.maxDownloads,
          expiresAt: result.expiresAt,
        },
      })
      .catch(() => {});

    return result;
  }

  @Get("cases/:caseId/shares")
  async list(
    @RequestCtx() ctx: TenantContext,
    @Param("caseId") caseId: string,
  ) {
    return this.sharesService.listShares(ctx.tenantId, caseId);
  }

  @Post("shares/:shareId/revoke")
  @HttpCode(200)
  async revoke(
    @RequestCtx() ctx: TenantContext,
    @Param("shareId") shareId: string,
  ) {
    const result = await this.sharesService.revokeShare(
      ctx.tenantId,
      shareId,
    );

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId: result.shareId,
        tenantId: result.tenantId,
        caseId: result.caseId,
        eventType: "SHARE_REVOKED",
        actor: ctx.userId,
        eventTime: new Date().toISOString(),
        details: { shareId },
      })
      .catch(() => {});

    return { revoked: result.revoked };
  }
}
