import { createHash } from "crypto";
import { Readable } from "stream";
import { PrismaClient } from "@prisma/client";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import {
  DynamoDBClient,
  QueryCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";
import {
  computeEventHash,
  type PostUploadProcessJob,
  type AuditEventJob,
} from "@evidence-vault/shared";

// ── Config ──────────────────────────────────────────────────────────────

export function getConfig() {
  const AWS_ENDPOINT = process.env.AWS_ENDPOINT;
  const AWS_REGION = process.env.AWS_REGION ?? "us-east-1";
  // Only set explicit credentials for local dev (LocalStack).
  // On Lambda, the SDK automatically uses the IAM role credentials.
  const AWS_CREDS = AWS_ENDPOINT && process.env.AWS_ACCESS_KEY_ID
    ? {
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
        },
      }
    : {};

  return {
    AWS_ENDPOINT,
    AWS_REGION,
    AWS_CREDS,
    SQS_QUEUE_URL:
      process.env.JOBS_QUEUE_URL ??
      process.env.SQS_QUEUE_URL ??
      `${AWS_ENDPOINT ?? "https://sqs.us-east-1.amazonaws.com"}/000000000000/evidence-vault-jobs`,
    S3_BUCKET:
      process.env.EVIDENCE_BUCKET_NAME ??
      process.env.S3_BUCKET ??
      "evidence-vault-local",
    DYNAMO_TABLE:
      process.env.AUDIT_TABLE_NAME ??
      process.env.DYNAMODB_TABLE_AUDIT_EVENTS ??
      "AuditEvents",
    POLL_WAIT_SECONDS: parseInt(process.env.POLL_WAIT_SECONDS ?? "20", 10),
    MAX_MESSAGES: parseInt(process.env.MAX_MESSAGES ?? "5", 10),
  };
}

// ── Clients ─────────────────────────────────────────────────────────────

export interface WorkerClients {
  prisma: PrismaClient;
  s3: S3Client;
  dynamo: DynamoDBClient;
  config: ReturnType<typeof getConfig>;
}

let _clients: WorkerClients | null = null;

export function initClients(): WorkerClients {
  if (_clients) return _clients;

  const config = getConfig();
  const { AWS_REGION, AWS_ENDPOINT, AWS_CREDS } = config;

  const prisma = new PrismaClient();

  const s3 = new S3Client({
    region: AWS_REGION,
    ...(AWS_ENDPOINT ? { endpoint: AWS_ENDPOINT } : {}),
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED" as const,
    responseChecksumValidation: "WHEN_REQUIRED" as const,
    ...AWS_CREDS,
  });

  const dynamo = new DynamoDBClient({
    region: AWS_REGION,
    ...(AWS_ENDPOINT ? { endpoint: AWS_ENDPOINT } : {}),
    ...AWS_CREDS,
  });

  _clients = { prisma, s3, dynamo, config };
  return _clients;
}

export function getClients(): WorkerClients {
  if (!_clients) return initClients();
  return _clients;
}

// ── Logging ─────────────────────────────────────────────────────────────

export function log(data: Record<string, unknown>) {
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), ...data }));
}

// ── Handlers ────────────────────────────────────────────────────────────

export async function handlePostUploadProcess(job: PostUploadProcessJob) {
  const { prisma, s3, config } = getClients();
  const { evidenceId, tenantId } = job;

  const evidence = await prisma.evidence.findFirst({
    where: { id: evidenceId, tenantId },
  });
  if (!evidence) {
    log({ event: "worker.evidence.not_found", evidenceId, tenantId });
    return;
  }
  if (evidence.status !== "PROCESSING") {
    log({
      event: "worker.evidence.skip",
      evidenceId,
      status: evidence.status,
      reason: "not in PROCESSING state",
    });
    return;
  }

  const s3Key = evidence.s3Key;
  log({ event: "worker.sha256.start", evidenceId, s3Key });

  const getResult = await s3.send(
    new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: s3Key }),
  );

  if (!getResult.Body) {
    throw new Error(`S3 returned empty body for key ${s3Key}`);
  }

  const sha256 = await computeStreamingSha256(getResult.Body as Readable);
  log({ event: "worker.sha256.done", evidenceId, sha256 });

  await prisma.evidence.update({
    where: { id: evidenceId },
    data: { sha256, status: "READY", readyAt: new Date() },
  });

  log({ event: "worker.evidence.ready", evidenceId, sha256 });

  await appendAuditEvent({
    evidenceId,
    tenantId,
    caseId: evidence.caseId,
    eventType: "EVIDENCE_READY",
    actor: "system/worker",
    eventTime: new Date().toISOString(),
    details: { sha256, filename: evidence.filename },
  });
}

export async function handleAuditEvent(job: AuditEventJob) {
  await appendAuditEvent({
    evidenceId: job.evidenceId,
    tenantId: job.tenantId,
    caseId: job.caseId,
    eventType: job.eventType,
    actor: job.actor,
    eventTime: job.eventTime,
    details: job.details,
  });
}

// ── DynamoDB Hash Chain ─────────────────────────────────────────────────

export async function appendAuditEvent(params: {
  evidenceId: string;
  tenantId: string;
  caseId: string;
  eventType: string;
  actor: string;
  eventTime: string;
  details: Record<string, unknown>;
}) {
  const { dynamo, config } = getClients();
  const { evidenceId } = params;

  const lastResult = await dynamo.send(
    new QueryCommand({
      TableName: config.DYNAMO_TABLE,
      KeyConditionExpression: "evidenceId = :eid",
      ExpressionAttributeValues: { ":eid": { S: evidenceId } },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );

  const lastItem = lastResult.Items?.[0]
    ? unmarshall(lastResult.Items[0])
    : null;
  const prevHash = lastItem ? (lastItem.eventHash as string) : "GENESIS";
  const nextSeq = lastItem ? (lastItem.seq as number) + 1 : 1;

  const payload = {
    evidenceId,
    seq: nextSeq,
    eventTime: params.eventTime,
    eventType: params.eventType,
    actor: params.actor,
    details: params.details,
  };

  const eventHash = await computeEventHash(prevHash, payload);

  await dynamo.send(
    new PutItemCommand({
      TableName: config.DYNAMO_TABLE,
      Item: marshall(
        {
          evidenceId,
          seq: nextSeq,
          tenantId: params.tenantId,
          caseId: params.caseId,
          eventTime: params.eventTime,
          eventType: params.eventType,
          actor: params.actor,
          details: params.details,
          prevHash,
          eventHash,
        },
        { removeUndefinedValues: true },
      ),
      ConditionExpression:
        "attribute_not_exists(evidenceId) AND attribute_not_exists(seq)",
    }),
  );

  log({
    event: "audit.event.appended",
    evidenceId,
    seq: nextSeq,
    eventType: params.eventType,
    eventHash: eventHash.substring(0, 16) + "...",
  });
}

// ── Streaming SHA-256 ───────────────────────────────────────────────────

export function computeStreamingSha256(stream: Readable): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    stream.on("data", (chunk: Buffer) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}
