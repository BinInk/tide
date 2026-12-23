// Exercise the exported file through the public fitting room. No scene API.
import { chromium,webkit } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const apple=!!process.env.WEBKIT
const out=resolve('.qa/looks',apple?'webkit':'chrome')
await mkdir(out,{recursive:true})
const browser=apple?await webkit.launch():await chromium.launch({
  channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const errors=[]
async function tryOn(touch){
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:810},
    hasTouch:touch,isMobile:touch,offline:!apple,deviceScaleFactor:touch?2:1})
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,440))})
  await page.route(/^https?:/,r=>{errors.push(r.request().url());return r.abort()})
  const mode=m=>page.waitForSelector('main[data-mode="'+m+'"]')
  const activate=selector=>touch?page.tap(selector):page.click(selector)
  const shot=name=>page.screenshot({path:resolve(out,(touch?'touch-':'keys-')+name+'.jpg'),type:'jpeg',quality:94})
  const open=async()=>{
    await mode('menu')
    await activate('#top [data-action="closet"]')
    await mode('closet')
  }
  const chosen=(field,i)=>'#closet [data-pick="'+field+'"][data-index="'+i+'"]'
  const set=(field,i)=>activate(chosen(field,i))
  async function check(expected){
    for(const [field,i] of Object.entries(expected)){
      if(field==='eyes'||field==='cheek'){
        assert.equal(await page.inputValue('#closet input[name="'+field+'"]'),String(i))
      }else{
        assert.equal(await page.locator('#closet [data-pick="'+field+'"][aria-pressed=true]').count(),1)
        assert.equal(await page.getAttribute(chosen(field,i),'aria-pressed'),'true')
      }
    }
  }
  const save=async()=>{
    await activate('#closet [data-action=wear]')
    await mode('menu')
  }
  try{
    await page.goto(pathToFileURL(resolve('冲浪.html')).href)
    await open()
    await check({face:1,hair:2,suit:1,tone:1,flower:0,eyes:50,cheek:50,view:0})
    if(!touch){
      await page.locator('.turn').press('ArrowLeft')
      await page.locator('.turn').press('ArrowLeft')
      await page.mouse.move(366,371)
      await page.mouse.down()
      await page.mouse.move(221,393,{steps:14})
      await page.mouse.up()
    }
    await shot('braid')
    await set('face',0)
    await check({hair:0,flower:1,tone:0,suit:0})
    await shot('ponytail')
    await set('hair',1)
    await set('tone',2)
    await set('suit',3)
    await page.locator('#closet input[name=cheek]').press('Home')
    await page.locator('#closet input[name=eyes]').press('End')
    const custom={face:0,hair:1,suit:3,tone:2,flower:1,eyes:100,cheek:0}
    await check(custom)
    await shot('wavy')
    for(const view of [1,2,3]){
      await set('view',view)
      await check({view})
      await shot(['face','body','run','surf'][view])
    }
    await save()
    await page.reload()
    await open()
    await check({...custom,view:0})
    await set('face',1)
    if(touch)await activate('#closet [data-action=back]')
    else await page.keyboard.press('Escape')
    await open()
    await check(custom)
    if(touch){
      for(const [width,height] of [[844,390],[568,320],[480,320],[320,568]]){
        await page.setViewportSize({width,height})
        await page.waitForFunction(w=>innerWidth===w,width)
        await set('view',1)
        assert.ok(await page.evaluate(()=>{
          const panel=document.querySelector('.wardrobe').getBoundingClientRect()
          const views=document.querySelector('.try').getBoundingClientRect()
          const items=document.querySelector('.fittings')
          return views.left>=0&&views.right<=innerWidth&&(panel.left>=views.right||panel.top>=views.bottom)&&
            panel.top>=0&&panel.right<=innerWidth+1&&items.scrollWidth<=items.clientWidth+1
        }))
        await shot(width)
      }
    }
    await activate('.reset-look')
    await check({face:0,hair:0,flower:1,suit:0,eyes:50,cheek:50})
    await set('face',1)
    await save()
    await activate('#lesson')
    await mode('playing')
    assert.equal(await page.isVisible('#closet'),false)
    console.log(touch?'Touch':'Desktop','two presets, three hairstyles, four poses, customisation, save, reload, cancel, restore, launch')
  }catch(error){
    await shot('error').catch(()=>{})
    throw error
  }finally{await page.close()}
}
try{
  await tryOn(false)
  await tryOn(true)
  assert.deepEqual(errors,[])
  console.log(apple?'WebKit':'Chrome','offline without application or graphics errors')
}finally{await browser.close();if(process.connected)process.disconnect()}
