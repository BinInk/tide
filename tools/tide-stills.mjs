// Take photographs through the game's own shutter. The portrait offsets
// below are screen fractions and zoom ratios accepted by the orbit tool.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { controls } from '../src/tide/line.ts'
import { openRide, seaSeed } from './sea-line.mjs'
import { line, airSeed } from './air-line.mjs'
import { ride, rushSeed } from './rush-line.mjs'
import { adventure } from './spirit-line.mjs'

const host=process.env.GAME_URL||'http://127.0.0.1:4176/tide.html'
const dest=resolve(process.env.STILL_DIR||'预览')
const width=+(process.env.STILL_WIDTH||3840)
const albums={
  sea:[
    ['01·迎风',.16],['02·横越浪脊',5.19],['03·追浪',7.15],['04·切入',7.88],
    ['05·左壁',8.46,.012,-.012,.808],['06·离开浪唇',8.86],['07·后翻',9.21],
    ['08·倒悬',9.42,.018,.02,.732],['09·探身',10.33,-.012,.007,.634],
    ['10·海风',14.86],['11·金羽',20.32],['12·第二道浪',21.18],
    ['13·出浪',22.13],['14·侧翻',22.49],['15·夕照抓板',23.03,.015,.018,.751],
    ['16·侧翻转体',23.35,-.013,.018,.704],['17·掉头',27.5],['18·远浪',31.99],
    ['19·浪心',35.65],['20·浪唇',36.16],['21·双前翻',37.87,-.023,.017,.717],
    ['22·回身',41.49],['23·连冲',49.19],['24·右壁',50.39,-.012,.002,.867],
    ['25·反向转体',51.45],['26·四连浪',52.26,.01,.01,.711],['27·踏上沙滩',59.33,.03,.018,.774],
    ['28·奔跑',61.87],['29·回到海上',63.88]
  ],
  air:[
    ['01·涌浪',3.85],['02·迎风',5.35,-.013,.021,.7],['03·起跳',6.977],
    ['04·探身抓板',7.52,.018,.008,.615],['05·倒悬',7.94,-.046,.011,.704],
    ['06·凌波',8.41,.018,-.019,.731],['07·入夜',9.58],['08·月下',12.12],
    ['09·星海侧翻',15.94,.006,.007,.741],['10·转体',16.27,-.018,.022,.671],
    ['11·压浪',17.56],['12·破晓',20.57],['13·浪心',21.73],
    ['14·双前翻',23.74,.022,.013,.619],['15·回身',24.82,.049,.01,.678],
    ['16·连浪',25.84]
  ],
  rush:[
    ['01·金羽',2.3],['02·破风',2.61],['03·浪起',3.94],['04·爬壁',5.16,-.034,.017,.71],
    ['05·过顶',5.67,.018,-.018,.616],['06·俯冲',6.19,.021,.013,.747],
    ['07·飞越',8.29,-.014,.021,.742],['08·入夜',9.11],
    ['09·月光连冲',14.52],['10·蓝洞',15.92],['11·反向回旋',17.14,.009,.021,.779],
    ['12·星海倒影',17.53,.034,.01,.787],['13·出浪',18.34],['14·回望',22.62,.012,.007,.81]
  ],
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
    const path=resolve(album==='sea'&&!process.env.STILL_DIR?resolve(dest,'手动控浪'):dest,album==='tour'?'.':album==='sea'?'外海':album==='air'?'凌空':album==='rush'?'追风':album==='portrait'?'人像':'灵潮')
    await mkdir(path,{recursive:true})
    const page=await b.newPage({viewport:{width,height:Math.round(width*9/16)}})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,560))})
    await page.goto(host)
    await page.waitForSelector('main[data-mode="menu"]')
    const sequence=album==='tour'?controls:album==='sea'?openRide:album==='air'?line:album==='rush'?ride:adventure
    await page.addScriptTag({content:'window.inputLine='+sequence.toString()})
    await page.exposeFunction('shutter',async (name,raw)=>{
      assert.ok(shots.some(shot=>shot[0]===name))
      await writeFile(resolve(path,name+'.jpg'),Buffer.from(raw,'base64'))
    })
    const count=await page.evaluate(async ({album,shots,rushSeed})=>{
      const g=window.tide
      g.mode='export'
      const {world:w,screen,moment:m,timer}=g
      const r=screen.renderer
      const light=album==='night'?'moonlight':'passage'
      Object.assign(g.settings,{quality:'ultra',hints:false,steady:false,light})
      g.setShore();w.previewLight=-1;w.sim.launch();w.gates.reset(light)
      if(album==='sea'||album==='rush'||album==='air'){w.nav.flow.start(rushSeed,true,album!=='sea');w.nav.release()}
      else if(album!=='tour'){w.nav.release();w.nav.toggle(true)}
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
        if(z){
          w.setPhoto(true)
          if(album==='portrait')w.frameFace()
          w.orbit(x,y,z)
        }
        w.render(true)
        if(r.getContext().isContextLost())throw Error('Lost graphics context')
        await window.shutter(name,r.domElement.toDataURL('image/jpeg',.97).split(',')[1])
        n++
        if(z)w.setPhoto(false)
      }
      return n
    },{album,shots,rushSeed:album==='sea'?seaSeed:album==='air'?airSeed:rushSeed})
    assert.equal(count,shots.length)
    assert.deepEqual(errors,[])
    console.log(album,count,width+' px')
    await page.close()
  }
}finally{await b.close()}
