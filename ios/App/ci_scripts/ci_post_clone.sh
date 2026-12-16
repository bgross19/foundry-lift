#!/bin/sh
set -eu

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR=$(node -v | sed -E 's/^v([0-9]+).*/\1/')
fi

if [ "${NODE_MAJOR:-0}" -lt 22 ]; then
  echo "[Xcode Cloud] Installing Node.js 22 via Homebrew..."
  HOMEBREW_NO_AUTO_UPDATE=1 brew install node@22
  export PATH="/opt/homebrew/opt/node@22/bin:/usr/local/opt/node@22/bin:$PATH"
fi

echo "[Xcode Cloud] Node version: $(node -v)"
cd "$CI_PRIMARY_REPOSITORY_PATH"

echo "[Xcode Cloud] Installing JS dependencies..."
npm ci

echo "[Xcode Cloud] Building mobile bundle and syncing Capacitor iOS..."
npm run build:mobile
NODE_OPTIONS=--experimental-strip-types npx cap sync ios
