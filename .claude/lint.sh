#!/bin/sh
# Fixes, formats and lints each file that an edit just saved: Claude Code passes tool_input.file_path, Codex passes the patch in tool_input.command.
# Exit 2 hands the errors that oxlint could not fix back to the agent.
R="$(dirname "$(dirname "$(realpath "$0")")")"
input="$(cat)"
cwd="$(printf '%s' "$input" | jq -r '.cwd // empty')"
files="$(printf '%s' "$input" | jq -r '
    .tool_input.file_path //
    (.tool_input.command // "" | if type == "array" then join("\n") else . end
        | [scan("(?m)^\\*\\*\\* (?:Add File|Update File|Move to): (.+)$")[0]] | .[])')"
failed=
while IFS= read -r f; do
    case "$f" in "") continue ;; /*) ;; *) f="$cwd/$f" ;; esac
    case "$f" in "$R"/*) ;; *) continue ;; esac
    [ -f "$f" ] || continue
    case "$f" in *.ts|*.tsx|*.mjs|*.js) code=1 ;; *) code= ;; esac
    [ "$code" ] && "$R/node_modules/.bin/oxlint" -c "$R/.oxlintrc.json" --fix "$f" >/dev/null 2>&1
    "$R/node_modules/.bin/prettier" --write --ignore-unknown --log-level warn "$f" >&2 || failed=1
    [ "$code" ] || continue
    out="$("$R/node_modules/.bin/oxlint" -c "$R/.oxlintrc.json" "$f" 2>&1)" || { echo "$out" >&2; failed=1; }
done <<EOF
$files
EOF
[ "$failed" ] && exit 2
exit 0
