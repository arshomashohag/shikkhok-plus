#!/usr/bin/env bash
# End-to-end tests: the real clients against the real API and PostgreSQL.
#
#   scripts/e2e.sh web       the desktop web app (Playwright, web/e2e)
#   scripts/e2e.sh android   the Android app (Robolectric, src/test/.../e2e)
#   scripts/e2e.sh all       both
#
# Every run starts from nothing: a throwaway PostgreSQL container, migrated
# to head, one teacher with seeded history, then the API. Nothing here uses
# the docker-compose stack or its volume, and everything started is stopped
# on exit. No SMS is sent: codes are read from the staging outbox.
#
# A missing prerequisite FAILS the run. A suite that did not run is never
# reported as one that passed [project: ALWAYS assert a precondition].
set -euo pipefail

target="${1:-all}"
case "$target" in web | android | all) ;; *)
  echo "usage: scripts/e2e.sh [web|android|all]" >&2
  exit 2
  ;;
esac

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
PY="${PY:-python3}"
out="${E2E_OUT:-$root/build/e2e}"
db_port="${E2E_DB_PORT:-55433}"
api_port="${E2E_API_PORT:-8010}"
web_port="${E2E_WEB_PORT:-4183}"
container="shikkhokplus-e2e-$$"
pids=()
mkdir -p "$out"

cleanup() {
  for pid in "${pids[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  docker rm --force "$container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Wait for a URL to answer, or fail with the log that says why it did not.
wait_for() {
  for _ in $(seq 60); do
    curl --noproxy '*' -fsS "$1" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "FAILED: $1 never answered. Last lines of $2:" >&2
  tail -20 "$2" >&2
  return 1
}

docker info >/dev/null 2>&1 || { echo "FAILED: these tests need a running Docker daemon." >&2; exit 1; }
for port in "$api_port" "$web_port"; do
  if curl --noproxy '*' -s "http://127.0.0.1:$port/" >/dev/null 2>&1; then
    echo "FAILED: port $port is in use, so the tests could reach the wrong server." >&2
    exit 1
  fi
done

# Fixed development values, never a deployed secret: the same defaults
# docker-compose.yml carries, and a production process refuses them.
export SHIKKHOKPLUS_DATABASE_URL="postgresql+psycopg://shikkhok:local-dev-only@127.0.0.1:$db_port/shikkhokplus"
export SHIKKHOKPLUS_ENVIRONMENT=development
export SHIKKHOKPLUS_OTP_HMAC_KEY=local-dev-only-hmac-key
export SHIKKHOKPLUS_JWT_KEYS=k1:local-dev-only-signing-key-32-chars
export SHIKKHOKPLUS_JWT_ACTIVE_KID=k1
export SHIKKHOKPLUS_MFA_KEYS=k1:bG9jYWwtZGV2LW9ubHktbWZhLWtleS0zMi1ieXRlcyE=
export SHIKKHOKPLUS_MFA_ACTIVE_KID=k1
export SHIKKHOKPLUS_SMS_APP_HASH=AAAAAAAAAAA
export SHIKKHOKPLUS_SMS_ADAPTER=null
export SHIKKHOKPLUS_EMAIL_ADAPTER=null
export SHIKKHOKPLUS_STAGING_OUTBOX=1
export SHIKKHOKPLUS_HUB_REVIEWS=on
export SHIKKHOKPLUS_HUB_ENQUIRIES=on

echo "==> database (throwaway PostgreSQL 16)"
docker run --detach --name "$container" --publish "127.0.0.1:$db_port:5432" \
  --env POSTGRES_USER=shikkhok --env POSTGRES_PASSWORD=local-dev-only \
  --env POSTGRES_DB=shikkhokplus postgres:16-alpine >/dev/null
# Over TCP: the image's first-start server answers on the socket only.
ready=""
for _ in $(seq 60); do
  docker exec "$container" pg_isready -q -h 127.0.0.1 -U shikkhok && { ready=1; break; }
  sleep 0.5
done
[ -n "$ready" ] || { echo "FAILED: PostgreSQL never became ready." >&2; exit 1; }
"$PY" -m alembic upgrade head >"$out/migrate.log" 2>&1 || { tail -20 "$out/migrate.log" >&2; exit 1; }

echo "==> seeding a teacher with three months of history"
export E2E_TEACHER_PHONE=+8801711111111
"$PY" -m app.db.seed_staging "$E2E_TEACHER_PHONE" >"$out/seed.log"
"$PY" -m app.seed "$E2E_TEACHER_PHONE" >"$out/seed.json"

# Who to sign in as. The seed picks who installed the app at random and its
# report samples six of them, so a role can be missing there: ask the
# database for people with an accepted seat instead. Two guardians, so the
# web and Android tests each have their own.
accepted() {
  docker exec "$container" psql -U shikkhok -d shikkhokplus -v ON_ERROR_STOP=1 -Atc \
    "SELECT DISTINCT a.phone FROM enrollment e JOIN account a ON a.id = e.$1_account_id
     WHERE e.$1_decision = 'accepted' AND e.inactive_from IS NULL AND a.phone IS NOT NULL
     ORDER BY a.phone"
}
E2E_STUDENT_PHONE="$(accepted student | sed -n 1p)"
guardians="$(accepted guardian)"
E2E_GUARDIAN_PHONE="$(sed -n 1p <<<"$guardians")"
E2E_APP_GUARDIAN_PHONE="$(sed -n 2p <<<"$guardians")"
if [ -z "$E2E_STUDENT_PHONE" ] || [ -z "$E2E_APP_GUARDIAN_PHONE" ]; then
  echo "FAILED: the seed made no student, or fewer than two guardians, with an accepted seat." >&2
  exit 1
fi
export E2E_STUDENT_PHONE E2E_GUARDIAN_PHONE E2E_APP_GUARDIAN_PHONE

echo "==> API on :$api_port"
"$PY" -m uvicorn app.main:app --port "$api_port" --no-access-log >"$out/api.log" 2>&1 &
pids+=($!)
export E2E_API_URL="http://127.0.0.1:$api_port"
wait_for "$E2E_API_URL/health" "$out/api.log"

export E2E_PYTHON="$PY"
status=0

if [ "$target" != android ]; then
  echo "==> web: production build, served as the browser gets it"
  (
    cd web
    [ -d node_modules/@playwright/test ] || npm ci --no-audit --no-fund
    npx vite build --outDir "$out/web" --emptyOutDir
  ) >"$out/web-build.log" 2>&1 || { tail -30 "$out/web-build.log" >&2; exit 1; }
  (cd web && SHIKKHOKPLUS_API="$E2E_API_URL" exec node node_modules/vite/bin/vite.js preview \
    --outDir "$out/web" --host 127.0.0.1 --port "$web_port" --strictPort) >"$out/web.log" 2>&1 &
  pids+=($!)
  export E2E_WEB_URL="http://127.0.0.1:$web_port"
  wait_for "$E2E_WEB_URL/" "$out/web.log"
  echo "==> web: tests"
  (cd web && npx playwright test --config e2e/playwright.config.ts) || status=1
fi

if [ "$target" != web ]; then
  echo "==> android: tests"
  ./gradlew :android:testDebugUnitTest -Pe2e -PapiBaseUrl="$E2E_API_URL" --console=plain || status=1
fi

exit "$status"
