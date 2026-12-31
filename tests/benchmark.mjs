// node tests/benchmark.mjs [path/to/web ...] — same browser, dataset and actions for each checkout.
import { chromium } from 'playwright';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { createApp } from '../server/index.mjs';

const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
const roots=process.argv.slice(2);
if(!roots.length) roots.push('web');
try {
  for(const root of roots){
    const server=createApp({webRoot:resolve(root),api:false});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/');
      await page.locator('.showCard').first().waitFor();
      const result=await page.evaluate(async rounds=>{
        const samples={};
        const time=(name,fn,reps=1)=>{
          const t=performance.now();
          for(let i=0;i<reps;i++)fn(i);
          (samples[name]??=[]).push((performance.now()-t)/reps);
        };
        const layoutNow=()=>main.scrollHeight;
        const submit=text=>{
          input.value=text;
          input.dispatchEvent(new InputEvent('input',{bubbles:true}));
          document.querySelector('#searchForm').requestSubmit();
          layoutNow();
        };
        const query=text=>{
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true}));
          submit(text);
        };
        const check=(n,expect)=>{if(n!==expect)throw Error(n+' vs '+expect)};
        const data=selectedData(resultKeys);
        const singles=DATA.nodes.filter(n=>n.lv===2).map(n=>new Set([n.key]));
        fldSaved=new Set(['剧名','季号','集号','原件编号','用途']);
        for(let i=-1;i<rounds;i++){
          time('演员输入至结果布局',()=>query('张颂文'));check(shownHits.length,305);
          time('点海报至布局',()=>{selectKind('海报');layoutNow()});check(shownHits.length,40);
          time('无匹配词至布局',()=>query('找不到的作品abc'+i));check(shownHits.length,0);
          time('组合筛选至布局',()=>{
            searchTerms(typedTerms('张颂文 狂飙 第1季 第5集 正片 4K'));
            layoutNow();
          });check(shownHits.length,1);
          time('全部作品至布局',()=>{openShelf('all');layoutNow()});check(shownHits.length,6607);
          const pick=main.querySelector('.showCard [data-pick]');
          const toggle=()=>{pick.click();layoutNow()};
          time('首页勾选与取消至布局',toggle,4);
          check(st.batch.size,0);
          time('全库CSV五列',()=>fieldDownload(data,true));
          time('全库JSON五列',()=>fieldDownload(data,false));
          time('单集勾选整理',j=>selectedData(singles[j]),1000);
          time('演员条件求解',()=>actorQuery('张颂文'),200);
          time('演员与素材命中计算',()=>scopeMatches(null,asView(actorQuery('张颂文 海报'),'')),10);
          if(i===-1)for(const key in samples)samples[key]=[];
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
        return Object.fromEntries(Object.entries(samples).map(([name,list])=>{
          list.sort((a,b)=>a-b);
          return [name,{median:list[Math.floor(list.length/2)],p90:list[Math.ceil(list.length*.9)-1]}];
        }));
      }, Number(process.env.ROUNDS)||9);
      if(errors.length) throw Error(errors.join('\n'));
      console.log(JSON.stringify({root,ms:result}));
    } finally {await page.close(); server.close();}
  }
} finally {await browser.close()}
