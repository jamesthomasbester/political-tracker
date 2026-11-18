import { Stack, type StackProps } from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import type { Construct } from "constructs";

export interface CertificateStackProps extends StackProps {
  /** Apex domain with a Route 53 hosted zone in this account. */
  domain: string;
}

/** The HTTPS certificate for the apex and www, validated through DNS records in the Route 53 zone. */
export class CertificateStack extends Stack {
  readonly certificate: acm.ICertificate;

  constructor(scope: Construct, id: string, props: CertificateStackProps) {
    super(scope, id, props);
    const zone = route53.HostedZone.fromLookup(this, "Zone", { domainName: props.domain });
    this.certificate = new acm.Certificate(this, "Certificate", {
      domainName: props.domain,
      subjectAlternativeNames: [`www.${props.domain}`],
      validation: acm.CertificateValidation.fromDns(zone),
    });
  }
}
