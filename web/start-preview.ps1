# Vite supplies the /api proxy to the existing Python backend on port 8787.
Set-Location $PSScriptRoot
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort
