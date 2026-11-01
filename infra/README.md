# AWS infrastructure

Everything runs in Sydney (`ap-southeast-2`) and is defined in `lib/site-stack.ts` (AWS CDK).

```
GitHub ──push──▶ Amplify Hosting (Next.js SSR) ◀── site/tracker.db + site/photos
                        ▲                                   │
                        │ start build                        │ S3 data bucket
 EventBridge (nightly) ─▶ CodeBuild ingest ─── publish ─────▶ │ work/ (database, cache)
```

- **Amplify Hosting** builds the site from GitHub on every push (`amplify.yml` in the project root) and serves it. Each build downloads the latest published database and photos from S3.
- **CodeBuild** (`political-tracker-ingest`) runs nightly at 3am AEST / 4am AEDT. It restores the previous database and download cache from S3, runs the tests and `npm run ingest`, then publishes a read-only copy of the database (`scripts/publish-db.ts`) and the photos, and starts an Amplify build. If any step fails, nothing is published and the site keeps the previous data.
- **S3** keeps 30 days of earlier versions, so a bad ingest can be rolled back.
- **Secrets Manager** holds the They Vote For You key and a GitHub token. Neither is ever committed.

## First deploy

Prerequisites: the code pushed to a GitHub repository, AWS credentials for the target account, and Node 20+.

1. **Store the They Vote For You key** in Secrets Manager in Sydney as plain text named `political-tracker/tvfy-api-key` (the key only).
2. **Create a GitHub token** with read access to the repository (a fine-grained token with *Contents: Read* and *Metadata: Read*, or a classic token with `repo`). Amplify uses it to install its webhook and CodeBuild uses it to clone the code. Store it in Secrets Manager in Sydney as plain text named `political-tracker/github-token` (AWS console → Secrets Manager → Store a new secret → Other type of secret → Plaintext).
3. **Install and bootstrap** (bootstrap is once per account and region):
   ```sh
   cd infra
   npm install
   npx cdk bootstrap aws://ACCOUNT_ID/ap-southeast-2
   ```
4. **Review, then deploy.** Leave out `-c domain=...` until the domain's hosted zone is in Route 53:
   ```sh
   npx cdk diff   -c repository=https://github.com/OWNER/REPO
   npx cdk deploy -c repository=https://github.com/OWNER/REPO
   ```
   The outputs list the data bucket, the Amplify app ID and the site address.
5. **Seed the bucket** from your local data, so the first build has a database and the first nightly run doesn't refetch everything:
   ```sh
   cd .. && npm run publish-db && cd infra
   npm run seed -- <DataBucket output>
   ```
6. **Start the first build** in the Amplify console (or push a commit). After that, the nightly ingest keeps the data current.

## Using an Amplify app created in the console

`cdk.json` points the stack at the existing app (`amplifyAppId`, `amplifyRoleArn`), so it doesn't create its own: it attaches read access to the data bucket to that app's service role and starts its builds after each ingest. One setting is made by hand, because the app isn't managed by the stack: in the Amplify console → the app → Hosting → Environment variables, add `DATA_BUCKET` with the `DataBucket` output. To let the stack create and manage the app instead, remove those two context values.

## Custom domain

Once the domain's hosted zone is in Route 53 in the same account, redeploy with the domain:

```sh
npx cdk deploy -c repository=https://github.com/OWNER/REPO -c domain=example.com.au
```

Amplify issues the HTTPS certificate and adds the DNS records for the apex and `www`. Verification can take up to an hour after the registrar's name servers point at Route 53.

## Monitoring

Add your email address when deploying, so it stays out of the repository, then confirm the subscription email from AWS:

```sh
npx cdk deploy -c alertEmail=you@example.com
```

- **Dashboard:** the `DashboardUrl` output. It shows traffic and errors; the most opened members, policies, votes, districts and campaign websites; searches, including ones that found nothing; visits, pages per visit and where people go next; referring sites and countries; page speed in visitors' browsers; and browser and server errors.
- **Emails:** a failed Amplify build, a failed ingest, sustained server errors, sustained slow responses, the site failing its uptime check, or a page failing to load right after a deployment.
- **Uptime:** the `UptimeCheck` Lambda loads `/` and `/api/health` (which reads the database) every 5 minutes. It runs in the same AWS region as the site, so a full outage of that region would stop the check and its alarm too.
- **Visitor numbers:** the site's `/api/telemetry` route writes anonymous `TELEMETRY` lines to the Amplify compute logs (`/aws/amplify/<app id>`, kept 90 days). There are no cookies. A random visit ID lasts as long as a browser tab, so it counts visits, not returning people. Searches are logged without it, and locations are logged only as the kind of search. The privacy section of `/about` describes all this, so update it if what's collected or how long it's kept changes.
- **Adding to the counts:** add `<TrackOpen type=... label=... />` to a page, or `data-track` and `data-track-label` to a link. New types also need adding to the allowed lists in `src/lib/telemetry.ts`, and a panel in `infra/lib/site-stack.ts`.

## Caching

Pages reach visitors in one of three ways, and each deployment clears the CDN:

- **Prerendered in the build:** `/statistics`, `/about`, party pages and state election districts.
- **Rendered on first visit, then cached until the next deployment:** members, electorates, divisions and donors. They're left out of the build because Amplify limits SSR build output to 220 MB. That total already includes the database, so check the size before prerendering more.
- **Rendered by the server, with the CDN holding the result for up to 24 hours:** pages that take query parameters or depend on today's date, listed in `customHttp.yml`. When adding such a page, add it there too.

After each deployment, the `WarmCache` Lambda loads the busiest pages. Its log shows each page's status, time and CDN result.

## Running the ingest by hand

AWS console → CodeBuild → `political-tracker-ingest` → Start build. Logs are in CloudWatch.

## Rolling back data

In the S3 console, open `site/tracker.db` → Versions, restore an earlier version, then start a build in Amplify.
