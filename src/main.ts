import './style.css';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ctx = canvas.getContext('2d')!;
const scoreEl = document.querySelector<HTMLElement>('#score')!;
const bestEl = document.querySelector<HTMLElement>('#best')!;
const startScreen = document.querySelector<HTMLElement>('#start-screen')!;
const gameOverScreen = document.querySelector<HTMLElement>('#game-over')!;
const finalScoreEl = document.querySelector<HTMLElement>('#final-score')!;

interface FallingObject { x: number; y: number; size: number; speed: number; type: 'core' | 'hazard'; spin: number }

let width = 0;
let height = 0;
let playerX = 0;
let playerY = 0;
let score = 0;
let best = Number(localStorage.getItem('neon-salvage-best') ?? 0);
let objects: FallingObject[] = [];
let stars: { x: number; y: number; size: number; speed: number }[] = [];
let running = false;
let lastTime = 0;
let spawnTimer = 0;
let keyLeft = false;
let keyRight = false;

bestEl.textContent = String(best);

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  playerX = width / 2;
  playerY = height - Math.min(150, height * .18);
  stars = Array.from({ length: Math.round(width * height / 9000) }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    size: Math.random() * 1.8 + .3,
    speed: Math.random() * 35 + 12
  }));
}

function start() {
  score = 0;
  objects = [];
  spawnTimer = 0;
  playerX = width / 2;
  running = true;
  lastTime = performance.now();
  scoreEl.textContent = '0';
  startScreen.classList.add('hidden');
  gameOverScreen.classList.add('hidden');
}

function end() {
  running = false;
  best = Math.max(best, score);
  localStorage.setItem('neon-salvage-best', String(best));
  bestEl.textContent = String(best);
  finalScoreEl.textContent = String(score);
  gameOverScreen.classList.remove('hidden');
}

function spawn() {
  const size = 18 + Math.random() * 10;
  objects.push({
    x: size + Math.random() * (width - size * 2),
    y: -size,
    size,
    speed: 150 + Math.random() * 110 + score * 2,
    type: Math.random() < .68 ? 'core' : 'hazard',
    spin: Math.random() * Math.PI * 2
  });
}

function update(dt: number) {
  const direction = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
  playerX += direction * 360 * dt;
  playerX = Math.max(34, Math.min(width - 34, playerX));

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawn();
    spawnTimer = Math.max(.28, .72 - score * .012);
  }

  stars.forEach(star => {
    star.y += star.speed * dt;
    if (star.y > height) { star.y = -4; star.x = Math.random() * width; }
  });

  for (const object of objects) {
    object.y += object.speed * dt;
    object.spin += dt * 2.5;
    const dx = object.x - playerX;
    const dy = object.y - playerY;
    if (Math.hypot(dx, dy) < object.size + 22) {
      if (object.type === 'core') {
        score += 1;
        scoreEl.textContent = String(score);
        object.y = height + 100;
      } else {
        end();
        return;
      }
    }
  }
  objects = objects.filter(object => object.y < height + 100);
}

function drawShip() {
  ctx.save();
  ctx.translate(playerX, playerY);
  ctx.shadowBlur = 22;
  ctx.shadowColor = '#48f7ff';
  ctx.fillStyle = '#48f7ff';
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(24, 20);
  ctx.lineTo(8, 15);
  ctx.lineTo(0, 27);
  ctx.lineTo(-8, 15);
  ctx.lineTo(-24, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff36ab';
  ctx.fillRect(-5, -12, 10, 22);
  ctx.restore();
}

function drawObject(object: FallingObject) {
  ctx.save();
  ctx.translate(object.x, object.y);
  ctx.rotate(object.spin);
  ctx.shadowBlur = 18;
  if (object.type === 'core') {
    ctx.shadowColor = '#fff57a';
    ctx.fillStyle = '#fff57a';
    ctx.beginPath();
    ctx.moveTo(0, -object.size);
    ctx.lineTo(object.size * .72, 0);
    ctx.lineTo(0, object.size);
    ctx.lineTo(-object.size * .72, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.shadowColor = '#ff36ab';
    ctx.strokeStyle = '#ff36ab';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, object.size * .72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-object.size, 0); ctx.lineTo(object.size, 0);
    ctx.moveTo(0, -object.size); ctx.lineTo(0, object.size);
    ctx.stroke();
  }
  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#09051a';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#bdefff';
  stars.forEach(star => {
    ctx.globalAlpha = .35 + star.size / 3;
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });
  ctx.globalAlpha = 1;
  objects.forEach(drawObject);
  if (running) drawShip();
}

function loop(time: number) {
  const dt = Math.min((time - lastTime) / 1000, .035);
  lastTime = time;
  if (running) update(dt);
  draw();
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
window.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') keyLeft = true;
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') keyRight = true;
});
window.addEventListener('keyup', event => {
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') keyLeft = false;
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') keyRight = false;
});

function bindHold(id: string, side: 'left' | 'right') {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`)!;
  const down = (event: Event) => { event.preventDefault(); if (side === 'left') keyLeft = true; else keyRight = true; };
  const up = () => { if (side === 'left') keyLeft = false; else keyRight = false; };
  button.addEventListener('pointerdown', down);
  button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up);
  button.addEventListener('pointerleave', up);
}

bindHold('left-button', 'left');
bindHold('right-button', 'right');
document.querySelector<HTMLButtonElement>('#start-button')!.addEventListener('click', start);
document.querySelector<HTMLButtonElement>('#restart-button')!.addEventListener('click', start);

resize();
requestAnimationFrame(loop);
