import { Injectable, NestMiddleware, BadRequestException, UnauthorizedException } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import type { TenantContext } from "@evidence-vault/shared";
import { getCurrentInvoke } from "@codegenie/serverless-express";

declare global {
  namespace Express {
    interface Request {
      ctx: TenantContext;
    }
  }
}

const AUTH_MODE = process.env.AUTH_MODE ?? "stub";

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    if (AUTH_MODE === "cognito") {
      this.handleCognito(req);
    } else {
      this.handleStub(req);
    }
    next();
  }

  private handleStub(req: Request): void {
    const tenantId = req.header("x-tenant-id");
    const userId = req.header("x-user-id");
    const roles = req.header("x-roles");

    if (!tenantId || !userId) {
      throw new BadRequestException("Missing required auth headers: x-tenant-id, x-user-id");
    }

    req.ctx = {
      tenantId,
      userId,
      roles: roles ? roles.split(",").map((r) => r.trim()) : [],
    };
  }

  private handleCognito(req: Request): void {
    const { event } = getCurrentInvoke();
    const claims = event?.requestContext?.authorizer?.jwt?.claims;

    if (!claims) {
      throw new UnauthorizedException("Missing JWT claims");
    }

    const tenantId = claims["custom:tenantId"];
    const userId = claims["sub"];
    const groups = claims["cognito:groups"];

    if (!tenantId || !userId) {
      throw new UnauthorizedException("JWT missing required claims: custom:tenantId, sub");
    }

    req.ctx = {
      tenantId,
      userId,
      roles: groups ? groups.split(",").map((r: string) => r.trim()) : [],
    };
  }
}
