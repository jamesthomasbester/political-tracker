import { App } from "aws-cdk-lib";
import { SiteStack } from "../lib/site-stack";

const app = new App();
const ctx = (key: string) => (app.node.tryGetContext(key) as string | undefined) || undefined;

const repository = ctx("repository");
if (!repository) throw new Error('Set the GitHub repository URL: cdk deploy -c repository=https://github.com/OWNER/REPO');

if (ctx("amplifyAppId") && !ctx("amplifyRoleArn")) throw new Error("With amplifyAppId, also set amplifyRoleArn (the app's service role).");

new SiteStack(app, "PoliticalTracker", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: ctx("region") ?? "ap-southeast-2" },
  repository,
  branch: ctx("branch") ?? "main",
  domain: ctx("domain"),
  alertEmail: ctx("alertEmail"),
  existingApp: ctx("amplifyAppId") ? { appId: ctx("amplifyAppId")!, roleArn: ctx("amplifyRoleArn") ?? "" } : undefined,
  description: "Political Tracker: Amplify-hosted Next.js site with a nightly data ingest",
});
