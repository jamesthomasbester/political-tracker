import { App } from "aws-cdk-lib";
import { CertificateStack } from "../lib/certificate-stack";
import { SiteStack } from "../lib/site-stack";

const app = new App();
const ctx = (key: string) => (app.node.tryGetContext(key) as string | undefined) || undefined;

const repository = ctx("repository");
if (!repository) throw new Error('Set the GitHub repository URL: cdk deploy -c repository=https://github.com/OWNER/REPO');

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = ctx("region") ?? "ap-southeast-2";
const domain = ctx("domain");

// CloudFront only accepts certificates from us-east-1, so with a custom domain the certificate gets its own small stack there.
const certificate = domain
  ? new CertificateStack(app, "PoliticalTrackerCertificate", {
      env: { account, region: "us-east-1" },
      crossRegionReferences: true,
      domain,
      description: "Political Tracker: HTTPS certificate for CloudFront",
    }).certificate
  : undefined;

new SiteStack(app, "PoliticalTracker", {
  env: { account, region },
  crossRegionReferences: !!certificate,
  repository,
  branch: ctx("branch") ?? "main",
  domain,
  certificate,
  alertEmail: ctx("alertEmail"),
  description: "Political Tracker: Next.js on Lambda behind CloudFront, with a nightly data ingest",
});
