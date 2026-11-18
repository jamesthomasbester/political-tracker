import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import type * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53Targets from "aws-cdk-lib/aws-route53-targets";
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
  /** Apex domain with a Route 53 hosted zone in this account; omit to use the cloudfront.net address. */
  domain?: string;
  /** For the domain, from CertificateStack in us-east-1. */
  certificate?: acm.ICertificate;
  /** Where alerts are emailed. Passed on the command line so it stays out of the repository. */
  alertEmail?: string;
}

/**
 * - S3 bucket: the ingest's working database and HTTP cache, plus the published
 *   database and photos the site is built with (site/).
 * - Lambda function: the Next.js server, as a container image (Dockerfile in the project root),
 *   behind CloudFront.
 * - CodeBuild deploy project: on each push to the branch, and after each nightly ingest, builds the
 *   image, points the function at it and clears the CloudFront cache.
 * - CodeBuild ingest project, run nightly: refreshes the data, publishes it to S3, then starts a deploy.
 * - After each deployment, a Lambda loads the busiest pages back into the cleared CDN cache.
 * - A CloudWatch dashboard, an uptime check, plus alarms and failure notices sent to an email address.
 *
 * Secrets are referenced by name; they are created by hand, never committed.
 */
export class SiteStack extends Stack {
  constructor(scope: Construct, id: string, props: SiteStackProps) {
    super(scope, id, props);
    if (props.domain && !props.certificate) throw new Error("A custom domain needs its certificate (see bin/app.ts).");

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
    // A GitHub token that can read the repository and manage its webhooks.
    const githubTokenName = "political-tracker/github-token";
    const githubToken = secretsmanager.Secret.fromSecretNameV2(this, "GithubToken", githubTokenName);

    // ---------- The site: Next.js on Lambda ----------
    const images = new ecr.Repository(this, "Images", {
      repositoryName: "political-tracker-site",
      imageScanOnPush: true,
      // Enough to roll back a couple of weeks of nightly deployments.
      lifecycleRules: [{ description: "Keep the 20 most recent images", maxImageCount: 20 }],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const lambdaRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../lambda");
    // The telemetry lines are written here. The site's privacy note says 90 days, so keep this in step with it.
    const siteLogs = new logs.LogGroup(this, "SiteLogs", { logGroupName: "/political-tracker/site", retention: logs.RetentionDays.THREE_MONTHS });
    const site = new lambda.DockerImageFunction(this, "Site", {
      functionName: "political-tracker-site",
      description: "The Next.js server (image built by political-tracker-deploy)",
      // Created with a placeholder that answers 503. The deploy build swaps in the real image, and CloudFormation
      // keeps its hands off it for as long as lambda/placeholder is unchanged.
      code: lambda.DockerImageCode.fromImageAsset(path.join(lambdaRoot, "placeholder")),
      architecture: lambda.Architecture.X86_64,
      // 1769 MB is one full vCPU, which is what rendering a page is limited by.
      memorySize: 1769,
      timeout: Duration.seconds(30),
      logGroup: siteLogs,
    });
    images.addToResourcePolicy(
      new iam.PolicyStatement({
        principals: [new iam.ServicePrincipal("lambda.amazonaws.com")],
        actions: ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
        conditions: { StringLike: { "aws:sourceArn": `arn:${this.partition}:lambda:${this.region}:${this.account}:function:*` } },
      }),
    );
    // Public, like the site. CloudFront sits in front of it, and nothing it serves differs from what CloudFront serves.
    // (Locking it to CloudFront with origin access control would break POSTs to /api/telemetry, since
    // those would need a hash of the body signed by the browser.)
    const siteUrl = site.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE, invokeMode: lambda.InvokeMode.RESPONSE_STREAM });

    // ---------- CloudFront ----------
    const origin = new origins.FunctionUrlOrigin(siteUrl, { readTimeout: Duration.seconds(30) });
    // Pages: the site's data only changes when a deployment happens, and each deployment clears this cache.
    // Prerendered pages and those rendered on first visit carry a long s-maxage from Next.js. The rest
    // (pages that take query parameters or depend on today's date) say no-store, and the minimum TTL caches
    // them for a day anyway, which covers nights when the ingest fails and no deployment happens.
    // The cache key carries the query string (Next.js puts its _rsc cache-buster there) and the headers
    // Next.js varies on, so HTML and client-navigation (RSC) responses are never mixed up. No cookies: the site sets none.
    const pages = new cloudfront.CachePolicy(this, "PagesCache", {
      comment: "Political Tracker pages: until the next deployment, at least a day",
      minTtl: Duration.days(1),
      defaultTtl: Duration.days(1),
      maxTtl: Duration.days(365),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
      headerBehavior: cloudfront.CacheHeaderBehavior.allowList("rsc", "next-router-prefetch", "next-router-state-tree", "next-router-segment-prefetch", "next-url"),
      cookieBehavior: cloudfront.CacheCookieBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });
    // Everything but Host, which has to be the function URL's own. This includes CloudFront-Viewer-Country, used by telemetry.
    const forward = cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER;

    const domainNames = props.domain ? [props.domain, `www.${props.domain}`] : undefined;
    // One address per page: www redirects to the apex before the cache, so there's one cached copy.
    const toApex = props.domain
      ? new cloudfront.Function(this, "RedirectWww", {
          runtime: cloudfront.FunctionRuntime.JS_2_0,
          comment: "Redirects www to the apex domain",
          code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  if (request.headers.host && request.headers.host.value === "www.${props.domain}") {
    var qs = Object.keys(request.querystring).map(function (k) {
      var v = request.querystring[k];
      return v.multiValue ? v.multiValue.map(function (m) { return k + "=" + m.value; }).join("&") : k + (v.value ? "=" + v.value : "");
    }).join("&");
    return { statusCode: 301, statusDescription: "Moved Permanently", headers: { location: { value: "https://${props.domain}" + request.uri + (qs ? "?" + qs : "") } } };
  }
  return request;
}`),
        })
      : undefined;
    const functionAssociations = toApex ? [{ function: toApex, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }] : undefined;

    const distribution = new cloudfront.Distribution(this, "Cdn", {
      comment: "Political Tracker",
      domainNames,
      certificate: props.certificate,
      // Australia is only in the "all" price class.
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: pages,
        originRequestPolicy: forward,
        compress: true,
        functionAssociations,
      },
      additionalBehaviors: {
        // Health checks and telemetry must always reach the server.
        "/api/*": {
          origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: forward,
          functionAssociations,
        },
      },
      // Server errors are never held, so one bad moment doesn't stick for a day.
      errorResponses: [500, 502, 503, 504].map((httpStatus) => ({ httpStatus, ttl: Duration.seconds(0) })),
    });

    if (props.domain) {
      const zone = route53.HostedZone.fromLookup(this, "Zone", { domainName: props.domain });
      const target = route53.RecordTarget.fromAlias(new route53Targets.CloudFrontTarget(distribution));
      for (const recordName of [props.domain, `www.${props.domain}`]) {
        const suffix = recordName === props.domain ? "Apex" : "Www";
        new route53.ARecord(this, `Alias${suffix}`, { zone, recordName, target });
        new route53.AaaaRecord(this, `Alias${suffix}V6`, { zone, recordName, target });
      }
    }
    const publicUrl = props.domain ? `https://${props.domain}` : `https://${distribution.distributionDomainName}`;

    // ---------- Deploy: build the image, switch the function to it, clear the CDN ----------
    // CodeBuild keeps one GitHub credential per account and region, used for its webhook and clone.
    new codebuild.GitHubSourceCredentials(this, "GithubCredentials", { accessToken: SecretValue.secretsManager(githubTokenName) });
    const [owner, repo] = new URL(props.repository).pathname.replace(/^\//, "").replace(/\.git$/, "").split("/");
    const deploy = new codebuild.Project(this, "Deploy", {
      projectName: "political-tracker-deploy",
      description: "Builds the site's image, deploys it to Lambda and clears the CloudFront cache",
      source: codebuild.Source.gitHub({
        owner,
        repo,
        branchOrRef: props.branch,
        cloneDepth: 1,
        webhook: true,
        webhookFilters: [codebuild.FilterGroup.inEventOf(codebuild.EventAction.PUSH).andBranchIs(props.branch)],
      }),
      // Privileged to run Docker; medium for the memory next build needs.
      environment: { buildImage: codebuild.LinuxBuildImage.STANDARD_7_0, computeType: codebuild.ComputeType.MEDIUM, privileged: true },
      cache: codebuild.Cache.local(codebuild.LocalCacheMode.DOCKER_LAYER),
      timeout: Duration.minutes(30),
      environmentVariables: {
        DATA_BUCKET: { value: bucket.bucketName },
        IMAGE_REPO: { value: images.repositoryUri },
        FUNCTION_NAME: { value: site.functionName },
        FUNCTION_URL: { value: siteUrl.url },
        DISTRIBUTION_ID: { value: distribution.distributionId },
      },
      buildSpec: codebuild.BuildSpec.fromObject({
        version: "0.2",
        env: { shell: "bash" },
        phases: {
          // Every step is in one phase, so the first failure stops the rest and the live site is left as it was.
          build: {
            commands: [
              "set -euo pipefail",
              'aws s3 cp "s3://$DATA_BUCKET/site/tracker.db" data/tracker.db',
              'aws s3 sync "s3://$DATA_BUCKET/site/photos" public/photos --delete --only-show-errors',
              'aws ecr get-login-password | docker login --username AWS --password-stdin "${IMAGE_REPO%%/*}"',
              'export TAG="$(date -u +%Y%m%d-%H%M%S)-${CODEBUILD_RESOLVED_SOURCE_VERSION:0:7}"',
              'docker build -t "$IMAGE_REPO:$TAG" .',
              'docker push "$IMAGE_REPO:$TAG"',
              'echo "Deploying $IMAGE_REPO:$TAG"',
              'aws lambda update-function-code --function-name "$FUNCTION_NAME" --image-uri "$IMAGE_REPO:$TAG" > /dev/null',
              'aws lambda wait function-updated-v2 --function-name "$FUNCTION_NAME"',
              // The new image is live once this answers; a failure here alerts, and the image can be rolled back (README).
              'curl -fsS --retry 5 --retry-all-errors --max-time 30 "${FUNCTION_URL%/}/api/health"',
              'INVALIDATION=$(aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" --query Invalidation.Id --output text)',
              'aws cloudfront wait invalidation-completed --distribution-id "$DISTRIBUTION_ID" --id "$INVALIDATION"',
            ],
          },
        },
      }),
    });
    bucket.grantRead(deploy, "site/*");
    deploy.addToRolePolicy(new iam.PolicyStatement({ actions: ["s3:ListBucket"], resources: [bucket.bucketArn] }));
    images.grantPullPush(deploy);
    deploy.addToRolePolicy(new iam.PolicyStatement({ actions: ["lambda:UpdateFunctionCode", "lambda:GetFunction", "lambda:GetFunctionConfiguration"], resources: [site.functionArn] }));
    deploy.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"],
        resources: [`arn:${this.partition}:cloudfront::${this.account}:distribution/${distribution.distributionId}`],
      }),
    );

