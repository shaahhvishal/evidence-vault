import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import {
  S3Client,
  HeadObjectCommand,
  PutObjectCommand,
  GetObjectCommand,
  type HeadObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

@Injectable()
export class S3Service implements OnModuleInit {
  private readonly logger = new Logger(S3Service.name);
  private client!: S3Client;
  private bucket!: string;

  onModuleInit() {
    this.bucket = process.env.EVIDENCE_BUCKET_NAME ?? process.env.S3_BUCKET ?? "evidence-vault-local";

    const endpoint = process.env.AWS_ENDPOINT;
    const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === "true";

    this.client = new S3Client({
      region: process.env.AWS_REGION ?? "us-east-1",
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      // Only set explicit credentials for local dev (LocalStack).
      // On Lambda, the SDK automatically uses the IAM role credentials
      // including the session token needed for presigned URLs.
      ...(endpoint && process.env.AWS_ACCESS_KEY_ID
        ? {
            credentials: {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID,
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
            },
          }
        : {}),
    });

    this.logger.log(
      `S3 configured: bucket=${this.bucket}` +
        (endpoint ? ` endpoint=${endpoint}` : " (AWS default)"),
    );
  }

  getBucket(): string {
    return this.bucket;
  }

  async createPresignedPutUrl(
    key: string,
    contentType: string,
    expiresInSeconds: number = 900,
  ): Promise<{ url: string; expiresAt: Date }> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });

    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    return { url, expiresAt };
  }

  async createPresignedGetUrl(
    key: string,
    filename: string,
    expiresInSeconds: number = 300,
  ): Promise<{ url: string; expiresAt: Date }> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    });

    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    return { url, expiresAt };
  }

  async createPresignedInlineUrl(
    key: string,
    filename: string,
    contentType: string,
    expiresInSeconds: number = 300,
  ): Promise<{ url: string; expiresAt: Date }> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `inline; filename="${filename}"`,
      ResponseContentType: contentType,
    });

    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    return { url, expiresAt };
  }

  async headObject(key: string): Promise<HeadObjectCommandOutput> {
    return this.client.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }
}
