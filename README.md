# Neon Salvage

A responsive neon arcade browser game that can be installed as a PWA on supported mobile devices and played in desktop browsers.

## Development

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

## Controls

- Desktop: Left/Right arrow keys or A/D
- Mobile: On-screen left/right buttons
- Collect yellow salvage cores and avoid pink hazards.

## Production build

```sh
npm run build
npm run preview
```

# Neon Salvage Arena

An original 3D neon car-soccer browser game built with Three.js, Cannon physics, and PeerJS.

## Play locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

## Controls

- Desktop: WASD or arrow keys to drive; Shift or Space to boost
- Mobile: On-screen steering and boost controls
- Solo mode: Play against an arcade opponent
- Online mode: Host a room and share the room link, or join with a room code

## Publish on GitHub Pages

1. Push this repository to GitHub on the `main` branch.
2. Open **Settings → Pages**.
3. Set **Source** to **GitHub Actions**.
4. The included workflow publishes the PWA automatically after every push.

PeerJS uses public signaling infrastructure. Gameplay traffic is peer-to-peer; no dedicated game server is included yet.

## Production build

```sh
npm run build
npm run preview
```
