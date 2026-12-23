// End-to-end regressions for the offline island game. The rider below
// sees only the same HUD as the player and uses ordinary key events.
import {chromium,webkit} from 'playwright'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const app=pathToFileURL(resolve('冲浪.html')).href
const engine=process.env.WEBKIT?'webkit':'chrome'
const dir=resolve('.qa/cove-'+engine)
await mkdir(dir,{recursive:true})
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const errors=[]
async function open(width,height,mobile=false){
  const p=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,
    acceptDownloads:true,deviceScaleFactor:mobile?2:1,offline:engine==='chrome'})
  p.setDefaultTimeout(18500)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{
    if(m.type()==='error'||/声音加载未完成|Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,600))
  })
  await p.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
  const mode=m=>p.waitForSelector('#game[data-mode="'+m+'"]')
  const action=(a,parent='')=>p.locator(parent+' [data-action="'+a+'"]').first()[mobile?'tap':'click']()
  const shot=name=>p.screenshot({path:dir+'/'+name+'.jpg',type:'jpeg',quality:93})
  const key=k=>p.keyboard.press(k)
  await p.goto(app)
  await mode('menu')
  assert.equal(await p.evaluate(()=>typeof window.tide),'undefined')
  return {p,mode,action,shot,key}
}
// A free ocean point can now contain a travelling crest. Sample
// neighbouring open water without accepting a wave as a custom pin.
async function pinOpenWater(p,sheet,touch=false){
  for(const [u,v] of [[.278,.87],[.278,.92],[.36,.89],[.34,.95],[.29,.78],[.38,.8],[.21,.83],[.55,.93]]){
    const x=sheet.x+sheet.width*u,y=sheet.y+sheet.height*v
    if(touch)await p.touchscreen.tap(x,y)
    else await p.mouse.click(x,y)
    if(await p.innerText('#isleLabel strong')==='海上标记')return
  }
  assert.fail('No free chart pin could be placed')
}
async function chart(){
  const {p,key,mode,shot,action}=await open(1344,756)
  await p.click('#start');await mode('playing')
  await key('n');await mode('chart')
  assert.equal(await p.locator('#sheet .isle').count(),13)
  const sheet=await p.locator('#sheet').boundingBox()
  await p.mouse.click(sheet.x+.74*sheet.width,sheet.y+.85*sheet.height)
  assert.equal(await p.innerText('#isleLabel strong'),'潮汐岛')
  await pinOpenWater(p,sheet)
  assert.equal(await p.innerText('#isleLabel strong'),'海上标记')
  await action('sail');await mode('playing')
  await p.waitForSelector('#game.pursuing #pursuit.sailing')
  assert.equal(await p.innerText('#task'),'海上标记')
  await key('n');await mode('chart')
  assert.equal(await p.innerText('#isleLabel strong'),'海上标记')
  await shot('pinned')
  await action('mark-7')
  assert.equal(await p.innerText('#isleLabel strong'),'鲸歌湾')
  await shot('chart')
  await action('sail');await mode('playing')
  await p.waitForSelector('#game.pursuing #pursuit.sailing')
  assert.equal(await p.innerText('#task'),'鲸歌湾')
  await p.waitForFunction(()=>document.querySelector('#pursuer').textContent.includes('白弧'))
  await p.waitForTimeout(140)
  assert.equal(await p.locator('#notice.show').count(),0)
  assert.equal(await p.locator('#hint.show').count(),0)
  assert.match(await p.locator('#courseArc').getAttribute('style'),/rotate/)
  await key('b')
  assert.equal(await p.getAttribute('#top [data-action=rear]','aria-pressed'),'true')
  await p.waitForTimeout(1700);await shot('astern');await key('b')
  await key('Escape');await mode('pause')
  await key('n');await mode('chart');await key('n');await mode('pause')
  await key('Escape');await mode('playing')
  await key('n');await mode('chart')
  await p.click('#homeBreak');assert.equal(await p.innerText('#isleLabel strong'),'穿浪光圈')
  await action('unmark');await mode('playing')
  await p.waitForSelector('#game:not(.pursuing)')
  await key('g')
  await p.waitForSelector('#game.pursuing #pursuit:not(.sailing)')
  await key('n');await mode('chart')
  assert.equal(await p.locator('#panel [data-action=sail]').count(),0)
  await key('Escape');await key('g')
  await p.waitForSelector('#game:not(.pursuing)')
  await p.close()
  console.log('13 destinations, return to wave, rear view, pause, summon and dismiss')
}
async function pursuit(){
  const full=!!process.env.COVE_4K
  const {p,mode,key,action,shot}=full?await open(1920,1080):await open(1280,720)
  if(full){
    await p.click('[data-action=settings]')
    await p.click('[data-quality=ultra]')
    await p.click('[data-action=back].mainButton')
    await p.waitForTimeout(1150)
  }
  await p.click('#chase');await mode('playing')
  await p.waitForSelector('#game.pursuing')
  const result=await p.evaluate(()=>new Promise(resolve=>{
    const $=s=>document.querySelector(s),hud=$('#pursuit')
    const wrap=d=>Math.atan2(Math.sin(d),Math.cos(d))
    const keys=new Set()
    function set(code,on){
      if(on===keys.has(code))return
      if(on)keys.add(code);else keys.delete(code)
      document.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
    }
    const start=performance.now(),trace=[],stages=[],cadence=[],skips=[]
    let last=0,prior=0,move=0
    set('KeyW',true)
    const next=now=>{
      const t=(now-start)*.001,dt=t-last
      if(prior){
        cadence.push(now-prior)
        if(now-prior>25)skips[Math.floor(t)]=(skips[Math.floor(t)]||0)+1
      }
      prior=now
      if(dt>.171){
        const hint=$('#needle').style.transform
        const direction=parseFloat(hint.slice(hint.indexOf('(')+1))
        const status=$('#task').textContent
        const count=hud.dataset.count
        const diving=hud.classList.contains('close')
        const stage=[status,count].join(' ')
        if(stages.at(-1)?.[1]!==stage)stages.push([+t.toFixed(2),stage])
        const arc=$('#courseArc').style.transform
        const angle=wrap(direction-parseFloat(arc.slice(arc.indexOf('(')+1)))
        if(!Number.isFinite(angle))throw Error('Missing course arc')
        move=t<1.11?0:Math.abs(angle)>.119?Math.sign(angle):0
        set('KeyD',move>0);set('KeyA',move<0);set('Space',diving)
        trace.push([+t.toFixed(2),stage,$('#range').textContent,+direction.toFixed(3),move,diving])
        last=t
      }
      const won=hud.classList.contains('escaped')
      if(won||hud.classList.contains('caught')||t>55||$('#game').dataset.mode!=='playing'){
        for(const code of keys)set(code,false)
        const ordered=cadence.sort((a,b)=>a-b)
        const frame=q=>+ordered[Math.round(q*(ordered.length-1))].toFixed(2)
        resolve({won,trace,stages,skips:Array.from(skips,x=>x||0),width:$('#world').width,height:$('#world').height,frameCount:cadence.length,displayFps:+(cadence.length/t).toFixed(2),
          over25:cadence.filter(n=>n>25).length,over50:cadence.filter(n=>n>50).length,
          p50:frame(.5),p95:frame(.95),p99:frame(.99),max:frame(1)})
        return
      }
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  }))
  await writeFile(dir+'/voyage.json',JSON.stringify(result,null,2))
  console.log({engine,...result,trace:undefined})
  if(full){
    assert.equal(result.width,3840);assert.equal(result.height,2160)
  }
  await shot('outcome')
  assert.ok(result.won,'Failed to escape, see '+dir+'/voyage.json')
  assert.equal(await p.getAttribute('#pursuit','data-count'),'3')
  assert.match(await p.innerText('#pursuer'),/成功脱身/)
  await key('p');await mode('photo');await key('v')
  assert.equal(await p.getAttribute('[data-action=portrait]','aria-pressed'),'true')
  if(full){
    await p.waitForTimeout(333)
    await key('k')
    await p.waitForSelector('#replay[aria-pressed=true]')
    const stats=await p.evaluate(async()=>{
      const gaps=[]
      const slider=document.getElementById('rewind'),replay=document.getElementById('replay')
      let prior=0,first=0,changes=0,j=0
      const skips=[]
      while(replay.getAttribute('aria-pressed')==='true'){
        const now=await new Promise(resolve=>requestAnimationFrame(resolve))
        if(slider.valueAsNumber!==j)changes++
        j=slider.valueAsNumber
        if(!first)first=now
        if(prior){
          gaps.push(now-prior)
          const i=Math.floor((now-first)/1000)
          if(now-prior>25)skips[i]=(skips[i]||0)+1
        }
        prior=now
        if(now-first>12000)throw Error('Replay did not complete')
      }
      const fps=1000*gaps.length/(prior-first)
      const sorted=gaps.sort((a,b)=>a-b)
      return {frames:gaps.length,changes,skips:Array.from(skips,x=>x||0),fps:+fps.toFixed(2),peak:+sorted.at(-1).toFixed(2),
        p95:+sorted[Math.floor(sorted.length*.95)].toFixed(2),max:+slider.max,index:j}
    })
    console.log('4K portrait playback',stats)
    assert.equal(stats.max,stats.index)
    assert.ok(stats.changes>60)
  }
  await key('Home');await key('Shift+ArrowRight')
  assert.equal(await p.locator('#rewind').inputValue(),'10')
  await key('End')
  await p.waitForTimeout(290);await shot('portrait')
  const [dl]=await Promise.all([p.waitForEvent('download'),action('save')])
  const bytes=await readFile(await dl.path())
  assert.equal(bytes.readUInt32BE(16),3840);assert.equal(bytes.readUInt32BE(20),2160)
  assert.ok(bytes.length>300000)
  await dl.saveAs(dir+'/portrait.png')
  await key('Escape');await mode('playing')
  await p.waitForSelector('#game:not(.pursuing)')
  await key('n');await mode('chart')
  assert.equal(await p.locator('#sheet .found').count(),1)
  assert.match(await p.innerText('#sheet .found'),/花月湾/)
  assert.equal(await p.locator('#sheet .cleared').count(),1)
  await action('mark-0')
  assert.match(await p.innerText('#isleLabel span'),/已穿过月门/)
  await shot('moonlog')
  await p.reload();await mode('menu')
  await key('g');await mode('playing')
  await p.keyboard.down('s');await p.waitForTimeout(440);await p.keyboard.up('s')
  await p.waitForSelector('#pursuit.caught',{timeout:28000})
  await shot('caught')
  await key('g')
  await p.waitForSelector('#game.pursuing #pursuit:not(.caught)')
  await key('n');await mode('chart')
  if(await p.evaluate(()=>{try{return !!localStorage.getItem('wildflow:footprints:1')}catch{return false}})){
    assert.equal(await p.locator('#sheet .found').count(),1)
    assert.equal(await p.locator('#sheet .cleared').count(),1)
  }
  await p.close()
  console.log('Full pursuit, recent history, portrait, 3840×2160 download, log, capture and replay')
}
async function touch(){
  const {p,mode,shot,action}=await open(390,844,true)
  await p.tap('#chase');await mode('playing')
  await p.waitForSelector('#game.touch.pursuing')
  await p.waitForTimeout(1010);await shot('vertical')
  await action('rear','#top')
  assert.equal(await p.getAttribute('#top [data-action=rear]','aria-pressed'),'true')
  await action('chart','#top');await mode('chart')
  await shot('chart-vertical')
  await p.setViewportSize({width:844,height:390})
  await p.waitForTimeout(470);await shot('chart-wide')
  await action('back','#panel');await mode('playing')
  await action('summon','#top')
  await p.waitForSelector('#game:not(.pursuing)')
  await action('chart','#top');await mode('chart')
  const sheet=await p.locator('#sheet').boundingBox()
  await pinOpenWater(p,sheet,true)
  assert.equal(await p.innerText('#isleLabel strong'),'海上标记')
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(200)
  assert.equal(await p.innerText('#isleLabel strong'),'海上标记')
  await shot('turned')
  await p.setViewportSize({width:844,height:390})
  await p.waitForTimeout(200)
  await action('mark-6');await action('sail')
  await mode('playing');await p.waitForSelector('#game.pursuing #pursuit.sailing')
  assert.equal(await p.innerText('#task'),'珊瑚环礁')
  assert.match(await p.innerText('#pursuer'),/白弧/)
  assert.equal(await p.locator('#notice.show').count(),0)
  await p.tap('[data-input=jump]')
  await p.waitForTimeout(525);await shot('wide')
  await action('photo','#top');await mode('photo');await action('portrait')
  await p.waitForTimeout(438)
  await shot('portrait-touch')
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(338);await shot('portrait-turned')
  assert.equal(await p.getAttribute('[data-action=portrait]','aria-pressed'),'true')
  await action('back','#studio');await mode('playing')
  await p.close()
  console.log('Touch, portrait/landscape, sea chart and pursuit')
}
// Multi-touch from the browser's device emulator. Two fingers stay
// down through dismount and both shore turns. The only input signal for
// guidance is the displayed bearing, as it is for the keyboard test.
async function fingers(){
  if(engine!=='chrome')throw Error('The multi-touch protocol requires Chromium')
  const {p,mode,shot,action}=await open(390,844,true)
  const cdp=await p.context().newCDPSession(p)
  const dispatch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const middle=async(id,path)=>{
    const {x,y,width,height}=await p.locator(path).boundingBox()
    return {x:x+width/2,y:y+height/2,id}
  }
  await p.tap('#chase');await mode('playing')
  await p.waitForSelector('#game.touch.pursuing')
  await p.waitForTimeout(295)
  const center=await middle(1,'#stick')
  const extent=((await p.locator('#stick').boundingBox()).width-56)/2
  const accelerate=await middle(2,'[data-input="gas"]')
  const vault=await middle(3,'[data-input="jump"]')
  await dispatch('touchStart',center,accelerate)
  await p.waitForSelector('[data-input="gas"].on')
  let leap=false
  const log=[],begin=Date.now()
  let result=false
  try{
    for(;;){
      const t=(Date.now()-begin)/1000
      const ui=await p.evaluate(()=>{
        const status=document.getElementById('pursuit')
        const hint=document.getElementById('needle').style.transform
        const arc=document.getElementById('courseArc').style.transform
        return {angle:parseFloat(hint.slice(hint.indexOf('(')+1))-parseFloat(arc.slice(arc.indexOf('(')+1)),
          stage:document.getElementById('task').textContent,count:status.dataset.count,
          label:document.querySelector('[data-input=gas]').textContent,
          charge:status.classList.contains('close'),won:status.classList.contains('escaped'),
          lost:status.classList.contains('caught')}
      })
      const mark=[ui.stage,ui.count,ui.label].join(' ')
      if(log.at(-1)?.[1]!==mark)log.push([+t.toFixed(2),mark])
      if(ui.won||ui.lost||t>38){result=ui.won;break}
      const turn=ui.angle
      assert.ok(Number.isFinite(turn))
      const steer=t<.93?0:Math.min(1,Math.max(-1,2.72*Math.atan2(Math.sin(turn),Math.cos(turn))))
      const hand={...center,x:center.x+extent*steer}
      if(ui.charge!==leap){
        leap=ui.charge
        if(leap)await dispatch('touchStart',hand,accelerate,vault)
        else await dispatch('touchEnd',hand,accelerate)
      }
      await dispatch('touchMove',hand,accelerate,...(leap?[vault]:[]))
      await p.waitForTimeout(72)
    }
  }finally{
    await dispatch('touchEnd')
  }
  console.log(log)
  await shot('fingers')
  assert.ok(result,'could not escape with touch input')
  assert.ok(log.some(([,s])=>s.includes('奔跑')))
  await action('photo','#top');await mode('photo')
  await action('portrait')
  await p.tap('#replay');await p.waitForSelector('#replay[aria-pressed=true]')
  await p.waitForTimeout(740)
  await p.tap('#replay')
  await shot('fingers-replay')
  const then=await p.locator('#rewind').inputValue()
  await p.waitForTimeout(230)
  assert.equal(await p.locator('#rewind').inputValue(),then)
  await p.close()
  console.log('Multi-touch steering on sea and land, escape and portrait replay')
}
try{
  console.log(engine,browser.version())
  const only=process.argv[2]
  if(only==='fingers')await fingers()
  for(const run of [chart,pursuit,touch])if(!only||only===run.name)await run()
  assert.deepEqual(errors,[])
}finally{await browser.close()}
