@echo off
echo Starting Cyber Runner Desktop...
npm run build && npx electron main-electron.cjs
pause
