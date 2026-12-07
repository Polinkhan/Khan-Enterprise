// pm2 process for production. The database lives outside the app folder so deploys never touch it.
module.exports = {
  apps: [{
    name: 'khan-shop',
    script: './server.mjs',
    cwd: __dirname,
    interpreter: 'node',
    node_args: '--disable-warning=ExperimentalWarning --enable-source-maps',
    env: { NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '4100', DB_FILE: '../data/khan-shop-server.db' },
    max_memory_restart: '300M',
    time: true,
  }],
};
