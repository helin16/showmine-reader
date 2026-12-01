# The Reader on its own Vultr server (SMN-107)

The Reader runs on its own Vultr server in Melbourne, the same location as the API (`showmine-api-prod`).
PM2 runs two Next.js instances on `127.0.0.1:3000`; Caddy is the only thing on ports 80 and 443 and gets the HTTPS
certificates itself. GitHub Actions builds master's newest commit after CI passes and sends it over SSH; the server's
deploy key can only run `showmine-reader-deploy`.

Files: `deploy/server-setup.sh` (set-up, run once as root), `deploy/showmine-reader-deploy` (deploy, rollback),
`deploy/ecosystem.config.js` (PM2), `.github/workflows/deploy.yml` (build and send).

Every step below is done by Lin (Vultr, Cloudflare, GitHub and the server). Agents hold no access.

## 1. Keys (on your Mac)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/showmine-reader-github -C github-deploy -N ''   # the GitHub deploy key
```

For your own login use your usual SSH key (added to Vultr under Account, SSH Keys, if it is not there yet).

## 2. The server (Vultr console)

1. Deploy New Server: Cloud Compute, location **Melbourne**, image **Ubuntu 26.04 x64**, plan with **2 GB** memory
   (1 vCPU is enough: the build runs in GitHub Actions). Select your SSH key. Hostname `showmine-reader-prod`.
   Automatic backups are optional: the server holds no data (everything is rebuilt by the set-up script and a deploy),
   except `shared/.env`, which you can keep in your password manager.
2. Optional: Network, Reserved IPs, attach one, so the address stays if the server is ever rebuilt.
3. Network, Firewall: a group `showmine-reader` with inbound SSH (22), HTTP (80), HTTPS (443) TCP and 443 UDP from
   anywhere; link it to the server. SSH takes keys only (the set-up script turns passwords off for every user, root
   included) and fail2ban blocks repeated failures.

Vultr logs you in as `root` with your key; the set-up script keeps that (keys only, never a password).

## 3. Test name (Cloudflare, `showmine.com.au`)

Add `A r2 <server IP>`, **DNS only** (grey cloud: Caddy needs the requests itself to get its certificate). Check:
`dig +short r2.showmine.com.au` shows the server's IP.

## 4. Set-up (on the server)

```bash
scp -r deploy root@<server IP>:/root/reader-deploy                          # from the showmine-reader folder
scp ~/.ssh/showmine-reader-github.pub root@<server IP>:/root/github.pub     # the deploy key's public half only
ssh root@<server IP>
READER_HOSTS="r2.showmine.com.au" \
  DEPLOY_PUBLIC_KEY="$(cat /root/github.pub)" \
  bash /root/reader-deploy/server-setup.sh
nano /var/www/showmine-reader/shared/.env     # SHOWMINE_SERVER_KEY=<the value on Vercel>; keep the file's owner
```

The script ends with "== Done". Running it again is safe (for example with more names later, step 7).

## 5. GitHub (repository `showmine-reader`, Settings)

- Environments: create `production` (optionally with you as required reviewer, so each deploy waits for your click).
- Secrets and variables, Actions:
  - Secret `READER_DEPLOY_KEY`: the contents of `~/.ssh/showmine-reader-github` (the private file).
  - Secret `READER_SSH_KNOWN_HOSTS`: the output of `ssh-keyscan -t ed25519 r2.showmine.com.au`.
  - Variable `READER_SERVER_HOST`: `r2.showmine.com.au`.
  - Variables `NEXT_PUBLIC_API_END_POINT`, `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_TOKEN`,
    `NEXT_PUBLIC_HEADER_NAME_APP_TOKEN`, `NEXT_PUBLIC_HEADER_NAME_COMPANY_ID`, `NEXT_PUBLIC_LOCAL_JS_CONFIG`,
    `NEXT_PUBLIC_LOCAL_USER_TOKEN_NAME`, `NEXT_PUBLIC_MARKETING_SITE_URL`, `NEXT_PUBLIC_READER_BASE_URL`: the same
    values as the Vercel project's environment variables (they end up in the browser's code, so they are not secret).

## 6. First deploy and check

Actions, "Deploy", Run workflow (branch `master`). It builds, sends, and checks `https://r2.showmine.com.au/api/health`.

