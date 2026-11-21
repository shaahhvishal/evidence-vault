// Reconstructed from the deployed CloudFormation template (infra/deployed-template.json).
import * as path from "path";
import {
  Stack, StackProps, CfnOutput, Duration, RemovalPolicy,
  aws_cognito as cognito,
  aws_s3 as s3,
  aws_s3_deployment as s3deploy,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_dynamodb as dynamodb,
  aws_sqs as sqs,
  aws_lambda as lambda,
  aws_lambda_event_sources as sources,
  aws_logs as logs,
  aws_events as events,
  aws_events_targets as targets,
  aws_cloudwatch as cw,
  aws_budgets as budgets,
} from "aws-cdk-lib";
import * as apigw from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { Construct } from "constructs";

const root = path.join(__dirname, "../..");

export class EvidenceVaultStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL must be set to deploy");

    // --- Auth ---
    const userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: "evidence-vault-users",
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: { minLength: 8, requireDigits: true, requireUppercase: true, requireSymbols: false },
      customAttributes: { tenantId: new cognito.StringAttribute({ mutable: true }) },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const userPoolClient = userPool.addClient("UserPoolClient", {
      userPoolClientName: "evidence-vault-web",
      authFlows: { userPassword: true, userSrp: true },
    });
    for (const group of ["ADMIN", "CASE_MANAGER", "ATTORNEY", "READ_ONLY"]) {
      new cognito.CfnUserPoolGroup(this, `Group${group}`, { groupName: group, userPoolId: userPool.userPoolId });
    }

    // --- Storage ---
    const evidenceBucket = new s3.Bucket(this, "EvidenceBucket", {
      encryption: s3.BucketEncryption.S3_MANAGED,
      versioned: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
    });

    const auditTable = new dynamodb.Table(this, "AuditEvents", {
      tableName: "AuditEvents",
      partitionKey: { name: "evidenceId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "seq", type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttlEpochSeconds",
    });

    // --- Web (static Next.js export behind CloudFront) ---
    const webBucket = new s3.Bucket(this, "WebBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      autoDeleteObjects: true,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const urlRewrite = new cloudfront.Function(this, "UrlRewrite", {
      functionName: "evidence-vault-url-rewrite",
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri === '/') {
    request.uri = '/index.html';
  } else if (!uri.includes('.')) {
    request.uri = uri + '.html';
  }
  return request;
}`),
    });
    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, "SecurityHeaders", {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
      },
    });
    const distribution = new cloudfront.Distribution(this, "WebDistribution", {
      defaultRootObject: "index.html",
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: securityHeaders,
        functionAssociations: [{ function: urlRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      errorResponses: [403, 404].map((httpStatus) => ({
        httpStatus, responseHttpStatus: 200, responsePagePath: "/404.html", ttl: Duration.minutes(5),
      })),
    });
    new s3deploy.BucketDeployment(this, "DeployWeb", {
      // ponytail: frontend source was not recovered; this ships the recovered static build.
      sources: [s3deploy.Source.asset(path.join(root, "apps/web/out-recovered"))],
      destinationBucket: webBucket,
      distribution,
    });
    const webOrigin = `https://${distribution.distributionDomainName}`;
    // Deployed version also allowed "*"; tightened to the app's own origins.
    evidenceBucket.addCorsRule({
      allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET, s3.HttpMethods.HEAD],
      allowedOrigins: [webOrigin, "http://localhost:3000"],
      allowedHeaders: ["*"],
      maxAge: 3600,
    });

    // --- Jobs queue ---
    const dlq = new sqs.Queue(this, "JobsDLQ", { queueName: "evidence-vault-jobs-dlq", retentionPeriod: Duration.days(14) });
    const jobsQueue = new sqs.Queue(this, "JobsQueue", {
      queueName: "evidence-vault-jobs",
      visibilityTimeout: Duration.seconds(120),
      deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
    });

    // --- Lambdas ---
    const fn = (id: string, name: string, app: string, timeout: number, environment: Record<string, string>) =>
      new lambda.Function(this, id, {
        functionName: name,
        runtime: lambda.Runtime.NODEJS_20_X,
        architecture: lambda.Architecture.ARM_64,
        handler: "index.handler",
        code: lambda.Code.fromAsset(path.join(root, `apps/${app}/dist`)),
        memorySize: 512,
        timeout: Duration.seconds(timeout),
        logGroup: new logs.LogGroup(this, `${id.replace("Function", "")}LogGroup`, {
          logGroupName: `/aws/lambda/${name}`, retention: logs.RetentionDays.TWO_WEEKS,
        }),
        environment: { NODE_ENV: "production", DATABASE_URL: databaseUrl, ...environment },
      });

    const apiFn = fn("ApiFunction", "evidence-vault-api", "api", 29, {
      EVIDENCE_BUCKET_NAME: evidenceBucket.bucketName,
      JOBS_QUEUE_URL: jobsQueue.queueUrl,
      AUDIT_TABLE_NAME: auditTable.tableName,
      AUTH_MODE: "cognito",
      COGNITO_USER_POOL_ID: userPool.userPoolId,
      ALLOWED_ORIGINS: `${webOrigin},http://localhost:3000`,
    });
    evidenceBucket.grantReadWrite(apiFn);
    jobsQueue.grantSendMessages(apiFn);
    auditTable.grantReadWriteData(apiFn);

    new events.Rule(this, "ApiWarmerRule", {
      schedule: events.Schedule.rate(Duration.minutes(5)),
      enabled: false,
      targets: [new targets.LambdaFunction(apiFn)],
    });

    const workerFn = fn("WorkerFunction", "evidence-vault-worker", "worker", 120, {
      EVIDENCE_BUCKET_NAME: evidenceBucket.bucketName,
      AUDIT_TABLE_NAME: auditTable.tableName,
    });
    evidenceBucket.grantRead(workerFn);
    auditTable.grantReadWriteData(workerFn);
    workerFn.addEventSource(new sources.SqsEventSource(jobsQueue, { batchSize: 5, reportBatchItemFailures: true }));

    // --- HTTP API: JWT on everything except public share routes ---
    const integration = new HttpLambdaIntegration("ApiIntegration", apiFn);
    const httpApi = new apigw.HttpApi(this, "HttpApi", {
      apiName: "evidence-vault-api",
      corsPreflight: {
        allowOrigins: [webOrigin, "http://localhost:3000"],
        allowMethods: [apigw.CorsHttpMethod.ANY],
        allowHeaders: ["Content-Type", "Authorization"],
        allowCredentials: true,
        maxAge: Duration.hours(1),
      },
    });
    const authorizer = new HttpJwtAuthorizer(
      "CognitoAuthorizer",
      `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`,
      { jwtAudience: [userPoolClient.userPoolClientId] },
    );
    const M = apigw.HttpMethod;
    httpApi.addRoutes({ path: "/{proxy+}", methods: [M.GET, M.POST, M.PUT, M.PATCH, M.DELETE, M.HEAD], integration, authorizer });
    httpApi.addRoutes({ path: "/public/shares/{token}", methods: [M.GET], integration });
    httpApi.addRoutes({ path: "/public/shares/{token}/download/{evidenceId}", methods: [M.POST], integration });
    httpApi.addRoutes({ path: "/public/shares/{token}/preview/{evidenceId}", methods: [M.GET], integration });

    // --- Alarms + budget ---
    const period = Duration.minutes(5);
    new cw.Alarm(this, "DlqAlarm", {
      alarmName: "evidence-vault-dlq-messages",
      metric: dlq.metricApproximateNumberOfMessagesVisible({ period, statistic: "Maximum" }),
      threshold: 1, evaluationPeriods: 1,
      comparisonOperator: cw.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cw.TreatMissingData.NOT_BREACHING,
    });
    new cw.Alarm(this, "QueueAgeAlarm", {
      alarmName: "evidence-vault-queue-age",
      metric: jobsQueue.metricApproximateAgeOfOldestMessage({ period, statistic: "Maximum" }),
      threshold: 300, evaluationPeriods: 1,
      treatMissingData: cw.TreatMissingData.NOT_BREACHING,
    });
    new cw.Alarm(this, "ApiErrorAlarm", {
      alarmName: "evidence-vault-api-errors",
      metric: apiFn.metricErrors({ period, statistic: "Sum" }),
      threshold: 10, evaluationPeriods: 1,
      treatMissingData: cw.TreatMissingData.NOT_BREACHING,
    });
    new budgets.CfnBudget(this, "MonthlyBudget", {
      budget: { budgetType: "COST", timeUnit: "MONTHLY", budgetLimit: { amount: 25, unit: "USD" } },
    });

    new CfnOutput(this, "CloudFrontUrl", { value: webOrigin, description: "Web application URL" });
    new CfnOutput(this, "ApiUrl", { value: httpApi.apiEndpoint, description: "API Gateway endpoint" });
    new CfnOutput(this, "CognitoUserPoolId", { value: userPool.userPoolId });
    new CfnOutput(this, "CognitoClientId", { value: userPoolClient.userPoolClientId });
    new CfnOutput(this, "EvidenceBucketName", { value: evidenceBucket.bucketName });
  }
}
