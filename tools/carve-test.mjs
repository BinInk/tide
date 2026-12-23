// Drive the offline build solely through the UI. Fix just the two draws
// for the lesson seed so the swap crosses from a right wall to a left wall.
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const apple=!!process.env.WEBKIT,dev=!!process.env.DEV
const dir=resolve('.qa/control',apple?'webkit':'chrome')
await mkdir(dir,{recursive:true})
const browser=apple?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const page=await browser.newPage({viewport:{width:1440,height:810},offline:!dev&&!apple})
page.setDefaultTimeout(16000)
const errors=[],results=[]
page.on('pageerror',error=>errors.push(error.message))
page.on('console',m=>{if(m.type()==='error'||/Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,440))})
if(!dev)await page.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
const mode=m=>page.waitForSelector('main[data-mode="'+m+'"]')
const cue=s=>page.waitForFunction(s=>document.querySelector('main').dataset.burst===s,s)
const shot=name=>page.screenshot({type:'jpeg',quality:93,path:resolve(dir,name+'.jpg')})
const keys=page.keyboard
async function run(id,launch){
  await launch()
  await mode('playing')
  if(id==='takeoff'){
    // Navigating to an island must not suppress the takeoff cue or lose
    // the selected destination when we leave the face.
    await keys.press('n')
    await mode('chart')
    await page.click('#panel [data-action=mark-7]')
    await page.click('#panel [data-action=sail]')
    await mode('playing')
    await page.waitForSelector('#game.pursuing #pursuit.sailing')
    assert.equal(await page.innerText('#task'),'鲸歌湾')
  }
  if(id!=='coast')await keys.down('w')
  await cue('loop')
  const left=id==='takeoff'
  const side=await page.innerText('#detail')
  assert.match(side,left?/左壁/:/右壁/)
  const straight=id==='straight',air=id==='takeoff'
  let trigger=0,exit=''
  if(!straight){
    await keys.down('Shift')
    await keys.down(left?'a':'d')
    trigger=await (await page.waitForFunction(target=>{
      const h=Number(document.querySelector('#detail').textContent.match(/([\d.]+) m/)?.[1])
      return document.querySelector('#game.takeoff')&&h>=target&&h
    },air?4.9:1.1)).jsonValue()
    if(air){
      const hint=page.locator('#hint.show strong')
      assert.ok(await hint.isVisible())
      assert.match(await hint.innerText(),/空格 飞出/)
      assert.equal(await page.locator('#game.pursuing #pursuit.sailing').count(),1)
      await shot('ready')
      await keys.press('Space')
    }
    await keys.up(left?'a':'d')
    if(id==='cut')await keys.down('a')
    await keys.up('Shift')
  }
  if(air){
    await cue('air')
    assert.equal(await page.innerText('#task'),'鲸歌湾')
    await shot(id+'-fly')
    await cue('land')
  }else await cue('exit')
  if(id==='cut')await keys.up('a')
  await keys.up('w')
  exit=await page.innerText('#detail')
  assert.match(exit,straight?/贴底滑出/:air?/落水|压浪/:/下切/)
  await keys.press('Escape')
  await mode('pause')
  const record=(await page.innerText('.record')).replace(/\s+/g,' ')
  assert.match(record,/回旋 0 圈/)
  assert.match(record,straight?/最高爬壁 0.0 m 下切 0 次 飞出 0 次/:air?/下切 0 次 飞出 1 次/:/下切 1 次 飞出 0 次/)
  const peak=Number(record.match(/最高爬壁 ([\d.]+) m/)[1])
  assert.ok(straight||trigger>0&&peak>=trigger)
  const info={id,side,trigger,peak,exit,record}
  console.log(info)
  results.push(info)
  await shot(id)
  return info
}

try{
  await page.goto(dev?'http://127.0.0.1:4176/tide.html':pathToFileURL(resolve('冲浪.html')).href)
  await mode('menu')
  if(!dev)assert.equal(await page.evaluate(()=>typeof window.tide),'undefined')
  await page.evaluate(()=>{
    document.addEventListener('click',e=>{
      const act=e.target.closest('[data-action]')?.dataset.action
      if(act!=='lesson'&&act!=='practice')return
      const seed=act==='lesson'?243:3,random=Math.random
      Math.random=()=>{Math.random=random;return (seed+.5)/4294967296}
    },true)
  })
  await run('straight',()=>page.click('#lesson'))
  const ease=await run('coast',async()=>{
    await keys.press('Escape')
    await mode('playing')
    await keys.down('w')
    await keys.press('r')
    await page.locator('#notice.show').filter({hasText:'再试同一道浪'}).waitFor()
  })
  const cut=await run('cut',()=>page.click('#panel [data-action="restart"]'))
  const air=await run('takeoff',()=>page.click('#panel [data-action="practice"]'))
  assert.ok(ease.peak-ease.trigger>cut.peak-cut.trigger+.18)
  assert.ok(air.peak>cut.peak+1)
  assert.deepEqual(errors,[])
  await writeFile(resolve(dir,'results.json'),JSON.stringify(results,null,2))
  console.log('PASS',apple?'WebKit':'Chrome','launch, flat line, R, coast, retry, counter-turn, switch waves, left wall, island navigation, takeoff and landing')
}catch(error){
  console.error(await page.locator('main').evaluate(el=>el.innerText.slice(0,550)),errors)
  await shot('error').catch(()=>{})
  throw error
}finally{await browser.close();if(process.connected)process.disconnect()}
