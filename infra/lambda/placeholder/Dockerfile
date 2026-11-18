# The image the site's Lambda function is created with. The deploy build (political-tracker-deploy)
# replaces it with the real site within minutes, and CloudFormation leaves the live image alone after
# that as long as this folder doesn't change. See infra/README.md.
FROM public.ecr.aws/lambda/nodejs:22
COPY index.mjs ${LAMBDA_TASK_ROOT}/
CMD ["index.handler"]
