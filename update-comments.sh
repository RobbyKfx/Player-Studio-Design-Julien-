#!/bin/bash
#
# update-comments.sh - install the latest comments app (comments.js) from hillel9/prototype-comments
#
#   ./update-comments.sh            install the latest version (main)
#   ./update-comments.sh 38660b8    install a specific commit (or tag / branch)
#
# Only comments.js is replaced. The comments themselves live in the Google Sheet and are
# never touched, and so is the <script ... data-project / data-endpoint> line in index.html.
# Uses only git and standard macOS tools, with your existing GitHub access.

set -u

REPO="hillel9/prototype-comments"
REPO_URL="https://github.com/$REPO.git"
HERE="$(cd "$(dirname "$0")" && pwd)"
FILE="$HERE/comments.js"
VERSION_FILE="$HERE/comments.VERSION"

TMP=""
NEW_FILE=""

cleanup() {
  [ -n "$TMP" ] && rm -rf "$TMP"
  [ -n "$NEW_FILE" ] && rm -f "$NEW_FILE"
  return 0
}
trap cleanup EXIT
trap 'exit 130' INT TERM

fail() {
  echo "Error: $*" >&2
  exit 1
}

download_failed() {
  echo "Error: could not download the comments app from $REPO." >&2
  echo "  - You need access to the $REPO repository on GitHub." >&2
  echo "  - You need to be logged in to GitHub on this computer." >&2
  echo "  - You need to be online." >&2
  if [ -s "$TMP/git.log" ]; then
    echo "Details from git:" >&2
    sed 's/^/    /' "$TMP/git.log" >&2
  fi
  echo "comments.js was not changed." >&2
  exit 1
}

command -v git >/dev/null 2>&1 || fail "git is not installed. Install the Xcode command line tools: xcode-select --install"

REQUESTED="${1:-main}"
# Keep odd input out of git commands.
printf '%s' "$REQUESTED" | grep -Eq '^[A-Za-z0-9._/-]+$' || fail "\"$REQUESTED\" is not a valid version. comments.js was not changed."

TMP="$(mktemp -d)" || fail "could not create a temporary folder."

echo "Checking $REPO ..."
export GIT_TERMINAL_PROMPT=0
# Full history (it's small, file contents are fetched on demand) so we can show what changed.
git clone --quiet --filter=blob:none --no-checkout "$REPO_URL" "$TMP/repo" 2>"$TMP/git.log" || download_failed

VERSION="$(git -C "$TMP/repo" rev-parse --short "origin/$REQUESTED" 2>/dev/null || git -C "$TMP/repo" rev-parse --short "$REQUESTED^{commit}" 2>/dev/null)"
[ -n "$VERSION" ] || fail "version $REQUESTED was not found in $REPO. comments.js was not changed."

CURRENT=""
[ -f "$VERSION_FILE" ] && CURRENT="$(tr -d '[:space:]' < "$VERSION_FILE")"

if [ "$CURRENT" = "$VERSION" ]; then
  echo "Already on $VERSION"
  exit 0
fi

# Write the new file next to comments.js and check it, before touching comments.js.
NEW_FILE="$HERE/.comments-new.$$.js"
git -C "$TMP/repo" show "$VERSION:comments.js" > "$NEW_FILE" 2>"$TMP/git.log" || fail "version $VERSION has no comments.js. comments.js was not changed."
[ -s "$NEW_FILE" ] || fail "comments.js in version $VERSION is empty. comments.js was not changed."

mv "$NEW_FILE" "$FILE" || fail "could not replace comments.js. Nothing was changed."
NEW_FILE=""
printf '%s\n' "$VERSION" > "$VERSION_FILE"

if [ -n "$CURRENT" ]; then
  echo "Updated comments.js from $CURRENT to $VERSION."
else
  echo "Installed comments.js $VERSION."
fi

grep -q 'src="comments.js"' "$HERE/index.html" 2>/dev/null || echo "Warning: index.html has no <script src=\"comments.js\"> line, so comments won't show. See $REPO README."

# What changed (nothing to compare on a first install, or if the old version isn't in the history).
if [ -n "$CURRENT" ] && git -C "$TMP/repo" cat-file -e "$CURRENT^{commit}" 2>/dev/null; then
  echo
  echo "Changes, $CURRENT -> $VERSION:"
  git -C "$TMP/repo" log --format='  - %s' "$CURRENT..$VERSION"
  # The backend lives in the Google Sheet. It is never changed by this script, but say so if it changed upstream.
  if ! git -C "$TMP/repo" diff --quiet "$CURRENT" "$VERSION" -- apps-script.gs 2>/dev/null; then
    echo
    echo "Note: apps-script.gs changed too. Your comments are safe, but to use the new backend,"
    echo "paste it into the Sheet's Apps Script and use Deploy > Manage deployments > Edit > New version (same URL)."
  fi
fi
