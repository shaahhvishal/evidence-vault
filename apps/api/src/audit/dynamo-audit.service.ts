import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import {
  DynamoDBClient,
  QueryCommand,
  type AttributeValue,
} from "@aws-sdk/client-dynamodb";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import type { AuditEventRecord, AuditVerifyResult } from "@evidence-vault/shared";
import { computeEventHash } from "@evidence-vault/shared";

@Injectable()
export class DynamoAuditService implements OnModuleInit {
  private readonly logger = new Logger(DynamoAuditService.name);
  private client!: DynamoDBClient;
  private tableName!: string;

  onModuleInit() {
    const endpoint = process.env.AWS_ENDPOINT;

    this.client = new DynamoDBClient({
      region: process.env.AWS_REGION ?? "us-east-1",
      ...(endpoint ? { endpoint } : {}),
      // Only set explicit credentials for local dev (LocalStack).
      ...(endpoint && process.env.AWS_ACCESS_KEY_ID
        ? {
            credentials: {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID,
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
            },
          }
        : {}),
    });

    this.tableName = process.env.AUDIT_TABLE_NAME ?? process.env.DYNAMODB_TABLE_AUDIT_EVENTS ?? "AuditEvents";
    this.logger.log(`DynamoDB audit configured: table=${this.tableName}`);
  }

  async listEvents(
    evidenceId: string,
    limit: number = 50,
    cursor?: number,
  ): Promise<{ events: AuditEventRecord[]; nextCursor: number | null }> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: cursor
          ? "evidenceId = :eid AND seq > :cursor"
          : "evidenceId = :eid",
        ExpressionAttributeValues: {
          ":eid": { S: evidenceId },
          ...(cursor ? { ":cursor": { N: String(cursor) } } : {}),
        },
        ScanIndexForward: true, // ascending by seq
        Limit: limit,
      }),
    );

    const events = (result.Items ?? []).map((item) => {
      const raw = unmarshall(item);
      return {
        evidenceId: raw.evidenceId as string,
        seq: raw.seq as number,
        eventTime: raw.eventTime as string,
        eventType: raw.eventType as string,
        actor: raw.actor as string,
        details: (raw.details ?? {}) as Record<string, unknown>,
        prevHash: raw.prevHash as string,
        eventHash: raw.eventHash as string,
      };
    });

    const nextCursor =
      events.length === limit ? events[events.length - 1]!.seq : null;

    return { events, nextCursor };
  }

  async verify(evidenceId: string): Promise<AuditVerifyResult> {
    let lastEvaluatedKey: Record<string, AttributeValue> | undefined;
    let prevHash = "GENESIS";
    let totalEvents = 0;

    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "evidenceId = :eid",
          ExpressionAttributeValues: {
            ":eid": { S: evidenceId },
          },
          ScanIndexForward: true,
          Limit: 100,
          ...(lastEvaluatedKey
            ? { ExclusiveStartKey: lastEvaluatedKey }
            : {}),
        }),
      );

      for (const item of result.Items ?? []) {
        const raw = unmarshall(item);
        totalEvents++;

        const seq = raw.seq as number;

        if (raw.prevHash !== prevHash) {
          return {
            valid: false,
            firstBadSeq: seq,
            message: `prevHash mismatch at seq ${seq}`,
            totalEvents,
          };
        }

        const expectedHash = await computeEventHash(prevHash, {
          evidenceId: raw.evidenceId as string,
          seq,
          eventTime: raw.eventTime as string,
          eventType: raw.eventType as string,
          actor: raw.actor as string,
          details: (raw.details ?? {}) as Record<string, unknown>,
        });

        if (raw.eventHash !== expectedHash) {
          return {
            valid: false,
            firstBadSeq: seq,
            message: `eventHash mismatch at seq ${seq}`,
            totalEvents,
          };
        }

        prevHash = raw.eventHash as string;
      }

      lastEvaluatedKey = result.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    return {
      valid: true,
      totalEvents,
      message: totalEvents === 0 ? "No events found" : "Chain verified",
    };
  }
}
