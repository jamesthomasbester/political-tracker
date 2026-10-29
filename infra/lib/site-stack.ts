import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import * as amplify from "aws-cdk-lib/aws-amplify";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

export interface SiteStackProps extends StackProps {
  /** https://github.com/OWNER/REPO */
  repository: string;
  branch: string;
  /** Apex domain with a Route 53 hosted zone in this account; omit to use the amplifyapp.com address. */
  domain?: string;
  /**
   * An Amplify app already created in the console (connected to GitHub there).
   * The stack then adds data access to it instead of creating its own app; set
   * DATA_BUCKET on the app by hand (see README).
   */
  existingApp?: { appId: string; roleArn: string };
}

/**
 * - S3 bucket: the ingest's working database and HTTP cache, plus the published
 *   database and photos the site is built with (site/).
 * - CodeBuild project, run nightly: refreshes the data, publishes it to S3, then
 *   starts an Amplify build.
 * - Amplify app: builds the Next.js site from GitHub and serves it (SSR).
 *
 * Secrets are created empty or referenced by name; their values are set by hand
 * after the first deploy, never committed.
 */
export class SiteStack extends Stack {
  constructor(scope: Construct, id: string, props: SiteStackProps) {
    super(scope, id, props);

    const bucket = new s3.Bucket(this, "Data", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      // Keep a month of earlier databases to roll back a bad ingest.
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(30) }],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const tvfyKey = new secretsmanager.Secret(this, "TvfyApiKey", {
      secretName: "political-tracker/tvfy-api-key",
      description: "They Vote For You API key (plain text). Set the value after the first deploy.",
    });
    // A GitHub token with read access to the repository, created by hand before deploying (see infra/README.md).
    const githubTokenName = "political-tracker/github-token";
    const githubToken = secretsmanager.Secret.fromSecretNameV2(this, "GithubToken", githubTokenName);

    // ---------- Amplify Hosting ----------
    let appId: string;
    let defaultDomain: string;
    let amplifyRole: iam.IRole;
    if (props.existingApp) {
      appId = props.existingApp.appId;
      defaultDomain = `${appId}.amplifyapp.com`;
      // The app's own service role, which its builds run as; a policy granting data access is attached to it.
      amplifyRole = iam.Role.fromRoleArn(this, "AmplifyServiceRole", props.existingApp.roleArn, { mutable: true });
    } else {
      amplifyRole = new iam.Role(this, "AmplifyServiceRole", {
        assumedBy: new iam.ServicePrincipal("amplify.amazonaws.com"),
        description: "Lets Amplify builds read the published database and photos",
      });
      const app = new amplify.CfnApp(this, "App", {
        name: "political-tracker",
        repository: props.repository,
        accessToken: SecretValue.secretsManager(githubTokenName).unsafeUnwrap(),
        platform: "WEB_COMPUTE",
        iamServiceRole: amplifyRole.roleArn,
        environmentVariables: [{ name: "DATA_BUCKET", value: bucket.bucketName }],
      });
      const branch = new amplify.CfnBranch(this, "Branch", {
        appId: app.attrAppId,
        branchName: props.branch,
        framework: "Next.js - SSR",
        stage: "PRODUCTION",
        enableAutoBuild: true,
      });
      appId = app.attrAppId;
      defaultDomain = app.attrDefaultDomain;
      if (props.domain) this.addDomain(appId, props, branch);
    }
    bucket.grantRead(amplifyRole, "site/*");
    amplifyRole.addToPrincipalPolicy(new iam.PolicyStatement({ actions: ["s3:ListBucket"], resources: [bucket.bucketArn] }));
    if (props.existingApp && props.domain) this.addDomain(appId, props);

