import test from 'node:test';
import assert from 'node:assert/strict';
import { solved, isSolved, shuffle, slide, neighbours, results } from '../slide-and-solve/engine.mjs';

function reachable(board,n){
 const nums=board.filter(Boolean);let inversions=0;
 for(let i=0;i<nums.length;i++)for(let j=i+1;j<nums.length;j++)if(nums[i]>nums[j])inversions++;
 return n%2?inversions%2===0:(inversions+n-Math.floor(board.indexOf(0)/n))%2===1;
}
for(const n of [2,3,4,5])test('valid reachable puzzles '+n+'×'+n,()=>{
 for(let i=0;i<300;i++){
  const b=shuffle(n);
  assert.equal(b.length,n*n);assert.deepEqual([...b].sort((a,b)=>a-b),Array.from({length:n*n},(_,j)=>j));assert.ok(reachable(b,n));assert.ok(!isSolved(b));
  const empty=b.indexOf(0),near=neighbours(empty,n),copy=b.slice();
  for(let j=0;j<b.length;j++){const next=slide(b,j,n);if(near.includes(j)){assert.equal(next[j],0);assert.equal(next[empty],b[j]);assert.ok(reachable(next,n));}else assert.equal(next,null);}
  assert.deepEqual(b,copy);
 }
 const b=solved(n);assert.ok(isSolved(b));assert.ok(isSolved(slide(slide(b,n*n-2,n),n*n-1,n)));
});
test('result criteria and ties',()=>{const r=[{team:1,moves:7,elapsed:5000},{team:2,moves:7,elapsed:6000},{team:3,moves:10,elapsed:4000}];assert.deepEqual(results(r,'moves').map(x=>x.winner),[true,true,false]);assert.deepEqual(results(r,'time').map(x=>x.winner),[false,false,true]);assert.ok(results(r,'completion').every(x=>!x.winner));});
test('does not accept diagonal or out-of-range moves',()=>{const b=solved(3);for(const i of [0,4,8,9,-1,1.5])assert.equal(slide(b,i,3),null);assert.throws(()=>solved(6));});
