// Reproduce the ride with exactly the same simulation, renderer, grade
// and mixer as the downloadable game. The only inputs are a controller
// trace and the monotonic playback clock. One raw RGBA read per frame.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { adventure } from './spirit-line.mjs'
import { controls } from '../src/tide/line.ts'
const portrait=process.argv.includes('--portrait')
const expedition=portrait||process.argv.includes('--chase')
const draft=process.argv.includes('--draft')
const test=process.argv.includes('--test')
const folder=resolve('.qa/film')
await mkdir(folder,{recursive:true})
const base=resolve(folder,(portrait?'portrait-':expedition?'chase-':'')+(draft?'rough':test?'sample':'cut'))
const host=process.env.GAME_URL||'http://127.0.0.1:4176/tide.html'
const width=+(process.env.FILM_WIDTH||(draft?1440:3840)),height=width*9/16
const fps=60,frames=+(process.env.FRAMES||Math.round((test?4:portrait?8:expedition?53.76:46.08)*fps))
if(portrait&&frames>8*fps)throw Error('Portrait playback is limited to the last 8 seconds')
const ff=process.env.FFMPEG||'ffmpeg'
const dest=resolve(process.env.DEST||(draft||test?base+'.mp4':portrait?'预览/人像回放.mp4':expedition?'灵兽追逐.mp4':'冲浪.mp4'))
const rate=48_000
const buffer=new Uint8Array(width*height*4)
const rawAudio=new Uint8Array(frames*rate/fps*8)
let frame=0,failure
const relay=createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',new URL(host).origin)
  if(req.headers.origin!==new URL(host).origin||req.method!=='POST'||!['/frame','/mix'].includes(req.url)){
    res.writeHead(403);res.end();return
  }
  try{
    const audio=req.url==='/mix'
    const dest=audio?rawAudio:buffer
    let i=0
    for await(const chunk of req){dest.set(chunk,i);i+=chunk.length}
    if(i!==dest.byteLength)throw Error('Truncated image or audio')
    if(audio)await writeFile(base+'.f32',dest)
    else{
      if(failure)throw failure
      if(!video.stdin.write(buffer))await once(video.stdin,'drain')
      frame++
    }
    res.writeHead(204)
  }catch(error){
    failure=error
    res.writeHead(500);console.error(error)
  }
  res.end()
})
const start=Date.now()
const video=spawn(ff,['-nostdin','-loglevel','error','-y',
  '-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,'-framerate',String(fps),'-i','pipe:0',
  '-vf','vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
  '-c:v','libx264','-preset',draft?'veryfast':'fast','-threads',draft?'5':'7',
  '-crf',draft?'17':'16','-g','120','-an',base+'.silent.mp4'],{stdio:['pipe','ignore','inherit']})
