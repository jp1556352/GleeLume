import { qrSvg } from '../mystery/js/qr.js';

const form = document.querySelector('#setup-form');
const setup = document.querySelector('#setup');
const gamePane = document.querySelector('#game');
let socket, game, pairToken;
const backend = window.GLEELUME_CONFIG?.gameServerUrl || location.origin;
const wsBase = new URL(backend);
function connect() {
  socket = new WebSocket(`${wsBase.protocol === 'https:' ? 'wss:' : 'ws:'}//${wsBase.host}/ws`);
  socket.addEventListener('open',()=>{try{const saved=JSON.parse(sessionStorage.getItem('riseRollHostSession')||'null');if(saved?.gameId&&saved?.hostToken)socket.send(JSON.stringify({type:'rise:resume',...saved}));}catch{sessionStorage.removeItem('riseRollHostSession');}});
  socket.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.type === 'rise:created') { game = m.view; pairToken = m.pairToken; sessionStorage.setItem('riseRollHostSession',JSON.stringify({gameId:game.gameId,hostToken:m.hostToken})); render(); }
    if (m.type === 'rise:resumed') { game=m.view;pairToken=m.pairToken;render(); }
    if (m.type === 'rise:update' || (m.type === 'rise:ack' && m.view)) { game = m.view; render(); }
    if (m.type === 'error') { const out=document.querySelector('#message'); if(out) out.textContent=m.message;const info=document.querySelector('#connection-message');if(info){info.hidden=false;info.textContent=`Could not reconnect: ${m.message} Start a new game if this session expired.`;} }
  });
  socket.addEventListener('close',()=>{if(sessionStorage.getItem('riseRollHostSession'))setTimeout(()=>{if(!socket||socket.readyState===WebSocket.CLOSED)connect();},1400);});
}
connect();
form.addEventListener('submit', e => {
  e.preventDefault(); const d = new FormData(form); const cfg = Object.fromEntries(d.entries()); cfg.exactRoll = d.has('exactRoll');
  const lines = [`${cfg.teams} teams; one resident and one carer in each`, `${cfg.size} squares`, `${cfg.theme} board`, cfg.winnerMode === 'first' ? 'first finisher ends the game' : 'continue until all finish', cfg.exactRoll ? 'exact roll required; overshoot stays in place' : 'exact roll not required; overshoot stops at finish', 'classic gameplay; challenge and power-up rules pending staff review'];
  document.querySelector('#summary').innerHTML = lines.map(x => `<li>${x}</li>`).join('');
  form.hidden = true; document.querySelector('#review').hidden = false;
  document.querySelector('#create').onclick = () => { if (socket.readyState !== WebSocket.OPEN) {document.querySelector('#summary').insertAdjacentHTML('beforeend','<li>Connecting to game server. Please try again.</li>');return;} socket.send(JSON.stringify({type:'rise:create',config:cfg})); setup.hidden = true; gamePane.hidden = false; document.querySelector('#turn').textContent = 'Setting up your board…'; };
  document.querySelector('#edit').onclick = () => {form.hidden=false;document.querySelector('#review').hidden=true;};
});
function render() {
  if (!game) return;
  gamePane.hidden = false; setup.hidden = true; document.body.className = `theme-${game.config.theme}`;
  const active = game.teams[game.turn];
  document.querySelector('#turn').textContent = game.ended ? 'Game finished' : game.started ? `${active.name}’s turn` : 'Ready for the first roll';
  document.querySelector('#message').textContent = game.message;
  document.querySelector('#dice').textContent = game.lastRoll ? `${game.lastRoll.value} · ${game.lastRoll.team}` : '—';
  document.querySelector('#connection').textContent = game.connected ? 'Shared phone connected' : 'Waiting for the one shared phone to connect';
  const board = document.querySelector('#board'); const cols = game.config.size === 25 ? 5 : 10; const rows = Math.ceil(game.config.size/cols); board.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`; board.style.aspectRatio = `${cols}/${rows}`; board.setAttribute('aria-label', `${game.config.size} square numbered board; pieces shown in each square`);
  board.innerHTML = Array.from({length:game.config.size},(_,i)=>i+1).map(n=>{const row=Math.floor((n-1)/cols), col=(n-1)%cols, displayRow=rows-1-row, displayCol=row%2?cols-1-col:col;return {n,pos:displayRow*cols+displayCol};}).sort((a,b)=>a.pos-b.pos).map(({n})=>{const ladder=game.board.ladders.find(j=>j.from===n),snake=game.board.snakes.find(j=>j.from===n),marker=ladder?`Ladder to ${ladder.to}`:snake?`Snake to ${snake.to}`:'';return `<div class="square ${n===1?'start':''} ${n===game.config.size?'finish':''} ${ladder?'ladder-square':''} ${snake?'snake-square':''}" aria-label="Square ${n}${marker?', '+marker:''}${game.teams.some(t=>t.position===n)?', '+game.teams.filter(t=>t.position===n).map(t=>t.name).join(', '):''}">${n}${marker?`<span class="jump-mark">${marker}</span>`:''}<span class="piece-row">${game.teams.filter(t=>t.position===n).map(t=>`<span class="piece p${t.id}" title="${t.name}">${t.id+1}</span>`).join('')}</span></div>`;}).join('');
  document.querySelector('#jumps').innerHTML=[...game.board.ladders.map(j=>`<span class="jump">Ladder ${j.from} to ${j.to}</span>`),...game.board.snakes.map(j=>`<span class="jump snake">Snake ${j.from} to ${j.to}</span>`)].join('');
  document.querySelector('#teams').innerHTML=game.teams.map(t=>`<li><span class="piece p${t.id}">${t.id+1}</span> ${t.name} · ${t.position}/${game.config.size}${t.finished?` · finished ${t.place}`:''}</li>`).join('');
  const roll=document.querySelector('#host-roll'); roll.hidden=!game.started||game.ended; roll.onclick=()=>socket.send(JSON.stringify({type:'rise:hostRoll'}));
  const code=pairToken ? `${backend}/rise-roll/controller.html#join=${pairToken}` : '';
  if(code){document.querySelector('#qr').innerHTML=qrSvg(code,{size:210,label:'Scan to connect the shared phone'});document.querySelector('#phone-link').textContent=code;}
  if(!game.started){let start=document.querySelector('#start');if(!start){start=document.createElement('button');start.id='start';start.className='primary';start.textContent='Start game';document.querySelector('.game-head').append(start);}start.hidden=false;start.onclick=()=>socket.send(JSON.stringify({type:'rise:start'}));}else{const start=document.querySelector('#start');if(start)start.hidden=true;}
}
window.addEventListener('beforeunload',()=>socket?.close());
