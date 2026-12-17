# Sinyal Masası — personal server deployment

This deployment uses Docker Compose and Caddy. Caddy provides HTTPS certificates and a single-user password gate in front of the app. The app container is not published directly to the internet.

## Requirements

- A Linux VPS with Docker Engine and the Docker Compose plugin.
- A domain/subdomain whose DNS A (and, if configured, AAAA) record points to the VPS.
- Firewall allows inbound TCP 80 and 443 (and UDP 443 for HTTP/3, optional).
- Node.js is only needed locally if you want to run the project outside Docker; the container uses Node 22.

## Setup

1. Copy `.env.production.example` to `.env.production` in the project root.
2. Set `APP_DOMAIN` and `APP_USER`.
3. Generate a password hash:

   ```sh
   docker run --rm caddy:2 caddy hash-password --plaintext 'YOUR_LONG_UNIQUE_PASSWORD'
   ```

   Put the returned hash in `APP_PASSWORD_HASH`. Do not put the plaintext password in the file.

4. Put your Gemini key in `GEMINI_API_KEY` in `.env.production`. Do not commit this file or expose the key in frontend variables.
5. Start the service:

   ```sh
   docker compose up -d --build
   ```

6. Check status and logs:

   ```sh
   docker compose ps
   docker compose logs -f app caddy
   ```

7. Open `https://YOUR_DOMAIN`. The browser will ask for the configured username and password.

## Important current application limitations

- The app stores favorites and the virtual portfolio in browser `localStorage`. They do not automatically synchronize between phone and computer, and browser data is not backed up by the server.
- Push notifications and price alarms are intentionally not included in v5.
- The directional score is a transparent indicator-alignment score, not a calibrated probability or a guaranteed price prediction.
- Market quotes currently come from Yahoo Finance, not an official/licensed Borsa İstanbul real-time feed. A licensed provider integration requires a provider account, API specification, and permission.
- Docker files are deployment scaffolding; a successful production build and live deployment have not been verified in this environment because package installation and external network access were unavailable.

## Operations

- Update: `docker compose up -d --build`
- Stop: `docker compose down`
- View logs: `docker compose logs -f`
- Caddy certificate/config data is stored in named Docker volumes `caddy_data` and `caddy_config`.
- Back up the `.env.production` file securely and keep it out of source control.