video.stdin.on('error',err=>{failure=err})
const done=once(video,'close')
relay.listen(0,'127.0.0.1')
await once(relay,'listening')
const server='http://127.0.0.1:'+relay.address().port
const browser=await chromium.launch({channel:'chrome',args:['--js-flags=--expose-gc','--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
try{
  const p=await browser.newPage({viewport:{width,height}})
  p.on('pageerror',e=>console.error(e))
  p.on('console',m=>{if(m.type()!=='debug')console.log(Math.round((Date.now()-start)/1000)+'s',m.text().slice(0,410))})
  await p.goto(host)
  await p.waitForSelector('main[data-mode="menu"]',{timeout:30000})
  await p.addScriptTag({content:'window.traceInput='+(expedition?adventure:controls).toString()})
  const trace=await p.evaluate(async({server,width,height,fps,frames,rate,expedition,portrait})=>{
    const g=window.tide
    g.mode='export'
    const {world:w,screen,moment:m,timer,settings:s}=g
    const r=screen.renderer,gl=r.getContext(),dt=1/fps
    Object.assign(s,{hints:false,quality:'ultra',steady:false,light:'passage'})
    g.setShore()
    w.previewLight=-1
    w.sim.launch()
    w.gates.reset(s.light)
    r.setSize(width,height,false)
    w.camera.aspect=width/height;w.camera.updateProjectionMatrix()
    const offline=new OfflineAudioContext(2,frames*rate/fps,rate)
    const mixer=new window.studio.TideMixer(offline,s,await window.studio.loadTracks(offline))
    const events=[]
    let frame=0
    for(const key of ['cross','trigger','motion','step','encounter']){
      g.audio[key]=(...args)=>{
        if(key!=='motion')events.push([frame,key,...args])
        else args.splice(4,0,m.amount)
        mixer[key](...args)
      }
    }
    mixer.setTime(0)
    mixer.begin()
    if(expedition){w.nav.release();w.nav.toggle(true)}
    const raw=new Uint8Array(width*height*4),stats=[]
    async function send(path,body){
      const result=await fetch(server+path,{method:'POST',body:new Blob([body])})
      if(!result.ok)throw Error('Capture failed on '+frame)
    }
    let jump=false
    for(;frame<frames;frame++){
      const t=frame/fps
      mixer.setTime(t)
      const pad=expedition?window.traceInput(t,w.sim.state):window.traceInput(t)
      if(expedition)w.nav.rear=pad.rear
      w.view=pad.view
      jump||=pad.jump
      const alpha=timer.advance(m.step(dt,pad.slow,pad.look),()=>{
        pad.jump=jump
        w.advance(1/120,pad)
        jump=false
      })
      w.present(alpha,dt)
      if(portrait)w.remember(dt)
      else await capture(frame,w.sim.value)
    }
    if(portrait){
      if(w.recent.count!==frames)throw Error('Missing replay snapshots')
      // Replay the recorded ride in the game's portrait camera. Ease the
      // same drag and zoom controls as the studio while following her.
      w.setPhoto(true);w.frameFace()
      let x=0,y=0,zoom=1
      const ease=(t,a,b)=>{
        const u=Math.min(1,Math.max(0,(t-a)/(b-a)))
        return u*u*(3-2*u)
      }
      for(frame=0;frame<frames;frame++){
        w.seekPhoto(frame)
        const t=frame*dt
        const px=.043-.073*ease(t,-.51,3.11)+.051*ease(t,2.63,4.65)-.073*ease(t,4.37,6.93)+.023*ease(t,6.41,8.46)
        const py=-.024+.029*ease(t,0,3.9)-.039*ease(t,4,6.88)
        const r=1.32-.428*ease(t,-.19,2.12)+.458*ease(t,2.08,4.53)-.149*ease(t,4.6,7.962)
        w.orbit(px-x,py-y,r/zoom)
        x=px;y=py;zoom=r
        await capture(frame,w.recent.get(frame).wave)
      }
      w.setPhoto(false)
    }
    async function capture(frame,a){
      const t=frame*dt
      screen.draw(w)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,raw)
      if(gl.isContextLost())throw Error('Lost context')
      await send('/frame',raw)
      // Large Blobs are charged to the external binary heap. Bound that
      // heap even though JS allocations alone would not induce a collection.
      if(!(frame%10))globalThis.gc?.()
      const record=[t,a.time,a.s,a.u,a.speed,a.curl,a.lean,a.height,w.gates.light.w,...w.camera.position,...w.camera.quaternion,w.camera.fov]
      stats.push(record.map(x=>+x.toFixed(6)))
      if(!(frame%120))console.log('frame',frame,'/',frames,Math.round(a.s)+'m',w.gates.crosses+' gates')
    }
    if(expedition&&!events.some(e=>e[2]==='open')&&frames>=1400)throw Error('Moon gate missed during capture')
    const mix=await offline.startRendering()
    const left=mix.getChannelData(0),right=mix.getChannelData(1)
    const pcm=new Float32Array(2*left.length)
    for(let j=0;j<left.length;j++){
      const fade=Math.min(1,(left.length-1-j)/rate/Math.min(2.43,frames/fps*.27))
      const volume=fade*fade*(3-2*fade)
      pcm[2*j]=left[j]*volume;pcm[2*j+1]=right[j]*volume
    }
    await send('/mix',pcm)
    return {events,stats}
  },{server,width,height,fps,frames,rate,expedition,portrait})
  if(failure)throw failure
  await writeFile(base+'.json',JSON.stringify(trace))
  video.stdin.end()
  const [code]=await done
  if(code!==0||frame!==frames)throw Error('Video stream did not finish')
  execFileSync(ff,['-y','-nostdin','-loglevel','error','-i',base+'.silent.mp4','-f','f32le','-ar',String(rate),'-ac','2','-i',base+'.f32','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart','-metadata',portrait?'title=听潮 · 人像回放':expedition?'title=听潮 · 灵兽追逐':'title=听潮 · 特阿胡波奥','-metadata','artist=Wildflow',dest])
  console.log('Saved',dest,width+'x'+height,frame+'f',Math.round((Date.now()-start)/1000)+'s')
}finally{
  await browser.close()
  if(video.exitCode===null)video.kill('SIGTERM')
  relay.close()
}
