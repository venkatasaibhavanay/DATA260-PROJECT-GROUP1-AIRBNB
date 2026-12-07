# StayNest on Amazon EKS

This deployment uses private Amazon ECR repositories for the React frontend and six FastAPI images. Ten workers reuse the service images. MySQL, MongoDB, Redis, Kafka, and profile media use five dedicated encrypted gp3 volumes. Kubernetes Services are private. The public Kubernetes API is limited to the approved operator CIDR. Application access uses an authenticated localhost port-forward.

## Deploy after cost approval

1. On a Linux AMD64 build host with Docker Buildx, use the approved non-root AWS session. Substitute the account number for `ACCOUNT_ID` in the two IAM policy examples. Use separate repository-management and build-host permissions. Pick a unique immutable tag tied to the source revision.
2. From the repository root, set `AWS_PROFILE=staynest-deploy`, `ECR_REGISTRY` to the authorized account's us-east-1 registry, and `RELEASE_TAG` to your release tag. Verify the registry uses basic scanning before pushing to avoid unapproved enhanced scanning charges.

   ```bash
   STAYNEST_ECR_APPROVED=yes bash deploy/eks/scripts/ecr-prepare.sh
   STAYNEST_ECR_APPROVED=yes bash deploy/eks/scripts/build-push.sh "$ECR_REGISTRY" "$RELEASE_TAG"
   ```

3. Validate and deploy `deploy/eks/cloudformation.yaml` with a scoped CloudFormation service role. Its node-group launch validation requires `ec2:RunInstances` for the approved t3.xlarge in us-east-1a with the launch template, `ec2:CreateTags`, and `iam:GetRole` for the EKS managed node-group service-linked role. Specify `OperatorCidr` and `OperatorArn` explicitly. The stack requires `CAPABILITY_NAMED_IAM`. Check the standard Kubernetes support window and the budget before provisioning.
4. Set a separate `KUBECONFIG` and run the commands below. The provided secrets file path must be outside the checkout and private. The bootstrap script creates the file once and refuses to overwrite Kubernetes secrets on retries.

   ```bash
   aws eks update-kubeconfig --name staynest-eks --region us-east-1
   STAYNEST_EKS_APPROVED=yes bash deploy/eks/scripts/deploy.sh "$ECR_REGISTRY" "$RELEASE_TAG" "/secure/path/staynest-eks-secrets.json"
   kubectl -n staynest port-forward --address 127.0.0.1 svc/web 8443:8080
   ```

5. Check Kubernetes nodes and pod readiness, then verify the live guest-to-host Booking flow, message and review persistence, reviewer approval, Analytics and Kafka offsets. For a controlled dashboard or ingest smoke test, use the existing plans under `deploy/aws/jmeter` through the loopback tunnel.

   ```bash
   JMETER_PROTOCOL=http JMETER_PORT=8443 bash deploy/aws/jmeter/run.sh 127.0.0.1 dashboard 1 5 5
   ```

Make a separate teardown plan before provisioning. Delete only the dedicated stack and repositories. The five data volumes are retained, so record their exact IDs and explicitly schedule or approve their deletion after the demonstration and any required backup. Keep separate databases and credentials for each deployment.

For the EKS Console's **Cluster resources** view, an operator with the existing EKS inventory permissions also needs `eks:AccessKubernetesApi`. Substitute the account number in `scripts/console-read-policy.json` and grant it only for this cluster. Associate `AmazonEKSViewPolicy` with the intended access entry using cluster scope. Preserve existing roles and verify node access separately if the operator does not already have it.
