#!/usr/bin/env bash
# Nightly backup of TaskBan: Postgres database `taskban` plus the files users
# uploaded (attachments, avatars, workspace logos → Payload media dir).
# Writes to the same folder as the IranRates backup (/home/backups).
# Intended cron: 30 0 * * * (see /etc/cron.d/taskban-backup)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

BACKUP_ROOT="${BACKUP_ROOT:-/home/backups}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-taskban}"
# Host dir bind-mounted into the taskban container at /app/public/media.
MEDIA_DIR="${MEDIA_DIR:-/home/app/taskban-media}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
LOG_FILE="${LOG_FILE:-${BACKUP_ROOT}/backup-taskban.log}"

STAMP="$(date +%Y-%m-%d_%H%M)"
ARCHIVE_NAME="taskban-backup-${STAMP}.tar.gz"
WORK_DIR="${BACKUP_ROOT}/.staging-taskban-${STAMP}-$$"
LOCK_FILE="${BACKUP_ROOT}/.backup-taskban.lock"

log() {
  local msg="[$(date '+%Y-%m-%d %H:%M:%S')] $*"
  mkdir -p "$(dirname "${LOG_FILE}")"
  printf '%s\n' "${msg}" | tee -a "${LOG_FILE}"
}

die() {
  log "ERROR: $*"
  exit 1
}

cleanup() {
  local ec=$?
  rm -rf "${WORK_DIR}" 2>/dev/null || true
  if [[ -n "${LOCK_FD:-}" ]]; then
    flock -u "${LOCK_FD}" 2>/dev/null || true
  fi
  if [[ "${ec}" -ne 0 ]]; then
    log "Backup failed (exit ${ec})"
  fi
}
trap cleanup EXIT

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"
}

require_cmd docker
require_cmd tar
require_cmd gzip
require_cmd flock
require_cmd tee

mkdir -p "${BACKUP_ROOT}"
exec {LOCK_FD}>"${LOCK_FILE}"
flock -n "${LOCK_FD}" || die "another taskban backup is already running (${LOCK_FILE})"

docker inspect -f '{{.State.Running}}' "${POSTGRES_CONTAINER}" 2>/dev/null | grep -qx true \
  || die "postgres container '${POSTGRES_CONTAINER}' is not running"
[[ -d "${MEDIA_DIR}" ]] || die "media directory not found: ${MEDIA_DIR}"

mkdir -p "${WORK_DIR}/postgres"
log "Starting backup → ${ARCHIVE_NAME}"

log "Dumping Postgres database '${POSTGRES_DB}'"
# Custom format (-Fc): compressed, restorable with pg_restore.
docker exec "${POSTGRES_CONTAINER}" \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc --no-owner --no-acl \
  >"${WORK_DIR}/postgres/${POSTGRES_DB}.dump"

[[ -s "${WORK_DIR}/postgres/${POSTGRES_DB}.dump" ]] \
  || die "Postgres dump is empty"

printf '%s\n' \
  "created_at=$(date -Iseconds)" \
  "stamp=${STAMP}" \
  "postgres_db=${POSTGRES_DB}" \
  "postgres_container=${POSTGRES_CONTAINER}" \
  "postgres_format=custom (pg_restore)" \
  "media_dir=${MEDIA_DIR}" \
  >"${WORK_DIR}/MANIFEST.txt"

ARCHIVE_PATH="${BACKUP_ROOT}/${ARCHIVE_NAME}"
log "Archiving dump + media from ${MEDIA_DIR}"
# tar exits 1 when a file changed while being read (a user uploading); that is
# fine for a live media dir. Anything >1 is a real failure.
tar_ec=0
tar -czf "${ARCHIVE_PATH}" \
  -C "${WORK_DIR}" MANIFEST.txt postgres \
  -C "$(dirname "${MEDIA_DIR}")" --transform "s,^$(basename "${MEDIA_DIR}"),media," "$(basename "${MEDIA_DIR}")" \
  || tar_ec=$?
[[ "${tar_ec}" -le 1 ]] || die "tar failed (exit ${tar_ec})"
[[ "${tar_ec}" -eq 0 ]] || log "WARN: some media files changed during archiving"

[[ -s "${ARCHIVE_PATH}" ]] || die "archive was not created: ${ARCHIVE_PATH}"
log "Wrote ${ARCHIVE_PATH} ($(du -h "${ARCHIVE_PATH}" | awk '{print $1}'))"

if [[ "${RETENTION_DAYS}" =~ ^[0-9]+$ ]] && [[ "${RETENTION_DAYS}" -gt 0 ]]; then
  log "Pruning archives older than ${RETENTION_DAYS} days"
  find "${BACKUP_ROOT}" -maxdepth 1 -type f -name 'taskban-backup-*.tar.gz' -mtime "+${RETENTION_DAYS}" -print -delete \
    | while read -r old; do log "Removed old archive ${old}"; done || true
fi

log "Backup completed successfully"
printf '%s\n' "${ARCHIVE_PATH}"
