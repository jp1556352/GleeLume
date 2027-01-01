const key='gleelume.walkabout.preferences.v1';
export const presets={
  low:{distance:66,shadows:'off',particles:.3},
  medium:{distance:96,shadows:'medium',particles:.65},
  high:{distance:146,shadows:'high',particles:1}
};
export const defaults={
  quality:'medium', ...presets.medium, speed:2.15,sensitivity:1,fov:68,
  reduced:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false,
  weather:'clear',effects:true,intensity:.8,autoWeather:false,
  hour:14.5,cycle:false,cycleMinutes:35,fixedLight:false,
  volume:.35,ambient:.72,weatherVolume:.5,steps:.32,mute:true,touch:globalThis.matchMedia?.('(any-pointer: coarse)').matches??false
};
export const ranges={
  distance:[40,160,1],speed:[.65,3.5,.05],sensitivity:[.3,2,.05],fov:[48,90,1],
  hour:[0,24,.25],cycleMinutes:[5,120,1],
  ...Object.fromEntries(['intensity','particles','volume','ambient','weatherVolume','steps'].map(k=>[k,[0,1,.05]]))
};
export const options={
  quality:{low:'Low',medium:'Medium',high:'High'},
  shadows:{off:'Off',medium:'Medium',high:'High'},
  weather:{clear:'Clear skies',clouds:'Partly cloudy',overcast:'Overcast',rain:'Light rain',heavy:'Heavy rain',snow:'Gentle snow',mist:'Morning mist',wind:'Windy'}
};
export function readSettings() {
  const settings={...defaults};
  try {
    const stored=JSON.parse(localStorage.getItem(key));
    for(const k in defaults) {
      const v=stored?.[k];
      if(typeof v!==typeof defaults[k]) continue;
      if(options[k]&&!Object.hasOwn(options[k],v)) continue;
      if(ranges[k]&&(!Number.isFinite(v)||v<ranges[k][0]||v>ranges[k][1])) continue;
      settings[k]=v;
    }
  } catch { /* Session-only when local storage is unavailable. */ }
  return settings;
}
export function save(settings) {
  try{localStorage.setItem(key,JSON.stringify(settings));return true;}catch{return false;}
}
