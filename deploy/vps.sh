#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -ne 1 || ! $1 =~ ^[1-9][0-9]{0,9}$ ]]; then
  printf '%s\n' 'Pass the GitHub Actions run number.' >&2
  exit 1
fi
run_number=$1

root=$(cd -- "$HOME/.local/share/sadyba-test" && pwd -P)
releases="$root/releases"
release=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
env_file="$root/.env"
current="$root/current"

is_release() {
  [[ ${1%/*} == "$releases" && ${1##*/} =~ ^release\.[[:alnum:]]{10}$ ]]
}

if ! is_release "$release"; then
  printf '%s\n' 'Run this script from a staged VPS release.' >&2
  exit 1
fi
if [[ ! -f $env_file || ! -r $env_file ]]; then
  printf 'Create the VPS environment file at %s before deploying.\n' "$env_file" >&2
  exit 1
fi

exec 9>"$root/deploy.lock"
flock -x 9

previous=''
if [[ -L $current ]]; then
  previous=$(readlink -- "$current")
  if ! is_release "$previous" || [[ ! -d $previous ]]; then
    printf '%s\n' 'The current link must point to a release in the deployment directory.' >&2
    exit 1
  fi
  if [[ -f $previous/.deployment-run ]]; then
    read -r active_run < "$previous/.deployment-run"
    if [[ $active_run =~ ^[1-9][0-9]{0,9}$ ]] && (( active_run > run_number )); then
      printf '%s\n' 'A newer workflow run is already deployed.'
      exit 0
    fi
  fi
elif [[ -e $current ]]; then
  printf '%s\n' 'The current deployment path must be a symbolic link.' >&2
  exit 1
fi

compose=(docker compose --project-name sadyba-test --env-file "$env_file" -f "$release/compose.vps.yaml")
"${compose[@]}" build web
"${compose[@]}" up -d --wait db
"${compose[@]}" run --rm --no-deps migrate
"${compose[@]}" up --no-deps -d --wait web

printf '%s\n' "$run_number" > "$release/.deployment-run"
ln -s -- "$release" "$release/.next-current"
mv -Tf -- "$release/.next-current" "$current"

if [[ -n $previous && $previous != "$release" ]]; then
  rm -rf -- "$previous"
fi
