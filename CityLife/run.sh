#!/usr/bin/env sh
set -e
cd "$(dirname "$0")"

PORT=8123
URL="http://localhost:$PORT"

# Give the server a moment to start, then open the browser.
(
  sleep 1.2
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
  elif command -v open >/dev/null 2>&1; then open "$URL"
  else echo "Open $URL in your browser."
  fi
) >/dev/null 2>&1 &

echo "Grand Theft Andrew running at $URL"
echo "Press Ctrl+C to stop."
python3 -m http.server "$PORT"