    // ---------- Nightly ingest ----------
    const repoPath = `${owner}/${repo}`;
    const ingest = new codebuild.Project(this, "Ingest", {
      projectName: "political-tracker-ingest",
      description: "Refreshes the site's data, publishes it to S3 and starts a deploy",
      environment: { buildImage: codebuild.LinuxBuildImage.STANDARD_7_0, computeType: codebuild.ComputeType.SMALL },
      timeout: Duration.hours(2),
      environmentVariables: {
        DATA_BUCKET: { value: bucket.bucketName },
        DEPLOY_PROJECT: { value: deploy.projectName },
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
              'aws codebuild start-build --project-name "$DEPLOY_PROJECT" > /dev/null',
            ],
          },
        },
      }),
    });
    bucket.grantReadWrite(ingest);
    tvfyKey.grantRead(ingest);
    githubToken.grantRead(ingest);
    ingest.addToRolePolicy(new iam.PolicyStatement({ actions: ["codebuild:StartBuild"], resources: [deploy.projectArn] }));

    // 3am AEST / 4am AEDT.
    new events.Rule(this, "NightlyIngest", {
      schedule: events.Schedule.cron({ minute: "0", hour: "17" }),
      targets: [new targets.CodeBuildProject(ingest)],
    });

    const dashboard = this.addMonitoring({ site, siteLogs, distribution, deploy, ingest, publicUrl, lambdaRoot, alertEmail: props.alertEmail });

    new CfnOutput(this, "DashboardUrl", {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards:name=${dashboard.dashboardName}`,
    });
    new CfnOutput(this, "DataBucket", { value: bucket.bucketName });
    new CfnOutput(this, "SiteUrl", { value: publicUrl });
    new CfnOutput(this, "CloudFrontDomain", { value: distribution.distributionDomainName });
    new CfnOutput(this, "FunctionUrl", { value: siteUrl.url });
  }

  /** Warms the CDN after each deployment, and watches the site, its deployments and the ingest. */
  private addMonitoring(m: {
    site: lambda.IFunction;
    siteLogs: logs.ILogGroup;
    distribution: cloudfront.Distribution;
    deploy: codebuild.Project;
    ingest: codebuild.Project;
    publicUrl: string;
    lambdaRoot: string;
    alertEmail?: string;
  }) {
    const alerts = new sns.Topic(this, "Alerts", { displayName: "Political Tracker alerts" });
    if (m.alertEmail) alerts.addSubscription(new subscriptions.EmailSubscription(m.alertEmail));
    const alarmAction = new cwActions.SnsAction(alerts);

    const warm = new lambda.Function(this, "WarmCache", {
      description: "Loads the busiest pages into the CDN cache after each deployment",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(path.join(m.lambdaRoot, "warm")),
      timeout: Duration.minutes(5),
      memorySize: 256,
      retryAttempts: 1,
      // The deploy build only finishes once the CDN has been cleared, so there's nothing to wait for.
      environment: { SITE_URL: m.publicUrl, DELAY_MS: "0" },
    });
    new logs.LogRetention(this, "WarmLogRetention", { logGroupName: warm.logGroup.logGroupName, retention: logs.RetentionDays.ONE_MONTH });
    m.deploy.onBuildSucceeded("WarmAfterDeploy", { target: new targets.LambdaFunction(warm) });

    m.deploy.onBuildFailed("DeployFailed", {
      target: new targets.SnsTopic(alerts, {
        message: events.RuleTargetInput.fromText(`The deploy build for ${m.publicUrl} failed. Check its log: if it failed after "Deploying", the new image may be live without the CDN cleared.`),
      }),
    });
    m.ingest.onBuildFailed("IngestFailed", {
      target: new targets.SnsTopic(alerts, { message: events.RuleTargetInput.fromText("The nightly ingest failed. The site keeps its previous data.") }),
    });

    const fnMetric = (metricName: string, statistic: string) => m.site.metric(metricName, { statistic, period: Duration.minutes(5) });
    // CloudFront's metrics only exist in us-east-1. The dashboard can show them; alarms here can't use them.
    const cdnMetric = (metricName: string, statistic: string) =>
      new cloudwatch.Metric({
        namespace: "AWS/CloudFront",
        metricName,
        region: "us-east-1",
        dimensionsMap: { DistributionId: m.distribution.distributionId, Region: "Global" },
        statistic,
        period: Duration.minutes(5),
      });
    const missingIsFine = cloudwatch.TreatMissingData.NOT_BREACHING;

    new cloudwatch.Alarm(this, "ServerErrors", {
      alarmDescription: "The server returned at least 5 errors in each of two consecutive 5-minute periods",
      metric: fnMetric("Url5xxCount", "Sum"),
      threshold: 5,
      evaluationPeriods: 2,
      treatMissingData: missingIsFine,
    }).addAlarmAction(alarmAction);
    new cloudwatch.Alarm(this, "SlowResponses", {
      alarmDescription: "p95 server time per request stayed above 3 seconds for 15 minutes (pages the CDN serves aren't counted)",
      metric: fnMetric("Duration", "p95"),
      threshold: 3000,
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
      code: lambda.Code.fromAsset(path.join(m.lambdaRoot, "uptime")),
      timeout: Duration.minutes(1),
      memorySize: 128,
      retryAttempts: 0,
      environment: { SITE_URL: m.publicUrl },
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

    const siteLogs = m.siteLogs.logGroupName;
    const panel = (title: string, queryLines: string[], width = 12, view = cloudwatch.LogQueryVisualizationType.TABLE) =>
      new cloudwatch.LogQueryWidget({ title, logGroupNames: [siteLogs], queryLines, view, width, height: 6 });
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
      new cloudwatch.GraphWidget({ title: "Requests: all, and those the server had to answer", left: [cdnMetric("Requests", "Sum"), fnMetric("UrlRequestCount", "Sum")], width: 8 }),
      new cloudwatch.GraphWidget({ title: "Server time per request (ms)", left: [fnMetric("Duration", "p50"), fnMetric("Duration", "p95")], width: 8 }),
      new cloudwatch.GraphWidget({ title: "Errors (% of all requests, and server 5xx count)", left: [cdnMetric("4xxErrorRate", "Average"), cdnMetric("5xxErrorRate", "Average")], right: [fnMetric("Url5xxCount", "Sum")], width: 8 }),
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
}
