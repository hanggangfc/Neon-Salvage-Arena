# Neon Salvage Arena

A responsive neon car-soccer game for desktop and mobile browsers, built with Three.js, Cannon physics, and a WebSocket room relay. It can also be installed as a PWA on supported devices.

## Run locally

Requirements: Node.js 20 or newer.

```sh
npm install
```

In separate terminals, start the room relay and game:

```sh
npm run multiplayer
npm run dev
```

Open the local URL printed by Vite. To create and test a production build:

```sh
npm run build
npm test
npm run preview
```

## Controls

- Desktop: WASD or arrow keys to drive; Shift or Space to boost; R or Reset to reposition your car; Escape or P to pause/resume.
- Phone/tablet: Use the left-side steering and right-side throttle controls, plus boost and reset. Tap the pause icon to pause/resume. Landscape gives the widest arena view; portrait remains supported.
- Music is an original synthesized lo-fi cybercore loop with a mellow half-time beat. Use **LOFI: ON/OFF** in the menu or pause screen to mute/unmute it; the choice is remembered on the device. The game has no engine, boost, or collision sound effects.
- Solo: Play against the arena opponent.
- Online: Set your player name, host a room, and share the 8-character room code. Friends enter the code and press **JOIN**; an invite link pre-fills the code. A party supports up to four total players (host plus three friends). Matches run as 2v2 when all four join; players are assigned to blue/orange teams as they arrive. The lobby lists all names, the host chooses a 2, 3, 5, 10, or 15 minute match, and the host starts when ready.

Online matches are relayed through this project's WebSocket game server, avoiding browser-to-browser NAT/firewall restrictions and public PeerJS signaling. The server is included at `server/multiplayer.js`; for local play, run `npm run multiplayer` and `npm run dev` in separate terminals. The client retries transient startup failures, throttles control packets, and smooths snapshots. `npm test` exercises four-player rooms, team slots, rejoining, and malformed packets.

### Deploy online multiplayer without a card

GitHub Pages only hosts the game files; it cannot run the multiplayer service. The relay has both a local Node server and a Cloudflare Worker + Durable Objects version. Cloudflare lists Durable Objects on its Free plan with daily usage limits, so you can use the relay without adding a payment card; usage over free limits will be rejected until limits reset.

1. Sign in/create a free Cloudflare account, open **Workers & Pages → Create application → Import a repository**, and select this GitHub repository. Cloudflare detects `wrangler.jsonc`; use `npm ci` as the build command and `npm run relay:deploy` as the deploy command. The first deployment provisions the SQLite-backed `PartyRoom` Durable Object.
2. Copy the new Worker URL, such as `https://neon-salvage-relay.<your-account>.workers.dev`, and use its `wss://` form as the GitHub repository variable `GAME_SERVER_URL` (**Settings → Secrets and variables → Actions → Variables**).
3. Rerun **Deploy Neon Salvage to GitHub Pages**. The workflow verifies the secure relay URL and embeds it in the game build.

For local development, run `npm run multiplayer` and `npm run dev` in separate terminals. Run `npm run relay:check` to validate the Cloudflare Worker bundle. The host must keep the game tab open. No internet service can guarantee 100% uptime, but the relay avoids browser-to-browser NAT/firewall failures.

## GitHub Pages

The GitHub Actions workflow in `.github/workflows/deploy.yml` builds and deploys `dist` after pushes to `main`. Enable **Settings → Pages → Source: GitHub Actions** in the repository settings if Pages has not been enabled yet. The workflow can also be started manually from the Actions tab.
