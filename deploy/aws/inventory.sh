#!/usr/bin/env bash
set -eu
export AWS_REGION=us-east-1 AWS_PAGER=
aws sts get-caller-identity
check() {
  printf '\n%s\n' "$*"
  aws "$@" --output table || printf 'Inventory check failed: %s\n' "$*" >&2
}
check ec2 describe-instances --query 'Reservations[].Instances[].{Id:InstanceId,Type:InstanceType,State:State.Name,Name:Tags[?Key==`Name`]|[0].Value}'
check ec2 describe-vpcs --query 'Vpcs[].{Id:VpcId,CIDR:CidrBlock,Default:IsDefault}'
check ec2 describe-subnets --query 'Subnets[].{Id:SubnetId,VPC:VpcId,Zone:AvailabilityZone,PublicIP:MapPublicIpOnLaunch}'
check ec2 describe-security-groups --query 'SecurityGroups[].{Id:GroupId,Name:GroupName,VPC:VpcId}'
check ec2 describe-addresses --query 'Addresses[].{Allocation:AllocationId,BoundTo:InstanceId,PublicIp:PublicIp}'
check ec2 describe-volumes --query 'Volumes[].{Id:VolumeId,GiB:Size,Type:VolumeType,State:State}'
check iam list-roles --query 'Roles[].RoleName'
check iam list-instance-profiles --query 'InstanceProfiles[].InstanceProfileName'
check cloudformation describe-stacks --query 'Stacks[].{Name:StackName,Status:StackStatus}'
check logs describe-log-groups --query 'logGroups[].{Name:logGroupName,Bytes:storedBytes,Retention:retentionInDays}'
check cloudwatch describe-alarms --query 'MetricAlarms[].AlarmName'
check ssm describe-instance-information --query 'InstanceInformationList[].{Id:InstanceId,Ping:PingStatus}'
check service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A --query 'Quota.{Name:QuotaName,VCPUs:Value}'
check service-quotas get-service-quota --service-code ec2 --quota-code L-0263D0A3 --query 'Quota.{Name:QuotaName,Addresses:Value}'