    // ---------- Nightly ingest ----------
    const repoPath = new URL(props.repository).pathname.replace(/^\//, "").replace(/\.git$/, "");
    const ingest = new codebuild.Project(this, "Ingest", {
      projectName: "political-tracker-ingest",
      description: "Refreshes the site's data, publishes it to S3 and starts an Amplify build",
      environment: { buildImage: codebuild.LinuxBuildImage.STANDARD_7_0, computeType: codebuild.ComputeType.SMALL },
      timeout: Duration.hours(2),
      environmentVariables: {
        DATA_BUCKET: { value: bucket.bucketName },
        AMPLIFY_APP_ID: { value: appId },
        BRANCH: { value: props.branch },
        REPO_PATH: { value: repoPath },
        TVFY_API_KEY: { type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER, value: tvfyKey.secretArn },
        GITHUB_TOKEN: { type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER, value: githubTokenName },
      },
      buildSpec: codebuild.BuildSpec.fromObject({
        version: "0.2",
        phases: {
          install: { "runtime-versions": { nodejs: 20 } },
          pre_build: {
            commands: [
              'git clone --depth 1 --branch "$BRANCH" "https://x-access-token:${GITHUB_TOKEN}@github.com/${REPO_PATH}.git" "$CODEBUILD_SRC_DIR/site"',
              "cd \"$CODEBUILD_SRC_DIR/site\" && npm ci",
              // Restore the previous run's database, cache and photos so only new data is fetched.
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 cp "s3://$DATA_BUCKET/work/tracker.db" data/tracker.db || echo "No previous database: starting fresh"',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 sync "s3://$DATA_BUCKET/work/cache" data/cache --only-show-errors',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 sync "s3://$DATA_BUCKET/site/photos" public/photos --only-show-errors',
            ],
          },
          build: {
            commands: ["cd \"$CODEBUILD_SRC_DIR/site\" && npm test", "cd \"$CODEBUILD_SRC_DIR/site\" && npm run ingest", "cd \"$CODEBUILD_SRC_DIR/site\" && npx tsx scripts/publish-db.ts"],
          },
          post_build: {
            commands: [
              // Only publish when every step above succeeded.
              'if [ "$CODEBUILD_BUILD_SUCCEEDING" != "1" ]; then echo "Ingest failed: site data left unchanged"; exit 1; fi',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 cp data/tracker.db "s3://$DATA_BUCKET/work/tracker.db"',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 sync data/cache "s3://$DATA_BUCKET/work/cache" --only-show-errors',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 cp data/publish/tracker.db "s3://$DATA_BUCKET/site/tracker.db"',
              'cd "$CODEBUILD_SRC_DIR/site" && aws s3 sync public/photos "s3://$DATA_BUCKET/site/photos" --delete --only-show-errors',
              'aws amplify start-job --app-id "$AMPLIFY_APP_ID" --branch-name "$BRANCH" --job-type RELEASE',
            ],
          },
        },
      }),
    });
    bucket.grantReadWrite(ingest);
    tvfyKey.grantRead(ingest);
    githubToken.grantRead(ingest);
    ingest.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["amplify:StartJob"],
        resources: [`arn:${this.partition}:amplify:${this.region}:${this.account}:apps/${appId}/branches/${props.branch}/jobs/*`],
      }),
    );

    // 3am AEST / 4am AEDT.
    new events.Rule(this, "NightlyIngest", {
      schedule: events.Schedule.cron({ minute: "0", hour: "17" }),
      targets: [new targets.CodeBuildProject(ingest)],
    });

    new CfnOutput(this, "DataBucket", { value: bucket.bucketName });
    new CfnOutput(this, "AmplifyAppId", { value: appId });
    new CfnOutput(this, "SiteUrl", { value: `https://${props.branch}.${defaultDomain}` });
    new CfnOutput(this, "TvfyApiKeySecret", { value: tvfyKey.secretName });
  }

  /** Amplify issues the certificate and adds the DNS records to the Route 53 zone. */
  private addDomain(appId: string, props: SiteStackProps, branch?: amplify.CfnBranch) {
    const domain = new amplify.CfnDomain(this, "Domain", {
      appId,
      domainName: props.domain!,
      subDomainSettings: [
        { branchName: props.branch, prefix: "" },
        { branchName: props.branch, prefix: "www" },
      ],
    });
    if (branch) domain.addResourceDependency(branch);
  }
}
