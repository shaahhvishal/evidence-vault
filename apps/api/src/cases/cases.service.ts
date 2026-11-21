import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateCaseInput, UpdateCaseInput, PaginatedResponse } from "@evidence-vault/shared";
import type { Case } from "@prisma/client";

@Injectable()
export class CasesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(tenantId: string, userId: string, input: CreateCaseInput): Promise<Case> {
    return this.prisma.case.create({
      data: {
        tenantId,
        caseNumber: input.caseNumber,
        title: input.title,
        createdBy: userId,
      },
    });
  }

  async findMany(
    tenantId: string,
    limit: number,
    cursor?: string,
  ): Promise<PaginatedResponse<Case>> {
    const take = limit + 1;

    const records = await this.prisma.case.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take,
      ...(cursor
        ? {
            cursor: { id: cursor },
            skip: 1,
          }
        : {}),
    });

    const hasMore = records.length > limit;
    const data = hasMore ? records.slice(0, limit) : records;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1]!.id : null;

    return { data, nextCursor, hasMore };
  }

  async update(tenantId: string, caseId: string, input: UpdateCaseInput): Promise<Case> {
    const record = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!record) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }
    const data: Record<string, unknown> = {};
    if (input.description !== undefined) data.description = input.description;
    if (input.status !== undefined) data.status = input.status;
    if (input.closingRemarks !== undefined) data.closingRemarks = input.closingRemarks;

    return this.prisma.case.update({
      where: { id: caseId },
      data,
    });
  }

  async findOne(tenantId: string, caseId: string): Promise<Case> {
    const record = await this.prisma.case.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!record) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }
    return record;
  }
}
