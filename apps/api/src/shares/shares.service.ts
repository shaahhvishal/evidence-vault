import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { S3Service } from "../s3/s3.service";
import type { CreateShareInput } from "@evidence-vault/shared";

@Injectable()
export class SharesService {
  private readonly logger = new Logger(SharesService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(S3Service) private readonly s3: S3Service,
  ) {}

  async createShare(
    tenantId: string,
    userId: string,
    caseId: string,
    input: CreateShareInput,
  ) {
    const caseRecord = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!caseRecord) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    // Verify all evidence IDs belong to this case+tenant and are READY
    const validEvidence = await this.prisma.evidence.findMany({
      where: {
        id: { in: input.evidenceIds },
        tenantId,
        caseId,
        deletedAt: null,
        status: "READY",
      },
      select: { id: true },
    });
    if (validEvidence.length !== input.evidenceIds.length) {
      throw new BadRequestException(
        "Some evidence IDs are invalid, not ready, or do not belong to this case",
      );
    }

    // Generate secure random token, store only the hash
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(
      Date.now() + input.expiresInHours * 60 * 60 * 1000,
    );

    const share = await this.prisma.shareLink.create({
      data: {
        tenantId,
        caseId,
        createdBy: userId,
        tokenHash,
        expiresAt,
        maxDownloads: input.maxDownloads,
        scopeJson: { evidenceIds: input.evidenceIds },
      },
    });

    this.logger.log(
      JSON.stringify({
        event: "share.created",
        shareId: share.id,
        caseId,
        tenantId,
        evidenceCount: input.evidenceIds.length,
      }),
    );

    return {
      shareId: share.id,
      token,
      expiresAt: share.expiresAt.toISOString(),
      maxDownloads: share.maxDownloads,
    };
  }

  async listShares(tenantId: string, caseId: string) {
    const caseRecord = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!caseRecord) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    const shares = await this.prisma.shareLink.findMany({
      where: { tenantId, caseId },
      orderBy: { createdAt: "desc" },
    });

    return shares.map((s) => ({
      id: s.id,
      createdBy: s.createdBy,
      expiresAt: s.expiresAt.toISOString(),
      revokedAt: s.revokedAt?.toISOString() ?? null,
      maxDownloads: s.maxDownloads,
      downloadsUsed: s.downloadsUsed,
      scopeJson: s.scopeJson as { evidenceIds: string[] },
      createdAt: s.createdAt.toISOString(),
      isActive:
        !s.revokedAt &&
        s.expiresAt > new Date() &&
        s.downloadsUsed < s.maxDownloads,
    }));
  }

  async revokeShare(tenantId: string, shareId: string) {
    const share = await this.prisma.shareLink.findFirst({
      where: { id: shareId, tenantId },
    });
    if (!share) {
      throw new NotFoundException(`Share ${shareId} not found`);
    }
    if (share.revokedAt) {
      throw new BadRequestException("Share is already revoked");
    }

    await this.prisma.shareLink.update({
      where: { id: shareId },
      data: { revokedAt: new Date() },
    });

    return {
      revoked: true,
      shareId: share.id,
      caseId: share.caseId,
      tenantId: share.tenantId,
    };
  }

  // ── Public (token-based) methods ─────────────────────────────────────

  private async resolveToken(token: string) {
    const tokenHash = createHash("sha256").update(token).digest("hex");

    const share = await this.prisma.shareLink.findUnique({
      where: { tokenHash },
    });
    if (!share) {
      throw new NotFoundException("Invalid or expired share link");
    }
    if (share.revokedAt) {
      throw new ForbiddenException("This share link has been revoked");
    }
    if (share.expiresAt < new Date()) {
      throw new ForbiddenException("This share link has expired");
    }

    return share;
  }

  async viewShare(token: string) {
    const share = await this.resolveToken(token);
    const scope = share.scopeJson as { evidenceIds: string[] };

    const evidence = await this.prisma.evidence.findMany({
      where: {
        id: { in: scope.evidenceIds },
        deletedAt: null,
      },
      select: {
        id: true,
        filename: true,
        contentType: true,
        sizeBytes: true,
        status: true,
      },
    });

    return {
      shareId: share.id,
      caseId: share.caseId,
      expiresAt: share.expiresAt.toISOString(),
      maxDownloads: share.maxDownloads,
      downloadsUsed: share.downloadsUsed,
      downloadsRemaining: share.maxDownloads - share.downloadsUsed,
      evidence: evidence.map((e) => ({
        ...e,
        sizeBytes: Number(e.sizeBytes),
      })),
    };
  }

  async downloadViaShare(token: string, evidenceId: string) {
    const share = await this.resolveToken(token);
    const scope = share.scopeJson as { evidenceIds: string[] };

    if (!scope.evidenceIds.includes(evidenceId)) {
      throw new ForbiddenException(
        "This evidence is not included in the share",
      );
    }

    // Check download limit
    if (share.downloadsUsed >= share.maxDownloads) {
      throw new ForbiddenException(
        "This share link has reached its download limit",
      );
    }

    const evidence = await this.prisma.evidence.findFirst({
      where: {
        id: evidenceId,
        tenantId: share.tenantId,
        deletedAt: null,
        status: "READY",
      },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found or not ready`);
    }

    // Atomically increment downloadsUsed
    await this.prisma.shareLink.update({
      where: { id: share.id },
      data: { downloadsUsed: { increment: 1 } },
    });

    const { url, expiresAt } = await this.s3.createPresignedGetUrl(
      evidence.s3Key,
      evidence.filename,
      300,
    );

    return {
      url,
      expiresAt: expiresAt.toISOString(),
      evidenceId,
      shareId: share.id,
      tenantId: share.tenantId,
      caseId: share.caseId,
    };
  }

  async previewViaShare(token: string, evidenceId: string) {
    const share = await this.resolveToken(token);
    const scope = share.scopeJson as { evidenceIds: string[] };

    if (!scope.evidenceIds.includes(evidenceId)) {
      throw new ForbiddenException(
        "This evidence is not included in the share",
      );
    }

    const evidence = await this.prisma.evidence.findFirst({
      where: {
        id: evidenceId,
        tenantId: share.tenantId,
        deletedAt: null,
        status: "READY",
      },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found or not ready`);
    }

    const { url, expiresAt } = await this.s3.createPresignedInlineUrl(
      evidence.s3Key,
      evidence.filename,
      evidence.contentType,
      300,
    );

    return {
      url,
      expiresAt: expiresAt.toISOString(),
      contentType: evidence.contentType,
      evidenceId,
      shareId: share.id,
      tenantId: share.tenantId,
      caseId: share.caseId,
    };
  }
}
