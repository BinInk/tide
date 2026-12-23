// Exercise the real free-ride entry with a fresh random course. These
// checks see the same text, controls and canvas as the player.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const offline=!process.env.DEV
const app=offline?pathToFileURL(resolve('冲浪.html')).href:'http://127.0.0.1:4176/tide.html'
const engine=process.env.WEBKIT?'webkit':'chrome'
const dir=resolve('.qa/rush-'+engine)
await mkdir(dir,{recursive:true})
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const errors=[],report=[]
async function surf(width,height,name,mobile=false){
  const scale=mobile||process.env.UHD?2:1
  const p=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,
    deviceScaleFactor:scale,offline:offline&&engine==='chrome'})
  p.setDefaultTimeout(13800)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{
    if(m.type()==='error'||/声音加载未完成|Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,750))
  })
  if(offline)await p.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
  const mode=m=>p.waitForSelector('#game[data-mode="'+m+'"]')
  const hit=selector=>p.locator(selector).first()[mobile?'tap':'click']()
  const shot=id=>p.screenshot({path:dir+'/'+name+'-'+id+'.jpg',type:'jpeg',quality:94,timeout:4000})
  const key=k=>p.keyboard.press(k)
  const detail=match=>p.waitForFunction(q=>document.querySelector('#detail').textContent.includes(q),match)
  const waitBurst=type=>p.waitForSelector('#game[data-burst="'+type+'"]')
  try{
    await p.goto(app)
    await mode('menu')
    if(offline)assert.equal(await p.evaluate(()=>typeof window.tide),'undefined')
    if(process.env.UHD){
      await hit('#top [data-action=settings]')
      await hit('[data-quality=ultra]')
      await hit('#panel .mainButton')
      await mode('menu')
    }
    await hit('#top [data-action="guide"]')
    await hit('#panel [data-action="practice"]')
    await mode('playing')
    if(!mobile)await p.keyboard.down('w')
    await p.waitForFunction(()=>document.querySelector('#hint.show')?.textContent.includes('金羽'))
    await p.waitForTimeout(632)
    await shot('find')
    await waitBurst('flight')
    await detail('金羽')
    await p.waitForFunction(n=>Number(document.querySelector('#speed').textContent)>n,mobile?92:122)
    await shot('boost')
    await waitBurst('loop')
    const direction=await p.innerText('#detail')
    assert.match(direction,/(左壁|右壁).*0\.0 m/)
    if(!mobile){
      const turn=direction.includes('右壁')?'d':'a'
      await p.keyboard.down(turn)
      await p.waitForFunction(()=>/1[5-9][0-9]°|2[0-5][0-9]°/.test(document.querySelector('#detail').textContent))
      await shot('wall')
      await waitBurst('exit')
      await p.keyboard.up(turn)
      await detail('360°')
    }else if(name==='wide'){
      // Cross-device path also runs under WebKit without CDP multi-touch.
      const rect=await p.locator('#stick').boundingBox()
      const x=rect.x+rect.width*.5,y=rect.y+rect.height*.5
      await p.mouse.move(x,y)
      await p.mouse.down()
      await p.mouse.move(x+(direction.includes('右壁')?65:-65),y)
      await p.waitForFunction(()=>document.querySelector('main.takeoff')&&
        Number(document.querySelector('#detail').textContent.match(/([\d.]+) m/)?.[1])>2)
      await hit('[data-input=jump]')
      await waitBurst('air')
      await p.mouse.up()
      await detail('出浪腾跃')
    }else{
      // Forward motion alone must not start a loop or an aerial trick.
      await p.waitForTimeout(900)
      await detail('0.0 m')
      await shot('trough')
      await waitBurst('exit')
      await detail('贴底滑出')
    }
    await shot('exit')
    const size=await p.evaluate(()=>{const c=document.querySelector('#world');return [c.width,c.height]})
    if(!mobile)await p.keyboard.up('w')
    if(mobile)await hit('#top [data-action=pause]')
    else await key('Escape')
    await mode('pause')
    const info=await p.innerText('.record')
    assert.match(info,mobile?/金羽 1.*回旋 0 圈/:/金羽 1.*回旋 1 圈/)
    assert.match(info,name==='wide'?/飞出 1 次/:/飞出 0 次/)
    await shot('result')
    report.push({name,direction,info,size})
    console.log(engine,name,direction,info,size)
    if(name==='keys'){
      await hit('#panel [data-action=settings]')
      const flag=p.locator('input[name=surges]')
      assert.equal(await flag.isChecked(),true)
      await flag.uncheck()
      await key('Escape')
      await mode('pause')
      await hit('#panel [data-action=restart]')
      await mode('playing')
      await key('h')
      await p.keyboard.down('w')
      await p.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>55)
      await p.waitForTimeout(4520)
      assert.equal(await p.getAttribute('#game','data-burst'),null)
      assert.ok(Number(await p.innerText('#speed'))<76)
      await key('Escape')
      assert.equal(await p.locator('.record').count(),0)
      await p.reload()
      await mode('menu')
      await hit('#top [data-action=settings]')
      assert.equal(await flag.isChecked(),false)
    }
  }catch(e){
    console.error(name,await p.locator('main').evaluate(el=>el.innerText.slice(0,380)),errors)
    await shot('error').catch(()=>{})
    throw e
  }finally{await p.close()}
}
try{
  const set=process.argv.slice(2)
  if(!set.length||set.includes('keys'))await surf(process.env.UHD?1920:1440,process.env.UHD?1080:810,'keys')
  if(!set.length||set.includes('touch'))await surf(390,844,'touch',true)
  if(!set.length||set.includes('wide'))await surf(844,390,'wide',true)
  assert.deepEqual(errors,[])
  await writeFile(dir+'/runs.json',JSON.stringify(report,null,2))
}finally{await browser.close()}
