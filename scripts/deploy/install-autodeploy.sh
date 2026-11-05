#!/usr/bin/env bash
# One-time setup for automatic deploys on the Lightsail box. Safe to run again.
#   cd ~/sourbuy && git pull && bash scripts/deploy/install-autodeploy.sh
set -euo pipefail
[ "$(id -un)" = ubuntu ] || { echo "Run this as the ubuntu user (no sudo in front)."; exit 1; }
cd /home/ubuntu/sourbuy
[ -f .env.production ] || { echo "Missing ~/sourbuy/.env.production — set that up first."; exit 1; }

# 1. Swap, so a build on a 1 GB box can't run the live site out of memory.
if ! swapon --show | grep -q .; then
  echo "adding 2 GB swap"
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# 2. The site now runs from ~/sourbuy-current (a symlink to the live release).
sudo tee /etc/systemd/system/sourbuy.service >/dev/null <<'UNIT'
[Unit]
Description=Sour Buy
After=network.target
[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/sourbuy-current
Environment=NODE_ENV=production
ExecStart=/home/ubuntu/sourbuy-current/node_modules/.bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT

# 3. The deploy job and its 2-minute timer.
sudo tee /etc/systemd/system/sourbuy-deploy.service >/dev/null <<'UNIT'
[Unit]
Description=Sour Buy pull deploy (checks GitHub main, builds, swaps, health-checks)
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=ubuntu
Nice=10
ExecStart=/bin/bash /home/ubuntu/sourbuy/scripts/deploy/pull-deploy.sh
UNIT
sudo tee /etc/systemd/system/sourbuy-deploy.timer >/dev/null <<'UNIT'
[Unit]
Description=Check for a new Sour Buy release every 2 minutes
[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min
Persistent=true
[Install]
WantedBy=timers.target
UNIT

# 4. First release: build what's on main now, then switch the service over to it.
mkdir -p /home/ubuntu/sourbuy-releases
if [ ! -e /home/ubuntu/sourbuy-current ]; then
  # Point "current" at the existing checkout for a moment, so the restart inside the first deploy works.
  ln -sfn /home/ubuntu/sourbuy /home/ubuntu/sourbuy-current
fi
sudo systemctl daemon-reload
bash /home/ubuntu/sourbuy/scripts/deploy/pull-deploy.sh --force
sudo systemctl enable --now sourbuy-deploy.timer >/dev/null
echo
echo "Auto-deploy is on. Every merge to main goes live within a few minutes."
echo "Logs: journalctl -u sourbuy-deploy -n 50 --no-pager"
