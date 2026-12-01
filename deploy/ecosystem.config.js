// SMN-107: how PM2 runs the Reader on its own Vultr server. Two instances in cluster mode, so a reload replaces them one at
// a time without dropping requests. Only Caddy reaches it (127.0.0.1). The secret comes from shared/.env, linked into
// each release as .env.production.local, which Next reads at start.
module.exports = {
  apps: [
    {
      name: 'reader',
      cwd: '/var/www/showmine-reader/current',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000 -H 127.0.0.1',
      interpreter: '/opt/node/bin/node',
      exec_mode: 'cluster',
      instances: 2,
      max_memory_restart: '700M',
      listen_timeout: 20000,
      kill_timeout: 8000,
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1'
      }
    }
  ]
};
