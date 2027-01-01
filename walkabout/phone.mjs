import {wsUrl} from '../mystery/js/net.js';
import {qrSvg} from '../mystery/js/qr.js';
import {destinations} from './world.mjs';
const $=id=>document.getElementById(id);

// No socket is opened for ordinary visits. The phone only grants movement
// along an existing, optional route. It never supplies arbitrary coordinates.
export function pairing(nav,notice) {
  let socket,view,pairURL,enabled=false,timer,paused=false;
  const send=data=>{if(socket?.readyState===1) socket.send(JSON.stringify(data));};
  for(const place of destinations) {
    const choice=document.createElement('button');
    choice.textContent=place.name;
    choice.onclick=()=>send({type:'walk:choose',placeId:place.id});
    $('routes').append(choice);
  }
  $('testOne').onclick=()=>send({type:'walk:testSteps',count:1});
  $('testTen').onclick=()=>send({type:'walk:testSteps',count:10});
  function render() {
    $('phoneSetup').hidden=!view;
    $('qr').innerHTML=pairURL?qrSvg(pairURL,{size:210,label:'Scan to connect the Walkabout phone'}):'';
    $('link').textContent=pairURL||'';
    $('disconnect').hidden=!socket;
    if(view) $('status').textContent=view.phoneConnected?'Phone connected. Choose a place.':'Waiting for a phone to scan the code.';
  }
  function connect() {
    const url=wsUrl();
    if(!url) {
      $('status').textContent='Phone pairing needs a configured GleeLume server. The whole estate is available using the screen or keyboard.';
      render();return;
    }
    if(socket) {render();return;}
    enabled=true;
    $('status').textContent='Connecting…';
    const ws=socket=new WebSocket(url);
    render();
    ws.onopen=()=>{
      if(ws!==socket) return;
      let saved;
      try{saved=JSON.parse(sessionStorage.getItem('walkaboutHost'));}catch{}
      send(saved?.gameId&&saved.hostToken?{type:'walk:resume',gameId:saved.gameId,hostToken:saved.hostToken}:{type:'walk:create'});
    };
    ws.onmessage=event=>{
      if(ws!==socket) return;
      const message=JSON.parse(event.data);
      if(message.type==='error') {
        if(message.code==='INVALID_TOKEN') {
          try{sessionStorage.removeItem('walkaboutHost');}catch{}
          ws.close();
        } else $('status').textContent=message.message;
        return;
      }
      if(message.hostToken) {
        try{sessionStorage.setItem('walkaboutHost',JSON.stringify({gameId:message.view.gameId,hostToken:message.hostToken}));}catch{}
      }
      if(message.pairUrl) {
        const url=new URL('controller.html',location.href);
        url.hash=new URL(message.pairUrl).hash;
        // The server can supply a LAN address on the same local network.
        pairURL=location.hostname==='localhost'||location.hostname==='127.0.0.1'?message.pairUrl:url.href;
      }
      const old=view;view=message.view;
      if(!view) return;
      if(old?.phoneConnected!==view.phoneConnected || message.pairUrl) render();
      const place=destinations.find(s=>s.id===view.placeId);
      $('routeStatus').textContent=place?place.name+' · '+view.progress+' of '+place.steps+' steps':'Choose a path first.';
      $('testOne').disabled=$('testTen').disabled=!place||view.arrived||view.paused;
      if(place && (!old||view.placeId!==old.placeId||old.progress!==view.progress)) {
        nav.phone(place,view.progress);
        notice(place.name+' · '+view.progress+' of '+place.steps+' phone steps');
      }
      if(view.paused!==paused) send({type:'walk:pause',paused});
    };
    ws.onclose=()=>{
      if(socket!==ws) return;
      view=pairURL=socket=null;
      render();
      $('status').textContent='No connection. Retrying while phone control is on…';
      if(enabled) timer=setTimeout(connect,3000);
    };
  }
  function disconnect() {
    enabled=false;clearTimeout(timer);
    socket?.close();socket=view=pairURL=null;
    try{sessionStorage.removeItem('walkaboutHost');}catch{}
    if(nav.mode==='phone') nav.stop();
    $('status').textContent='Phone disconnected.';
    render();
  }
  return {connect,disconnect,pause(value){
    paused=value;
    if(view && view.paused!==paused) send({type:'walk:pause',paused});
  }};
}
