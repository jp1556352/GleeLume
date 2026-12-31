import { destinations } from './world.mjs';
import { qrSvg } from '../mystery/js/qr.js';

const $ = id => document.getElementById(id);
const backend = window.GLEELUME_CONFIG?.gameServerUrl || location.origin;
let socket, view, pairUrl;
const map = document.createElement('div');
map.className = 'walk-map'; map.setAttribute('aria-hidden', 'true');
map.innerHTML = '<div class="trail"></div><div class="map-pin pin-mansion">⌕<small>Mansion</small></div><div class="map-pin pin-shop">▣<small>Shop</small></div><div class="map-pin pin-puzzle">◫<small>Puzzle</small></div><div class="map-pin pin-games">⚄<small>Games</small></div><div id="walker" class="walker">✦</div>';
$('places').before(map);

for (const place of destinations) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'place'; button.dataset.place = place.id;
  button.innerHTML = `<span class="symbol" aria-hidden="true">${place.icon}</span><strong>${place.name}</strong><small>${place.game}</small>`;
  button.addEventListener('click', () => send({ type: 'walk:choose', placeId: place.id }));
  $('places').append(button);
}
function send(message) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }
function connect() {
  const url = new URL(backend);
  socket = new WebSocket(`${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}/ws`);
  socket.addEventListener('open', () => {
    const saved = JSON.parse(sessionStorage.getItem('walkaboutHost') || 'null');
    send(saved?.gameId && saved?.hostToken ? { type: 'walk:resume', ...saved } : { type: 'walk:create' });
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'walk:created') {
      sessionStorage.setItem('walkaboutHost', JSON.stringify({ gameId: message.view.gameId, hostToken: message.hostToken }));
      pairUrl = message.pairUrl; view = message.view; render();
    }
    if (message.type === 'walk:resumed') { pairUrl = message.pairUrl; view = message.view; render(); }
    if (message.type === 'walk:update') { view = message.view; render(); }
    if (message.type === 'error') {
      if (message.code === 'INVALID_TOKEN') { sessionStorage.removeItem('walkaboutHost'); socket.close(); }
      else $('status').textContent = message.message;
    }
  });
  socket.addEventListener('close', () => { $('status').textContent = 'Connection paused. Reconnecting…'; setTimeout(connect, 1600); });
}
function render() {
  if (!view) return;
  $('status').textContent = view.phoneConnected ? 'Phone connected. Choose a direction and start walking.' : 'Waiting for the phone to scan the QR code.';
  const place = destinations.find(item => item.id === view.placeId);
  $('journeyName').textContent = place ? (view.arrived ? `You reached ${place.name}` : `Walking to ${place.name}`) : 'Choose a direction on the phone';
  $('journeyDescription').textContent = place?.description || 'The mansion, shop, puzzle room and games room are ready to explore.';
  $('progress').textContent = place ? `${view.progress} of ${place.steps} steps${view.paused ? ' · Paused' : ''}` : 'Waiting for a destination.';
  $('fill').style.width = place ? `${100 * view.progress / place.steps}%` : '0%';
  const points = { mansion: [22, 20], shop: [78, 20], puzzle: [22, 80], games: [78, 80] };
  const fraction = place ? view.progress / place.steps : 0;
  const [targetX, targetY] = points[place?.id] || [50, 50];
  $('walker').style.left = `${50 + (targetX - 50) * fraction}%`;
  $('walker').style.top = `${50 + (targetY - 50) * fraction}%`;
  $('pause').disabled = !place || view.arrived;
  $('pause').textContent = view.paused ? 'Resume' : 'Pause';
  $('enter').hidden = !view.arrived;
  if (place) { $('enter').href = place.href; $('enter').textContent = `Enter ${place.game}`; }
  document.querySelectorAll('.place').forEach(button => button.classList.toggle('selected', button.dataset.place === place?.id));
  if (pairUrl) {
    $('qr').innerHTML = qrSvg(pairUrl, { size: 210, label: 'Scan to connect the Walkabout phone' });
    $('link').textContent = pairUrl;
  }
}
$('pause').addEventListener('click', () => send({ type: 'walk:pause', paused: !view?.paused }));
$('testOne').addEventListener('click', () => send({ type: 'walk:testSteps', count: 1 }));
$('testTen').addEventListener('click', () => send({ type: 'walk:testSteps', count: 10 }));
connect();
