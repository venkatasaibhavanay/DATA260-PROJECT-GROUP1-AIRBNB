#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${STAYNEST_EKS_APPROVED:?Set to yes only after the EKS stack is approved}"
[[ "$STAYNEST_EKS_APPROVED" == yes ]]
registry="${1:?private registry host}"
tag="${2:?immutable release tag}"
secret_file="${3:?path to a protected secrets JSON file outside the release}"
[[ "$registry" =~ ^[0-9]{12}\.dkr\.ecr\.us-east-1\.amazonaws\.com$ ]]
[[ "$tag" =~ ^[a-z0-9][a-z0-9._-]{2,80}$ ]]
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${KUBECONFIG:?Use an isolated kubeconfig file for StayNest}"
ctx="$(kubectl config current-context)"
[[ "$ctx" == arn:aws:eks:us-east-1:*:cluster/staynest-eks ]]
k=(kubectl --context "$ctx")
"${k[@]}" apply --server-side --field-manager=staynest-release -f "$root/k8s/base.json"
python3 "$root/scripts/ensure-secrets.py" "$secret_file" "$ctx"
"${k[@]}" apply -f "$root/k8s/data.json"
for name in mysql mongodb redis kafka; do
  "${k[@]}" -n staynest rollout status "statefulset/$name" --timeout=600s
done
for stage in jobs apps; do
  python3 - "$root/k8s/$stage.json" "$registry" "$tag" "${STAYNEST_WEB_DIGEST:-}" <<'PY' | "${k[@]}" apply -f -
import re
import sys
from pathlib import Path
manifest, registry, release_tag, web_digest = sys.argv[1:]
content = Path(manifest).read_text().replace('REGISTRY/', registry + '/').replace(':RELEASE_TAG', ':' + release_tag)
if web_digest:
    assert re.fullmatch(r'sha256:[0-9a-f]{64}', web_digest)
    content = content.replace(f'{registry}/staynest-web:{release_tag}', f'{registry}/staynest-web@{web_digest}')
print(content, end='')
PY
  if [[ "$stage" == jobs ]]; then
    "${k[@]}" -n staynest wait --for=condition=complete job/initialize-kafka job/seed-properties --timeout=900s
  fi
done
while IFS= read -r deploy; do "${k[@]}" -n staynest rollout status "$deploy" --timeout=360s; done < <("${k[@]}" -n staynest get deployments -o name)
"${k[@]}" -n staynest get pods,svc,pvc
