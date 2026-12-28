#!/bin/sh
set -e

echo "[startup] applying schema migrations..."
node migrate.js

echo "[startup] starting server..."
exec node server.js
