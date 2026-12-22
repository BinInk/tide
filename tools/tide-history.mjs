// Integration check for the photo replay. Use the same public controller
// trace as the ride, and compare uncompressed framebuffer samples.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { controls } from '../src/tide/line.ts'
import { adventure } from './spirit-line.mjs'
const chase=process.argv.includes('--chase')
const handoff=process.argv.includes('--handoff')
const chrome=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const p=await chrome.newPage({viewport:{width:1200,height:675}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(process.env.GAME_URL||'http://127.0.0.1:4176/tide.html')
  await p.waitForSelector('main[data-mode=menu]')
  await p.addScriptTag({content:'window.line='+(chase?adventure:controls).toString()})
  const checks=await p.evaluate(({chase,handoff})=>{
    const g=window.tide
    g.mode='test'
    const {screen,world:w,moment:m,timer}=g
    g.setShore()
    w.previewLight=-1;w.sim.launch();w.gates.reset('passage')
    if(chase){w.nav.release();w.nav.toggle(true)}
    const watch=handoff?[625,1318,1319,1342,1548,1728]:chase?[6,84,254,424,549,727,943,1090,1317,1510,1596,1799,2161,2587,2931,3222]:
      [4,602,788,1093,1672,2200,2598,3931,4358,4800]
    const r=screen.renderer,gl=r.getContext()
    r.setSize(1200,675,false)
    const frame=()=>{
      screen.draw(w)
      const bytes=new Uint8Array(1200*675*4)
      gl.readPixels(0,0,1200,675,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
      return bytes
    }
    const compare=(a,b)=>{
      let changes=0,max=0,sum=0
      for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
        changes++;sum+=Math.abs(a[i]-b[i])
        max=Math.max(max,Math.abs(a[i]-b[i]))
      }
      return {changes,max,mae:sum/a.length}
    }
    const report=[]
    let jump=false
    for(let f=0;f<=watch.at(-1);f++){
      const pad=chase?window.line(f/60,w.sim.state):window.line(f/60)
      if(chase)w.nav.rear=pad.rear
      if(handoff&&f>1318)Object.assign(pad,{steer:f<1345?-.89:0,gas:1,look:0,view:0,slow:false})
      w.view=pad.view;jump||=pad.jump
      const alpha=timer.advance(m.step(1/60,pad.slow,pad.look),()=>{
        pad.jump=jump;w.advance(1/120,pad);jump=false
      })
      w.present(alpha,1/60)
      w.remember(1/60)
      if(watch.includes(f)){
        let live=frame(),seam
        if(handoff&&f===1318){
          // Turn off the tour with the island in the left third of the
          // frame. Compare the same instant before any further input.
          w.nav.release();w.present(alpha,0)
          const next=frame()
          seam=compare(live,next)
          live=next
        }
        const flight=()=>JSON.stringify([w.sim.state,w.sim.stats,w.gates.crosses,w.view,w.first,w.gates.light,w.gates.plane])
        const before=flight()
        w.setPhoto(true)
        const n=w.recent.count,k=Math.floor(n*.482)
        w.seekPhoto(k)
        const first=frame()
        w.seekPhoto(0)
        frame()
        w.seekPhoto(n-1);frame()
        w.seekPhoto(k)
        const repeat=compare(first,frame())
        w.frameFace()
        const close=frame()
        w.seekPhoto(n-1);frame()
        w.seekPhoto(k)
        const portrait=compare(close,frame())
        w.orbit(.19,.05,.77)
        w.seekPhoto(n-2);frame()
        w.setPhoto(false)
        report.push({f,n,repeat,portrait,seam,live:compare(live,frame()),state:before===flight()})
      }
    }
    return report
  },{chase,handoff})
  console.table(checks.map(x=>({frame:x.f,count:x.n,repeat:x.repeat.changes,portrait:x.portrait.changes,live:x.live.changes,mae:x.live.mae,state:x.state})))
  assert.deepEqual(errors,[])
  if(handoff){
    const {seam}=checks.find(r=>r.seam)
    console.log('Taking the helm',seam)
    assert.ok(seam.mae<.125,'Visible seam when taking the helm')
  }
  for(const row of checks){
    assert.ok(row.state)
    assert.equal(row.repeat.changes,0)
    assert.equal(row.portrait.changes,0)
    assert.equal(row.live.changes,0)
    assert.ok(row.n<=482)
  }
}finally{await chrome.close()}
