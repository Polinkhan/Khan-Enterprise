#!/usr/bin/env bash
# Build locally, upload to the VM, (re)start with pm2. Usage: ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
HOST="${DEPLOY_HOST:-ubuntu@vm2.polinkhan.com}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/vm2.key}"
DIR="${DEPLOY_DIR:-apps/khan-shop}"

npm test
npm run build
cp ecosystem.config.cjs dist/
ssh -i "$KEY" "$HOST" "mkdir -p $DIR/app $DIR/data"
rsync -az --delete -e "ssh -i $KEY" dist/ "$HOST:$DIR/app/"
ssh -i "$KEY" "$HOST" "source ~/.nvm/nvm.sh && cd $DIR/app && pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save"
echo "Deployed. Health: $(ssh -i "$KEY" "$HOST" 'sleep 1; curl -s 127.0.0.1:4100/health')"
