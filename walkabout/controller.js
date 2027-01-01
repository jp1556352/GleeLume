import { destinations } from './world.mjs';

const $ = id => document.getElementById(id);
let token = new URLSearchParams(location.hash.slice(1)).get('join');
if (token) history.replaceState(null, '', location.pathname + location.search);
try {
  if (token) sessionStorage.setItem('walkaboutPhone',token);
  else token = sessionStorage.getItem('walkaboutPhone');
} catch { /* Pairing still works for the lifetime of the open page. */ }
const backend = window.GLEELUME_CONFIG?.gameServerUrl || location.origin;
let socket, paired = false, tracking = false, baseline = null, lastStep = 0, lastMotion = 0;

for (const place of destinations) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'place'; button.dataset.place = place.id;
  button.innerHTML = `<span class="symbol" aria-hidden="true">${place.icon}</span><strong>${place.name}</strong><small>${place.direction}</small>`;
  button.addEventListener('click', () => {
    if (!paired) return;
    send({ type: 'walk:choose', placeId: place.id });
    document.querySelectorAll('.place').forEach(item => item.classList.toggle('selected', item === button));
  });
  $('choices').append(button);
}
function send(message) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }
function connect() {
  if (!token) { $('status').textContent = 'Scan the QR code on the game screen to connect this phone.'; return; }
  const url = new URL(backend);
  socket = new WebSocket(`${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}/ws`);
  socket.addEventListener('open', () => send({ type: 'walk:pair', token }));
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'walk:paired') { paired = true; $('status').textContent = 'Connected. Choose a place to explore.'; }
    if (message.type === 'walk:update' && paired) {
      $('status').textContent = message.view.paused ? 'Walk paused on the main screen.' : message.view.arrived ? 'Path complete. Explore freely on the main screen.' : 'Connected to the game screen.';
      document.querySelectorAll('.place').forEach(button => button.classList.toggle('selected', button.dataset.place === message.view.placeId));
    }
    if (message.type === 'error') $('status').textContent = message.message;
  });
  socket.addEventListener('close', () => { paired = false; $('status').textContent = 'Connection paused. Reconnecting…'; setTimeout(connect, 1600); });
}
function onMotion(event) {
  const a = event.accelerationIncludingGravity;
  if (!paired || !a || ![a.x, a.y, a.z].every(Number.isFinite)) return;
  lastMotion = performance.now();
  const magnitude = Math.hypot(a.x, a.y, a.z);
  baseline = baseline == null ? magnitude : baseline * .92 + magnitude * .08;
  if (magnitude - baseline > 2.1 && lastMotion - lastStep > 430) { lastStep = lastMotion; send({ type: 'walk:steps', count: 1 }); }
}
$('motionButton').addEventListener('click', async () => {
  if (tracking) { window.removeEventListener('devicemotion', onMotion); tracking = false; $('motionButton').textContent = 'Start step tracking'; $('motionStatus').textContent = 'Step tracking stopped.'; return; }
  if (!isSecureContext || !window.DeviceMotionEvent) { $('motionStatus').textContent = 'Motion tracking needs a compatible phone on HTTPS. Use the test buttons for now.'; return; }
  try {
    if (typeof DeviceMotionEvent.requestPermission === 'function' && await DeviceMotionEvent.requestPermission() !== 'granted') { $('motionStatus').textContent = 'Motion permission was not granted.'; return; }
    lastMotion = 0; baseline = null;
    window.addEventListener('devicemotion', onMotion, { passive: true });
    tracking = true; $('motionButton').textContent = 'Stop step tracking'; $('motionStatus').textContent = 'Tracking phone movement. Walk at a comfortable pace.';
    setTimeout(() => { if (tracking && !lastMotion) $('motionStatus').textContent = 'No motion data received. Check browser permissions or use the test buttons.'; }, 4000);
  } catch { $('motionStatus').textContent = 'Motion tracking could not start. Use the test buttons.'; }
});
$('testOne').addEventListener('click', () => send({ type: 'walk:steps', count: 1 }));
$('testTen').addEventListener('click', () => send({ type: 'walk:steps', count: 10 }));
connect();
