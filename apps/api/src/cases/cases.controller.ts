import { Controller, Get, Post, Patch, Param, Query, Body, Inject } from "@nestjs/common";
import { CasesService } from "./cases.service";
import { RequestCtx } from "../common/decorators/request-context.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  CreateCaseSchema,
  UpdateCaseSchema,
  CursorPaginationQuerySchema,
  type CreateCaseInput,
  type UpdateCaseInput,
  type TenantContext,
} from "@evidence-vault/shared";

@Controller("cases")
export class CasesController {
  constructor(@Inject(CasesService) private readonly casesService: CasesService) {}

  @Post()
  async create(
    @RequestCtx() ctx: TenantContext,
    @Body(new ZodValidationPipe(CreateCaseSchema)) body: CreateCaseInput,
  ) {
    return this.casesService.create(ctx.tenantId, ctx.userId, body);
  }

  @Get()
  async findMany(
    @RequestCtx() ctx: TenantContext,
    @Query(new ZodValidationPipe(CursorPaginationQuerySchema))
    query: { limit: number; cursor?: string },
  ) {
    return this.casesService.findMany(ctx.tenantId, query.limit, query.cursor);
  }

  @Get(":caseId")
  async findOne(@RequestCtx() ctx: TenantContext, @Param("caseId") caseId: string) {
    return this.casesService.findOne(ctx.tenantId, caseId);
  }

  @Patch(":caseId")
  async update(
    @RequestCtx() ctx: TenantContext,
    @Param("caseId") caseId: string,
    @Body(new ZodValidationPipe(UpdateCaseSchema)) body: UpdateCaseInput,
  ) {
    return this.casesService.update(ctx.tenantId, caseId, body);
  }
}
