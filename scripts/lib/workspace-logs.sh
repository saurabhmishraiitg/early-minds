#!/usr/bin/env bash
# Shared workspace log directory helpers for local app launchers.
# Source from run.sh:  source "$(dirname "$0")/scripts/lib/workspace-logs.sh"

: "${WORKSPACE_LOGS_ROOT:=${HOME}/workspace/logs}"
: "${WORKSPACE_LOG_MAX_BYTES:=524288}"

workspace_logs_dir() {
  local app_name="$1"
  echo "${WORKSPACE_LOGS_ROOT}/${app_name}"
}

workspace_logs_rotate_if_large() {
  local dir="$1"
  local max_bytes="${2:-$WORKSPACE_LOG_MAX_BYTES}"
  local f base archived ts size

  mkdir -p "$dir"
  for f in startup.log server.log ui.log backend.log frontend.log frontend-dev.log; do
    [[ -f "${dir}/${f}" ]] || continue
    size=$(wc -c < "${dir}/${f}" | tr -d ' ')
    if (( size > max_bytes )); then
      ts="$(date -u +"%Y%m%dT%H%M%SZ")"
      base="${f%.log}"
      archived="${dir}/${base}.${ts}.log"
      mv "${dir}/${f}" "$archived"
      : > "${dir}/${f}"
      printf '%s | archived %s (%s bytes) -> %s\n' \
        "$(date -u +"%Y-%m-%d %H:%M:%S")" "$f" "$size" "$(basename "$archived")" >> "${dir}/startup.log"
    fi
  done
}

workspace_logs_prepare() {
  local app_name="$1"
  local dir
  dir="$(workspace_logs_dir "$app_name")"
  mkdir -p "$dir"
  workspace_logs_rotate_if_large "$dir"
  touch "${dir}/startup.log" "${dir}/server.log"
  printf '%s\n' "$dir"
}

workspace_logs_summary_files() {
  local dir="$1"
  local files=()
  local f
  for f in server.log backend.log; do
    [[ -f "${dir}/${f}" ]] && files+=("${dir}/${f}")
  done
  printf '%s\n' "${files[@]}"
}

workspace_logs_status_files() {
  local dir="$1"
  local files=()
  local f
  for f in startup.log server.log backend.log; do
    [[ -f "${dir}/${f}" ]] && files+=("${dir}/${f}")
  done
  printf '%s\n' "${files[@]}"
}

workspace_logs_all_files() {
  local dir="$1"
  local files=()
  local f
  for f in startup.log server.log backend.log ui.log frontend.log frontend-dev.log; do
    [[ -f "${dir}/${f}" ]] && files+=("${dir}/${f}")
  done
  printf '%s\n' "${files[@]}"
}

workspace_logs_tail() {
  local app_name="$1"
  local mode="${2:-summary}"
  local dir
  dir="$(workspace_logs_dir "$app_name")"
  mkdir -p "$dir"

  local files=()
  local f
  if [[ "$mode" == "full" ]]; then
    while IFS= read -r f; do
      [[ -n "$f" ]] && files+=("$f")
    done < <(workspace_logs_all_files "$dir")
  else
    while IFS= read -r f; do
      [[ -n "$f" ]] && files+=("$f")
    done < <(workspace_logs_summary_files "$dir")
  fi

  if ((${#files[@]} == 0)); then
    touch "${dir}/server.log"
    files=("${dir}/server.log")
  fi
  tail -f "${files[@]}" >&2
}

workspace_logs_snapshot() {
  local app_name="$1"
  local lines="${2:-15}"
  local mode="${3:-summary}"
  local dir
  dir="$(workspace_logs_dir "$app_name")"
  echo "  Log dir: ${dir}" >&2
  if [[ ! -d "$dir" ]]; then
    echo "  (no logs yet — start the app first)" >&2
    return 0
  fi

  local files=()
  local f
  if [[ "$mode" == "full" ]]; then
    while IFS= read -r f; do
      [[ -n "$f" ]] && files+=("$f")
    done < <(workspace_logs_all_files "$dir")
  elif [[ "$mode" == "status" ]]; then
    while IFS= read -r f; do
      [[ -n "$f" ]] && files+=("$f")
    done < <(workspace_logs_status_files "$dir")
  else
    while IFS= read -r f; do
      [[ -n "$f" ]] && files+=("$f")
    done < <(workspace_logs_summary_files "$dir")
  fi

  for f in "${files[@]}"; do
    echo "" >&2
    echo "--- Last ${lines} lines of $(basename "$f") ---" >&2
    tail -n "$lines" "$f" >&2
  done
}

workspace_resolve_caddyfile() {
  local project_caddyfile="$1"
  if [[ -n "${WORKSPACE_CADDYFILE:-}" && -f "${WORKSPACE_CADDYFILE}" ]]; then
    printf '%s\n' "${WORKSPACE_CADDYFILE}"
    return 0
  fi
  local unified="${WORKSPACE_ROOT:-${HOME}/workspace}/Caddyfile"
  if [[ -f "$unified" ]]; then
    printf '%s\n' "$unified"
    return 0
  fi
  local learn="${LEARN_TO_CODE_ROOT:-${WORKSPACE_GITHUB:-${HOME}/workspace/github}/saurabhmishraiitg/learn-to-code}/configs/workspace-local.Caddyfile"
  if [[ -f "$learn" ]]; then
    printf '%s\n' "$learn"
    return 0
  fi
  printf '%s\n' "$project_caddyfile"
}
