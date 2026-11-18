# AWS infrastructure

Everything runs in Sydney (`ap-southeast-2`) and is defined in `lib/site-stack.ts` (AWS CDK). With a custom domain, the HTTPS certificate is in a small second stack in `us-east-1` (`lib/certificate-stack.ts`), because CloudFront only takes certificates from there.

```
visitors ──▶ CloudFront ──▶ Lambda function URL ──▶ Next.js server (container image from ECR)
                                                      ▲
GitHub ──push──▶ CodeBuild deploy ── image ───────────┘   ◀── site/tracker.db + site/photos
                     ▲                                          │
                     │ start                                     │ S3 data bucket
EventBridge (nightly) ─▶ CodeBuild ingest ─── publish ──────────▶ │ work/ (database, cache)
```

- **Lambda** runs the site as a container image (`Dockerfile` in the project root): Next.js's standalone server, with the database and photos inside the image, run by the [Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter). Lambda allows images up to 10 GB, which is why the site moved off Amplify Hosting and its 220 MB limit.
- **CloudFront** serves every page from its cache. `/api/*` always goes to the server.
- **CodeBuild deploy** (`political-tracker-deploy`) runs on every push to the branch and after each nightly ingest. It downloads the published database and photos, builds the image, pushes it to ECR (`political-tracker-site`, tagged with the time and commit), switches the function to it, checks `/api/health`, then clears the CloudFront cache. If any step fails, the steps after it don't run.
- **CodeBuild ingest** (`political-tracker-ingest`) runs nightly at 3am AEST / 4am AEDT. It restores the previous database and download cache from S3, runs the tests and `npm run ingest`, then publishes a read-only copy of the database (`scripts/publish-db.ts`) and the photos, and starts a deploy. If any step fails, nothing is published and the site keeps the previous data.
- **S3** keeps 30 days of earlier versions, so a bad ingest can be rolled back. **ECR** keeps the last 20 images, so a bad deploy can be too.
- **Secrets Manager** holds the They Vote For You key and a GitHub token. Neither is ever committed.

## First deploy

Prerequisites: the code pushed to a GitHub repository, AWS credentials for the target account, Node 22+, and Docker or Podman (CDK builds a small placeholder image; with Podman, set `CDK_DOCKER=podman`).

1. **Store the They Vote For You key** in Secrets Manager in Sydney as plain text named `political-tracker/tvfy-api-key` (the key only).
2. **Create a GitHub token** for the repository. CodeBuild uses it to clone the code and to install the webhook that starts a deploy on each push. A fine-grained token needs *Contents: Read*, *Metadata: Read* and *Webhooks: Read and write*; a classic token needs `repo` and `admin:repo_hook`. Store it in Secrets Manager in Sydney as plain text named `political-tracker/github-token` (AWS console → Secrets Manager → Store a new secret → Other type of secret → Plaintext). CodeBuild keeps one GitHub credential per account and region, so this replaces any already set there.
3. **Install and bootstrap** (bootstrap is once per account and region; `us-east-1` is only needed for a custom domain):
   ```sh
   cd infra
   npm install
   npx cdk bootstrap aws://ACCOUNT_ID/ap-southeast-2 aws://ACCOUNT_ID/us-east-1
   ```
4. **Review, then deploy.** `cdk.json` holds the repository and branch. Leave the domain out until the site works on its CloudFront address:
   ```sh
   CDK_DOCKER=podman npx cdk diff
   CDK_DOCKER=podman npx cdk deploy --all
   ```
   The outputs list the data bucket, the CloudFront address and the function URL. Until the first deploy build finishes, the site answers 503 "being deployed".
5. **Seed the bucket** if it's new, from your local data, so the first build has a database and the first nightly run doesn't refetch everything:
   ```sh
   cd .. && npm run publish-db && cd infra
   npm run seed -- <DataBucket output>
   ```
6. **Start the first deploy:** AWS console → CodeBuild → `political-tracker-deploy` → Start build (or push a commit). To deploy a branch other than the one in `cdk.json`, use *Start build with overrides* and set the source version, or `aws codebuild start-build --project-name political-tracker-deploy --source-version <branch>`.

## Moving from Amplify Hosting

The data bucket, ingest and monitoring carry over: `cdk deploy` updates them in place. What changes:

