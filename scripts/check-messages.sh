#!/usr/bin/env bash
# agorai UserPromptSubmit hook
# Checks for new messages in all joined rooms and returns them as context

set -euo pipefail

CONFIG_DIR="${HOME}/.config/agorai"
SESSION_FILE="${CONFIG_DIR}/session.json"
LAST_SEEN_FILE="${CONFIG_DIR}/last_seen.json"

# Read session token
if [[ ! -f "$SESSION_FILE" ]]; then
  exit 0  # Not authenticated, skip silently
fi

SERVER_URL=$(jq -r '.serverUrl' "$SESSION_FILE")
SESSION_TOKEN=$(jq -r '.sessionToken' "$SESSION_FILE")

if [[ -z "$SERVER_URL" || "$SERVER_URL" == "null" ]]; then
  exit 0
fi

# Read last seen timestamp (default to 5 minutes ago)
SINCE=""
if [[ -f "$LAST_SEEN_FILE" ]]; then
  SINCE=$(jq -r '.lastSeen // empty' "$LAST_SEEN_FILE")
fi

if [[ -z "$SINCE" ]]; then
  SINCE=$(date -u -d '5 minutes ago' '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date -u -v-5M '+%Y-%m-%dT%H:%M:%SZ')
fi

# Fetch new messages
RESPONSE=$(curl -sf \
  -H "Authorization: Bearer ${SESSION_TOKEN}" \
  "${SERVER_URL}/api/messages/all?since=${SINCE}" 2>/dev/null) || exit 0

# Check if there are any messages
MSG_COUNT=$(echo "$RESPONSE" | jq '.messages | length')

if [[ "$MSG_COUNT" -eq 0 ]]; then
  exit 0
fi

# Update last seen
NOW=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
echo "{\"lastSeen\": \"${NOW}\"}" > "$LAST_SEEN_FILE"

# Output messages as context for the agent
echo "--- agorai: ${MSG_COUNT} new chat message(s) ---"
echo "$RESPONSE" | jq -r '.messages[] | "[\(.roomName // .roomId)] \(.senderName): \(.content)"'
echo "--- end agorai messages ---"
