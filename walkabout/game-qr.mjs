import {qrSvg} from '../mystery/js/qr.js';

// Public game entry points, resolved relative to the deployed project directory.
export const games = Object.freeze([
  {name:'Clue & Seek',path:'clue-and-seek/'},
  {name:'Market Basket',path:'market-basket/'},
  {name:'Rise & Roll',path:'Rise_and_Roll/'},
  {name:'Slide & Solve',path:'slide-and-solve/'},
  {name:'Territory Workshop',path:'territory-workshop/'}
]);
export function gameUrl(path,base=new URL('../',import.meta.url)) {
  if(!games.some(game=>game.path===path)) throw Error('Unknown game');
  return new URL(path,base).href;
}
export function setupGameQR() {
  const cards=document.getElementById('gameCards');
  for(const game of games) {
    const url=gameUrl(game.path);
    const card=document.createElement('article');
    const title=document.createElement('h3');
    title.textContent=game.name;
    const code=document.createElement('div');
    code.innerHTML=qrSvg(url,{size:180,label:'Scan to open '+game.name});
    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener';
    link.textContent='Open '+game.name+' on this screen';
    card.append(title,code,link);
    cards.append(card);
  }
}
