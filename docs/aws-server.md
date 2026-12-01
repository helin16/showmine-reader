# The Reader on AWS (SMN-107)

The Reader runs on its own EC2 server in AWS Melbourne (`ap-southeast-4`), next to the API at Vultr Melbourne.
PM2 runs two Next.js instances on `127.0.0.1:3000`; Caddy is the only thing on ports 80 and 443 and gets the HTTPS
certificates itself. GitHub Actions builds each `master` commit after CI passes and sends it over SSH; the server's
deploy key can only run `showmine-reader-deploy`.

Files: `deploy/server-setup.sh` (set-up, run once as root), `deploy/showmine-reader-deploy` (deploy, rollback),
`deploy/ecosystem.config.js` (PM2), `.github/workflows/deploy.yml` (build and send).

Every step below is done by Lin (AWS, Cloudflare, GitHub and the server). Agents hold no access.

## 1. Keys (on your Mac)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/showmine-reader-github -C github-deploy -N ''   # the GitHub deploy key
```

Keep your own login key as you do for other servers (the EC2 key pair below).

## 2. The server (AWS console, region Asia Pacific (Melbourne) `ap-southeast-4`)

1. EC2, Launch instance: Ubuntu Server 26.04 LTS, **arm64**; type `t4g.small` (if not offered, `t3.small` with the
   x86 image); a key pair for your own login; storage 20 GB gp3.
2. Security group: inbound 22 (SSH), 80 (HTTP), 443 (HTTPS, TCP and UDP) from anywhere. SSH takes keys only, root
   cannot log in, and fail2ban blocks repeated failures (the set-up script does this).
3. Elastic IPs: allocate one and associate it with the instance.

## 3. Test name (Cloudflare, `showmine.com.au`)

Add `A r2 <Elastic IP>`, **DNS only** (grey cloud: Caddy needs the requests itself to get its certificate). Check:
`dig +short r2.showmine.com.au` shows the Elastic IP.

## 4. Set-up (on the server)

```bash
scp -r deploy ubuntu@<Elastic IP>:/tmp/reader-deploy        # from the showmine-reader folder on your Mac
scp ~/.ssh/showmine-reader-github.pub ubuntu@<Elastic IP>:/tmp/github.pub   # the deploy key's public half only
ssh ubuntu@<Elastic IP>
sudo READER_HOSTS="r2.showmine.com.au" \
     DEPLOY_PUBLIC_KEY="$(cat /tmp/github.pub)" \
     bash /tmp/reader-deploy/server-setup.sh
sudo -u showmine nano /var/www/showmine-reader/shared/.env   # SHOWMINE_SERVER_KEY=<the value on Vercel>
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
curl -fsS https://r2.showmine.com.au/api/health          # {"ok":true}
curl -fsS "https://r2.showmine.com.au/api/health?api=1"  # {"ok":true,"api":true}: the API answers too
```

Then Claude compares every page on `r2.showmine.com.au` with `r.showmine66.com` (still Vercel).

## 7. Switch `r.showmine66.com`

1. The day before: lower the TTL of `r.showmine66.com` to 300 seconds on `showmine66.com`'s DNS.
2. On the server, add the real name (Caddy then serves both):
   `sudo READER_HOSTS="r.showmine66.com r2.showmine.com.au" DEPLOY_PUBLIC_KEY="..." bash /tmp/reader-deploy/server-setup.sh`
3. Change `r.showmine66.com` from the CNAME `cname.vercel-dns.com` to `A <Elastic IP>`. Caddy gets its certificate
   at the first request after the change reaches it.
4. Check `https://r.showmine66.com/api/health` and the site; Claude compares again.
5. Keep the Vercel project for a week. To go back, point the record at `cname.vercel-dns.com` again.
6. After the week: remove the Reader project from Vercel (or its production domain), and the `r2` record if not
   needed.

## Day to day

```bash
sudo -u showmine showmine-reader-deploy current    # which release is live
sudo -u showmine showmine-reader-deploy rollback   # back to the release before it
sudo -u showmine pm2 ls                            # the two instances
sudo -u showmine pm2 logs reader --lines 100       # application logs (rotated daily, 14 kept)
sudo tail -f /var/log/caddy/reader-access.log      # requests
```

A deploy keeps the 5 newest releases in `/var/www/showmine-reader/releases`. If a new release does not answer
`/api/health` within a minute, the deploy switches back to the previous one and the workflow fails.

Monitoring (suggested): an uptime check on `https://r.showmine66.com/api/health?api=1`, which also fails when the API
does not answer.

Security updates install themselves (unattended-upgrades); reboot when Ubuntu asks (`/var/run/reboot-required`).
PM2 and Caddy start again with the server.

## Tested

`workspace/SPEC-020/container-trial.sh` and `trial-extra.sh` (MAOS) run the set-up and deploy in a fresh Ubuntu 26.04
container: set-up twice, HTTPS through Caddy (local certificate), HTTP to HTTPS, compression, two instances on
loopback only, the deploy key refused anything but a deploy, deploy, rollback, refusals of broken packages, a release
that never starts switched back, no failed request during a deploy (102 requests), 5 releases kept, shellcheck.
