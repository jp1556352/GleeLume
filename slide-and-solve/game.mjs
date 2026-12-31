import { solved, isSolved, neighbours, slide, shuffle, results } from './engine.mjs';
const $=id=>document.getElementById(id);
const images={photo:[['games','Tea and tabletop games'],['manor','A mystery game table'],['board','A colourful board game']],illustration:[['garden','Cottage garden'],['harbour','Seaside harbour']]};
const settings=$('settings'), type=$('type'), mode=$('mode'), scene=$('scene');
let state=null, timerId=null;
function show(id){for(const name of ['setup','play','finish']) $(name).hidden=name!==id;}
function refreshSetup(){
  const choices=images[type.value]||[];
  scene.replaceChildren(...choices.map(([id,label])=>new Option(label,id)));
  $('scene-label').hidden=!choices.length;
  $('teams-label').hidden=mode.value!=='competitive';
  $('mode-note').textContent=mode.value==='competitive'?'Each resident and carer pair solves the same starting puzzle in turn.':'One shared puzzle for everyone. Work together at your own pace.';
}
type.addEventListener('change',refreshSetup);mode.addEventListener('change',refreshSetup);refreshSetup();
function format(ms){const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function elapsed(){return state.started===null?0:performance.now()-state.started;}
function stopTimer(){if(timerId!==null)clearInterval(timerId);timerId=null;}
function updateTimer(){if(state?.criterion==='time')$('timer').textContent=format(elapsed());}
function buildTile(v, index, preview=false){
  const n=state.n, el=document.createElement(preview?'div':'button');
  el.className='tile';if(preview)el.setAttribute('role','img');else el.type='button';
  if(v===0){el.classList.add('empty');el.textContent='Empty';}
  else if(state.type==='numbers')el.textContent=v;
  else{el.classList.add('picture');el.style.backgroundImage='url("images/'+state.scene+'.webp")';el.style.backgroundSize=(n*100)+'% '+(n*100)+'%';el.style.backgroundPosition=((v-1)%n/(n-1)*100)+'% '+(Math.floor((v-1)/n)/(n-1)*100)+'%';}
  const label=v===0?'Empty square':state.type==='numbers'?'Tile '+v:'Picture piece '+v;
  el.setAttribute('aria-label',label+', row '+(Math.floor(index/n)+1)+', column '+(index%n+1));
  if(!preview){el.dataset.index=index;el.addEventListener('click',()=>move(index));}
  return el;
}
function render(focusIndex=null){
  const board=$('board');board.style.setProperty('--n',state.n);
  const legal=neighbours(state.board.indexOf(0),state.n);
  board.replaceChildren(...state.board.map((v,i)=>{
    const el=buildTile(v,i);el.setAttribute('aria-disabled',String(!legal.includes(i)));el.dataset.movable=String(legal.includes(i));return el;
  }));
  $('moves').textContent=state.moves;
  if(focusIndex!==null)board.children[focusIndex]?.focus({preventScroll:true});
}
function beginTurn(){
  stopTimer();state.board=state.start.slice();state.moves=0;state.started=null;
  $('turn').textContent=state.mode==='competitive'?'TEAM '+(state.team+1)+' OF '+state.teams:'COOPERATIVE PUZZLE';
  $('timer-wrap').hidden=state.criterion!=='time';$('timer').textContent='0:00';
  $('condition').textContent=({completion:'Goal: Complete the puzzle.',time:'Goal: Fastest completion time. Timer starts with your first move.',moves:'Goal: Complete the puzzle in as few moves as possible.'})[state.criterion];
  $('preview-panel').hidden=true;$('preview-toggle').setAttribute('aria-expanded','false');$('preview-toggle').textContent='Show completed puzzle';
  const p=$('preview');p.style.setProperty('--n',state.n);p.replaceChildren(...solved(state.n).map((v,i)=>buildTile(v,i,true)));
  $('feedback').textContent='Choose a tile beside the empty square.';show('play');render();$('play-title').focus();
}
function move(index){
  if(!state||$('play').hidden)return;
  const blank=state.board.indexOf(0),next=slide(state.board,index,state.n);
  if(!next){$('feedback').textContent='That tile cannot move. Choose one next to the empty square.';return;}
  if(state.started===null&&state.criterion==='time'){state.started=performance.now();timerId=setInterval(updateTimer,250);}
  state.board=next;state.moves++;$('feedback').textContent='Tile moved. '+state.moves+' valid moves.';
  render(blank);if(isSolved(next))finishTurn();
}
function finishTurn(){
  const ms=state.criterion==='time'?Math.round(elapsed()):null;stopTimer();
  state.records.push({team:state.team+1,moves:state.moves,elapsed:ms});
  const more=state.mode==='competitive'&&state.team+1<state.teams;
  $('finish-kicker').textContent=more?'ROUND COMPLETE':'PUZZLE COMPLETE';
  $('finish-title').textContent=more?'Well done, Team '+(state.team+1)+'!':state.mode==='cooperative'?'Puzzle solved together!':'All teams have finished!';
  $('finish-description').textContent=more?'The next team will receive the same starting puzzle.':state.criterion==='completion'?'Everyone who completes the puzzle succeeds.':'Here are the results.';
  const list=document.createElement('ul');list.className='result-list';
  const scored=more?state.records:results(state.records,state.mode==='competitive'?state.criterion:'completion');
  for(const r of scored){const li=document.createElement('li');const label=document.createElement('strong');label.textContent=(state.mode==='competitive'?'Team '+r.team:'Shared team')+(r.winner?' — Winner':'');const stat=document.createElement('span');stat.textContent=r.moves+' moves'+(r.elapsed!==null?' · '+format(r.elapsed)+(state.criterion==='time'?' ('+(r.elapsed/1000).toFixed(3)+' s)':''):'');li.append(label,stat);list.append(li);}
  $('summary').replaceChildren(list);$('next').hidden=!more;$('again').hidden=more;show('finish');$('finish-title').focus();
}
settings.addEventListener('submit',e=>{e.preventDefault();const n=Number($('size').value);state={n,type:type.value,scene:scene.value,mode:mode.value,criterion:$('criterion').value,teams:mode.value==='competitive'?Number($('teams').value):1,team:0,start:shuffle(n),records:[]};beginTurn();});
$('preview-toggle').addEventListener('click',()=>{const p=$('preview-panel');p.hidden=!p.hidden;$('preview-toggle').setAttribute('aria-expanded',String(!p.hidden));$('preview-toggle').textContent=p.hidden?'Show completed puzzle':'Hide completed puzzle';});
$('board').addEventListener('keydown',e=>{const idx=Number(e.target.dataset.index),delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-state.n,ArrowDown:state.n}[e.key];if(delta===undefined||!Number.isInteger(idx))return;e.preventDefault();const target=idx+delta;if(neighbours(idx,state.n).includes(target))$('board').children[target]?.focus();});
$('next').addEventListener('click',()=>{state.team++;beginTurn();});
function back(){stopTimer();state=null;show('setup');$('type').focus();}
$('back').addEventListener('click',back);$('again').addEventListener('click',()=>{state.start=shuffle(state.n);state.records=[];state.team=0;beginTurn();});
$('exit').addEventListener('click',()=>{if(confirm('End this game and return to setup?'))back();});
