/**
 * One-off: upload the local database, ingest cache and photos to the data
 * bucket, so the first nightly run and first Amplify build don't start from
 * nothing. Run from infra/ after `npm run publish-db` in the project root:
 *
 *   npm run seed -- <DataBucket output>
 */
import fs from "node:fs";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const bucket = process.argv[2];
if (!bucket) throw new Error("Usage: npm run seed -- <bucket name>");
const root = path.resolve(import.meta.dirname, "../..");
const s3 = new S3Client({ region: process.env.AWS_REGION ?? "ap-southeast-2" });

function* files(dir: string): Generator<string> {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else yield p;
  }
}

async function put(local: string, key: string) {
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fs.readFileSync(local) }));
}

const uploads: [string, string][] = [
  [path.join(root, "data/publish/tracker.db"), "work/tracker.db"],
  [path.join(root, "data/publish/tracker.db"), "site/tracker.db"],
  ...[...files(path.join(root, "data/cache"))].map((f): [string, string] => [f, `work/cache/${path.relative(path.join(root, "data/cache"), f)}`]),
  ...[...files(path.join(root, "public/photos"))].map((f): [string, string] => [f, `site/photos/${path.basename(f)}`]),
];
let done = 0;
for (let i = 0; i < uploads.length; i += 16) {
  await Promise.all(uploads.slice(i, i + 16).map(([f, k]) => put(f, k)));
  done += Math.min(16, uploads.length - i);
  process.stdout.write(`\r${done}/${uploads.length}`);
}
console.log(`\nSeeded s3://${bucket}`);
