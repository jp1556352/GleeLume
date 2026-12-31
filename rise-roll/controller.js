const status = document.querySelector('#status');
const teamHeading = document.querySelector('#team');
const token = new URLSearchParams(location.hash.slice(1)).get('join');
let socket, game, lastShake = 0, rolling = false, motionBaseline = null;
const backend = window.GLEELUME_CONFIG?.gameServerUrl || location.origin;
const wsBase = new URL(backend);
let controllerId = localStorage.getItem('riseRollControllerId');
if (!controllerId) { controllerId = crypto.randomUUID(); localStorage.setItem('riseRollControllerId', controllerId); }
if (!token) { teamHeading.textContent='No game to join'; status.textContent='Scan the QR code on the GleeLume game screen to connect.'; }
else connect();
function connect() {
  status.textContent='Connecting securely to the game screen.';
  socket = new WebSocket(`${wsBase.protocol === 'https:' ? 'wss:' : 'ws:'}//${wsBase.host}/ws`);
  socket.addEventListener('open',()=>socket.send(JSON.stringify({type:'rise:pair',token,controllerId})));
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='rise:paired'||m.type==='rise:update'){game=m.view;render();}if(m.type==='error'){status.textContent=m.message;rolling=false;}});
  socket.addEventListener('close',()=>{status.textContent='Connection paused. Trying to reconnect…';setTimeout(connect,1600);});
}
function render(){if(!game)return;const team=game.teams[game.turn];teamHeading.textContent=game.ended?'Game finished':team?.name||'Rise & Roll';status.textContent=game.connected?`${team?.name||'Current team'} has the turn · phone connected`: 'Phone connected';if(game.started&&!game.ended) enableMotion();}
let motionEnabled=false;
async function enableMotion(fromTap=false){if(motionEnabled)return;const note=document.querySelector('#motion-note'),allow=document.querySelector('#motion-allow');try{if(typeof DeviceMotionEvent==='undefined')throw new Error('This phone does not have a motion sensor.');if(typeof DeviceMotionEvent.requestPermission==='function'&&!fromTap){allow.hidden=false;status.textContent='Tap Allow motion access once, then gently shake when your team has the turn.';return;}if(typeof DeviceMotionEvent.requestPermission==='function'){const permission=await DeviceMotionEvent.requestPermission();if(permission!=='granted')throw new Error('Motion permission was not granted. Use the accessible roll button on the game screen.');}motionEnabled=true;allow.hidden=true;window.addEventListener('devicemotion',onMotion,{passive:true});note.hidden=true;}catch(err){allow.hidden=true;note.hidden=false;note.textContent=`${err.message} Use the accessible roll button on the game screen.`;}}
document.querySelector('#motion-allow').addEventListener('click',()=>enableMotion(true));
function onMotion(event){if(!game?.started||game.ended||rolling)return;const a=event.acceleration;if(!a||![a.x,a.y,a.z].some(Number.isFinite))return;const v={x:a.x||0,y:a.y||0,z:a.z||0};if(!motionBaseline){motionBaseline=v;return;}const change=Math.hypot(v.x-motionBaseline.x,v.y-motionBaseline.y,v.z-motionBaseline.z);motionBaseline={x:motionBaseline.x*.75+v.x*.25,y:motionBaseline.y*.75+v.y*.25,z:motionBaseline.z*.75+v.z*.25};const now=Date.now();if(change>3.5&&change<55&&now-lastShake>1800){lastShake=now;rolling=true;socket.send(JSON.stringify({type:'rise:roll'}));setTimeout(()=>{rolling=false;},1800);}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&socket?.readyState!==WebSocket.OPEN)connect();});
