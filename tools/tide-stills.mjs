// Take photographs through the game's own shutter. The portrait offsets
// below are screen fractions and zoom ratios accepted by the orbit tool.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { controls } from '../src/tide/line.ts'
import { adventure } from './spirit-line.mjs'

const host=process.env.GAME_URL||'http://127.0.0.1:4176/tide.html'
const dest=resolve(process.env.STILL_DIR||'预览')
const width=+(process.env.STILL_WIDTH||3840)
const albums={
  tour:[
    ['夕照',.1],['浪管',4.85],['冲顶',8.72],['抓板',8.85],['同行',11.12],
    ['月夜',19.81],['月湾',21.97],['贴水',27],['夜跃',33.17],['破晓',38.1],['穿浪',61.1],['星海',68.8]
  ],
  chase:[
    ['破水',1.38],['回望',4.68],['化雾',6.38],['林间',11.78],
    ['月门',20.36],['归海',25.45],['跃浪',30.51],['星河',48.61]
  ],
  night:[
    ['夜访',1.42],['荧滩',6.45],['月下',19.34],['星雨',22.49],['足印',24.98]
  ],
  portrait:[
    ['逐浪',.73,-.008,-.002,.989],['回眸',3.64,-.083,.011,.864],['长风',4.54,.063,.01,1.17],
    ['奔跑',6.37,-.042,.008,1.11],['林间',12.31,-.078,-.002,1.09],['笑颜',21.2,-.013,.015,.948]
  ]
}
const b=await chromium.launch({channel:'chrome',args:['--enable-gpu','--disable-renderer-backgrounding']})
const errors=[]
try{
  for(const [album,shots] of Object.entries(albums)){
    if(process.argv.length>2&&!process.argv.slice(2).includes(album))continue
    const path=resolve(dest,album==='tour'?'.':album==='portrait'?'人像':'灵潮')
    await mkdir(path,{recursive:true})
    const page=await b.newPage({viewport:{width,height:Math.round(width*9/16)}})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,560))})
    await page.goto(host)
    await page.waitForSelector('main[data-mode="menu"]')
    const sequence=album==='tour'?controls:adventure
    await page.addScriptTag({content:'window.inputLine='+sequence.toString()})
    await page.exposeFunction('shutter',async (name,raw)=>{
      assert.ok(shots.some(shot=>shot[0]===name))
      await writeFile(resolve(path,name+'.jpg'),Buffer.from(raw,'base64'))
    })
    const count=await page.evaluate(async ({album,shots})=>{
      const g=window.tide
      g.mode='export'
      const {world:w,screen,moment:m,timer}=g
      const r=screen.renderer
      const light=album==='night'?'moonlight':'passage'
      Object.assign(g.settings,{quality:'ultra',hints:false,steady:false,light})
      g.setShore();w.previewLight=-1;w.sim.launch();w.gates.reset(light)
      if(album!=='tour'){w.nav.release();w.nav.toggle(true)}
      r.setSize(innerWidth,innerHeight,false)
      const frames=new Map(shots.map(shot=>[Math.round(shot[1]*60),shot]))
      let jump=false,n=0
      for(let i=0;i<=Math.max(...frames.keys());i++){
        const cmd=album==='tour'?window.inputLine(i/60):window.inputLine(i/60,w.sim.state)
        if(album==='portrait')cmd.slow=false
        w.nav.rear=!!cmd.rear;w.view=cmd.view
        jump||=cmd.jump
        const alpha=timer.advance(m.step(1/60,cmd.slow,cmd.look),()=>{
          cmd.jump=jump;w.advance(1/120,cmd);jump=false
        })
        w.present(alpha,1/60)
        if(album==='portrait')w.remember(1/60)
        if(!frames.has(i))continue
        const [name,,x,y,z]=frames.get(i)
        if(album==='portrait'){
          w.setPhoto(true);w.frameFace()
          w.orbit(x,y,z)
        }
        w.render(true)
        if(r.getContext().isContextLost())throw Error('Lost graphics context')
        await window.shutter(name,r.domElement.toDataURL('image/jpeg',.97).split(',')[1])
        n++
        if(album==='portrait')w.setPhoto(false)
      }
      return n
    },{album,shots})
    assert.equal(count,shots.length)
    assert.deepEqual(errors,[])
    console.log(album,count,width+' px')
    await page.close()
  }
}finally{await b.close()}
