#!/bin/sh
# =============================================================================
# PUSH-GATE (save-first policy, Stage 4A+): nothing leaves this workspace
# unless the full regression battery is green.
#
#   Install after every fresh clone (git does not clone hooks):
#     cp scripts/push-gate.sh .git/hooks/pre-push && chmod +x .git/hooks/pre-push
#
# Reconstructed 2026-12-03 after sandbox recycle #8 wiped the installed hook.
# Contract preserved from the original: run the full battery (npm test,
# ~270s) before any ref update is sent; block the push on any red suite.
# Deletion-only pushes carry nothing to verify and pass ungated.
# =============================================================================
zero=0000000000000000000000000000000000000000

gate=0
while read -r local_ref local_sha remote_ref remote_sha; do
  if [ "$remote_sha" != "$zero" ]; then
    gate=1
  fi
done

if [ "$gate" -eq 0 ]; then
  exit 0
fi

echo "PUSH-GATE: full regression battery before push (~4.5 min)…"
cd "$(git rev-parse --show-toplevel)" || exit 1

if npm test; then
  echo "PUSH-GATE: battery GREEN — push allowed."
  exit 0
fi

echo "PUSH-GATE: battery RED — PUSH BLOCKED." >&2
exit 1
