// Black-box checks. Take off with the actual jump edge, hold the
// grab, and release by reading the same trim indicator as the player.
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dev=!!process.env.DEV,apple=!!process.env.WEBKIT
const file=dev?'http://127.0.0.1:4176/tide.html':pathToFileURL(resolve('冲浪.html')).href
const dir=resolve('.qa/air',apple?'webkit':'chrome')
await mkdir(dir,{recursive:true})
const browser=apple?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const results=[],errors=[]
async function exercise(kind,width=1440,height=810){
  const mobile=kind==='touch'||kind==='wide',pad=kind==='pad'
  const p=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,
    deviceScaleFactor:mobile||process.env.UHD?2:1,offline:!dev&&!apple})
  p.setDefaultTimeout(15800)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,530))})
  if(!dev)await p.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
  if(pad)await p.addInitScript(()=>{
    window.joy={connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.joy]})
  })
  const shot=tag=>p.screenshot({path:dir+'/'+kind+'-'+tag+'.jpg',type:'jpeg',quality:95})
  const mode=tag=>p.waitForSelector('main[data-mode="'+tag+'"]')
  const cue=tag=>p.waitForFunction(tag=>document.querySelector('main').dataset.burst===tag,tag)
  const key=(key,on)=>on?p.keyboard.down(key):p.keyboard.up(key)
  const setPad=(k,on)=>p.evaluate(({k,on})=>{window.joy.buttons[k]={pressed:on,value:+on}},{k,on})
  const center=(selector,id)=>p.locator(selector).evaluate((el,id)=>{
    const r=el.getBoundingClientRect()
    return {x:r.x+r.width*.5,y:r.y+r.height*.5,id,force:.64,radiusX:4,radiusY:4}
  },id)
  try{
    await p.goto(file)
    await mode('menu')
    if(!dev)assert.equal(await p.evaluate(()=>typeof window.tide),'undefined')
    if(process.env.INPUT_LOG){
      p.on('console',m=>{if(m.type()==='log')console.log(kind,m.text().slice(0,180))})
      await p.evaluate(()=>{
        const clock=performance.now()
        const log=(...args)=>console.log(((performance.now()-clock)*.001).toFixed(3),...args)
        for(const event of ['pointerdown','pointerup','pointercancel'])document.addEventListener(event,e=>log(event,e.pointerId,e.target.id,e.target.dataset.input||'',e.clientX,e.clientY),true)
        const d=document.querySelector('#detail')
        new MutationObserver(()=>log(d.innerText,document.querySelector('main').classList.contains('takeoff'))).observe(d,{childList:true,subtree:true})
      })
    }
    if(process.env.SEED)await p.evaluate(seed=>{
      document.addEventListener('keydown',e=>{
        if(e.code!=='KeyL')return
        const random=Math.random
        Math.random=()=>{Math.random=random;return (seed+.5)/4294967296}
      },true)
    },Number(process.env.SEED))
    // The optional practice launch keeps the aerial drill reproducible.
    if(mobile){
      await p.tap('#top [data-action="guide"]')
      await p.tap('#panel [data-action="practice"]')
    }else await p.keyboard.press('l')
    await mode('playing')
    await p.evaluate(()=>{
      const speed=document.querySelector('#speed')
      const game=document.querySelector('main')
      window.delivery=[]
      const meter=new MutationObserver(()=>{
        if(game.dataset.burst==='air')window.delivery=[+speed.innerText]
        if(game.dataset.burst==='land')window.delivery.push(+speed.innerText)
      })
      meter.observe(document.querySelector('#readings'),{childList:true,subtree:true})
    })
    const cdp=mobile?await p.context().newCDPSession(p):null
    const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const gas=mobile&&await center('[data-input="gas"]',1)
    const grab=mobile&&await center('[data-input="jump"]',2)
    if(mobile)await touch('touchStart',gas)
    else if(pad)await setPad(7,true)
    else await key('w',true)
    const rounds=kind==='keys'?2:1
    for(let i=0;i<rounds;i++){
      await cue('loop')
      const side=(await p.innerText('#detail')).includes('右壁')?1:-1
      const turn=side>0?'d':'a'
      const board=mobile&&await center('#stick',4)
      const up=mobile&&{...board,x:board.x+side*64}
      if(mobile){
        await touch('touchStart',gas,board)
        await touch('touchMove',gas,up)
      }else if(pad)await p.evaluate(x=>{window.joy.axes[0]=x},side)
      else await key(turn,true)
      await p.waitForFunction(()=>document.querySelector('#game.takeoff')&&
        Number(document.querySelector('#detail').innerText.match(/([\d.]+) m/)?.[1])>3.9)
      if(mobile)await touch('touchStart',gas,up,grab)
      else if(pad)await setPad(0,true)
      else await key('Space',true)
      await cue('air')
      if(mobile){
        await touch('touchEnd')
        await touch('touchStart',gas,grab)
      }else if(pad){
        await p.evaluate(()=>{window.joy.axes[0]=0})
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      }else await key(turn,false)
      const axis=i?'ArrowLeft':'ArrowUp'
      if(mobile){
        assert.equal(await p.innerText('[data-input="jump"]'),'抓板')
        if(kind==='wide')await touch('touchStart',gas,grab,await center('[data-input="rightRoll"]',3))
        else{
          const stick=await center('#stick',3)
          await touch('touchStart',gas,grab,stick)
          await touch('touchMove',gas,grab,{...stick,y:stick.y-64})
        }
      }else if(pad)await p.evaluate(()=>{window.joy.axes[0]=-1})
      else await key(axis,true)
      await p.waitForFunction(()=>/\d+°/.test(document.querySelector('#detail').innerText)&&document.querySelector('#detail').innerText.includes('抓板'))
      await p.waitForFunction(()=>document.querySelector('#balance').dataset.cue==='open'&&
        Number(document.querySelector('#detail').innerText.match(/(\d+)°/)?.[1])>261)
      const release=await p.innerText('#detail')
      if(mobile)await touch('touchEnd')
      else if(pad)await p.evaluate(()=>{window.joy.axes[0]=0})
      else await key(axis,false)
      await shot('grab'+i)
      await p.waitForFunction(()=>document.querySelector('#balance').dataset.cue==='set')
      if(mobile)await touch('touchStart',gas)
      else if(pad)await setPad(0,false)
      else await key('Space',false)
      await cue('land')
      const before=await p.evaluate(()=>window.delivery[0])
      const detail=await p.innerText('#detail')
      const move=await p.innerText('#trim')
      assert.match(detail,/完美压浪/)
      assert.match(move,/抓板/)
      assert.match(move,pad?/转体/:kind==='wide'?/右侧翻/:i?/左侧翻/:/前翻/)
      if(i)assert.match(detail,/连浪 × 2/)
      const route=await p.innerText('#hint')
      const recover=i+1<rounds&&route.includes('切回外海')
      const out=route.includes('A')?'a':'d'
      if(recover){
        console.log('Steering off the shoal',await p.innerText('#hint'))
        await key(out,true)
      }
      await p.waitForFunction(()=>window.delivery.length>3&&Math.max(...window.delivery.slice(1))>=136)
      if(recover){
        await p.waitForFunction(()=>!document.querySelector('#hint.show')?.innerText.includes('切回外海'))
        await key(out,false)
      }
      await shot('landing'+i)
      const after=await p.evaluate(()=>Math.max(...window.delivery.slice(1)))
      assert.ok(after>before+5,'Impact failed to accelerate '+before+' → '+after)
      console.log(kind,i,release,move,detail,before,after)
      results.push({kind,i,release,move,detail,before,after})
    }
    if(mobile){await touch('touchEnd');await p.tap('#top [data-action="pause"]')}
    else await p.keyboard.press('Escape')
    await mode('pause')
    assert.match(await p.innerText('.record'),new RegExp('最佳连浪 × '+rounds))
    await shot('record')
  }catch(error){
    console.error(kind,await p.locator('main').evaluate(el=>el.innerText.slice(0,390)),errors)
    await shot('error').catch(()=>{})
    throw error
  }finally{await p.close()}
}
try{
  const runs=process.argv.slice(2)
  const run=kind=>!runs.length||runs.includes(kind)
  if(run('keys'))await exercise('keys',process.env.UHD?1920:1440,process.env.UHD?1080:810)
  if(run('pad'))await exercise('pad')
  if(!apple&&run('touch'))await exercise('touch',390,844)
  if(!apple&&run('wide'))await exercise('wide',844,390)
  assert.deepEqual(errors,[])
  await writeFile(dir+'/results.json',JSON.stringify(results,null,2))
}finally{await browser.close()}
