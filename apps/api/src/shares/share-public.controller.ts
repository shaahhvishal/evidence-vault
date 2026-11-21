import { Controller, Get, Post, Param, HttpCode, Inject } from "@nestjs/common";
import { SharesService } from "./shares.service";
import { SqsService } from "../queue/sqs.service";

@Controller("public/shares")
export class SharePublicController {
  constructor(
    @Inject(SharesService) private readonly sharesService: SharesService,
    @Inject(SqsService) private readonly sqsService: SqsService,
  ) {}

  @Get(":token")
  async view(@Param("token") token: string) {
    const result = await this.sharesService.viewShare(token);

    // Fire-and-forget audit for share access (VIEW)
    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId: result.evidence[0]?.id ?? result.shareId,
        tenantId: "system",
        caseId: result.caseId,
        eventType: "SHARE_ACCESSED",
        actor: `share:${result.shareId}`,
        eventTime: new Date().toISOString(),
        details: { action: "VIEW", shareId: result.shareId },
      })
      .catch(() => {});

    return result;
  }

  @Post(":token/download/:evidenceId")
  @HttpCode(200)
  async download(
    @Param("token") token: string,
    @Param("evidenceId") evidenceId: string,
  ) {
    const result = await this.sharesService.downloadViaShare(token, evidenceId);

    // Fire-and-forget audit for share download
    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: result.tenantId,
        caseId: result.caseId,
        eventType: "SHARE_ACCESSED",
        actor: `share:${result.shareId}`,
        eventTime: new Date().toISOString(),
        details: { action: "DOWNLOAD", shareId: result.shareId },
      })
      .catch(() => {});

    return { url: result.url, expiresAt: result.expiresAt };
  }

  @Get(":token/preview/:evidenceId")
  async preview(
    @Param("token") token: string,
    @Param("evidenceId") evidenceId: string,
  ) {
    const result = await this.sharesService.previewViaShare(token, evidenceId);

    this.sqsService
      .send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId: result.tenantId,
        caseId: result.caseId,
        eventType: "SHARE_ACCESSED",
        actor: `share:${result.shareId}`,
        eventTime: new Date().toISOString(),
        details: { action: "PREVIEW", shareId: result.shareId },
      })
      .catch(() => {});

    return { url: result.url, expiresAt: result.expiresAt, contentType: result.contentType };
  }
}
