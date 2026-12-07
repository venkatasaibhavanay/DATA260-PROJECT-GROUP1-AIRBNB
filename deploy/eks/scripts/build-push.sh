#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/../../.." && pwd)"
registry="${1:?private ECR registry address}"
tag="${2:?immutable ECR version tag}"
[[ "${STAYNEST_ECR_APPROVED:-}" == yes ]]
[[ "$registry" =~ ^[0-9]{12}\.dkr\.ecr\.us-east-1\.amazonaws\.com$ ]]
[[ "$tag" =~ ^[a-z0-9][a-z0-9._-]{2,80}$ ]]
[[ "$(uname -m)" == x86_64 ]] || { echo 'Use an authorized Linux AMD64 build host.' >&2; exit 1; }
[[ "$(df -Pk /var/lib/docker | awk 'NR==2{print $4}')" -gt 12582912 ]] || { echo 'Less than 12 GiB is available for builds.' >&2; exit 1; }
auth="$(mktemp -d)"
trap 'rm -rf "$auth"' EXIT
export DOCKER_CONFIG="$auth"
cd "$root"
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$registry"
for tuple in user:user-service property:property-service booking:booking-service messaging:messaging-review-service ai:ai-service analytics:analytics-service web:web; do
  name="${tuple%%:*}"; dir="${tuple#*:}"
  uri="$registry/staynest-$name:$tag"
  if [[ "$name" == web ]]; then dockerfile=deploy/eks/web/Dockerfile.eks-web
  else dockerfile="backend/$dir/Dockerfile"; fi
  # A rerun leaves an already-published immutable tag alone.
  if docker manifest inspect "$uri" >/dev/null 2>&1; then printf 'Already published %s\n' "$uri"; continue; fi
  docker buildx build --platform linux/amd64 --file "$dockerfile" --tag "$uri" --push .
done
