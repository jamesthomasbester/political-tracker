import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import * as amplify from "aws-cdk-lib/aws-amplify";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import type { Construct } from "constructs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
  /** Where alerts are emailed. Passed on the command line so it stays out of the repository. */
  alertEmail?: string;
}

/**
 * - S3 bucket: the ingest's working database and HTTP cache, plus the published
 *   database and photos the site is built with (site/).
 * - CodeBuild project, run nightly: refreshes the data, publishes it to S3, then
 *   starts an Amplify build.
 * - Amplify app: builds the Next.js site from GitHub and serves it (SSR).
 * - After each deployment, a Lambda loads the busiest pages back into the cleared CDN cache.
 * - A CloudWatch dashboard, an uptime check, plus alarms and failure notices sent to an email address.
 *
 * Secrets are referenced by name; they are created by hand, never committed.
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

    // Both secrets are created by hand as plain text (see infra/README.md), so their values never pass through code.
    const tvfyKeyName = "political-tracker/tvfy-api-key";
    const tvfyKey = secretsmanager.Secret.fromSecretNameV2(this, "TvfyApiKey", tvfyKeyName);
    // A GitHub token with read access to the repository.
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
        TVFY_API_KEY: { type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER, value: tvfyKeyName },
        GITHUB_TOKEN: { type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER, value: githubTokenName },
      },
      buildSpec: codebuild.BuildSpec.fromObject({
        version: "0.2",
        phases: {
          install: { "runtime-versions": { nodejs: 22 } }, // better-sqlite3 13 needs Node 22+; on 20 it segfaults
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

    const siteUrl = props.domain ? `https://${props.domain}` : `https://${props.branch}.${defaultDomain}`;
    const dashboard = this.addMonitoring(appId, siteUrl, ingest, props);

    new CfnOutput(this, "DashboardUrl", {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards:name=${dashboard.dashboardName}`,
    });
    new CfnOutput(this, "DataBucket", { value: bucket.bucketName });
    new CfnOutput(this, "AmplifyAppId", { value: appId });
    new CfnOutput(this, "SiteUrl", { value: `https://${props.branch}.${defaultDomain}` });
  }

  /** Warms the CDN after each deployment, and watches the site, its builds and the ingest. */
  private addMonitoring(appId: string, siteUrl: string, ingest: codebuild.Project, props: SiteStackProps) {
    const alerts = new sns.Topic(this, "Alerts", { displayName: "Political Tracker alerts" });
    if (props.alertEmail) alerts.addSubscription(new subscriptions.EmailSubscription(props.alertEmail));
    const alarmAction = new cwActions.SnsAction(alerts);

    const deployments = (jobStatus: string) => ({
      source: ["aws.amplify"],
      detailType: ["Amplify Deployment Status Change"],
      detail: { appId: [appId], branchName: [props.branch], jobStatus: [jobStatus] },
    });

    const lambdaRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../lambda");
    const warm = new lambda.Function(this, "WarmCache", {
      description: "Loads the busiest pages into the CDN cache after each deployment",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(path.join(lambdaRoot, "warm")),
      timeout: Duration.minutes(5),
      memorySize: 256,
      retryAttempts: 1,
      environment: { SITE_URL: siteUrl },
    });
    new logs.LogRetention(this, "WarmLogRetention", { logGroupName: warm.logGroup.logGroupName, retention: logs.RetentionDays.ONE_MONTH });
    new events.Rule(this, "WarmAfterDeploy", { eventPattern: deployments("SUCCEED"), targets: [new targets.LambdaFunction(warm)] });

    // Amplify creates this group for the site's server logs, including its telemetry lines, and by default keeps them forever.
    // The site's privacy note says 90 days, so keep this in step with it.
    const computeLogs = `/aws/amplify/${appId}`;
    new logs.LogRetention(this, "ComputeLogRetention", { logGroupName: computeLogs, retention: logs.RetentionDays.THREE_MONTHS });

    new events.Rule(this, "DeployFailed", {
      eventPattern: deployments("FAILED"),
      targets: [new targets.SnsTopic(alerts, { message: events.RuleTargetInput.fromText(`The Amplify build for ${siteUrl} failed. The site is still serving the previous deployment.`) })],
    });
    ingest.onBuildFailed("IngestFailed", {
      target: new targets.SnsTopic(alerts, { message: events.RuleTargetInput.fromText("The nightly ingest failed. The site keeps its previous data.") }),
    });

    const metric = (metricName: string, statistic: string) =>
      new cloudwatch.Metric({ namespace: "AWS/AmplifyHosting", metricName, dimensionsMap: { App: appId }, statistic, period: Duration.minutes(5) });
    const missingIsFine = cloudwatch.TreatMissingData.NOT_BREACHING;

    new cloudwatch.Alarm(this, "ServerErrors", {
      alarmDescription: "The site returned at least 5 server errors in each of two consecutive 5-minute periods",
      metric: metric("5xxErrors", "Sum"),
      threshold: 5,
      evaluationPeriods: 2,
      treatMissingData: missingIsFine,
    }).addAlarmAction(alarmAction);
    new cloudwatch.Alarm(this, "SlowResponses", {
      alarmDescription: "p95 time to first byte stayed above 3 seconds for 15 minutes",
      metric: metric("Latency", "p95"),
      threshold: 3,
      evaluationPeriods: 3,
      treatMissingData: missingIsFine,
    }).addAlarmAction(alarmAction);
    new cloudwatch.Alarm(this, "WarmFailed", {
      alarmDescription: "A page couldn't be loaded straight after a deployment",
      metric: warm.metricErrors({ period: Duration.minutes(5), statistic: "Sum" }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: missingIsFine,
    }).addAlarmAction(alarmAction);

    // Checks every 5 minutes that the CDN and the server, with its database, both answer. Missing data means the check itself stopped.
    const uptime = new lambda.Function(this, "UptimeCheck", {
      description: "Checks every 5 minutes that the site answers",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(path.join(lambdaRoot, "uptime")),
      timeout: Duration.minutes(1),
      memorySize: 128,
      retryAttempts: 0,
      environment: { SITE_URL: siteUrl },
    });
    new logs.LogRetention(this, "UptimeLogRetention", { logGroupName: uptime.logGroup.logGroupName, retention: logs.RetentionDays.ONE_MONTH });
    new events.Rule(this, "UptimeSchedule", { schedule: events.Schedule.rate(Duration.minutes(5)), targets: [new targets.LambdaFunction(uptime, { retryAttempts: 0 })] });
    new cloudwatch.Alarm(this, "SiteDown", {
      alarmDescription: "The site failed its uptime check twice in a row, or the check stopped running",
      metric: uptime.metricErrors({ period: Duration.minutes(5), statistic: "Sum" }),
      threshold: 1,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    }).addAlarmAction(alarmAction);

    const panel = (title: string, queryLines: string[], width = 12, view = cloudwatch.LogQueryVisualizationType.TABLE) =>
      new cloudwatch.LogQueryWidget({ title, logGroupNames: [computeLogs], queryLines, view, width, height: 6 });
    const line = cloudwatch.LogQueryVisualizationType.LINE;
    const field = (name: string, as = name) => `parse @message /${name}=(?<${as}>\\S+)/`;
    // Names are logged with underscores for spaces, so they survive as one field.
    const mostOpened = (title: string, kind: "open" | "click", type: string, width = 12) =>
      panel(title, [`filter @message like /TELEMETRY kind=${kind} type=${type} /`, field("label"), 'fields replace(label, "_", " ") as name', "stats count(*) as times by name", "sort times desc", "limit 25"], width);

    const dashboard = new cloudwatch.Dashboard(this, "Dashboard", {
      dashboardName: "political-tracker",
      defaultInterval: Duration.days(7),
    });
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({ title: "Requests", left: [metric("Requests", "Sum")], width: 8 }),
      new cloudwatch.GraphWidget({ title: "Time to first byte (seconds)", left: [metric("Latency", "p50"), metric("Latency", "p95")], width: 8 }),
      new cloudwatch.GraphWidget({ title: "Errors", left: [metric("4xxErrors", "Sum"), metric("5xxErrors", "Sum")], width: 8 }),
    );
    // What people care about.
    dashboard.addWidgets(
      mostOpened("Most opened members", "open", "member", 8),
      mostOpened("Most opened policies", "open", "policy", 8),
      mostOpened("Most opened votes and bills", "open", "bill", 8),
    );
    dashboard.addWidgets(
      mostOpened("Most opened campaign websites", "click", "campaign-website", 8),
      mostOpened("Most opened state districts", "open", "district", 8),
      panel("Other pages opened", ["filter @message like /TELEMETRY kind=open type=(party|electorate|donor) /", field("type"), field("label"), 'fields replace(label, "_", " ") as name', "stats count(*) as times by type, name", "sort times desc", "limit 25"], 8),
    );
    // What people look for.
    dashboard.addWidgets(
      panel("Top searches", ["filter @message like /TELEMETRY kind=search/", field("area"), field("term"), 'fields replace(term, "_", " ") as searched', "stats count(*) as times by area, searched", "sort times desc", "limit 25"]),
      panel("Searches that found nothing", ["filter @message like /TELEMETRY kind=search/ and (@message like /results=0/ or @message like /term=no_match/)", field("area"), field("term"), 'fields replace(term, "_", " ") as searched', "stats count(*) as times by area, searched", "sort times desc", "limit 25"]),
    );
    // Who visits, and how they move around.
    dashboard.addWidgets(
      panel("Page views", ["filter @message like /TELEMETRY kind=view/", "stats count(*) as views by bin(1h)"], 8, line),
      panel("Visits per day", ["filter @message like /TELEMETRY kind=view .*sid=/", field("sid"), "stats count_distinct(sid) as visits by bin(1d)"], 8, line),
      panel("Pages per visit", ["filter @message like /TELEMETRY kind=view .*sid=/", field("sid"), "stats count(*) as pages by sid", "stats avg(pages) as average, pct(pages, 50) as median, max(pages) as most, count(*) as visits"], 8),
    );
    dashboard.addWidgets(
      panel("Where people go next", ["filter @message like /TELEMETRY kind=view .*from=/", field("from", "came_from"), field("path", "went_to"), "stats count(*) as times by came_from, went_to", "sort times desc", "limit 25"]),
      panel("First page of a visit", ["filter @message like /TELEMETRY kind=view/ and @message not like /from=/", field("path", "page"), "stats count(*) as visits by page", "sort visits desc", "limit 25"]),
    );
    dashboard.addWidgets(
      panel("Sites sending visitors", ["filter @message like /TELEMETRY kind=view .*ref=/", field("ref", "site"), "stats count(*) as views by site", "sort views desc", "limit 15"], 8),
      panel("Other sites people leave for", ["filter @message like /TELEMETRY kind=click type=outbound /", field("label", "site"), "stats count(*) as times by site", "sort times desc", "limit 15"], 8),
      panel("Visitors by country", ["filter @message like /TELEMETRY kind=view .*country=/", field("country"), "stats count(*) as views by country", "sort views desc", "limit 15"], 8),
    );
    // How well it works.
    dashboard.addWidgets(
      panel("Page speed as visitors experience it (75th percentile; CLS has no unit, the rest are ms)", ["filter @message like /TELEMETRY kind=vital/", field("name", "metric"), field("value"), "stats pct(value, 75) as p75, count(*) as readings by metric"], 8),
      panel("Slowest pages to appear (LCP, ms)", ["filter @message like /TELEMETRY kind=vital .*name=LCP /", field("path", "page"), field("value"), "stats pct(value, 75) as p75, count(*) as readings by page", "filter readings >= 5", "sort p75 desc", "limit 15"], 8),
      panel("Slowest pages to respond (TTFB, ms)", ["filter @message like /TELEMETRY kind=vital .*name=TTFB /", field("path", "page"), field("value"), "stats pct(value, 75) as p75, count(*) as readings by page", "filter readings >= 5", "sort p75 desc", "limit 15"], 8),
    );
    dashboard.addWidgets(
      panel("Browser errors", ["filter @message like /TELEMETRY kind=error/", field("path", "page"), field("message", "error"), "stats count(*) as times by error, page", "sort times desc", "limit 20"]),
      panel("Server errors", ["filter @message like /(?i)error/ and @message not like /TELEMETRY/", "fields @timestamp, @message", "sort @timestamp desc", "limit 20"]),
    );
    return dashboard;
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
