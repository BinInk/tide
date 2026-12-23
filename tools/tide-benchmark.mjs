// Wall-clock test of the distributed, offline HTML. No runtime instrumentation,
// debug entry point, capture callbacks or clock overrides in the game.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {cpus,totalmem,arch,release} from 'node:os'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const engine=process.env.WEBKIT?'webkit':'chrome'
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const [width,height,deviceScaleFactor]=String(process.env.SIZE||'1440x900x2').split('x').map(Number)
const limit=Number(process.env.RUN_SECONDS||45)
const quality=process.argv.slice(2).length>0?process.argv.slice(2):['auto']
const out=resolve('.qa/perf')
await mkdir(out,{recursive:true})
const tour=!!process.env.TOUR
const air=!!process.env.AIR&&!tour
const rush=air||!!process.env.RUSH&&!tour
const config={tour,rush,air,engine,version:browser.version(),width,height,deviceScaleFactor,cpu:cpus()[0].model,ram:totalmem(),arch:arch(),os:release(),headless:true}
console.log(config)
try{
  for(const level of quality){
    const errors=[]
    const p=await browser.newPage({viewport:{width,height},deviceScaleFactor,offline:engine==='chrome'})
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
    await p.route(/^https?:/,r=>{errors.push('External resource');r.abort()})
    const begin=Date.now()
    await p.goto(pathToFileURL(resolve('冲浪.html')).href)
    await p.waitForSelector('#game[data-mode=menu]')
    const opened=Date.now()-begin
    if(level!=='auto'){
      await p.click('[data-action=settings]')
      await p.click('[data-quality='+level+']')
      await p.click('[data-action=back].mainButton')
    }
    await p.waitForTimeout(1300)
    if(rush)await p.keyboard.press('l')
    else await p.click(tour?'#tour':'#start')
    if(!tour)await p.keyboard.down('w')
    console.log(level,'menu',opened+'ms')
    const info=await p.evaluate(async ({limit,tour,rush,air})=>{
      const surface=document.querySelector('#world'),app=document.querySelector('#game')
      const gl=surface.getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
      const sizes=[],delta=[],actual=[],hitches=[],bins=[],down=new Set()
      const update=(code,state)=>{
        if(down.has(code)===state)return
        if(state)down.add(code);else down.delete(code)
        document.dispatchEvent(new KeyboardEvent(state?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
      }
      let first,last,clock,modeName='',peak=0,face=''
      const passages=[],active=[],landings=[]
      let rotating=false
      const speed=document.getElementById('speed')
      await new Promise((done,fail)=>{
        const measure=t=>{
          const mode=app.dataset.mode
          if(first===undefined)first=t
          const sec=(t-first)*.001
          const now=performance.now()
          if(last!==undefined){
            delta.push(t-last);actual.push(now-clock)
            const period=Math.floor(sec)
            const bin=bins[period]??={frames:0,miss:0,max:0}
            bin.frames++
            if(t-last>25)bin.miss++
            bin.max=Math.max(bin.max,Math.round(t-last))
            if(t-last>34&&hitches.length<18)hitches.push([+sec.toFixed(3),Math.round(t-last)])
          }
          if(!sizes.length||sizes.at(-1).width!==surface.width||sizes.at(-1).height!==surface.height)
            sizes.push({t:+sec.toFixed(2),width:surface.width,height:surface.height})
          clock=now;last=t
          if(mode==='finish'||limit&&sec>limit){done();return}
          if(sec>175||mode!=='playing'||gl.isContextLost()){fail(Error('Interrupted at '+sec+'s, '+mode));return}
          if(tour&&!app.classList.contains('touring')){fail(Error('Premature tour exit'));return}
          // Watch only the public odometer. Hold the accelerator through
          // the opening and climb with the wall key. In air mode, wait for
          // an exposed lip at height before pressing jump.
          if(tour||rush){
            const stage=app.dataset.burst||'free'
            if(stage!==modeName){
              passages.push([+sec.toFixed(2),stage])
              modeName=stage
              rotating=stage==='air'
              if(stage==='loop')face=document.querySelector('#detail').textContent.includes('左壁')?'KeyA':'KeyD'
              if(stage==='land'||stage==='miss')landings.push([document.querySelector('#detail').innerText,document.querySelector('#trim').innerText])
            }
            if(stage==='loop'&&delta.length)active.push(delta.at(-1))
            if(stage!=='free')peak=Math.max(peak,Number(speed.textContent))
            if(tour){requestAnimationFrame(measure);return}
            if(air&&stage==='air'){
              const angle=Number(document.querySelector('#detail').innerText.match(/(\d+)°/)?.[1])
              if(angle>=288)rotating=false
            }
            const height=Number(document.querySelector('#detail').textContent.match(/([\d.]+) m/)?.[1])
            const cue=document.querySelector('#hint.show')?.textContent||''
            for(const key of ['KeyA','KeyD']){
              update(key,stage==='loop'&&key===face||stage==='land'&&cue.includes(key.at(-1)+' 切回外海'))
            }
            update('Space',air&&(stage==='loop'&&app.classList.contains('takeoff')&&height>4.6||stage==='air'))
            update('ArrowUp',air&&rotating&&landings.length%2===0)
            update('ArrowRight',air&&rotating&&landings.length%2===1)
            requestAnimationFrame(measure)
            return
          }
          const cycle=sec%11
          update('KeyD',cycle>.89&&cycle<1.14||cycle>7.19&&cycle<7.59)
          update('KeyA',cycle>4.22&&cycle<4.54||cycle>9.53&&cycle<9.84)
          update('Space',cycle>7.37&&cycle<7.5)
          update('ShiftLeft',sec%22>7.4&&sec%22<8.35)
          update('KeyC',sec>10.4&&sec%17<.15)
          requestAnimationFrame(measure)
        }
        requestAnimationFrame(measure)
      })
      for(const key of down)update(key,false)
      const stats=series=>{
        const ordered=series.slice().sort((a,b)=>a-b)
        const pct=q=>+ordered[Math.round((ordered.length-1)*q)].toFixed(2)
        return {median:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1),
          over25:ordered.filter(v=>v>25).length,over50:ordered.filter(v=>v>50).length}
      }
      const seconds=(last-first)*.001
      return {bins,gpu,sizes,bursts:tour||rush?{passages,peak,landings,loops:active.length?stats(active):null}:undefined,frames:delta.length,seconds:+seconds.toFixed(3),
        fps:+(delta.length/seconds).toFixed(2),frameMs:stats(delta),callbackMs:stats(actual),hitches,
        result:app.dataset.mode==='finish'?document.querySelector('#panel').innerText:null}
    },{limit,tour,rush,air})
    const data={...config,level,opened,...info,errors}
    const dest=resolve(out,[engine,width,height,deviceScaleFactor,level,tour?'tour'+(limit||''):air?'air'+limit:rush?'rush'+limit:limit||'all'].join('-')+'.json')
    await writeFile(dest,JSON.stringify(data,null,2)+'\n')
    console.log(JSON.stringify({level,...info,bins:undefined,errors}))
    assert.deepEqual(errors,[])
    if(rush&&limit>=9){
      assert.ok(info.bursts.peak>120)
      assert.ok(info.bursts.loops)
      assert.ok(info.bursts.passages.some(([,stage])=>stage==='exit'||stage==='air'))
      if(air&&limit>=11)assert.ok(info.bursts.landings.some(([s])=>s.includes('完美压浪')))
    }
    if(!limit)assert.ok(info.result)
    await p.close()
  }
}finally{await browser.close()}
