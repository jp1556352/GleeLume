// Run from either the repository or tools/. Save private logs locally and
// regenerate the owner-facing report even when a check exits unsuccessfully.
import {spawnSync} from 'node:child_process';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';

const cwd=path.resolve(import.meta.dirname,'..');
const artifacts=path.resolve(import.meta.dirname,'artifacts');
mkdirSync(artifacts,{recursive:true});
const python=process.env.WALKABOUT_PYTHON||'python';
const report='tools/build-walkabout-report.py';
const results={date:new Date().toISOString().slice(0,10),checks:[]};
const evidence=path.join(artifacts,'walkabout-checks.json');
const engines=(process.env.WALKABOUT_BROWSERS||'chromium').split(/[\s,]+/).filter(Boolean);
if(!engines.length||engines.some(e=>!['chromium','firefox','webkit'].includes(e)))
  throw Error('Choose chromium, firefox and/or webkit for WALKABOUT_BROWSERS.');

function documentResults(){
  writeFileSync(evidence,JSON.stringify(results,null,2));
  const job=spawnSync(python,[report,evidence],{cwd,stdio:'inherit'});
  if(job.status!==0){
    console.error('Report generation failed. Set WALKABOUT_PYTHON to a Python with python-docx 1.2.0. Results saved in tools/artifacts/walkabout-checks.json.');
    process.exitCode=1;
  }
}

function run(id,title,args,explain=()=>'') {
  const log='walkabout-check-'+id+'.log';
  console.log('Checking '+title);
  const job=spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:360000,maxBuffer:16*1024*1024,env:{...process.env,NO_COLOR:'1',GAME_SERVER_URL:''}});
  const out=(job.stdout||'')+(job.stderr||'')+(job.error?.message||'');
  writeFileSync(path.join(artifacts,log),out);
  const pass=job.status===0;
  let detail='See '+log+' for the local failure trace.';
  if(pass) {
    try {detail=explain(out)||'';}
    catch {detail='Completed. Review '+log+' for the count.';}
  }
  results.checks.push({id,title,pass,detail});
  console.log(pass?'Passed':'Failed',log);
  if(!pass) {process.exitCode=1;documentResults();}
  return pass;
}
const tests=dir=>readdirSync(path.join(cwd,dir)).filter(name=>name.endsWith('.test.mjs')).map(name=>dir+'/'+name);
run('node','Node and WebSocket tests',['--test','--test-reporter=spec',...tests('server/test'),...tests('tools')],
  s=>/pass (\d+)/.test(s)?s.match(/pass (\d+)/)[1]+' passed':'');
run('estate','Walkabout in Chromium',['tools/walkabout.e2e.mjs'],s=>s.match(/\d+ axe scans passed/)?.[0]);
if(process.argv.includes('--full')){
  run('slide','Slide & Solve',['tools/slide-and-solve.e2e.mjs'],s=>s.match(/passed: (\d+)/)?.[1]+' browser checks');
  run('rise','Rise & Roll',['tools/rise-roll.e2e.mjs'],s=>JSON.parse(s.trim().split('\n').at(-1)).checks.length+' browser checks');
  run('clue','Clue & Seek',['tools/e2e.mjs'],s=>s.match(/\d+\/\d+ passed/)?.[0]);
}
if(run('build','Pages assembly',['tools/assemble-site.mjs'])){
  for(const name of engines) run(name,'Pages in '+({chromium:'Chromium',firefox:'Firefox',webkit:'WebKit'})[name],
    ['tools/walkabout.pages.mjs',name],s=>s.includes('3D, map')?'3D walk and Market Basket':'Fallback and Market Basket');
}
documentResults();
