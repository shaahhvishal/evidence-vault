import { MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common";
import { AuthMiddleware } from "./common/middleware/auth.middleware";
import { CasesModule } from "./cases/cases.module";
import { EvidenceModule } from "./evidence/evidence.module";
import { SharesModule } from "./shares/shares.module";
import { PrismaModule } from "./prisma/prisma.module";
import { S3Module } from "./s3/s3.module";
import { QueueModule } from "./queue/queue.module";
import { AuditModule } from "./audit/audit.module";

@Module({
  imports: [
    PrismaModule,
    S3Module,
    QueueModule,
    AuditModule,
    CasesModule,
    EvidenceModule,
    SharesModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(AuthMiddleware)
      .exclude(
        { path: "public/shares/(.*)", method: RequestMethod.ALL },
      )
      .forRoutes("*");
  }
}
