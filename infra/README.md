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

1. **Create a GitHub token** with read access to the repository (a fine-grained token with *Contents: Read* and *Metadata: Read*, or a classic token with `repo`). Amplify uses it to install its webhook and CodeBuild uses it to clone the code. Store it in Secrets Manager in Sydney as plain text named `political-tracker/github-token` (AWS console → Secrets Manager → Store a new secret → Other type of secret → Plaintext).
2. **Install and bootstrap** (bootstrap is once per account and region):
   ```sh
   cd infra
   npm install
   npx cdk bootstrap aws://ACCOUNT_ID/ap-southeast-2
   ```
3. **Review, then deploy.** Leave out `-c domain=...` until the domain's hosted zone is in Route 53:
   ```sh
   npx cdk diff   -c repository=https://github.com/OWNER/REPO
   npx cdk deploy -c repository=https://github.com/OWNER/REPO
   ```
   The outputs list the data bucket, the Amplify app ID and the site address.
4. **Set the They Vote For You key** in the secret `political-tracker/tvfy-api-key` (Secrets Manager → Retrieve secret value → Edit; plain text, the key only).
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

## Running the ingest by hand

AWS console → CodeBuild → `political-tracker-ingest` → Start build. Logs are in CloudWatch.

## Rolling back data

In the S3 console, open `site/tracker.db` → Versions, restore an earlier version, then start a build in Amplify.
