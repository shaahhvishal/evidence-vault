import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import type { JobMessage } from "@evidence-vault/shared";

@Injectable()
export class SqsService implements OnModuleInit {
  private readonly logger = new Logger(SqsService.name);
  private client!: SQSClient;
  private queueUrl!: string;

  onModuleInit() {
    const endpoint = process.env.AWS_ENDPOINT;

    this.client = new SQSClient({
      region: process.env.AWS_REGION ?? "us-east-1",
      ...(endpoint ? { endpoint } : {}),
      // Only set explicit credentials for local dev (LocalStack).
      // On Lambda, the SDK automatically uses the IAM role credentials
      // including the session token needed for SQS operations.
      ...(endpoint && process.env.AWS_ACCESS_KEY_ID
        ? {
            credentials: {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID,
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
            },
          }
        : {}),
    });

    this.queueUrl =
      process.env.JOBS_QUEUE_URL ??
      process.env.SQS_QUEUE_URL ??
      `${endpoint ?? "https://sqs.us-east-1.amazonaws.com"}/000000000000/evidence-vault-jobs`;

    this.logger.log(`SQS configured: queue=${this.queueUrl}`);
  }

  async send(message: JobMessage): Promise<string | undefined> {
    try {
      const result = await this.client.send(
        new SendMessageCommand({
          QueueUrl: this.queueUrl,
          MessageBody: JSON.stringify(message),
        }),
      );
      this.logger.log(
        JSON.stringify({
          event: "sqs.message.sent",
          type: message.type,
          messageId: result.MessageId,
          evidenceId: message.evidenceId,
        }),
      );
      return result.MessageId;
    } catch (err) {
      this.logger.error(
        JSON.stringify({
          event: "sqs.message.failed",
          type: message.type,
          evidenceId: message.evidenceId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      throw err;
    }
  }
}
