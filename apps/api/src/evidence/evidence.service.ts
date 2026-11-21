import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { S3Service } from "../s3/s3.service";
import { SqsService } from "../queue/sqs.service";
import type { InitiateUploadInput, PaginatedResponse } from "@evidence-vault/shared";
import type { Evidence } from "@prisma/client";

@Injectable()
export class EvidenceService {
  private readonly logger = new Logger(EvidenceService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(S3Service) private readonly s3: S3Service,
    @Inject(SqsService) private readonly sqs: SqsService,
  ) {}

  async initiate(
    tenantId: string,
    userId: string,
    caseId: string,
    input: InitiateUploadInput,
  ) {
    const caseRecord = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!caseRecord) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    const evidence = await this.prisma.evidence.create({
      data: {
        tenantId,
        caseId,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes: BigInt(input.sizeBytes),
        s3Bucket: this.s3.getBucket(),
        s3Key: `tenant/${tenantId}/case/${caseId}/evidence/${crypto.randomUUID()}/${input.filename}`,
        uploadedBy: userId,
        status: "UPLOADING",
      },
    });

    const { url, expiresAt } = await this.s3.createPresignedPutUrl(
      evidence.s3Key,
      input.contentType,
      900,
    );

    this.logger.log(
      JSON.stringify({
        event: "evidence.upload.initiated",
        evidenceId: evidence.id,
        caseId,
        tenantId,
        filename: input.filename,
      }),
    );

    return {
      evidenceId: evidence.id,
      uploadMethod: "SINGLE_PUT" as const,
      presignedUrl: url,
      s3Key: evidence.s3Key,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async complete(tenantId: string, userId: string, evidenceId: string) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }
    if (evidence.status !== "UPLOADING") {
      throw new BadRequestException(
        `Evidence ${evidenceId} is in status ${evidence.status}, expected UPLOADING`,
      );
    }

    // HEAD S3 to verify upload
    try {
      const head = await this.s3.headObject(evidence.s3Key);
      const actualSize = head.ContentLength ?? 0;
      if (actualSize !== Number(evidence.sizeBytes)) {
        throw new BadRequestException(
          `Size mismatch: expected ${evidence.sizeBytes} bytes, got ${actualSize}`,
        );
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Upload not found on S3 for evidence ${evidenceId}. Did the upload complete?`,
      );
    }

    // Transition to PROCESSING (not READY — worker will set READY)
    const updated = await this.prisma.evidence.update({
      where: { id: evidenceId },
      data: { status: "PROCESSING" },
    });

    // Enqueue post-upload job + audit event
    const now = new Date().toISOString();
    try {
      await this.sqs.send({
        type: "POST_UPLOAD_PROCESS",
        evidenceId,
        tenantId,
        caseId: evidence.caseId,
        requestedBy: userId,
        requestedAt: now,
      });

      await this.sqs.send({
        type: "AUDIT_EVENT",
        evidenceId,
        tenantId,
        caseId: evidence.caseId,
        eventType: "UPLOAD_COMPLETED",
        actor: userId,
        eventTime: now,
        details: {
          filename: evidence.filename,
          sizeBytes: Number(evidence.sizeBytes),
          s3Key: evidence.s3Key,
        },
      });
    } catch {
      // Rollback status if SQS is down
      await this.prisma.evidence.update({
        where: { id: evidenceId },
        data: { status: "UPLOADING" },
      });
      throw new ServiceUnavailableException(
        "Job queue is unavailable. Please try again.",
      );
    }

    this.logger.log(
      JSON.stringify({
        event: "evidence.upload.enqueued",
        evidenceId,
        tenantId,
        status: "PROCESSING",
      }),
    );

    return { status: updated.status };
  }

  async findMany(
    tenantId: string,
    caseId: string,
    limit: number,
    cursor?: string,
  ): Promise<PaginatedResponse<ReturnType<typeof this.serialize>>> {
    const caseRecord = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!caseRecord) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    const take = limit + 1;
    const records = await this.prisma.evidence.findMany({
      where: { tenantId, caseId, deletedAt: null },
      orderBy: { uploadedAt: "desc" },
      take,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = records.length > limit;
    const data = hasMore ? records.slice(0, limit) : records;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1]!.id : null;

    return {
      data: data.map((r) => this.serialize(r)),
      nextCursor,
      hasMore,
    };
  }

  async findOne(tenantId: string, evidenceId: string) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId, deletedAt: null },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }
    return this.serialize(evidence);
  }

  async download(tenantId: string, evidenceId: string) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId, deletedAt: null },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }
    if (evidence.status !== "READY") {
      throw new ConflictException(
        `Evidence ${evidenceId} is not ready for download (status: ${evidence.status})`,
      );
    }

    const { url, expiresAt } = await this.s3.createPresignedGetUrl(
      evidence.s3Key,
      evidence.filename,
      300,
    );

    return {
      url,
      expiresAt: expiresAt.toISOString(),
      filename: evidence.filename,
      caseId: evidence.caseId,
    };
  }

  async preview(tenantId: string, evidenceId: string) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId, deletedAt: null },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }
    if (evidence.status !== "READY") {
      throw new ConflictException(
        `Evidence ${evidenceId} is not ready for preview (status: ${evidence.status})`,
      );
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
      filename: evidence.filename,
      caseId: evidence.caseId,
    };
  }

  async setLegalHold(tenantId: string, evidenceId: string, legalHold: boolean) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId, deletedAt: null },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }

    await this.prisma.evidence.update({
      where: { id: evidenceId },
      data: { legalHold },
    });

    return { legalHold };
  }

  async softDelete(tenantId: string, evidenceId: string) {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, tenantId, deletedAt: null },
    });
    if (!evidence) {
      throw new NotFoundException(`Evidence ${evidenceId} not found`);
    }
    if (evidence.legalHold) {
      throw new ConflictException(
        `Evidence ${evidenceId} is under legal hold and cannot be deleted`,
      );
    }

    await this.prisma.evidence.update({
      where: { id: evidenceId },
      data: { deletedAt: new Date(), status: "DELETED" },
    });

    return { deleted: true, caseId: evidence.caseId, filename: evidence.filename };
  }

  private serialize(evidence: Evidence) {
    return {
      ...evidence,
      sizeBytes: Number(evidence.sizeBytes),
    };
  }
}
