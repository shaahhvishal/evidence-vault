import { NestFactory } from "@nestjs/core";
import serverlessExpress from "@codegenie/serverless-express";
import type { Handler } from "aws-lambda";
import { AppModule } from "./app.module";
import { LoggingInterceptor } from "./common/interceptors/logging.interceptor";
import { RequestIdInterceptor } from "./common/interceptors/request-id.interceptor";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";

let cachedHandler: Handler;

async function bootstrap(): Promise<Handler> {
  if (cachedHandler) return cachedHandler;

  const app = await NestFactory.create(AppModule, { logger: ["error", "warn", "log"] });

  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
    : [];
  app.enableCors({
    origin: allowedOrigins,
    methods: "GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS",
    allowedHeaders: "Content-Type,Authorization",
    credentials: true,
  });

  app.useGlobalInterceptors(new RequestIdInterceptor(), new LoggingInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  await app.init();

  const expressApp = app.getHttpAdapter().getInstance();
  cachedHandler = serverlessExpress({ app: expressApp });
  return cachedHandler;
}

export const handler: Handler = async (event, context, callback) => {
  // Scheduled warmer: bootstrap app (keeps Lambda + DB connection warm), return early
  if (event.source === "aws.events" || event["detail-type"] === "Scheduled Event") {
    await bootstrap();
    return { statusCode: 200, body: "warm" };
  }

  const server = await bootstrap();
  return server(event, context, callback);
};
