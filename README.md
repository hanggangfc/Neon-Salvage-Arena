# Neon Salvage Arena

A responsive neon car-soccer game for desktop and mobile browsers, built with Three.js, Cannon physics, and PeerJS. It can also be installed as a PWA on supported devices.

## Run locally

Requirements: Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. To create and test a production build:

```sh
npm run build
npm run preview
```

## Controls

- Desktop: WASD or arrow keys to drive; Shift or Space to boost; R or Reset to reposition your car; Escape or P to pause/resume.
- Phone/tablet: Use the left-side steering and right-side throttle controls, plus boost and reset. Tap the pause icon to pause/resume. Landscape gives the widest arena view; portrait remains supported.
- Music is an original synthesized lo-fi cybercore loop with a mellow half-time beat. Use **LOFI: ON/OFF** in the menu or pause screen to mute/unmute it; the choice is remembered on the device. The game has no engine, boost, or collision sound effects.
- Solo: Play against the arena opponent.
- Online: Host a room and share the displayed room link/code, or join with a room code. One guest is supported per room.

Online rooms use PeerJS's public signaling service and peer-to-peer gameplay traffic. Online play requires a network that permits the signaling connection; no dedicated game server or TURN relay is included.

## GitHub Pages

The GitHub Actions workflow in `.github/workflows/deploy.yml` builds and deploys `dist` after pushes to `main`. Enable **Settings → Pages → Source: GitHub Actions** in the repository settings if Pages has not been enabled yet. The workflow can also be started manually from the Actions tab.
