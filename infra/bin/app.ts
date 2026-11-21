import { App } from "aws-cdk-lib";
import { EvidenceVaultStack } from "../lib/evidence-vault-stack";

const app = new App();
new EvidenceVaultStack(app, "EvidenceVaultStack", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
});
