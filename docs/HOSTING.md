# HOSTING

Run the game with online tables on your own server. The page and its service
share one address, such as `https://game.example.com`. Solo play needs none of
this: any static host can serve `dist/`.

You need a Linux server with Docker and its Compose plugin, a reverse proxy
such as Apache, and a domain name. The examples use Debian and Apache 2.4.47 or
newer. Replace `game.example.com` with your address throughout.

## How it fits together

- CI builds the page and the service into one image after every merge to `main`
  that passes its checks. The version is the commit id.
- [update.sh](../server/deploy/update.sh) installs one version. Nothing is
  compiled on the server.
- The proxy serves the page from disk. It forwards only `/api/` and `/ws` to the
  service, which listens on the server's own loopback address.
- The page and the service must share a site, because the session cookie is
  `SameSite=Strict`.

## 1. Point the name at the server

Add an `A` record for the name with the server's fixed public address. On
Cloudflare, choose **DNS only**. With a CDN in between, every player appears to
come from the CDN's address and shares one rate limit, unless the proxy restores
the real one (Apache `mod_remoteip`, Nginx `real_ip`, Caddy `trusted_proxies`).
To keep Cloudflare in between, follow [Behind Cloudflare](#behind-cloudflare) too.

## 2. Install the service

On your own computer, get the repository and copy two of its files to the server.

```sh
git clone https://github.com/generalchad/DamnSimple-Blackjack.git
cd DamnSimple-Blackjack
scp server/docker-compose.example.yml server/deploy/update.sh you@your-server:
```

On the server, put them in place. The service runs as user 1000 and must own
`data/`.

```sh
sudo install -d /srv/blackjack
sudo install -d -o 1000 -g 1000 -m 700 /srv/blackjack/data
sudo install -m 644 docker-compose.example.yml /srv/blackjack/compose.yaml
sudo install -m 755 update.sh /srv/blackjack/update.sh
sudo tee /srv/blackjack/.env > /dev/null <<'END'
DSB_IMAGE=ghcr.io/generalchad/damn-simple-blackjack
ALLOWED_ORIGINS=https://game.example.com
MAX_TABLES=10
END
```

The [Compose file](../server/docker-compose.example.yml) explains its settings,
and [config.ts](../server/src/config.ts) holds every setting with its default
and limits. An invalid value stops the service from starting. Add `DSB_PORT` to
`.env` if port 3001 is taken, and change the proxy to match.

The image is meant to be public, so you should not need to sign in. If the
install below ends in `denied` or `unauthorized`, the package is still private,
or you are using a private fork. Then create a GitHub
[personal access token (classic)](https://github.com/settings/tokens) with only
the `read:packages` scope, then sign in once. Paste the token as the password.

```sh
sudo docker login ghcr.io -u your-github-name
```

Install the newest version and check the service.

```sh
sudo /srv/blackjack/update.sh
curl http://127.0.0.1:3001/healthz
```

Expect `"status":"ok"`.

### Building the image yourself

A fork, or a server without access to the image, can build it on any computer
with Node and Docker. Run this from the Git root of a clean checkout. The first
setting turns online play on at the page's own address. Setting
`<meta name="dsb-multiplayer-url" content="/">` in the built `index.html` does the
same. In Git Bash on Windows, use the `meta` tag, because Git Bash rewrites `/`.

```sh
(cd DamnSimple-Blackjack && npm ci && DSB_MULTIPLAYER_URL=/ npm run build)
docker build -t dsb-service -f server/Dockerfile .
docker build -t my-blackjack:main --build-arg SERVICE_IMAGE=dsb-service \
    --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
    -f server/deploy/Dockerfile .
docker save my-blackjack:main | ssh you@your-server sudo docker load
```

Set `DSB_IMAGE=my-blackjack` in `.env`. `update.sh` reports that it could not
pull the image, then uses the copy you loaded.

## 3. Set up Apache

Enable the modules and confirm the version. Debian keeps `apache2ctl` in
`/usr/sbin`, which only `sudo` searches.

```sh
sudo a2enmod ssl proxy proxy_http
sudo apache2ctl -v
```

Create `/etc/apache2/sites-available/blackjack.conf`.

```apache
<VirtualHost *:80>
    ServerName game.example.com
    Redirect permanent "/" "https://game.example.com/"
</VirtualHost>
```

Enable it and request a certificate. This leaves your other sites alone.

```sh
sudo a2ensite blackjack
sudo apache2ctl configtest && sudo systemctl reload apache2
sudo certbot certonly --apache -d game.example.com --deploy-hook 'systemctl reload apache2'
```

Certbot renews the certificate by itself. The hook makes Apache load the new one.

For a private playtest, choose a password. `-c` creates the file, so leave it
out when you add another name later.

```sh
sudo htpasswd -c /etc/apache2/blackjack.htpasswd playtest
```

Create `/etc/apache2/sites-available/blackjack-ssl.conf`.

```apache
<VirtualHost *:443>
    ServerName game.example.com
    SSLEngine on
    SSLCertificateFile    /etc/letsencrypt/live/game.example.com/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/game.example.com/privkey.pem

    DocumentRoot /srv/blackjack/site
    <Directory /srv/blackjack>
        Options FollowSymLinks
        AllowOverride None
        Require all granted
    </Directory>

    ProxyRequests Off
    ProxyPreserveHost On
    ProxyPass        "/api/" "http://127.0.0.1:3001/api/"
    ProxyPassReverse "/api/" "http://127.0.0.1:3001/api/"
    ProxyPass        "/ws"   "http://127.0.0.1:3001/ws" upgrade=websocket

    # Private playtest: remove both Location blocks to open the game to everyone.
    <Location "/">
        AuthType Basic
        AuthName "Blackjack playtest"
        AuthUserFile /etc/apache2/blackjack.htpasswd
        Require valid-user
    </Location>
    # Some browsers do not send the password with a WebSocket. The service still asks for a
    # session cookie here, and only visitors who passed the password can get one.
    <Location "/ws">
        Require all granted
    </Location>
</VirtualHost>
```

If your main Apache configuration sets a `Content-Security-Policy` for every site,
it may block the page's inline styles. Check with
`grep -R Content-Security-Policy /etc/apache2/`, and if it does, add this line to
the virtual host above.

```apache
    Header always unset Content-Security-Policy
```

```sh
sudo a2ensite blackjack-ssl
sudo apache2ctl configtest && sudo systemctl reload apache2
```

## 4. Check it

```sh
curl -sI https://game.example.com/ | head -1
curl -s -u playtest -X POST -H "Origin: https://game.example.com" https://game.example.com/api/session
```

The first prints `401` while the password is on. The second asks for it and
prints a new guest with a balance. Then open the page in two browser profiles,
select **Join an open table** in both and play a round. Try a phone on mobile
data too. The [manual checks](TASKS.md#v-awaiting-manual-check) list what to look
at.

## 5. Size it

Run the load test in the same image, on the server. It uses its own temporary
database and removes it afterwards.

```sh
cd /srv/blackjack
. ./.env
sudo docker run --rm --memory 512m "$DSB_IMAGE:$DSB_TAG" \
    node dist/server/scripts/load-test.js --clients 35 --db-dir /data
```

The [hosting checks](LOCAL-MULTIPLAYER-TESTING.md#hosting-checks) explain the
figures. The load test reaches the service directly, so check the proxy
separately: everyone who has the page open holds a connection, not only those at a
table. `MAX_FLOOR_PLAYERS` limits how many share the casino floor. It starts out as the
number of seats, and `0` turns the shared floor off. Visitors beyond it walk
the floor alone, and can still play solo or take a seat.

```sh
sudo apache2ctl -V | grep MPM
grep -R MaxRequestWorkers /etc/apache2/mods-enabled/
```

With the `prefork` MPM, each player occupies at least one whole Apache process,
and your other sites share the same `MaxRequestWorkers`. In a test on 2026-12-21,
28 players used 64 processes under `prefork` and 5 under `event`. Set `MAX_TABLES` and
`MAX_FLOOR_PLAYERS` so that all seats and the whole floor together stay well below that
number. Players beyond the last seat are told the tables are busy.

After changing `.env` or `compose.yaml`, apply it with `sudo docker compose up -d` in
`/srv/blackjack`.

## 6. Update and roll back

```sh
sudo /srv/blackjack/update.sh              # newest build of main
sudo /srv/blackjack/update.sh <commit>     # one exact version, also to roll back
```

The script backs up the database, starts the new service, waits until it is
healthy and only then switches the page. If the service does not become healthy,
it returns to the version before.

- Tables survive the restart. Players reconnect to their seats, and a short
  pause is all they notice. Update between rounds if you can.
- A tab opened before a protocol change shows "Update Required — reload app".
- Database changes only go forward. If a rollback refuses to start against a
  newer database, [restore](#7-back-up-and-restore) the copy named
  `before-<commit>`, using the version you are leaving.
- Old versions stay on disk for rollbacks. Remove ones you no longer need from
  `releases/` and with `docker image rm`.

## 7. Back up and restore

Never copy the live database file by itself, because recent changes sit in a
second file beside it. The backup script takes a consistent copy while people
play.

```sh
cd /srv/blackjack
sudo docker compose exec dsb-multiplayer \
    node dist/server/scripts/backup-db.js --out /data/backups/manual.sqlite
```

For a daily copy kept for two weeks, add this line with `sudo crontab -e`. Copy
the backups to another machine as well.

```text
15 4 * * * cd /srv/blackjack && docker compose exec -T dsb-multiplayer node dist/server/scripts/backup-db.js --out /data/backups/daily-$(date +\%F).sqlite && find data/backups -name 'daily-*' -mtime +14 -delete
```

To restore, stop the service, move the current files aside and put the copy in
their place. Chips won or lost since the copy are gone.

```sh
cd /srv/blackjack
sudo docker compose stop
aside="data/replaced-$(date +%Y%m%d-%H%M%S)"
sudo mkdir "$aside"
sudo sh -c "mv data/dsb-multiplayer.sqlite* $aside/"
sudo cp -p data/backups/manual.sqlite data/dsb-multiplayer.sqlite
sudo docker compose up -d --wait
```

## 8. Security checklist

Based on the [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
The service itself checks origins, sessions, message sizes and rates, and keeps
secrets out of its logs. You are responsible for the rest.

- [ ] The page loads only over HTTPS, and `ALLOWED_ORIGINS` is exactly its address.
- [ ] From another machine, `http://your-server:3001/healthz` does not answer.
- [ ] The proxy adds the player's address to `X-Forwarded-For`, and nothing else
  can reach the service. Otherwise set `TRUST_PROXY` to `"false"`.
- [ ] `https://game.example.com/data/` returns 404 once signed in.
- [ ] The registry token, if you needed one, has only the `read:packages` scope.
- [ ] Backups run, are copied elsewhere, and one has been restored as a trial.
- [ ] The server installs security updates.

## Other proxies

Both pass the browser's `Origin` header through and add the player's address, as
the service requires.

Nginx:

```nginx
server {
    listen 443 ssl;
    server_name game.example.com;
    ssl_certificate     /etc/letsencrypt/live/game.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/game.example.com/privkey.pem;
    root /srv/blackjack/site;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location = /ws {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 1h;
    }
}
```

Caddy:

```caddyfile
game.example.com {
    root * /srv/blackjack/site
    handle /api/* {
        reverse_proxy 127.0.0.1:3001
    }
    handle /ws {
        reverse_proxy 127.0.0.1:3001
    }
    handle {
        file_server
    }
}
```

### Behind Cloudflare

With the orange cloud on, your server's address stays out of DNS. Three things
change.

1. Once the certificate exists, set the domain's SSL/TLS mode to **Full (strict)**.
   In Flexible mode Cloudflare reaches your server over plain HTTP, and the
   redirect to HTTPS becomes an endless loop.
2. Restore each player's own address. Run `sudo a2enmod remoteip headers` and add
   the lines below to the HTTPS virtual host, with one `RemoteIPTrustedProxy` line
   for each of [Cloudflare's ranges](https://www.cloudflare.com/ips/).
3. Keep Cloudflare from storing the page. Otherwise it can serve an old version
   after an update, or a file the playtest password should protect.

```apache
    RemoteIPHeader CF-Connecting-IP
    RemoteIPTrustedProxy 173.245.48.0/20
    # ...one line for each remaining range
    Header setifempty Cache-Control "private, no-cache"
```

Afterwards `curl -sI` on `/bundle.js` must not show `cf-cache-status: HIT`, and the
Apache log must show players' addresses, not Cloudflare's.

### Under a subpath

To serve the game at `https://example.com/blackjack/`, set the
`dsb-multiplayer-url` value to `/blackjack` when you build the image. The service
answers only `/api/` and `/ws`, so the proxy must remove the prefix.

- Apache: `ProxyPass "/blackjack/api/" "http://127.0.0.1:3001/api/"` and
  `ProxyPass "/blackjack/ws" "http://127.0.0.1:3001/ws" upgrade=websocket`.
- Nginx: `location /blackjack/api/` with `proxy_pass http://127.0.0.1:3001/api/;`
  and `location = /blackjack/ws` with `proxy_pass http://127.0.0.1:3001/ws;`,
  keeping the other lines above.
- Caddy: match `/blackjack/api/*` and `/blackjack/ws`, then use
  `uri strip_prefix /blackjack` before `reverse_proxy`.
