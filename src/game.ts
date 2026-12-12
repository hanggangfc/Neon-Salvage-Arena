import './style.css';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomPeer, type RoomConnection } from './room-transport';

const arena = document.querySelector<HTMLDivElement>('#arena')!;
const app = document.querySelector<HTMLElement>('#app')!;
const lobby = document.querySelector<HTMLElement>('#lobby')!;
const statusEl = document.querySelector<HTMLElement>('#connection-status')!;
const playerNameInput = document.querySelector<HTMLInputElement>('#player-name')!;
const roomLobby = document.querySelector<HTMLElement>('#room-lobby')!;
const playerList = document.querySelector<HTMLOListElement>('#player-list')!;
const playerCountEl = document.querySelector<HTMLElement>('#player-count')!;
const roomTitleEl = document.querySelector<HTMLElement>('#room-title')!;
const durationSelect = document.querySelector<HTMLSelectElement>('#game-duration')!;
const startOnlineButton = document.querySelector<HTMLButtonElement>('#start-online-button')!;
const blueScoreEl = document.querySelector<HTMLElement>('#blue-score')!;
const orangeScoreEl = document.querySelector<HTMLElement>('#orange-score')!;
const bluePlayerLabel = document.querySelector<HTMLElement>('#blue-player-label')!;
const orangePlayerLabel = document.querySelector<HTMLElement>('#orange-player-label')!;
const clockEl = document.querySelector<HTMLElement>('#clock')!;
const matchStatusEl = document.querySelector<HTMLElement>('#match-status')!;
const pauseButton = document.querySelector<HTMLButtonElement>('#pause-button')!;
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')!;
const resumeButton = document.querySelector<HTMLButtonElement>('#resume-button')!;
const endOverlay = document.querySelector<HTMLElement>('#end-overlay')!;
const endTitle = document.querySelector<HTMLElement>('#end-title')!;
const endScore = document.querySelector<HTMLElement>('#end-score')!;
const returnToLobbyButton = document.querySelector<HTMLButtonElement>('#return-to-lobby')!;
const musicButtons = [
  document.querySelector<HTMLButtonElement>('#music-toggle')!,
  document.querySelector<HTMLButtonElement>('#pause-music-toggle')!
];

const scene = new THREE.Scene();
scene.background = new THREE.Color('#09051a');
scene.fog = new THREE.FogExp2('#09051a', 0.018);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 250);
const isTouchDevice = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouchDevice ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !isTouchDevice;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
arena.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight('#8fdcff', '#17102d', 2));
const sun = new THREE.DirectionalLight('#ffffff', 3);
sun.position.set(-10, 24, 12);
sun.castShadow = !isTouchDevice;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -14, 0) });
world.allowSleep = false;
world.broadphase = new CANNON.SAPBroadphase(world);

const ballPhysicsMaterial = new CANNON.Material('ball');
const arenaPhysicsMaterial = new CANNON.Material('arena');
world.addContactMaterial(new CANNON.ContactMaterial(ballPhysicsMaterial, arenaPhysicsMaterial, {
  friction: .25,
  restitution: .82
}));

const floorBody = new CANNON.Body({ mass: 0, material: arenaPhysicsMaterial, shape: new CANNON.Plane() });
floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(floorBody);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(38, 24), new THREE.MeshStandardMaterial({ color: '#18124a', roughness: .42, metalness: .35 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(38, 38, '#48f7ff', '#2d2473');
grid.position.y = .012;
scene.add(grid);

function addWall(x: number, z: number, width: number, depth: number) {
  const body = new CANNON.Body({ mass: 0, material: arenaPhysicsMaterial, shape: new CANNON.Box(new CANNON.Vec3(width / 2, 2.2, depth / 2)) });
  body.position.set(x, 2.2, z);
  world.addBody(body);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 4.4, depth), new THREE.MeshStandardMaterial({ color: '#29206c', emissive: '#19144e', metalness: .7, roughness: .25 }));
  mesh.position.copy(body.position as unknown as THREE.Vector3);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

addWall(0, -12.2, 38, .8);
addWall(0, 12.2, 38, .8);

// Leave the center 8.4 units open on each end wall for one goal per team.
addWall(-19.2, -8.2, .8, 7.8);
addWall(-19.2, 8.2, .8, 7.8);
addWall(19.2, -8.2, .8, 7.8);
addWall(19.2, 8.2, .8, 7.8);

for (const side of [-1, 1]) {
  const postMaterial = new THREE.MeshStandardMaterial({
    color: side < 0 ? '#48f7ff' : '#ff9d35',
    emissive: side < 0 ? '#48f7ff' : '#ff6a00',
    emissiveIntensity: 1.8
  });
  for (const z of [-4.2, 4.2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 4.5, 16), postMaterial);
    post.position.set(side * 18.9, 2.25, z);
    post.castShadow = true;
    scene.add(post);
  }
}

const goalMaterial = new THREE.MeshStandardMaterial({ color: '#48f7ff', emissive: '#48f7ff', emissiveIntensity: 1.4, transparent: true, opacity: .25, side: THREE.DoubleSide });
const orangeGoalMaterial = new THREE.MeshStandardMaterial({ color: '#ff9d35', emissive: '#ff6a00', emissiveIntensity: 1.4, transparent: true, opacity: .25, side: THREE.DoubleSide });
for (const side of [-1, 1]) {
  const goal = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 4), side < 0 ? goalMaterial : orangeGoalMaterial);
  goal.position.set(side * 19.0, 2, 0);
  goal.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  scene.add(goal);
  // Goal net back and crossbar keep the ball inside the physical arena.
  addWall(side * 21.2, 0, .35, 8.4);
  const crossbar = new THREE.Mesh(
    new THREE.BoxGeometry(.55, .35, 8.8),
    new THREE.MeshStandardMaterial({ color: side < 0 ? '#48f7ff' : '#ff9d35', emissive: side < 0 ? '#48f7ff' : '#ff6a00', emissiveIntensity: 1.8 })
  );
  crossbar.position.set(side * 19.1, 4.55, 0);
  crossbar.castShadow = true;
  scene.add(crossbar);
}

