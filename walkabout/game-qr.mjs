import {qrSvg} from '../mystery/js/qr.js';

// Public game entry points, resolved relative to the deployed project directory.
export const games = Object.freeze([
  {name:'Clue & Seek',path:'clue-and-seek/'},
  {name:'Market Basket',path:'market-basket/'},
  {name:'Rise & Roll',path:'Rise_and_Roll/'},
  {name:'Slide & Solve',path:'slide-and-solve/'}
]);
export function gameUrl(path,base=new URL('../',import.meta.url)) {
  if(!games.some(game=>game.path===path)) throw Error('Unknown game');
  return new URL(path,base).href;
}
export function setupGameQR() {
  const $=id=>document.getElementById(id);
  const buttons=[];
  function select(game) {
    const url=gameUrl(game.path);
    $('gameQR').innerHTML=qrSvg(url,{size:240,label:'Scan to open '+game.name});
    $('gameQRName').textContent=game.name;
    $('gameDirect').href=url;
    $('gameDirect').textContent='Open '+game.name+' on this screen';
    buttons.forEach(({button,item})=>button.setAttribute('aria-pressed',String(item===game)));
  }
  for(const item of games) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=item.name;
    button.onclick=()=>select(item);
    buttons.push({button,item});
    $('gameChoices').append(button);
  }
  select(games[0]);
}
