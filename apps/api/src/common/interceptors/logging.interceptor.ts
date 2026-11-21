import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from "@nestjs/common";
import { Observable, tap } from "rxjs";
import { Request, Response } from "express";

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger("HTTP");

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const start = Date.now();

    return next.handle().pipe(
      tap(() => {
        const res = context.switchToHttp().getResponse<Response>();
        this.logger.log(
          JSON.stringify({
            requestId: req.header("x-request-id") ?? "unknown",
            tenantId: req.ctx?.tenantId ?? "unknown",
            method: req.method,
            route: req.originalUrl,
            status: res.statusCode,
            durationMs: Date.now() - start,
          }),
        );
      }),
    );
  }
}
