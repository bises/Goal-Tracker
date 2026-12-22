#!/bin/sh
set -eu

: "${API_IMAGE:?An API image reference is required}"
: "${AUTH0_WEB_CLIENT_ID:?Set the AUTH0_WEB_CLIENT_ID Actions variable}"
: "${AUTH0_MOBILE_CLIENT_ID:?Set the AUTH0_MOBILE_CLIENT_ID Actions variable}"
if ! printf '%s\0' "$API_IMAGE" | grep -zEq '^ghcr\.io/[a-z0-9-]+/goal-tracker-api(@sha256:[a-f0-9]{64}|:[a-f0-9]{40})$'; then
  echo "Expected a Goal Tracker API image digest or a full commit SHA tag." >&2
  exit 1
fi

cd "$HOME/goal-tracker"
test -f docker-compose.yml
scratch=$(mktemp -d)
trap 'rm -f -- "$scratch/image.yml"; rmdir -- "$scratch"' EXIT
cat > "$scratch/image.yml" <<'COMPOSE'
services:
  api:
    image: ${API_IMAGE:?}
    environment:
      AUTH0_WEB_CLIENT_ID: ${AUTH0_WEB_CLIENT_ID:?}
      AUTH0_MOBILE_CLIENT_ID: ${AUTH0_MOBILE_CLIENT_ID:?}
      AUTH0_TASK_CLIENTS: ${AUTH0_TASK_CLIENTS:-}
      AUTH0_TASK_AGENTS: ${AUTH0_TASK_AGENTS:-}
COMPOSE

set -- docker compose -f docker-compose.yml -f "$scratch/image.yml"
"$@" config --quiet

# A manually selected commit may already be staged on the host.
if [ "${API_IMAGE%@*}" != "$API_IMAGE" ] || ! docker image inspect "$API_IMAGE" >/dev/null 2>&1; then
  echo "Downloading $API_IMAGE while the current API stays online"
  # The API package is public. An empty Docker config avoids stale registry credentials.
  timeout 55m docker --config "$scratch" pull "$API_IMAGE"
fi
new_image=$(docker image inspect --format '{{.Id}}' "$API_IMAGE")
repository=${API_IMAGE%@*}
repository=${repository%:*}
rollback_image="$repository:rollback"
if previous=$(docker container inspect --format '{{.Image}} {{.State.Running}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' goal-tracker-api 2>/dev/null); then
  read -r previous_image was_running previous_health <<EOF
$previous
EOF
  if [ "$previous_image" != "$new_image" ] && [ "$was_running" = true ] &&
    { [ "$previous_health" = healthy ] || [ "$previous_health" = none ]; }; then
    docker image tag "$previous_image" "$rollback_image"
    echo "Retained previous image as $rollback_image"
  fi
fi

if ! "$@" up --detach --no-deps --pull never --wait --wait-timeout 180 api; then
  "$@" ps api
  echo "API did not become ready. The previous image, if present, was retained." >&2
  exit 1
fi

running_image=$(docker container inspect --format '{{.Image}}' goal-tracker-api)
if [ "$running_image" != "$new_image" ]; then
  echo "The running API image differs from the requested image." >&2
  exit 1
fi
docker image tag "$new_image" "$repository:latest"
echo "API is ready on $API_IMAGE"
