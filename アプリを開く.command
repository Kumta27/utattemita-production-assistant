#!/bin/bash
# ダブルクリックでアプリを起動し、ブラウザで開くための起動スクリプト。
cd "$(dirname "$0")"
npm run dev &
SERVER_PID=$!
sleep 2
open http://localhost:3000
echo ""
echo "アプリを起動しました。このウィンドウを閉じると停止します。"
wait $SERVER_PID