function makeCar(color: number): { mesh: THREE.Group; body: CANNON.Body } {
  const mesh = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: .5, roughness: .18, emissive: color, emissiveIntensity: .14 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, .65, 4.2), paint);
  chassis.position.y = .65;
  chassis.castShadow = true;
  mesh.add(chassis);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, .65, 1.9), new THREE.MeshStandardMaterial({ color: '#0b1430', metalness: .8, roughness: .12 }));
  cabin.position.set(0, 1.25, -.25);
  cabin.castShadow = true;
  mesh.add(cabin);
  for (const x of [-1.05, 1.05]) {
    for (const z of [-1.35, 1.35]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.52, .52, .38, 16), new THREE.MeshStandardMaterial({ color: '#070713', roughness: .7 }));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, .48, z);
      mesh.add(wheel);
    }
  }
  scene.add(mesh);
  const body = new CANNON.Body({ mass: 18, shape: new CANNON.Box(new CANNON.Vec3(1.2, .48, 2.1),), linearDamping: .12, angularDamping: .65 });
  body.position.set(0, 1, -7);
  world.addBody(body);
  return { mesh, body };
}

const player = makeCar(0x48f7ff);
const opponent = makeCar(0xff8a32);
opponent.body.position.set(0, 1, 7);
const blueTeammate = makeCar(0x257dff);
const orangeTeammate = makeCar(0xffb35c);
blueTeammate.mesh.visible = false;
blueTeammate.body.collisionResponse = false;
orangeTeammate.mesh.visible = false;
orangeTeammate.body.collisionResponse = false;
const cars = [player, blueTeammate, opponent, orangeTeammate];
const carSpawnPositions: Array<[number, number, number]> = [[0, 1, -7], [-4, 1, -7], [0, 1, 7], [4, 1, 7]];
const activeSlots = [true, false, true, false];
const stuckTimes = [0, 0, 0, 0];

const ballBody = new CANNON.Body({
  mass: 2.8,
  shape: new CANNON.Sphere(1.05),
  linearDamping: .035,
  angularDamping: .08
});
ballBody.material = ballPhysicsMaterial;
ballBody.position.set(0, 1.2, 0);
world.addBody(ballBody);
const ball = new THREE.Mesh(new THREE.SphereGeometry(1.05, 32, 32), new THREE.MeshStandardMaterial({ color: '#fff57a', emissive: '#ffb638', emissiveIntensity: 1.1, metalness: .18, roughness: .22 }));
ball.castShadow = true;
scene.add(ball);

const keys = { left: false, right: false, forward: false, back: false, boost: false };
const input = { forward: 0, turn: 0, boost: false };
let lastInputSentAt = 0;
let receivedSnapshots: Array<{ receivedAt: number; ball: number[]; cars: Array<{ position: number[]; rotation: number[] }> }> = [];
let running = false;
let solo = true;
let paused = false;
let localPaused = false;
let muted = localStorage.getItem('neon-salvage-muted') === 'true';
let blueScore = 0;
let orangeScore = 0;
let matchSeconds = 300;
let goalCooldown = 0;
let peer: RoomPeer | undefined;
let connection: RoomConnection | undefined;
let hostConnections: RoomConnection[] = [];
let isHost = false;
const remoteInputs = Array.from({ length: 4 }, () => ({ forward: 0, turn: 0, boost: false }));
let localSlot = 0;
let roomCode = '';
let roomHostName = 'Host';
let roomPlayers: Array<{ slot: number; name: string }> = [];
let matchDurationMinutes = 5;
let localPlayerName = localStorage.getItem('neon-salvage-player-name') || 'Player';

playerNameInput.value = localPlayerName;

let audioContext: AudioContext | undefined;
let musicGain: GainNode | undefined;
let chordTimer = 0;
const musicOscillators: OscillatorNode[] = [];
const chordProgression = [
  [110, 164.81, 220, 261.63, 329.63], // Am9
  [87.31, 130.81, 174.61, 220, 261.63], // Fmaj7
  [130.81, 196, 261.63, 329.63, 392], // Cmaj9
  [98, 146.83, 196, 246.94, 293.66] // G6
];
const melody = [440, 523.25, 659.25, 587.33, 523.25, 392, 440, 523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440, 392, 0];
let chordIndex = -1;
let beatIndex = 0;
const tempo = 78;
let noiseBuffer: AudioBuffer | undefined;

function playKick(time: number) {
  if (!audioContext || !musicGain) return;
  const oscillator = audioContext.createOscillator();
  const envelope = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(105, time);
  oscillator.frequency.exponentialRampToValueAtTime(48, time + .18);
  envelope.gain.setValueAtTime(.32, time);
  envelope.gain.exponentialRampToValueAtTime(.001, time + .22);
  oscillator.connect(envelope);
  envelope.connect(musicGain);
  oscillator.start(time);
  oscillator.stop(time + .23);
}

function playSoftSnare(time: number) {
  if (!audioContext || !musicGain || !noiseBuffer) return;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const envelope = audioContext.createGain();
  source.buffer = noiseBuffer;
  filter.type = 'bandpass';
  filter.frequency.value = 1450;
  filter.Q.value = .7;
  envelope.gain.setValueAtTime(.075, time);
  envelope.gain.exponentialRampToValueAtTime(.001, time + .16);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(musicGain);
  source.start(time);
  source.stop(time + .17);
}

function playSoftHat(time: number) {
  if (!audioContext || !musicGain || !noiseBuffer) return;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const envelope = audioContext.createGain();
  source.buffer = noiseBuffer;
  filter.type = 'highpass';
  filter.frequency.value = 7200;
  envelope.gain.setValueAtTime(.016, time);
  envelope.gain.exponentialRampToValueAtTime(.001, time + .045);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(musicGain);
  source.start(time);
  source.stop(time + .05);
}

function playSoftNote(frequency: number, time: number) {
  if (!audioContext || !musicGain) return;
  const oscillator = audioContext.createOscillator();
  const filter = audioContext.createBiquadFilter();
  const envelope = audioContext.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  filter.type = 'lowpass';
  filter.frequency.value = 1150;
  envelope.gain.setValueAtTime(.001, time);
  envelope.gain.linearRampToValueAtTime(.035, time + .035);
  envelope.gain.exponentialRampToValueAtTime(.001, time + .48);
  oscillator.connect(filter);
  filter.connect(envelope);
  envelope.connect(musicGain);
  oscillator.start(time);
  oscillator.stop(time + .5);
}

