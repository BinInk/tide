// Operate the single offline file via real buttons and ordinary keys.
// Use the public sea link (or a fixed weather draw for touring).
// No clock changes, scene access, controller injection or dev hooks.
import { chromium, webkit } from 'playwright'
import { trimSeed, boostSeed } from './carve-line.mjs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const apple=!!process.env.WEBKIT
const engine=apple?'webkit':'chrome'
const dir=resolve('.qa/sea',engine)
const app=pathToFileURL(resolve('冲浪.html')).href
await mkdir(dir,{recursive:true})
const browser=apple?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const errors=[]
async function exercise(kind,width,height){
  const mobile=kind==='touch'||kind==='wide',tour=kind==='tour'
  const runOn={clockwise:trimSeed,counter:boostSeed,against:274}[kind]
  const seed=runOn??(kind==='wait'?481:kind==='touch'?27:kind==='wide'?12:16)
  const p=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,
    deviceScaleFactor:mobile||process.env.UHD?2:1,offline:!apple})
  p.setDefaultTimeout(16400)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/Shader Error|INVALID_OPERATION|声音加载未完成/.test(m.text()))errors.push(m.text().slice(0,420))})
  await p.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
  if(tour)await p.addInitScript(seed=>{
    window.addEventListener('click',e=>{
      if(!e.target.closest('#start,#tour'))return
      const original=Math.random
      Math.random=()=>{Math.random=original;return (seed+.5)/4294967296}
    },true)
  },seed)
  const shot=name=>p.screenshot({path:dir+'/'+kind+'-'+name+'.jpg',type:'jpeg',quality:95})
  const key=k=>p.keyboard.press(k)
  const hit=sel=>p.locator(sel).first()[mobile?'tap':'click']()
  const read=sel=>p.innerText(sel)
  const mode=name=>p.waitForSelector('#game[data-mode="'+name+'"]')
  const cue=name=>p.waitForSelector('main[data-burst="'+name+'"]',{state:'attached'})
  const seek=()=>mobile?hit('#seekWave'):key('j')
  const chart=()=>mobile?hit('#top [data-action=chart]'):key('n')
  const mark=()=>p.waitForSelector('#game.pursuing #pursuit.sailing')
  const none=()=>p.waitForSelector('#game:not(.pursuing)')
  const label=async()=>[await read('#task'),await read('#range'),await read('#pursuer')]
  try{
    await p.goto(tour?app:app+'?sea='+seed)
    await mode('menu')
    assert.equal(await p.evaluate(()=>typeof window.tide),'undefined')
    await hit(tour?'#tour':'#start')
    await mode('playing')
    if(runOn){
      // Hold forward into the formation. The rail remains neutral until
      // the player chooses to climb.
      await p.keyboard.down('w')
      if(kind==='against'){
        // Turn off the launch reef towards a breaking outlet offshore.
        await p.keyboard.down('d')
        await p.waitForTimeout(970)
        await p.keyboard.up('d')
        await p.waitForFunction(()=>document.querySelector('#hint.show')?.textContent.includes('出浪口'))
        await shot('warning')
        await cue('miss')
        assert.match(await read('#detail'),/逆浪.*白水推开/)
        await p.waitForFunction(()=>Number(document.querySelector('#speed').textContent)<39)
        const low=await read('#speed')
        await shot('wash')
        await p.waitForTimeout(1580)
        await p.keyboard.up('w')
        await key('Escape')
        await mode('pause')
        const stats=await read('#panel')
        assert.ok(!/回旋\s*[1-9]/.test(stats))
        console.log('Full throttle into the outlet, washed out at',low,'km/h, no lap')
      }else{
        const [lip,direction]=kind==='clockwise'?['左壁 ↻','a']:['右壁 ↺','d']
        await p.waitForFunction(s=>document.querySelector('#hint.show')?.textContent.includes(s),'进浪后按 '+direction.toUpperCase())
        await shot('entry')
        await cue('loop')
        assert.ok((await read('#detail')).includes(lip))
        if(kind==='counter'){
          await p.keyboard.down(direction)
          await p.waitForFunction(()=>/1[3-8][0-9]°/.test(document.querySelector('#detail').textContent))
          await shot('wall')
        }else{
          await p.waitForTimeout(1590)
          assert.match(await read('#detail'),/0\.0 m/)
          await shot('trough')
        }
        await cue('exit')
        assert.match(await read('#detail'),kind==='counter'?/360°/:/贴底滑出/)
        await p.keyboard.up('w')
        await p.keyboard.up(direction)
        console.log(lip,await read('#detail'))
        if(kind==='counter'){
          await p.keyboard.down('s')
          await cue('miss')
          assert.match(await read('#detail'),/逆浪.*白水推开/)
          await shot('reverse')
          await p.keyboard.up('s')
          await key('Escape')
          await mode('pause')
          assert.match(await read('#panel'),/回旋 1 圈/)
          console.log('Whitewater stopped a reverse entry after one clean loop')
        }
      }
      return
    }
    if(tour){
      await p.waitForSelector('main.touring')
      await cue('loop')
      await p.waitForFunction(()=>document.querySelector('main.takeoff[data-burst="loop"]')&&
        /爬壁|浪唇/.test(document.querySelector('#detail').textContent))
      await shot('lift')
      await cue('air')
      await p.waitForFunction(()=>document.querySelector('#detail').textContent.includes('抓板'))
      const aerial=await read('#detail')
      await shot('air')
      await cue('land')
      const land=await read('#detail')
      assert.match(land,/完美压浪/)
      await p.waitForSelector('main.touring')
      await p.keyboard.down('a')
      await p.waitForSelector('main:not(.touring)[data-mode=playing]')
      await p.keyboard.up('a')
      await chart();await mode('chart')
      assert.ok(await p.isVisible('#findSet'))
      console.log('Tour at sea',aerial,land,'steering handed over')
      return
    }
    if(kind==='wait'){
      await seek()
      await mark()
      const first=await label()
      await p.keyboard.down('w')
      await cue('loop')
      await none()
      await shot('waiting')
      await cue('exit')
      await mark()
      const next=await label()
      assert.notDeepEqual(first,next)
      await seek()
      await none()
      assert.match(next[0],/[↻↺]/)
      await p.keyboard.up('w')
      console.log('Search resumed at the next opening and could be cancelled',...next)
      return
    }
    if(mobile)await p.waitForSelector('#seekWave[aria-pressed=false]')
    await seek()
    await mark()
    const info=await label()
    assert.match(info[0],/[↻↺]/)
    assert.match(info[2],/秒/)
    if(mobile)assert.equal(await p.getAttribute('#seekWave','aria-pressed'),'true')
    await p.waitForTimeout(490)
    const moving=await label()
    assert.equal(moving[0],info[0])
    assert.notEqual(moving[2],info[2])
    await shot('bearing')
    await seek()
    await none()
    if(mobile)await p.waitForSelector('#seekWave[aria-pressed=false]')
    await chart()
    await mode('chart')
    assert.equal(await p.locator('#sheet .isle').count(),13)
    await hit('#findSet')
    const first=await read('#isleLabel')
    assert.match(first,/秒后合拢/)
    await hit('#findSet')
    assert.notEqual(await read('#isleLabel'),first)
    await hit('#sheet .isle[data-action=mark-7]')
    assert.equal(await read('#isleLabel strong'),'鲸歌湾')
    await hit('#findSet')
    assert.equal(await read('#isleLabel'),first)
    await p.waitForTimeout(310)
    await shot('map')
    const layout=await p.evaluate(()=>{
      const panel=document.querySelector('#panel')
      const nodes=['#findSet','#homeBreak','#plot .mainButton','#isleLabel']
      return {wide:panel.scrollWidth-panel.clientWidth,inside:nodes.every(name=>{
        const rect=document.querySelector(name).getBoundingClientRect()
        return rect.x>=0&&rect.right<=innerWidth+.25&&rect.y>0&&rect.bottom<innerHeight
      })}
    })
    assert.ok(layout.wide<=1&&layout.inside,JSON.stringify(layout))
    const name=await read('#isleLabel strong')
    await hit('#panel [data-action=sail]')
    await mode('playing');await mark()
    assert.equal(await read('#task'),name)
    await p.waitForTimeout(435)
    await shot('route')
    if(kind==='keys'){
      await key('h')
      await p.keyboard.down('s')
      await p.waitForTimeout(476)
      await p.keyboard.up('s')
      await p.waitForFunction(()=>Number(document.getElementById('speed').textContent)===0)
      await p.waitForFunction(()=>document.querySelector('#notice').textContent==='浪口合拢了')
      await none()
      assert.equal(await read('#speed'),'0')
      await shot('expired')
      await p.keyboard.down('w')
      await p.waitForFunction(()=>Number(document.getElementById('speed').textContent)>43)
      await p.keyboard.up('w')
      await key('g')
      await p.waitForSelector('main.pursuing #pursuit:not(.sailing)')
      await chart();await mode('chart')
      assert.equal(await p.locator('#findSet').count(),0)
      await key('Escape');await key('g');await none()
    }
    console.log(kind,info.join(' '),'→',moving[2],first.replaceAll('\n',' '),'OK')
  }catch(e){
    console.log(kind,'failed',await p.getAttribute('main','data-mode').catch(()=>''),(await label().catch(()=>[])).join(' '))
    await shot('last').catch(()=>{})
    throw e
  }finally{await p.close()}
}
try{
  const run=kind=>process.argv.length<=2||process.argv.slice(2).includes(kind)
  if(run('keys'))await exercise('keys',1540,866)
  if(run('touch'))await exercise('touch',390,844)
  if(run('wide'))await exercise('wide',844,390)
  if(run('wait'))await exercise('wait',1360,765)
  if(run('tour'))await exercise('tour',1440,810)
  if(run('clockwise'))await exercise('clockwise',1540,866)
  if(run('counter'))await exercise('counter',1540,866)
  if(run('against'))await exercise('against',1540,866)
  assert.deepEqual(errors,[])
  console.log(engine,browser.version(),'no application, graphics or network errors')
}finally{
  await browser.close()
  if(process.connected)process.disconnect()
}
