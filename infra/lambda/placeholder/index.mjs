/** Answers until the first deploy build puts the real site in place. */
export const handler = awslambda.streamifyResponse(async (_event, stream) => {
  stream = awslambda.HttpResponseStream.from(stream, {
    statusCode: 503,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
  stream.end("The site is being deployed. Please try again in a few minutes.");
});
