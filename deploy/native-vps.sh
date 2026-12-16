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
current="$root/current"
service=sadyba-web.service
origin=http://127.0.0.1:3001
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

is_release() {
  [[ ${1%/*} == "$releases" && ${1##*/} =~ ^release\.[[:alnum:]]{10}$ ]]
}

if ! is_release "$release"; then
  printf '%s\n' 'Run this script from a staged VPS release.' >&2
  exit 1
fi
if [[ ! -f $root/.env || ! -r $root/.env || ! -f $root/.pgpass || ! -r $root/.pgpass ]]; then
  printf 'Create .env and .pgpass in %s before deploying.\n' "$root" >&2
  exit 1
fi
if [[ ! -f $release/app/server.js || ! -d $release/app/.next/static || ! -d $release/app/public ]]; then
  printf '%s\n' 'The release is missing standalone application files.' >&2
  exit 1
fi

exec 9>"$root/deploy.lock"
flock -x 9

previous=''
if [[ -L $current ]]; then
  previous=$(readlink -- "$current")
  if ! is_release "$previous" || [[ ! -d $previous || ! -f $previous/app/server.js ]]; then
    printf '%s\n' 'The current link must point to a native release in the deployment directory.' >&2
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

http_ok() {
  local status
  status=$(curl --silent --noproxy '*' --max-time 2 --output /dev/null --write-out '%{http_code}' "$1") && [[ $status == 200 ]]
}

wait_healthy() {
  local from to attempt
  from=$(TZ=Europe/Kyiv date +%F)
  to=$(TZ=Europe/Kyiv date -d tomorrow +%F)
  for ((attempt = 0; attempt < 20; attempt++)); do
    if systemctl --user is-active --quiet "$service" && http_ok "$origin/" &&
      http_ok "$origin/api/booking/availability?from=$from&to=$to"; then
      return 0
    fi
    sleep 1
  done
  return 1
}

PGHOST=127.0.0.1 PGPORT=5432 PGUSER=sadyba PGDATABASE=sadyba PGCONNECT_TIMEOUT=10 PGPASSFILE="$root/.pgpass" \
  sh "$release/deploy/migrate.sh" "$release/db/migrations"

activated=false
rollback() {
  local status=$?
  if [[ $activated == false && "$release" -ef "$current" ]]; then
    if [[ -n $previous && $previous != "$release" ]]; then
      if ln -s -- "$previous" "$release/.rollback-current" && mv -Tf -- "$release/.rollback-current" "$current" &&
        systemctl --user restart "$service" && wait_healthy; then
        printf '%s\n' 'The previous native release is healthy.' >&2
      else
        printf '%s\n' 'The previous native release did not recover.' >&2
      fi
    elif [[ -z $previous ]]; then
      rm -f -- "$current"
      systemctl --user stop "$service" || true
    fi
  fi
  return "$status"
}
trap rollback EXIT

ln -s -- "$release" "$release/.next-current"
mv -Tf -- "$release/.next-current" "$current"
if ! systemctl --user restart "$service" || ! wait_healthy; then
  printf '%s\n' 'The new native release did not become healthy.' >&2
  exit 1
fi

printf '%s\n' "$run_number" > "$release/.deployment-run"
activated=true
if [[ -n $previous && $previous != "$release" ]]; then
  rm -rf -- "$previous"
fi
