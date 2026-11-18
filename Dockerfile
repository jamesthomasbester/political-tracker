# The site as an AWS Lambda container image. Lambda allows images up to 10 GB, against Amplify's
# 220 MB limit on SSR output. The deploy build (infra/) downloads data/tracker.db and public/photos
# from S3 before building this, exactly as amplify.yml did.
#
#   podman build -t political-tracker .
#   podman run --rm -p 3000:3000 political-tracker   # then open http://localhost:3000

# ---------- Build ----------
# The full Debian image has the compilers better-sqlite3 falls back to if no prebuilt binary matches.
FROM public.ecr.aws/docker/library/node:22-bookworm AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN test -f data/tracker.db || (echo "data/tracker.db is missing: download the published database first" && exit 1)
RUN npm run build

# ---------- Run ----------
FROM public.ecr.aws/docker/library/node:22-bookworm-slim
# Runs the ordinary Next.js server inside Lambda, turning each Lambda invocation into an HTTP request.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    AWS_LWA_PORT=3000 \
    # Lambda only sends traffic once the server can read the database.
    AWS_LWA_READINESS_CHECK_PATH=/api/health \
    # Streams pages as they render, and lifts Lambda's 6 MB limit on buffered responses.
    AWS_LWA_INVOKE_MODE=response_stream
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
COPY --from=build /src/public ./public
EXPOSE 3000
# Lambda sets HOSTNAME to the sandbox's name, which server.js would otherwise try to listen on.
CMD ["sh", "-c", "HOSTNAME=0.0.0.0 exec node server.js"]
