import type { SQSHandler, SQSBatchResponse } from "aws-lambda";
import { JobMessageSchema } from "@evidence-vault/shared";
import {
  initClients,
  handlePostUploadProcess,
  handleAuditEvent,
  log,
} from "./handlers";

let initialized = false;

export const handler: SQSHandler = async (event): Promise<SQSBatchResponse> => {
  if (!initialized) {
    const clients = initClients();
    await clients.prisma.$connect();
    log({ event: "worker.lambda.cold_start" });
    initialized = true;
  }

  const batchItemFailures: { itemIdentifier: string }[] = [];

  for (const record of event.Records) {
    try {
      const parsed = JSON.parse(record.body);
      const job = JobMessageSchema.parse(parsed);

      log({
        event: "worker.job.start",
        type: job.type,
        evidenceId: job.evidenceId,
        messageId: record.messageId,
      });

      if (job.type === "POST_UPLOAD_PROCESS") {
        await handlePostUploadProcess(job);
      } else if (job.type === "AUDIT_EVENT") {
        await handleAuditEvent(job);
      }

      log({
        event: "worker.job.done",
        type: job.type,
        evidenceId: job.evidenceId,
        messageId: record.messageId,
      });
    } catch (err) {
      log({
        event: "worker.job.error",
        messageId: record.messageId,
        error: err instanceof Error ? err.message : String(err),
      });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
