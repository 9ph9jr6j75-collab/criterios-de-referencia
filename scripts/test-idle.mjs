import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Reloj simulado. No se hace ninguna petición real.
for(const [file,start,end,timeout] of [
  ['app.js','async function fetchJSON(','async function loadData(',30000],
  ['local-documents.js','async function download(','function targets(',45000]
]){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const fn=source.slice(source.indexOf(start),source.indexOf(end));
  const image=file==='local-documents.js';
  for(const stuck of [false,true])test(file+(stuck?' cancela una pausa sin datos':' admite una transferencia lenta con progreso'),async()=>{
    let deadline,t=0,abort;
    const bytes=new TextEncoder().encode('{}');
    const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const advance=(ms,signal)=>{
      t+=ms;
      if(t>=deadline)abort();
      signal.throwIfAborted();
    };
    const run=vm.runInNewContext(fn+(image?'\ndownload':'\nfetchJSON'),{
      AbortController,Response,Blob,TextDecoder,crypto,
      path:name=>name,fileHeader:async()=>true,cacheReady:async()=>({put:async()=>{}}),
      setTimeout(cb,ms){assert.equal(ms,timeout);abort=cb;deadline=t+ms;return 1;},
      clearTimeout(){deadline=Infinity;},
      async fetch(_, {signal}){
        advance(timeout-1,signal);
        let i=0;
        return {ok:true,status:200,headers:new Headers({'Content-Type':'image/webp'}),
          body:{getReader:()=>({releaseLock(){},async read(){
            advance(stuck?timeout+1:timeout-1,signal);
            return i<bytes.length?{value:bytes.slice(i,++i)}:{done:true};
          }})}};
      }
    });
    const result=run('simulado',digest,true);
    if(stuck)await assert.rejects(result,{name:'AbortError'});
    else await result;
    assert.equal(deadline,Infinity);
  });
}
