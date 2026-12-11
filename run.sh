#!/usr/bin/env bash
set -euo pipefail

# One-command launcher for Deposition Contradiction Detector
# Works from any working directory, checks Node >= 18.18, installs deps if missing, builds if needed, finds a free port, and starts the server.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 18.18) is required. Install Node.js and retry."
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
NODE_MINOR=$(node -p "process.versions.node.split('.')[1]")
if [ "$NODE_MAJOR" -lt 18 ] || { [ "$NODE_MAJOR" -eq 18 ] && [ "$NODE_MINOR" -lt 18 ]; }; then
  echo "Error: Node.js >= 18.18 is required (found $(node -v))."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  if [ -f "package-lock.json" ]; then
    npm ci --no-audit --no-fund
  else
    npm install --no-audit --no-fund
  fi
fi

# Build production bundle if missing or if source/config files changed
NEEDS_BUILD=0
if [ ! -f ".next/BUILD_ID" ]; then
  NEEDS_BUILD=1
elif [ -n "$(find src package.json next.config.ts tailwind.config.ts postcss.config.mjs -type f -newer .next/BUILD_ID 2>/dev/null | head -n 1)" ]; then
  NEEDS_BUILD=1
fi

if [ "$NEEDS_BUILD" -eq 1 ]; then
  echo "Building production bundle..."
  npm run build
fi

# Find a free port starting at PORT (default 3000), probing all interfaces (0.0.0.0) with a bounded cap
PORT="${PORT:-3000}"
MAX_PORT=$((PORT + 50))
while ! node -e "const net=require('net');const s=net.createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>{s.close(()=>process.exit(0));});s.listen(${PORT});" >/dev/null 2>&1; do
  PORT=$((PORT + 1))
  if [ "$PORT" -gt "$MAX_PORT" ]; then
    echo "Error: Could not find a free port up to ${MAX_PORT}."
    exit 1
  fi
done

echo ""
echo "  Deposition Contradiction Detector"
echo "  URL: http://localhost:${PORT}"
if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -z "${GEMINI_API_KEY:-}" ] && [ -z "${OPENAI_API_KEY:-}" ] && [ -z "${OPENROUTER_API_KEY:-}" ] && [ ! -f ".env.local" ]; then
  echo "  Tip: Set ANTHROPIC_API_KEY (or GEMINI_API_KEY / OPENAI_API_KEY) in .env.local or via the in-app API Settings dialog."
fi
echo ""

exec npx next start -p "${PORT}"
