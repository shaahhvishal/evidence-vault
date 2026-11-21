import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { Request } from "express";
import type { TenantContext } from "@evidence-vault/shared";

export const RequestCtx = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantContext => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return request.ctx;
  },
);
