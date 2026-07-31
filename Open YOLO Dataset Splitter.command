#!/bin/zsh

set -u
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
URL="http://127.0.0.1:5174/"
LOG_FILE="/tmp/yolo-dataset-splitter.log"
cd "$APP_DIR" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  osascript -e 'display dialog "Node.js and npm are required." with title "YOLO Dataset Splitter" buttons {"OK"} default button "OK"'
  exit 1
fi
if curl -fsS "$URL" >/dev/null 2>&1; then open "$URL"; exit 0; fi
npm run dev -- --host 127.0.0.1 --port 5174 >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
for attempt in {1..40}; do
  if curl -fsS "$URL" >/dev/null 2>&1; then open "$URL"; wait "$SERVER_PID"; exit 0; fi
  sleep 0.25
done
osascript -e "display dialog \"Could not start. Check $LOG_FILE.\" with title \"YOLO Dataset Splitter\" buttons {\"OK\"} default button \"OK\""
kill "$SERVER_PID" 2>/dev/null
exit 1
