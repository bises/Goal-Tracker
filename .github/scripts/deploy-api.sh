#!/usr/bin/env bash
set -euo pipefail

: "${API_IMAGE:?API image digest is required}"
if [[ ! "$API_IMAGE" =~ ^ghcr\.io/[a-z0-9-]+/goal-tracker-api@sha256:[a-f0-9]{64}$ ]]; then
  echo "Expected an immutable Goal Tracker API image reference." >&2
  exit 1
fi

cd "$HOME/goal-tracker"
test -f docker-compose.yml
scratch=$(mktemp -d)
trap 'rm -f -- "$scratch/image.yml"; rmdir -- "$scratch"' EXIT
printf 'services:\n  api:\n    image: "%s"\n' "$API_IMAGE" > "$scratch/image.yml"

echo "Downloading $API_IMAGE while the current API stays online"
# The API package is public. An empty Docker config avoids stale registry credentials.
timeout 55m docker --config "$scratch" pull "$API_IMAGE"
new_image=$(docker image inspect --format '{{.Id}}' "$API_IMAGE")
repository=${API_IMAGE%@*}
rollback_image="$repository:rollback"
if previous=$(docker container inspect --format '{{.Image}} {{.State.Running}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' goal-tracker-api 2>/dev/null); then
  read -r previous_image was_running previous_health <<< "$previous"
  if [[ "$previous_image" != "$new_image" && "$was_running" == true &&
        ( "$previous_health" == healthy || "$previous_health" == none ) ]]; then
    docker image tag "$previous_image" "$rollback_image"
    echo "Retained previous image as $rollback_image"
  fi
fi

compose=(docker compose -f docker-compose.yml -f "$scratch/image.yml")
if ! "${compose[@]}" up --detach --no-deps --pull never --wait --wait-timeout 180 api; then
  "${compose[@]}" ps api
  echo "API did not become healthy. The previous image, if present, was retained." >&2
  exit 1
fi

running_image=$(docker container inspect --format '{{.Image}}' goal-tracker-api)
if [[ "$running_image" != "$new_image" ]]; then
  echo "The running API image differs from the requested digest." >&2
  exit 1
fi
docker image tag "$new_image" "$repository:latest"
echo "API is healthy on $API_IMAGE"