function prepareAmbientMusic() {
  if (muted) return;
  if (audioContext) {
    void audioContext.resume();
    return;
  }
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return;

  audioContext = new AudioContextClass();
  const filter = audioContext.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1250;
  musicGain = audioContext.createGain();
  musicGain.gain.value = 0;
  filter.connect(musicGain);
  musicGain.connect(audioContext.destination);

  const padGains = [.12, .055, .045, .032, .022];
  chordProgression[0].forEach((frequency, index) => {
    const oscillator = audioContext!.createOscillator();
    const voiceGain = audioContext!.createGain();
    oscillator.type = index < 2 ? 'sine' : 'triangle';
    oscillator.frequency.value = frequency;
    oscillator.detune.value = index % 2 === 0 ? -4 : 4;
    voiceGain.gain.value = padGains[index];
    oscillator.connect(voiceGain);
    voiceGain.connect(filter);
    oscillator.start();
    musicOscillators.push(oscillator);
  });

  noiseBuffer = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * .2), audioContext.sampleRate);
  const noise = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noise.length; index++) noise[index] = (Math.random() * 2 - 1) * (1 - index / noise.length * .35);

  const beatLength = 60 / tempo;
  chordTimer = window.setInterval(() => {
    if (!audioContext || audioContext.state === 'closed' || !running || muted || paused || localPaused) return;
    const time = audioContext.currentTime + .025;
    const step = beatIndex % 8;

    if (step === 0) {
      chordIndex = (chordIndex + 1) % chordProgression.length;
      chordProgression[chordIndex].forEach((frequency, index) => {
        musicOscillators[index].frequency.setTargetAtTime(frequency, time, .45);
      });
    }

    if (step === 0 || step === 4) playKick(time);
    if (step === 2 || step === 6) playSoftSnare(time);
    if (step % 2 === 1) playSoftHat(time);

    const note = melody[beatIndex % melody.length];
    if (note && (step === 1 || step === 5 || (step === 3 && beatIndex % 16 === 11))) {
      playSoftNote(note, time);
    }
    beatIndex++;
  }, beatLength * 500);
  void audioContext.resume();
}

function startAmbientMusic() {
  prepareAmbientMusic();
  if (!audioContext || !musicGain) return;
  void audioContext.resume();
  musicGain.gain.setTargetAtTime(muted ? 0 : .28, audioContext.currentTime, .8);
}

function fadeAmbientMusic() {
  if (audioContext && musicGain) musicGain.gain.setTargetAtTime(0, audioContext.currentTime, .5);
}

function updateMusicButtons() {
  musicButtons.forEach(button => {
    button.textContent = muted ? 'LOFI: OFF' : 'LOFI: ON';
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? 'Unmute lo-fi music' : 'Mute lo-fi music');
  });
}

function setMuted(nextMuted: boolean) {
  muted = nextMuted;
  localStorage.setItem('neon-salvage-muted', String(muted));
  updateMusicButtons();
  if (muted) {
    if (audioContext && musicGain) musicGain.gain.setTargetAtTime(0, audioContext.currentTime, .12);
  } else if (running) {
    startAmbientMusic();
  }
}

updateMusicButtons();
musicButtons.forEach(button => button.addEventListener('click', () => setMuted(!muted)));

function bindKey(code: string, down: boolean) {
  const key = code.toLowerCase();
  if (code === 'ArrowLeft' || code === 'KeyA' || key === 'a') keys.left = down;
  if (code === 'ArrowRight' || code === 'KeyD' || key === 'd') keys.right = down;
  if (code === 'ArrowUp' || code === 'KeyW' || key === 'w') keys.forward = down;
  if (code === 'ArrowDown' || code === 'KeyS' || key === 's') keys.back = down;
  if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'Space' || key === ' ') keys.boost = down;
}

function clearInput() {
  keys.left = false;
  keys.right = false;
  keys.forward = false;
  keys.back = false;
  keys.boost = false;
}

function isTextEntryTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (
    target.isContentEditable || target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
  );
}

window.addEventListener('keydown', event => {
  if (isTextEntryTarget(event.target)) return;
  const code = event.code || event.key;
  if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'KeyA' || code === 'KeyD' || code === 'KeyW' || code === 'KeyS' || code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight' || code === ' ' || code.toLowerCase() === 'w' || code.toLowerCase() === 'a' || code.toLowerCase() === 's' || code.toLowerCase() === 'd') {
    event.preventDefault();
  }
  bindKey(code, true);
}, { passive: false });

window.addEventListener('keyup', event => {
  if (isTextEntryTarget(event.target)) return;
  const code = event.code || event.key;
  bindKey(code, false);
  if (code === ' ' || code === 'Space') keys.boost = false;
}, { passive: false });

window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInput();
    if (running && !paused && !localPaused) togglePause();
  }
});
window.addEventListener('pointerdown', () => {
  window.focus();
  if (running) startAmbientMusic();
}, { passive: true });

