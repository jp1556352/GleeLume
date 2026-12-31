export const SIZES = [2, 3, 4, 5];
export function solved(n) {
  if (!SIZES.includes(n)) throw new RangeError('Unsupported grid size');
  return Array.from({length: n*n}, (_, i) => (i+1) % (n*n));
}
export function isSolved(board) { return board.every((v,i)=>v===(i+1)%board.length); }
export function neighbours(index, n) {
  const r=Math.floor(index/n), c=index%n;
  return [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([a,b])=>a>=0&&a<n&&b>=0&&b<n).map(([a,b])=>a*n+b);
}
export function slide(board,index,n) {
  if (!Number.isInteger(index) || !neighbours(board.indexOf(0),n).includes(index)) return null;
  const next=board.slice(), empty=next.indexOf(0);
  [next[empty],next[index]]=[next[index],next[empty]];
  return next;
}
export function shuffle(n, random=Math.random) {
  let board=solved(n), previous=-1;
  // A legal non-backtracking walk guarantees a reachable permutation.
  for(let i=0;i< n*n*12;i++) {
    const blank=board.indexOf(0), choices=neighbours(blank,n).filter(x=>x!==previous);
    const next=choices[Math.floor(random()*choices.length)];
    board=slide(board,next,n); previous=blank;
  }
  if(isSolved(board)) board=slide(board,neighbours(board.indexOf(0),n)[0],n);
  return board;
}
export function results(records, criterion) {
  const metric=criterion==='time'?'elapsed':criterion==='moves'?'moves':null;
  if(!metric) return records.map(r=>({...r,winner:false}));
  const best=Math.min(...records.map(r=>r[metric]));
  return records.map(r=>({...r,winner:r[metric]===best}));
}
