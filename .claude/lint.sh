#!/bin/sh
# Fixes, formats and lints the file an Edit or Write just saved; exit 2 hands the errors oxlint could not fix back to Claude.
R="$(dirname "$(dirname "$(realpath "$0")")")"
f="$(jq -r '.tool_input.file_path // empty')"
case "$f" in "$R"/*) ;; *) exit 0 ;; esac
case "$f" in *.ts|*.tsx|*.mjs|*.js) code=1 ;; *) code= ;; esac
oxlint() { "$R/node_modules/.bin/oxlint" -c "$R/.oxlintrc.json" "$@" "$f" 2>&1; }
[ "$code" ] && oxlint --fix >/dev/null
"$R/node_modules/.bin/prettier" --write --ignore-unknown --log-level warn "$f" >&2 || exit 2
[ "$code" ] || exit 0
out="$(oxlint)" || { echo "$out" >&2; exit 2; }