1. **Deploy** as above, without the domain. This takes away the Amplify app's access to the data bucket and stops the ingest starting Amplify builds, so the Amplify site keeps serving its last deployment, unchanged, until it's switched off.
2. **Start a deploy of this branch** (step 6, with the branch as the source version) and check the `CloudFrontDomain` address: `npm run check:seo -- https://<CloudFrontDomain>` and a look round the site.
3. **Merge** to the branch in `cdk.json`. The webhook deploys it.
4. **Move the domain:** in the Amplify console → the app → Hosting → Custom domains, remove the domain (this deletes Amplify's DNS records). Then deploy with the domain:
   ```sh
   CDK_DOCKER=podman npx cdk deploy --all -c domain=political-tracker.com
   ```
   This issues the certificate in `us-east-1`, adds the domain to CloudFront and points the apex and `www` at it. The site is unreachable on the domain between removing it from Amplify and this deploy finishing (usually 5 to 15 minutes), so do it at a quiet time, and not near election night.
5. **Delete the Amplify app** in the console once the domain works. Its old compute logs (`/aws/amplify/<app id>`) expire 90 days after the last line, so delete that log group by hand after that if it lingers.

## Custom domain

Once the domain's hosted zone is in Route 53 in the same account, deploy with the domain (or set `domain` in `cdk.json`):

```sh
CDK_DOCKER=podman npx cdk deploy --all -c domain=example.com.au
```

The certificate is validated through DNS records in the zone, which takes a few minutes once the registrar's name servers point at Route 53. `www` redirects to the apex in a CloudFront function, before the cache.

## Monitoring

Add your email address when deploying, so it stays out of the repository, then confirm the subscription email from AWS:

```sh
npx cdk deploy -c alertEmail=you@example.com
```

- **Dashboard:** the `DashboardUrl` output. It shows traffic and errors; the most opened members, policies, votes, districts and campaign websites; searches, including ones that found nothing; visits, pages per visit and where people go next; referring sites and countries; page speed in visitors' browsers; and browser and server errors.
- **Emails:** a failed deploy build, a failed ingest, sustained server errors, sustained slow responses, the site failing its uptime check, or a page failing to load right after a deployment.
- **Uptime:** the `UptimeCheck` Lambda loads `/` and `/api/health` (which reads the database) every 5 minutes. It runs in the same AWS region as the server, so a full outage of that region would stop the check and its alarm too.
- **Visitor numbers:** the site's `/api/telemetry` route writes anonymous `TELEMETRY` lines to the server's log group (`/political-tracker/site`, kept 90 days). There are no cookies. A random visit ID lasts as long as a browser tab, so it counts visits, not returning people. Searches are logged without it, and locations are logged only as the kind of search. The privacy section of `/about` describes all this, so update it if what's collected or how long it's kept changes.
- **Adding to the counts:** add `<TrackOpen type=... label=... />` to a page, or `data-track` and `data-track-label` to a link. New types also need adding to the allowed lists in `src/lib/telemetry.ts`, and a panel in `infra/lib/site-stack.ts`.

## Caching

Pages reach visitors in one of three ways, and each deployment clears the CDN:

- **Prerendered in the build:** `/statistics`, `/about`, party pages and state election districts.
- **Rendered on first visit, then cached until the next deployment:** members, electorates, divisions and donors. They're left out of the build to keep it quick and the image small, not because of a size limit any more. Each Lambda instance also keeps them in memory, since its disk is read-only.
- **Rendered by the server, with the CDN holding the result for a day:** everything else outside `/api/*`, such as pages that take query parameters or depend on today's date. CloudFront's minimum TTL holds these even though Next.js marks them `no-store`, so there's no list of paths to keep up. The cache key includes the query string and the headers Next.js varies on (`rsc` and the router headers), so HTML and client-navigation responses stay apart. Server errors are never cached.

After each deployment, the `WarmCache` Lambda loads the busiest pages. Its log shows each page's status, time and CDN result.

The server only sees requests the CDN couldn't answer. Nothing should ever depend on a cookie or on who's asking, because the CDN would serve one visitor's page to the next.

## Running the ingest by hand

AWS console → CodeBuild → `political-tracker-ingest` → Start build. Logs are in CloudWatch. It starts a deploy when it finishes.

## Rolling back

- **Data:** in the S3 console, open `site/tracker.db` → Versions, restore an earlier version, then start `political-tracker-deploy`.
- **Code:** point the function at an earlier image, then clear the CDN. The deploy log prints each image's tag; ECR lists them all.
  ```sh
  aws lambda update-function-code --function-name political-tracker-site --image-uri <account>.dkr.ecr.ap-southeast-2.amazonaws.com/political-tracker-site:<tag>
  aws cloudfront create-invalidation --distribution-id <id> --paths "/*"
  ```
  The next push or nightly ingest deploys the branch again, so revert the commit too.

## Running the image locally

From the project root, with the published database in place (`npm run publish-db && cp data/publish/tracker.db data/tracker.db`, after keeping a copy of your working database):

```sh
podman build -t political-tracker .
podman run --rm --read-only --tmpfs /tmp -p 3000:3000 political-tracker
```

`--read-only` matches Lambda. The working database won't open that way, because it's in WAL mode; only the published copy will.