function bindTouchControl(id: string, key: keyof typeof keys) {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`)!;
  const release = (event: PointerEvent) => {
    keys[key] = false;
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
  };

  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    keys[key] = true;
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', () => { keys[key] = false; });
  button.addEventListener('contextmenu', event => event.preventDefault());
}

bindTouchControl('left-button', 'left');
bindTouchControl('right-button', 'right');
bindTouchControl('forward-button', 'forward');
bindTouchControl('back-button', 'back');
bindTouchControl('boost-button', 'boost');

function updatePauseUI() {
  const isPaused = paused || localPaused;
  pauseOverlay.classList.toggle('hidden', !isPaused);
  pauseButton.hidden = !running;
  pauseButton.disabled = paused && !solo && !isHost && !localPaused;
  pauseButton.setAttribute('aria-pressed', String(isPaused));
  pauseButton.setAttribute('aria-label', paused && !solo && !isHost ? 'Match paused by host' : isPaused ? 'Resume match' : 'Pause match');
  pauseButton.textContent = paused && !solo && !isHost && !localPaused ? '…' : isPaused ? '▶' : 'Ⅱ';
  if (paused && !solo && !isHost && !localPaused) {
    resumeButton.textContent = 'WAITING FOR HOST';
    resumeButton.disabled = true;
  } else {
    resumeButton.textContent = localPaused ? 'RESUME VIEW' : 'RESUME MATCH';
    resumeButton.disabled = false;
  }
}

function togglePause() {
  if (!running) return;
  if (solo || isHost) {
    paused = !paused;
    if (paused) remoteInputs.forEach(remote => { remote.forward = 0; remote.turn = 0; remote.boost = false; });
  } else {
    localPaused = !localPaused;
  }
  if (paused || localPaused) clearInput();
  updatePauseUI();
}

function showMatchEnd() {
  running = false;
  paused = false;
  localPaused = false;
  app.classList.remove('in-match');
  endOverlay.classList.remove('hidden');
  endTitle.textContent = blueScore === orangeScore ? 'IT’S A DRAW' : blueScore > orangeScore ? 'BLUE WINS' : 'ORANGE WINS';
  endScore.textContent = `${blueScore} — ${orangeScore}`;
  returnToLobbyButton.disabled = !solo && !isHost;
  returnToLobbyButton.textContent = solo ? 'PLAY AGAIN' : isHost ? 'RETURN TO ROOM' : 'WAIT FOR HOST';
  fadeAmbientMusic();
  updatePauseUI();
}

returnToLobbyButton.addEventListener('click', () => {
  if (solo) {
    blueScore = 0;
    orangeScore = 0;
    matchSeconds = 300;
    timerAccumulator = 0;
    blueScoreEl.textContent = '0';
    orangeScoreEl.textContent = '0';
    clockEl.textContent = '5:00';
    ballBody.position.set(0, 1.2, 0);
    ballBody.velocity.setZero();
    ballBody.angularVelocity.setZero();
    resetCar(0);
    resetCar(2);
    startMatch();
    return;
  }
  if (!isHost || !running && endOverlay.classList.contains('hidden')) return;
  running = false;
  paused = false;
  localPaused = false;
  app.classList.remove('in-match');
  endOverlay.classList.add('hidden');
  lobby.classList.remove('hidden');
  matchStatusEl.textContent = 'ROOM LOBBY';
  hostConnections.forEach(conn => { if (conn.open) conn.send({ type: 'lobby-reset' }); });
  updatePauseUI();
});

pauseButton.addEventListener('click', togglePause);
resumeButton.addEventListener('click', () => {
  if (!running) return;
  if (solo || isHost) paused = false;
  else localPaused = false;
  updatePauseUI();
});

window.addEventListener('keydown', event => {
  if (isTextEntryTarget(event.target)) return;
  if (event.code === 'Escape' || event.code === 'KeyP') {
    event.preventDefault();
    if (!event.repeat) togglePause();
  }
});

function startMatch() {
  lobby.classList.add('hidden');
  app.classList.add('in-match');
  endOverlay.classList.add('hidden');
  running = true;
  paused = false;
  localPaused = false;
  matchStatusEl.textContent = solo ? 'SOLO ARENA' : isHost ? 'HOSTED MATCH' : 'CONNECTED MATCH';
  startAmbientMusic();
  updatePauseUI();
}

document.querySelector<HTMLButtonElement>('#solo-button')!.addEventListener('click', () => {
  solo = true;
  setActivePlayers([{ slot: 0, name: 'BLUE' }, { slot: 2, name: 'ORANGE' }]);
  startMatch();
});

const roomCodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let roomInviteLink = '';
let connectionTimeout: number | undefined;

function randomRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, byte => roomCodeAlphabet[byte & 31]).join('');
}

function sanitizePlayerName(name: unknown) {
  if (typeof name !== 'string') return 'Player';
  return name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) || 'Player';
}

function readLocalPlayerName() {
  localPlayerName = sanitizePlayerName(playerNameInput.value);
  playerNameInput.value = localPlayerName;
  localStorage.setItem('neon-salvage-player-name', localPlayerName);
  return localPlayerName;
}

function setActivePlayers(players: Array<{ slot: number; name: string }>) {
  const previouslyActive = activeSlots.slice();
  activeSlots.fill(false);
  players.forEach(({ slot }) => {
    if (slot >= 0 && slot < cars.length) activeSlots[slot] = true;
  });
  if (solo) {
    activeSlots[0] = true;
    activeSlots[2] = true;
  }
  cars.forEach((car, slot) => {
    car.mesh.visible = activeSlots[slot];
    car.body.collisionResponse = activeSlots[slot];
    if (activeSlots[slot] && !previouslyActive[slot]) {
      resetCar(slot);
    } else if (!activeSlots[slot]) {
      car.body.velocity.setZero();
      car.body.angularVelocity.setZero();
      car.body.position.set(0, -100, 0);
      car.body.sleep();
    }
  });
  if (isHost) localSlot = 0;
  else if (connection?.playerSlot !== undefined) localSlot = connection.playerSlot;

  const blueNames = players.filter(player => player.slot < 2).map(player => player.name);
  const orangeNames = players.filter(player => player.slot >= 2).map(player => player.name);
  bluePlayerLabel.textContent = blueNames.join(' + ') || 'BLUE';
  orangePlayerLabel.textContent = orangeNames.join(' + ') || 'ORANGE';
}

function updateRoomLobby() {
  lobby.classList.toggle('room-active', Boolean(roomCode));
  roomLobby.hidden = !roomCode;
  if (!roomCode) {
    bluePlayerLabel.textContent = 'BLUE';
    orangePlayerLabel.textContent = 'ORANGE';
    return;
  }

  setActivePlayers(roomPlayers);
  roomTitleEl.textContent = `${isHost ? 'HOST ROOM' : 'JOINED ROOM'} · ${roomCode}`;
  durationSelect.value = String(matchDurationMinutes);
  durationSelect.disabled = !isHost;
  startOnlineButton.hidden = !isHost;
  startOnlineButton.disabled = roomPlayers.length < 2 || hostConnections.filter(conn => conn.open).length < roomPlayers.length - 1;
  startOnlineButton.textContent = startOnlineButton.disabled ? 'WAITING FOR FRIENDS' : 'START MATCH';
  document.querySelector<HTMLButtonElement>('#copy-room-link')!.hidden = !isHost || !roomInviteLink;

  const rows: Array<{ name: string; tag: string; className: string }> = roomPlayers
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map(player => ({
      name: player.name,
      tag: player.slot === 0 ? 'HOST' : !isHost && player.slot === localSlot ? 'YOU' : 'PLAYER',
      className: player.slot < 2 ? 'host-player' : 'guest-player'
    }));
  playerList.replaceChildren();
  for (const row of rows) {
    const item = document.createElement('li');
    item.className = row.className;
    const name = document.createElement('span');
    name.textContent = row.name;
    const role = document.createElement('span');
    role.textContent = row.tag;
    item.append(name, role);
    playerList.append(item);
  }
  for (let waitingIndex = roomPlayers.length; waitingIndex < 4; waitingIndex++) {
    const waiting = document.createElement('li');
    waiting.className = 'waiting-player';
    waiting.textContent = 'Waiting for a friend…';
    playerList.append(waiting);
  }
  playerCountEl.textContent = `${roomPlayers.length}/4`;
}

function sendLobbyState() {
  const lobbyState = {
    type: 'lobby-state', players: roomPlayers, durationMinutes: matchDurationMinutes
  };
  hostConnections.forEach(activeConnection => {
    if (activeConnection.open) activeConnection.send(lobbyState);
  });
}

playerNameInput.addEventListener('change', readLocalPlayerName);

function hostMatch() {
  prepareAmbientMusic();
  solo = false;
  isHost = true;
  hostConnections = [];
  connection = undefined;
  roomCode = randomRoomCode();
  roomInviteLink = '';
  roomHostName = readLocalPlayerName();
  roomPlayers = [{ slot: 0, name: roomHostName }];
  remoteInputs.forEach(remote => { remote.forward = 0; remote.turn = 0; remote.boost = false; });
  matchDurationMinutes = Number(durationSelect.value) || 5;
  const code = roomCode;
  let hostFailed = false;
  statusEl.textContent = 'Creating your room…';
  playerNameInput.disabled = true;
  document.querySelector<HTMLButtonElement>('#host-button')!.disabled = true;
  document.querySelector<HTMLButtonElement>('#copy-room-link')!.hidden = true;
  updateRoomLobby();
  peer = new RoomPeer(`neon-salvage-${code}`);
  connectionTimeout = window.setTimeout(() => {
    hostFailed = true;
    peer?.destroy();
    document.querySelector<HTMLButtonElement>('#host-button')!.disabled = false;
    playerNameInput.disabled = false;
    roomCode = '';
    updateRoomLobby();
    statusEl.textContent = 'Could not reach the room service. Check your internet connection and try again.';
  }, 90000);
  peer.on('open', () => {
    if (hostFailed) return;
    if (connectionTimeout) window.clearTimeout(connectionTimeout);
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('room', code);
    roomInviteLink = url.href;
    document.querySelector<HTMLButtonElement>('#copy-room-link')!.hidden = false;
    statusEl.textContent = `ROOM CODE: ${code} — Share the invite link or code. Friends need the published HTTPS game URL.`;
    updateRoomLobby();
  });
  peer.on('connection', conn => {
    if (hostConnections.length >= 3 || conn.playerSlot === undefined) {
      conn.close();
      statusEl.textContent = `ROOM ${code} — Room is full`;
      return;
    }
    hostConnections.push(conn);
    conn.on('open', () => {
      statusEl.textContent = `ROOM ${code} — Player ${roomPlayers.length + 1} connected; waiting for their name…`;
      sendLobbyState();
      updateRoomLobby();
    });
    conn.on('close', () => {
      hostConnections = hostConnections.filter(active => active !== conn);
      const slot = conn.playerSlot;
      if (slot !== undefined) {
        roomPlayers = roomPlayers.filter(player => player.slot !== slot);
        remoteInputs[slot] = { forward: 0, turn: 0, boost: false };
      }
      statusEl.textContent = `ROOM ${code} — A player disconnected. The party slot is open again.`;
      updateRoomLobby();
      sendLobbyState();
    });
    conn.on('error', error => { statusEl.textContent = `Player connection failed: ${error.type}. Try joining again.`; });
    conn.on('data', data => {
      const payload = data as { type?: string; name?: string; input?: typeof remoteInputs[number] };
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
      const slot = conn.playerSlot;
      if (slot === undefined) return;
      if (payload.type === 'hello') {
        roomPlayers = roomPlayers.filter(player => player.slot !== slot);
        roomPlayers.push({ slot, name: sanitizePlayerName(payload.name) });
        statusEl.textContent = `ROOM ${code} — ${sanitizePlayerName(payload.name)} joined the party`;
        updateRoomLobby();
        sendLobbyState();
        if (running) {
          conn.send({ type: 'match-start', minutes: matchDurationMinutes });
          broadcastSnapshot();
        }
      } else if (payload.type === 'input' && payload.input) {
        remoteInputs[slot] = {
          forward: THREE.MathUtils.clamp(Number(payload.input.forward) || 0, -1, 1),
          turn: THREE.MathUtils.clamp(Number(payload.input.turn) || 0, -1, 1),
          boost: Boolean(payload.input.boost)
        };
      } else if (payload.type === 'reset' && running && !paused) {
        resetCar(slot);
      }
    });
  });
  peer.on('disconnected', () => {
    running = false;
    paused = false;
    localPaused = false;
    clearInput();
    fadeAmbientMusic();
    hostConnections = [];
    roomPlayers = [];
    roomCode = '';
    roomInviteLink = '';
    playerNameInput.disabled = false;
    updatePauseUI();
    lobby.classList.remove('hidden');
    updateRoomLobby();
    statusEl.textContent = `ROOM ${code} — Multiplayer server connection lost. Create a new room to continue.`;
    document.querySelector<HTMLButtonElement>('#host-button')!.disabled = false;
  });
  peer.on('error', error => {
    if (connectionTimeout) window.clearTimeout(connectionTimeout);
    peer?.destroy();
    statusEl.textContent = error.type === 'server-not-configured'
      ? 'Online server is not configured for this build. Deploy server/multiplayer.js and set GAME_SERVER_URL in GitHub repository variables.'
      : `Could not create room (${error.type}). Check the multiplayer server and try again.`;
    document.querySelector<HTMLButtonElement>('#host-button')!.disabled = false;
    playerNameInput.disabled = false;
    roomCode = '';
    updateRoomLobby();
  });
}

function joinMatch(code: string) {
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    statusEl.textContent = 'Enter the 8-character room code from the host.';
    return;
  }
  prepareAmbientMusic();
  solo = false;
  isHost = false;
  roomCode = code;
  roomHostName = 'Host';
  roomPlayers = [{ slot: 0, name: roomHostName }];
  readLocalPlayerName();
  playerNameInput.disabled = true;
  updateRoomLobby();
  statusEl.textContent = `Connecting to room ${code}…`;
  document.querySelector<HTMLButtonElement>('#join-button')!.disabled = true;
  let failed = false;
  const failJoin = (message: string) => {
    if (failed) return;
    failed = true;
    if (connectionTimeout) window.clearTimeout(connectionTimeout);
    document.querySelector<HTMLButtonElement>('#join-button')!.disabled = false;
    connection?.close();
    peer?.destroy();
    roomCode = '';
    playerNameInput.disabled = false;
    updateRoomLobby();
    statusEl.textContent = message;
  };
  peer = new RoomPeer(undefined, `neon-salvage-${code}`);
  connectionTimeout = window.setTimeout(() => {
    failJoin('Could not reach the multiplayer server after several retries. Check the server and try again.');
  }, 90000);
  peer.on('open', () => {
    if (connectionTimeout) window.clearTimeout(connectionTimeout);
    connection = peer!.connect(`neon-salvage-${code}`, { reliable: true });
    connectionTimeout = window.setTimeout(() => {
      failJoin('Could not reach that room. Check the code, ask the host to keep the room open, and retry.');
    }, 90000);
    connection.on('open', () => {
      if (connectionTimeout) window.clearTimeout(connectionTimeout);
      localSlot = connection!.playerSlot ?? 2;
      document.querySelector<HTMLButtonElement>('#join-button')!.disabled = false;
      connection!.send({ type: 'hello', name: localPlayerName });
      statusEl.textContent = 'Connected to the room — waiting for the host to start';
      updateRoomLobby();
    });
    connection.on('data', data => {
      const payload = data as {
        type?: string;
        players?: Array<{ slot: number; name: string }>;
        durationMinutes?: number;
        ball?: number[];
        cars?: Array<{ position: number[]; rotation: number[] }>;
        activeSlots?: number[];
        blue?: number;
        orange?: number;
        time?: number;
        paused?: boolean;
        minutes?: number;
      };
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
      if (payload.type === 'lobby-state') {
        roomPlayers = (Array.isArray(payload.players) ? payload.players : []).filter(player => player && typeof player === 'object').map(player => ({
          slot: player.slot,
          name: sanitizePlayerName(player.name)
        }));
        if (!roomPlayers.some(player => player.slot === 0)) roomPlayers.unshift({ slot: 0, name: 'Host' });
        matchDurationMinutes = Math.min(15, Math.max(2, Number(payload.durationMinutes) || 5));
        updateRoomLobby();
        return;
      }
      if (payload.type === 'lobby-reset') {
        running = false;
        paused = false;
        localPaused = false;
        receivedSnapshots = [];
        clearInput();
        fadeAmbientMusic();
        app.classList.remove('in-match');
        lobby.classList.remove('hidden');
        matchStatusEl.textContent = 'ROOM LOBBY';
        returnToLobbyButton.disabled = true;
        returnToLobbyButton.textContent = 'WAITING FOR HOST';
        return;
      }
      if (payload.type === 'match-start') {
        matchDurationMinutes = Math.min(15, Math.max(2, Number(payload.minutes) || 5));
        matchSeconds = matchDurationMinutes * 60;
        timerAccumulator = 0;
        blueScore = 0;
        orangeScore = 0;
        blueScoreEl.textContent = '0';
        orangeScoreEl.textContent = '0';
        clockEl.textContent = `${matchDurationMinutes}:00`;
        setActivePlayers(roomPlayers);
        resetKickoff();
        receivedSnapshots = [];
        startMatch();
        return;
      }
      if (payload.type !== 'snapshot' || !payload.ball || !payload.cars) return;
      receivedSnapshots.push({ receivedAt: performance.now(), ball: payload.ball, cars: payload.cars });
      if (receivedSnapshots.length > 8) receivedSnapshots.shift();
      if (payload.activeSlots) {
        cars.forEach((car, slot) => {
          activeSlots[slot] = payload.activeSlots!.includes(slot);
          car.mesh.visible = activeSlots[slot];
          car.body.collisionResponse = activeSlots[slot];
        });
      }
      blueScore = payload.blue ?? blueScore;
      orangeScore = payload.orange ?? orangeScore;
      matchSeconds = payload.time ?? matchSeconds;
      paused = payload.paused ?? paused;
      updatePauseUI();
      blueScoreEl.textContent = String(blueScore);
      orangeScoreEl.textContent = String(orangeScore);
      clockEl.textContent = `${Math.floor(matchSeconds / 60)}:${String(matchSeconds % 60).padStart(2, '0')}`;
      if (matchSeconds === 0) {
        showMatchEnd();
      }
    });
    connection.on('close', () => {
      if (connectionTimeout) window.clearTimeout(connectionTimeout);
      running = false;
      paused = false;
      localPaused = false;
      clearInput();
      fadeAmbientMusic();
      updatePauseUI();
      lobby.classList.remove('hidden');
      statusEl.textContent = 'Disconnected from host. Rejoin to play.';
      document.querySelector<HTMLButtonElement>('#join-button')!.disabled = false;
      playerNameInput.disabled = false;
      roomCode = '';
      updateRoomLobby();
    });
    connection.on('error', error => failJoin(`Could not connect (${error.type}). Ask the host to create a fresh room and try again.`));
  });
  peer.on('disconnected', () => {
    if (running) return;
    failJoin('Multiplayer server connection lost. Check the server and try again.');
  });
  peer.on('error', error => {
    if (error.type === 'server-not-configured') {
      failJoin('Online server is not configured for this build. Deploy server/multiplayer.js and set GAME_SERVER_URL in GitHub repository variables.');
      return;
    }
    const message = error.type === 'relay-unreachable'
      ? 'Could not reach the multiplayer server. It will retry briefly; check its deployment if it stays offline.'
      : `Could not join (${error.type}). Confirm the room code and try again.`;
    failJoin(message);
  });
}

document.querySelector<HTMLButtonElement>('#host-button')!.addEventListener('click', hostMatch);
document.querySelector<HTMLButtonElement>('#join-button')!.addEventListener('click', () => {
  const code = (document.querySelector<HTMLInputElement>('#room-input')!).value.trim().toUpperCase();
  joinMatch(code);
});

durationSelect.addEventListener('change', () => {
  matchDurationMinutes = Math.min(15, Math.max(2, Number(durationSelect.value) || 5));
  updateRoomLobby();
  if (isHost) sendLobbyState();
});

startOnlineButton.addEventListener('click', () => {
  const activeConnections = hostConnections.filter(conn => conn.open);
  if (!isHost || roomPlayers.length < 2 || activeConnections.length < roomPlayers.length - 1 || running) return;
  matchDurationMinutes = Math.min(15, Math.max(2, Number(durationSelect.value) || 5));
  matchSeconds = matchDurationMinutes * 60;
  timerAccumulator = 0;
  blueScore = 0;
  orangeScore = 0;
  blueScoreEl.textContent = '0';
  orangeScoreEl.textContent = '0';
  clockEl.textContent = `${matchDurationMinutes}:00`;
  setActivePlayers(roomPlayers);
  resetKickoff();
  receivedSnapshots = [];
  activeConnections.forEach(activeConnection => activeConnection.send({ type: 'match-start', minutes: matchDurationMinutes }));
  startMatch();
  broadcastSnapshot();
});

document.querySelector<HTMLButtonElement>('#copy-room-link')!.addEventListener('click', async event => {
  const button = event.currentTarget as HTMLButtonElement;
  if (['localhost', '127.0.0.1', '::1'].includes(location.hostname)) {
    statusEl.textContent = 'This localhost link only works on your computer. Share the room code and have your friend open the published HTTPS game.';
    return;
  }
  try {
    await navigator.clipboard.writeText(roomInviteLink);
    button.textContent = 'LINK COPIED';
  } catch {
    statusEl.textContent = `Copy unavailable — share this link manually: ${roomInviteLink}`;
  }
});

const roomFromUrl = new URL(location.href).searchParams.get('room');
if (roomFromUrl) {
  (document.querySelector<HTMLInputElement>('#room-input')!).value = roomFromUrl.toUpperCase();
  if (/^[A-HJ-NP-Z2-9]{8}$/.test(roomFromUrl.toUpperCase())) {
    statusEl.textContent = 'Invite loaded — choose your player name, then press JOIN.';
  }
}

function resetCar(slot: number) {
  const car = cars[slot];
  const spawn = carSpawnPositions[slot];
  car.body.wakeUp();
  car.body.position.set(spawn[0], spawn[1], spawn[2]);
  car.body.velocity.setZero();
  car.body.angularVelocity.setZero();
  car.body.quaternion.set(0, 0, 0, 1);
  stuckTimes[slot] = 0;
}

function resetKickoff() {
  goalCooldown = 0;
  ballBody.position.set(0, 1.2, 0);
  ballBody.velocity.setZero();
  ballBody.angularVelocity.setZero();
  cars.forEach((_car, slot) => { if (activeSlots[slot]) resetCar(slot); });
}

function requestCarReset() {
  if (!running) return;
  if (!solo && !isHost) {
    if (connection?.open) connection.send({ type: 'reset' });
    return;
  }
  resetCar(localSlot);
}

function resetPositions(scoringTeam: 'blue' | 'orange') {
  if (goalCooldown > 0) return;
  goalCooldown = 2;
  resetKickoff();
  if (scoringTeam === 'blue') blueScore++; else orangeScore++;
  blueScoreEl.textContent = String(blueScore);
  orangeScoreEl.textContent = String(orangeScore);
}

function drive(body: CANNON.Body, steer: number, throttle: number, boost: boolean, dt: number) {
  body.wakeUp();

  const yawEuler = new CANNON.Vec3();
  body.quaternion.toEuler(yawEuler);
  let yaw = yawEuler.y;

  if (steer !== 0) {
    const steeringSpeed = 3.1 * (throttle === 0 ? .7 : 1);
    yaw -= steer * steeringSpeed * dt;
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
  }

  const forward = new CANNON.Vec3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const speed = boost ? 62 : 34;
  const targetX = forward.x * throttle * speed;
  const targetZ = forward.z * throttle * speed;
  const response = 1 - Math.pow(.0008, dt);
  body.velocity.x += (targetX - body.velocity.x) * response;
  body.velocity.z += (targetZ - body.velocity.z) * response;
  body.angularVelocity.set(0, 0, 0);

  if (throttle === 0) {
    body.velocity.x *= Math.pow(.88, dt * 60);
    body.velocity.z *= Math.pow(.88, dt * 60);
  }
}

function sendRemoteInput(remoteInput: typeof input) {
  const now = performance.now();
  if (!connection?.open || now - lastInputSentAt < 33) return;
  connection.send({ type: 'input', input: remoteInput, slot: localSlot });
  lastInputSentAt = now;
}

function updateVehicle(dt: number) {
  input.forward = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
  input.turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  input.boost = keys.boost;

  if (!solo && !isHost) {
    sendRemoteInput(input);
  } else {
    drive(cars[0].body, input.turn, input.forward, input.boost, dt);
  }

  if (solo) {
    const predictedX = THREE.MathUtils.clamp(ballBody.position.x + ballBody.velocity.x * .42, -17.5, 17.5);
    const predictedZ = THREE.MathUtils.clamp(ballBody.position.z + ballBody.velocity.z * .42, -10.5, 10.5);
    // The bot attacks from behind the ball, but must never camp inside the left goal lane.
    let targetX = THREE.MathUtils.clamp(predictedX + 4.2, -10.5, 15.5);
    let targetZ = predictedZ;

    if (predictedX < -7) {
      targetX = THREE.MathUtils.clamp(predictedX + 6.5, -6.5, 12);
      targetZ = THREE.MathUtils.clamp(predictedZ * .35, -3.8, 3.8);
    }

    if (opponent.body.position.x < -8 && Math.abs(opponent.body.position.z) < 5.2) {
      opponent.body.position.x = -7.8;
      if (opponent.body.velocity.x < 0) opponent.body.velocity.x = 0;
    }

    const botToTargetX = targetX - opponent.body.position.x;
    const botToTargetZ = targetZ - opponent.body.position.z;
    const targetYaw = Math.atan2(-botToTargetX, -botToTargetZ);
    const euler = new CANNON.Vec3();
    opponent.body.quaternion.toEuler(euler);
    let difference = targetYaw - euler.y;
    difference = Math.atan2(Math.sin(difference), Math.cos(difference));

    let throttle = 1;
    if (Math.abs(difference) > 2.25) throttle = -1;

    const botToBall = Math.hypot(ballBody.position.x - opponent.body.position.x, ballBody.position.z - opponent.body.position.z);
    const boost = botToBall > 7 && Math.abs(difference) < .28;
    drive(opponent.body, THREE.MathUtils.clamp(difference * 2.2, -1, 1), throttle, boost, dt);
  } else if (isHost) {
    hostConnections.forEach(conn => {
      const slot = conn.playerSlot;
      if (conn.open && slot !== undefined && activeSlots[slot]) {
        const remote = remoteInputs[slot];
        drive(cars[slot].body, remote.turn, remote.forward, remote.boost, dt);
      }
    });
  }
}

function syncMeshes() {
  if (!solo && !isHost && receivedSnapshots.length) {
    const renderAt = performance.now() - 100;
    while (receivedSnapshots.length > 2 && receivedSnapshots[1].receivedAt <= renderAt) receivedSnapshots.shift();
    const older = receivedSnapshots[0];
    const newer = receivedSnapshots[1] || older;
    const span = newer.receivedAt - older.receivedAt;
    const blend = span > 0 ? THREE.MathUtils.clamp((renderAt - older.receivedAt) / span, 0, 1) : 1;
    ballBody.position.set(
      THREE.MathUtils.lerp(older.ball[0], newer.ball[0], blend),
      THREE.MathUtils.lerp(older.ball[1], newer.ball[1], blend),
      THREE.MathUtils.lerp(older.ball[2], newer.ball[2], blend)
    );
    cars.forEach((car, slot) => {
      const oldState = older.cars[slot];
      const newState = newer.cars[slot] || oldState;
      if (!oldState || !newState) return;
      car.body.position.set(
        THREE.MathUtils.lerp(oldState.position[0], newState.position[0], blend),
        THREE.MathUtils.lerp(oldState.position[1], newState.position[1], blend),
        THREE.MathUtils.lerp(oldState.position[2], newState.position[2], blend)
      );
      const oldRotation = new THREE.Quaternion(...oldState.rotation as [number, number, number, number]);
      const newRotation = new THREE.Quaternion(...newState.rotation as [number, number, number, number]);
      oldRotation.slerp(newRotation, blend);
      car.body.quaternion.set(oldRotation.x, oldRotation.y, oldRotation.z, oldRotation.w);
    });
  }
  cars.forEach(car => {
    car.mesh.position.copy(car.body.position as unknown as THREE.Vector3);
    car.mesh.quaternion.copy(car.body.quaternion as unknown as THREE.Quaternion);
  });
  ball.position.copy(ballBody.position as unknown as THREE.Vector3);
  ball.quaternion.copy(ballBody.quaternion as unknown as THREE.Quaternion);

  const controlledCar = cars[localSlot] || player;
  const carPosition = controlledCar.mesh.position;
  const yawEuler = new CANNON.Vec3();
  controlledCar.body.quaternion.toEuler(yawEuler);
  const yaw = yawEuler.y;

  // Place the camera behind the car and look ahead along its driving direction.
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const portrait = innerHeight > innerWidth;
  const cameraDistance = portrait ? 17 : isTouchDevice ? 14 : 12;
  const cameraHeight = portrait ? 11 : 8;
  const desiredCamera = carPosition.clone()
    .add(forward.clone().multiplyScalar(-cameraDistance))
    .add(new THREE.Vector3(0, cameraHeight, 0));
  desiredCamera.x = THREE.MathUtils.clamp(desiredCamera.x, -24, 24);
  desiredCamera.z = THREE.MathUtils.clamp(desiredCamera.z, -17, 17);
  camera.position.lerp(desiredCamera, .12);
  const lookAt = carPosition.clone().add(forward.multiplyScalar(7)).add(new THREE.Vector3(0, 1, 0));
  camera.lookAt(lookAt);
}

function broadcastSnapshot() {
  if (!isHost) return;
  const snapshot = {
    type: 'snapshot',
    ball: [ballBody.position.x, ballBody.position.y, ballBody.position.z],
    cars: cars.map(car => ({
      position: [car.body.position.x, car.body.position.y, car.body.position.z],
      rotation: [car.body.quaternion.x, car.body.quaternion.y, car.body.quaternion.z, car.body.quaternion.w]
    })),
    activeSlots: activeSlots.flatMap((active, slot) => active ? [slot] : []),
    blue: blueScore,
    orange: orangeScore,
    time: matchSeconds,
    paused
  };
  hostConnections.forEach(conn => {
    if (conn.open) conn.send(snapshot);
  });
}

let lastTime = performance.now();
let timerAccumulator = 0;
let broadcastAccumulator = 0;

function animate(now: number) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, .033);
  lastTime = now;

  if (running) {
    const remoteClient = !solo && !isHost;
    if (paused || localPaused) {
      if (remoteClient) sendRemoteInput({ forward: 0, turn: 0, boost: false });
      if (isHost) {
        broadcastAccumulator += dt;
        if (broadcastAccumulator > .05) {
          broadcastAccumulator = 0;
          broadcastSnapshot();
        }
      }
      syncMeshes();
      renderer.render(scene, camera);
      return;
    }

    goalCooldown = Math.max(0, goalCooldown - dt);
    updateVehicle(dt);
    if (!remoteClient) world.step(1 / 60, dt, 3);

    if (remoteClient) {
      // The host owns the simulation; clients send input and render received snapshots.
      syncMeshes();
      renderer.render(scene, camera);
      return;
    }

    timerAccumulator += dt;
    if (timerAccumulator >= 1) {
      timerAccumulator -= 1;
      matchSeconds = Math.max(0, matchSeconds - 1);
      clockEl.textContent = `${Math.floor(matchSeconds / 60)}:${String(matchSeconds % 60).padStart(2, '0')}`;
    }

    if (goalCooldown === 0) {
      if (ballBody.position.y < 3.5 && ballBody.position.x < -18.2 && Math.abs(ballBody.position.z) < 4.2) resetPositions('orange');
      if (ballBody.position.y < 3.5 && ballBody.position.x > 18.2 && Math.abs(ballBody.position.z) < 4.2) resetPositions('blue');
    }

    // Hard arena containment prevents runaway bodies and frame crashes.
    if (![ballBody.position.x, ballBody.position.y, ballBody.position.z].every(Number.isFinite)) {
      ballBody.position.set(0, 1.2, 0);
      ballBody.velocity.setZero();
      ballBody.angularVelocity.setZero();
    }
    ballBody.position.x = THREE.MathUtils.clamp(ballBody.position.x, -19.1, 19.1);
    ballBody.position.z = THREE.MathUtils.clamp(ballBody.position.z, -11.15, 11.15);
    ballBody.position.y = THREE.MathUtils.clamp(ballBody.position.y, 1.05, 9);

    if (Math.abs(ballBody.position.x) > 18.05 && Math.abs(ballBody.position.z) > 4.35) {
      ballBody.position.x = THREE.MathUtils.clamp(ballBody.position.x, -18.05, 18.05);
      ballBody.velocity.x *= -.35;
    }
    if (Math.abs(ballBody.position.z) >= 11.05) ballBody.velocity.z *= -.45;

    const ballSpeed = ballBody.velocity.length();
    if (ballSpeed > 48) ballBody.velocity.scale(48 / ballSpeed, ballBody.velocity);

    cars.forEach((car, slot) => {
      if (!activeSlots[slot]) return;
      const body = car.body;
      const outsideArena = Math.abs(body.position.x) > 22 || Math.abs(body.position.z) > 15 || body.position.y < -2;
      const localInput = slot === 0 ? input : remoteInputs[slot];
      const isBot = solo && slot === 2;
      const attempting = isBot || localInput.forward !== 0 || localInput.turn !== 0 || localInput.boost;
      const speed = body.velocity.length();
      stuckTimes[slot] = attempting && speed < 1.2 ? stuckTimes[slot] + dt : 0;
      const stuckLimit = isBot ? 2.5 : 1.5;
      if (outsideArena || body.position.y > 3 || body.position.y < -1.5 || stuckTimes[slot] > stuckLimit) resetCar(slot);
    });

    if (matchSeconds === 0) {
      showMatchEnd();
    }

    broadcastAccumulator += dt;
    if (broadcastAccumulator > .05) {
      broadcastAccumulator = 0;
      broadcastSnapshot();
    }
  }

  syncMeshes();
  renderer.render(scene, camera);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerHeight > innerWidth ? 68 : isTouchDevice ? 60 : 55;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, isTouchDevice ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(animate);

window.addEventListener('keydown', event => {
  if (!isTextEntryTarget(event.target) && event.code === 'KeyR') {
    requestCarReset();
  }
});

document.querySelector<HTMLButtonElement>('#reset-button')!.addEventListener('click', () => {
  requestCarReset();
});

matchStatusEl.textContent = 'READY TO PLAY';
