#!/bin/bash
# Start the 西语陪练 server. Loads GROQ_API_KEY from ~/.fcc/.env (mode 600).
# The key is never printed or sent to the client; the server calls Groq only.
set -e
cd "$(dirname "$0")"
if [ -f "$HOME/.fcc/.env" ]; then
  set -a
  . "$HOME/.fcc/.env"
  set +a
fi
PORT="${PORT:-3000}"
exec node server.js
