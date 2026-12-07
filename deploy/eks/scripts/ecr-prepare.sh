#!/usr/bin/env bash
set -euo pipefail
: "${STAYNEST_ECR_APPROVED:?Set to yes only after ECR provisioning is approved}"
[[ "$STAYNEST_ECR_APPROVED" == yes ]]
a=(aws --profile "${AWS_PROFILE:-staynest-deploy}" --region us-east-1 --no-cli-pager)
for name in web user property booking messaging ai analytics; do
  repo="staynest-$name"
  if result="$("${a[@]}" ecr describe-repositories --repository-names "$repo" --query 'repositories[0].repositoryArn' --output text 2>&1)"; then
    app="$("${a[@]}" ecr list-tags-for-resource --resource-arn "$result" --query 'tags[?Key==`Application`].Value|[0]' --output text)"
    [[ "$app" == StayNest ]] || { echo "Existing repository $repo lacks the StayNest ownership tag." >&2; exit 1; }
  elif [[ "$result" == *RepositoryNotFoundException* ]]; then
    "${a[@]}" ecr create-repository --repository-name "$repo" --image-tag-mutability IMMUTABLE \
      --image-scanning-configuration scanOnPush=true --tags Key=Application,Value=StayNest \
      --query 'repository.repositoryName' --output text
  else
    printf '%s\n' "$result" >&2
    exit 1
  fi
  [[ "$("${a[@]}" ecr describe-repositories --repository-names "$repo" --query 'repositories[0].imageTagMutability' --output text)" == IMMUTABLE ]]
  "${a[@]}" ecr put-lifecycle-policy --repository-name "$repo" --lifecycle-policy-text \
    '{"rules":[{"rulePriority":1,"description":"Retain the five newest classroom releases","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":5},"action":{"type":"expire"}}]}' \
    --query repositoryName --output text
done
