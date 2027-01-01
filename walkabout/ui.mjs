import {destinations,landmarks} from './world.mjs';
import {walks} from './grounds.mjs';
import {options,presets,ranges,defaults,save} from './settings.mjs';
const $=id=>document.getElementById(id);
const paths={
  map:'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15M15 6v15',
  mute:'M3 9h4l5-5v16l-5-5H3z M16 10l6 6m0-6-6 6',
  audio:'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8M19 5q7 7 0 14',
  settings:'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4v4h4V4zM13 10v4h4v-4zM6 16v4h4v-4z',
  full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  pause:'M6 4h3v16H6zM15 4h3v16h-3z',
  play:'M6 4l14 8-14 8z',stop:'M5 5h14v14H5z',
  pin:'M12 22C9 18 4 14 4 10a8 8 0 1 1 16 0c0 4-5 8-8 12z M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14m0 3v.2',
  tour:'M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0H16a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h9m5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  close:'M5 5l14 14M19 5 5 19',phone:'M6 2h12v20H6zM11 19h2',
  exit:'M10 4H3v16h7M8 12h14m-6-6 6 6-6 6',
  left:'M21 12H3m8-8-8 8 8 8',right:'M3 12h18m-8-8 8 8-8 8',
  up:'M12 21V3m-8 8 8-8 8 8',down:'M12 3v18m-8-8 8 8 8-8'
};
export function icon(key) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
}
export function decorate(){
  document.querySelectorAll('[data-icon]').forEach(el=>{
    el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
    if(el.ariaLabel) el.title=el.ariaLabel;
  });
}

export function map(travel) {
  const routes=[...walks,...destinations.map(s=>[[0,10],...s.path.map(p=>[p.x,p.z])])];
  const outlines=destinations.map(({x,z,rotation,scale,width,depth,interior})=>
    `<rect transform="translate(${x} ${z}) rotate(${-rotation*180/Math.PI}) scale(${scale})"
      x="${-width/2}" y="${-depth/2}" width="${width}" height="${depth}" fill="${interior?'#6e5649':'#cb9152'}"/>`
  ).join('');
  let svg='<path fill="#99bc83" d="M-82 18Q-38 11-24 40T-66 78H-82Z M-70-57h33v41h-33Z"/>'+
    '<g fill="#77b5c8"><ellipse cx="53" cy="25" rx="14" ry="10"/><ellipse cx="46" cy="-30" rx="8" ry="7"/></g>'+
    '<g fill="none" stroke="#fff0c9" stroke-width="3" stroke-linejoin="round">'+
    routes.map(r=>'<polyline points="'+r.map(([x,z])=>x+','+z).join(' ')+'"/>').join('')+
    '<path d="M53 13V37 M-8-8H8V8H-8Z"/></g>'+
    outlines+
    '<path d="M70-64l3-10 3 10-3-2Z" fill="#13233a"/><text font-size="7" x="70" y="-57">N</text>';
  landmarks.forEach((place,i)=>{
    const {x,z}=i&&place.gameId?place:place.marker;
    const labelZ=place.id==='mansion'?z+5:place.id==='gallery'?z-1:z;
    svg+='<g data-marker="'+i+'" transform="translate('+x+' '+(i?labelZ:0)+')"><circle r="5.9" fill="#14213a"/>'+
      '<text font-size="8" text-anchor="middle" y="2.8" font-weight="700" fill="white">'+(i+1)+'</text></g>';
    const b=document.createElement('button');
    b.innerHTML='<span aria-hidden="true">'+(i+1)+'</span>'+place.name;
    b.dataset.place=place.id;
    if(place.description) b.title=place.description;
    b.onclick=()=>travel(place);
    $('places').append(b);
  });
  $('map').innerHTML=svg+'<path id="here" d="M0-6 4 4 0 2-4 4Z" stroke="white" stroke-width="1" fill="#bf2830"/>';
  // The labelled buttons alongside the SVG provide the same choices by keyboard.
  $('map').onclick=event=>{
    const target=event.target.closest('[data-marker]');
    if(target) travel(landmarks[Number(target.dataset.marker)]);
  };
  return p=>$('here').setAttribute('transform','translate('+p.x+' '+p.z+') rotate('+(-p.yaw*180/Math.PI)+')');
}

const groups=[
  ['Walking and comfort',{speed:'Walking speed',sensitivity:'Turn sensitivity',fov:'Field of view',reduced:'Reduce motion',touch:'Show walking buttons'}],
  ['Picture quality',{quality:'Graphics quality',distance:'View distance',shadows:'Shadows'}],
  ['Weather',{effects:'Weather effects',weather:'Sky and weather',intensity:'Intensity',particles:'Particle density',autoWeather:'Automatic weather changes'}],
  ['Time and light',{fixedLight:'Keep daylight fixed at noon',hour:'Time of day',cycle:'Let time pass',cycleMinutes:'Length of a full day'}],
  ['Sound',{mute:'Mute all sound',volume:'Master volume',ambient:'Environment',weatherVolume:'Weather sounds',steps:'Footsteps'}]
];
const format=(k,v)=>({
  speed:v.toFixed(2)+' m/s',sensitivity:v.toFixed(2)+'×',fov:v+'°',distance:v+' m',
  cycleMinutes:v+' min',hour:new Date(Math.round(v*60)*60000).toISOString().slice(11,16)
}[k]||Math.round(v*100)+'%');

export function preferences(settings,changed) {
  const fields=new Map();
  function refresh() {
    for(const [key,[input,value]] of fields) {
      if(input.type==='checkbox') input.checked=settings[key];
      else input.value=settings[key];
      if(value) value.textContent=format(key,settings[key]);
      input.disabled=(settings.fixedLight && ['hour','cycle','cycleMinutes'].includes(key)) ||
        (settings.quality==='low'&&key==='shadows') ||
        (!settings.effects&&['weather','intensity','autoWeather','particles'].includes(key));
    }
    changed();
  }
  function update(key,v) {
    if(key==='quality') Object.assign(settings,presets[v]);
    if(key==='hour') settings.cycle=false;
    if(key==='weather') settings.autoWeather=false;
    if(['volume','ambient','weatherVolume','steps'].includes(key)) settings.mute=false;
    settings[key]=v;
    if(!save(settings)) $('dialogStatus').textContent='Settings will last for this visit only.';
    refresh();
  }
  for(const [title,items] of groups) {
    const block=document.createElement('details');
    block.name='preferences';
    const heading=document.createElement('summary');
    heading.textContent=title;block.append(heading);
    $('preferences').append(block);
    for(const [key,text] of Object.entries(items)) {
      const label=document.createElement('label');
      label.textContent=text;
      const field=document.createElement(options[key]?'select':'input');
      field.id='opt-'+key;
      field.setAttribute('aria-label',text);
      let value;
      if(options[key]) {
        for(const [id,name] of Object.entries(options[key])) field.add(new Option(name,id));
      } else if(ranges[key]) {
        field.type='range';
        [field.min,field.max,field.step]=ranges[key];
        value=document.createElement('span');
        value.className='value';
        label.append(value);
      } else field.type='checkbox';
      label.append(field);block.append(label);
      fields.set(key,[field,value]);
      field.addEventListener('input',()=>update(key,field.type==='checkbox'?field.checked:ranges[key]?Number(field.value):field.value));
    }
  }
  $('restore').onclick=()=>{
    Object.assign(settings,defaults);
    save(settings);refresh();$('dialogStatus').textContent='Settings reset.';
  };
  refresh();
  return {refresh,update};
}
