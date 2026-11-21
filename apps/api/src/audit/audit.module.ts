import { Global, Module } from "@nestjs/common";
import { DynamoAuditService } from "./dynamo-audit.service";

@Global()
@Module({
  providers: [DynamoAuditService],
  exports: [DynamoAuditService],
})
export class AuditModule {}
