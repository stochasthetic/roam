#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:$PATH"
url=http://127.0.0.1:8752
if curl -fsS "$url/" | grep -q 'Roam · Travel replay'; then
  open "$url"
else
  (sleep 1; open "$url") &
  echo "Roam is running on this Mac. Keep this window open while using it."
  python3 server.py
fi
