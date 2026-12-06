#!/bin/sh
# Formats and lints the file an Edit or Write just saved; exit 2 hands the errors back to Claude.
R="$(dirname "$(dirname "$(realpath "$0")")")"
f="$(jq -r '.tool_input.file_path // empty')"
case "$f" in "$R"/*) ;; *) exit 0 ;; esac
"$R/node_modules/.bin/prettier" --write --ignore-unknown --log-level warn "$f" >&2 || exit 2
case "$f" in *.ts|*.tsx|*.mjs|*.js) ;; *) exit 0 ;; esac
out="$("$R/node_modules/.bin/oxlint" -c "$R/.oxlintrc.json" "$f" 2>&1)" || { echo "$out" >&2; exit 2; }
