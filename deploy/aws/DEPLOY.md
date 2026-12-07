# StayNest demo deployment

Use the final release archive and deploy to us-east-1 with a non-root CLI session. The CloudFormation template creates a dedicated VPC with one public subnet, a security group for ports 80 and 443, one t3.xlarge, an 80 GiB encrypted gp3 root disk, one Elastic IP, a private release bucket and a scoped Session Manager instance role. The local-only prefilled listing form is omitted from the production build. Create a new listing through the normal host dashboard.

## Provision only after cost approval

From the extracted release on the Mac, authenticate and verify the scope. The command below creates paid AWS resources. The template uses Standard CPU credits to cap charges. A sustained CPU load above baseline can throttle.

```sh
aws sts get-caller-identity --profile staynest-deploy --region us-east-1
aws cloudformation deploy --profile staynest-deploy --region us-east-1 --stack-name staynest-demo --template-file deploy/aws/cloudformation.yaml --capabilities CAPABILITY_IAM --tags Application=StayNest Purpose=ClassroomDemo
aws cloudformation describe-stacks --profile staynest-deploy --region us-east-1 --stack-name staynest-demo --query 'Stacks[0].Outputs'
aws s3 cp /absolute/path/staynest-release.tar.gz "s3://$RELEASE_BUCKET/staynest-release.tar.gz" --profile staynest-deploy --region us-east-1
```

Open the instance in Systems Manager Session Manager. Use its console shell or the CLI Session Manager plugin. Transfer and install as follows, with the actual stack outputs substituted. Compare the SHA-256 digest of the downloaded archive with the local digest before extracting.

```sh
sudo -i
umask 077
install -d -m 700 /opt/staynest /etc/staynest
aws s3 cp "s3://$RELEASE_BUCKET/staynest-release.tar.gz" /opt/staynest-release.tar.gz --region us-east-1
sha256sum /opt/staynest-release.tar.gz
tar -xzf /opt/staynest-release.tar.gz -C /opt/staynest --strip-components=1
cd /opt/staynest
bash deploy/aws/install-engine.sh
bash deploy/aws/create-env.sh /etc/staynest/production.env "$PUBLIC_IP_OR_DNS"
dc() { docker compose --env-file /etc/staynest/production.env -f deploy/aws/compose.yaml "$@"; }
dc up -d --wait mysql mongodb redis kafka
dc up -d kafka-init
dc build user property booking messaging ai analytics web
bash deploy/aws/seed-fresh.sh /etc/staynest/production.env
dc --profile bootstrap up -d acme-http
bash deploy/aws/issue-certificate.sh /etc/staynest/production.env "$ACME_CONTACT_EMAIL"
dc --profile bootstrap stop acme-http
dc up -d --wait
sudo bash deploy/aws/install-tls-renewal.sh /etc/staynest/production.env
dc ps -a
bash deploy/aws/smoke.sh /etc/staynest/production.env "https://$PUBLIC_IP_OR_DNS"
```

For a DNS name, point it to the Elastic IP before the certificate challenge. For a direct IP, Certbot uses a browser-trusted short-lived IP certificate. Renew before its six-day expiry and reload Nginx after successful renewal. The ACME webroot remains available on port 80 after startup.

First-run MySQL and MongoDB initialization scripts apply on empty volumes. The seed script refuses a populated catalog. For an existing MySQL database, use the reviewed host ID migration in `database/mysql/08_host_id_floor.sql` after backup and while host signups are paused. Existing host IDs and listing ownership are preserved. Imported property records remain browsable. Bookable demo listings must belong to authentic registered hosts. The AI worker uses live MySQL inventory. Create a reviewer via the existing privileged seed command in a secured Session Manager shell, with a unique account and password. The application continues to enforce human review.

## Restart and shut down

On the instance, from /opt/staynest, use the same Compose function and run `dc up -d` or `dc restart web` for the web proxy alone. Keep the environment file private.

To pause AWS compute, stop the instance in EC2 or run `aws ec2 stop-instances --region us-east-1 --instance-ids "$INSTANCE_ID"`. Storage and the retained Elastic IP continue billing. The static IP allows HTTPS to survive restarts, subject to certificate renewal.

For permanent removal after backup and explicit approval, remove only the release object from the dedicated bucket, delete the dedicated stack and wait for DELETE_COMPLETE. Verify the instance terminated, the encrypted root volume was deleted, the Elastic IP was released, and the bucket is gone. No snapshots, NAT gateway, load balancer or CloudWatch log export are configured by the template.

```sh
aws s3 rm "s3://$RELEASE_BUCKET/staynest-release.tar.gz" --region us-east-1
aws cloudformation delete-stack --stack-name staynest-demo --region us-east-1
aws cloudformation wait stack-delete-complete --stack-name staynest-demo --region us-east-1
```

## Collect AWS demo evidence

Use the public HTTPS origin for browser flows. Save response statuses and trace IDs separately from credentials and do not export browser storage. Confirm the approved booking in MySQL and the message, completed-stay review, and AI decision in MongoDB. For screenshots, switch between isolated demo guest, host, and reviewer accounts. The Reviews API supports lookup by reference and still has no property-level listing endpoint.

Run `bash deploy/aws/kafka-evidence.sh /etc/staynest/production.env` before and after the demo actions. Compare topic offsets, consumer groups and lag. Match a booking request to its approved database row using the reservation identifier. Review Booking and Analytics worker logs before sharing and redact account and session data.

After ordinary workflows pass, run the read-only JMeter dashboard plan with one thread and five loops using a short-lived administrator token. The runner prompts for the token without echoing it.

```sh
bash deploy/aws/jmeter/run.sh "$PUBLIC_IP_OR_DNS" dashboard 1 5 5
dc stats --no-stream
df -h /var/lib/docker
```

Run the ingest plan only with an authorized service token after approving the bounded number of synthetic test events. Keep test load and records separate from the live demonstration. Use the JMeter CSV and HTML report for throughput, response times and error rates.