```bash
curl -fsS https://r2.showmine.com.au/api/health          # {"ok":true,"build":"..."}
curl -fsS "https://r2.showmine.com.au/api/health?api=1"  # {"ok":true,"api":true,...}: the API answers too
```

Then Claude compares every page on `r2.showmine.com.au` with `r.showmine66.com` (still Vercel).

## 7. Switch `r.showmine66.com`

1. The day before: lower the TTL of `r.showmine66.com` to 300 seconds on `showmine66.com`'s DNS.
2. On the server, add the real name (Caddy then serves both):
   `READER_HOSTS="r.showmine66.com r2.showmine.com.au" DEPLOY_PUBLIC_KEY="$(cat /root/github.pub)" bash /root/reader-deploy/server-setup.sh`
3. Change `r.showmine66.com` from the CNAME `cname.vercel-dns.com` to `A <server IP>`. Caddy gets its certificate
   at the first request after the change reaches it.
4. Check `https://r.showmine66.com/api/health` and the site; Claude compares again.
5. Keep the Vercel project for a week. To go back, point the record at `cname.vercel-dns.com` again.
6. After the week: remove the Reader project from Vercel (or its production domain), and the `r2` record if not
   needed. Set `READER_SERVER_HOST` to `r.showmine66.com` and `READER_SSH_KNOWN_HOSTS` to its `ssh-keyscan` if `r2`
   goes.

## Day to day

```bash
sudo -u showmine showmine-reader-deploy current    # which release is live
sudo -u showmine showmine-reader-deploy rollback   # back to the release before it
sudo -u showmine pm2 ls                            # the two instances
sudo -u showmine pm2 logs reader --lines 100       # application logs (rotated daily, 14 kept)
tail -f /var/log/caddy/reader-access.log           # requests
```

A deploy keeps the 5 newest releases in `/var/www/showmine-reader/releases`. If a new release does not report its
build on `/api/health` within a minute, the deploy switches back to the previous one and the workflow fails.

Monitoring (suggested): an uptime check on `https://r.showmine66.com/api/health?api=1`, which also fails when the API
does not answer (its answer is kept 10 seconds, so frequent checks never multiply the calls to the API).

Security updates install themselves (unattended-upgrades); reboot when Ubuntu asks (`/var/run/reboot-required`).
PM2 and Caddy start again with the server.

## Good to know

- **Deploy access is server access.** Whoever can run the Deploy workflow (or holds the deploy key) runs code on the
  server as `showmine`, which can read `shared/.env`. The deploy command refuses packages that would write outside
  their own folder (links, absolute or `..` paths, more than 1 GB), and root owns the key file so a release cannot
  lift the key's restriction; it cannot stop a release that does harm once it runs. Keep reviewers on the GitHub
  `production` environment and the repository's write access small.
- **PM2 settings** (`deploy/ecosystem.config.js`) are copied at set-up, not with each release: after changing them,
  run the set-up script again (step 4), then `sudo -u showmine pm2 startOrReload /var/www/showmine-reader/ecosystem.config.js`.
- **A new Node version**: run the set-up script with `NODE_VERSION=<new>`, then
  `env PATH=/opt/node/bin:$PATH pm2 startup systemd -u showmine --hp /home/showmine` (the start-up service names
  the Node folder), and deploy again.
- The set-up script replaces `~showmine/.ssh/authorized_keys` with the deploy key alone; you log in as `root`.
- The workflow uses the `actions/checkout` and `actions/setup-node` version tags, like CI; pin them to commit ids if
  you want them fixed.
- Only master's newest commit is deployed: when two pushes' checks finish out of order, the older one skips.

## Tested

`workspace/SPEC-020/container-trial.sh` (MAOS) runs the set-up and deploy in a fresh Ubuntu 26.04 container: set-up
twice, HTTPS through Caddy (local certificate), HTTP to HTTPS, compression, two instances on loopback only, the deploy
key refused anything but a deploy, the key file owned by root, deploys reporting their build, no failed request during
a deploy, rollback, refusals of garbage, of a package without a build, with a link, with a `..` path or over 1 GB, a
release that never starts switched back and removed, 5 releases kept, shellcheck.
