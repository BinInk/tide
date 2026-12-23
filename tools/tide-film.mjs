// Reproduce the ride with exactly the same simulation, renderer, grade
// and mixer as the downloadable game. The only inputs are a controller
// trace and the monotonic playback clock. Only the two shore studies use a fixed lens.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdir, writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'
import { flowSeed, flowSeconds, flowRide } from './flow-line.mjs'
import { offshore, downTheLine, upTheLine, pairedSeconds, pairedSeed, swingBack, returnFront, returnSeed, returnSeconds } from './direction-line.mjs'
import { openRide, tooLate, seaSeed as openSeed, seaSeconds as openSeconds, lateSeconds, rideCrest, crestSeconds, crestSeed } from './sea-line.mjs'
import { line, airSeed, airSeconds, observe, reefSeed, reefSeconds } from './air-line.mjs'
import { ride, rushSeed, rushSeconds, firstPerson, headSeed, headSeconds } from './rush-line.mjs'
import { adventure } from './spirit-line.mjs'
import { controls } from '../src/tide/line.ts'
import { shots, studyPeople } from './look-film.mjs'
import { chapters as moves, carveControls } from './carve-line.mjs'
import { study } from './carve-film.mjs'
const faces=process.argv.includes('--looks')
const carve=faces||process.argv.includes('--carve')
const chapters=faces?shots:moves
const head=process.argv.includes('--head')
const air=process.argv.includes('--air')
const reef=process.argv.includes('--reef')
const opposed=process.argv.includes('--against')
const paired=opposed||process.argv.includes('--with')
const duel=paired||process.argv.includes('--duo')
const flow=process.argv.includes('--flow')
const seaSeed=flow?flowSeed:openSeed,seaSeconds=flow?flowSeconds:openSeconds
const openLine=flow||process.argv.includes('--open')
const ocean=openLine||process.argv.includes('--sea')
const late=process.argv.includes('--late')
const bank=process.argv.includes('--bank')
const crest=process.argv.includes('--crest')
const revisit=process.argv.includes('--return')
const wild=ocean||late||bank||paired||crest||revisit
const evening=paired&&!process.argv.includes('--passage')
const rush=wild||reef||air||head||process.argv.includes('--rush')
const portrait=process.argv.includes('--portrait')
const expedition=portrait||process.argv.includes('--chase')
const draft=process.argv.includes('--draft')
const test=process.argv.includes('--test')
const folder=resolve('.qa/film')
await mkdir(folder,{recursive:true})
const base=resolve(folder,(flow?'flow-':openLine?'open-':faces?'looks-':carve?'carve-':paired?(opposed?'against-':'with-'):duel?(ocean?'early-':'coast-'):revisit?'return-':crest?'crest-':ocean?'ocean-':late?'late-':bank?'bank-':reef?'reef-':air?'air-':head?'head-':rush?'rush-':portrait?'portrait-':expedition?'chase-':'')+(draft?'rough':test?'sample':'cut'))
const host=process.env.GAME_URL||'http://127.0.0.1:4176/tide.html'
const width=+(process.env.FILM_WIDTH||(duel?1280:draft?1440:reef||bank||late||crest?1920:3840)),height=duel?width*9/8:width*9/16
const fps=60,frames=+(process.env.FRAMES||Math.round((test?4:carve?chapters.reduce((n,c)=>n+Math.round(fps*c.seconds),0)/fps:paired?pairedSeconds:duel?lateSeconds:revisit?returnSeconds:crest?crestSeconds:ocean?seaSeconds:bank||late?lateSeconds:reef?reefSeconds:air?airSeconds:head?headSeconds:rush?rushSeconds:portrait?8:expedition?53.76:46.08)*fps))
if(portrait&&frames>8*fps)throw Error('Portrait playback is limited to the last 8 seconds')
const ff=process.env.FFMPEG||'ffmpeg'
const dest=resolve(process.env.DEST||(draft||test||duel?base+'.mp4':flow?'预览/逐浪跟拍.mp4':openLine?'预览/手动控浪/四浪连滑.mp4':faces?'预览/手动控浪/人物近景.mp4':carve?'预览/手动控浪/手动控浪.mp4':revisit?'预览/绕回同一道浪-4K.mp4':crest?'预览/越过浪脊.mp4':ocean?'追浪无界.mp4':late?'预览/错过一浪.mp4':bank?'预览/浪起浪落.mp4':reef?'预览/浪的行进.mp4':air?'凌空逐浪.mp4':head?'预览/第一人称回旋.mp4':rush?'追风回旋.mp4':portrait?'预览/人像回放.mp4':expedition?'灵兽追逐.mp4':'冲浪.mp4'))
if(carve||openLine)await mkdir(resolve('预览/手动控浪'),{recursive:true})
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
  '-vf',(carve?'':'vflip,')+'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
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
  await p.addScriptTag({content:'window.offshore='+offshore.toString()+';window.traceInput='+(flow?flowRide:paired?(opposed?upTheLine:downTheLine):revisit?swingBack:crest?rideCrest:ocean?openRide:late||bank?tooLate:reef?observe:air?line:head?firstPerson:rush?ride:expedition?adventure:controls).toString()})
  if(carve)await p.addScriptTag({content:'window.carveControls='+carveControls.toString()+';window.study='+(faces?studyPeople:study).toString()})
  const trace=await p.evaluate(async({flow,airSeconds,crestSeconds,carve,chapters,server,width,height,fps,frames,seaSeconds,rate,expedition,portrait,rush,rushSeed,head,air,reef,wild,ocean,late,bank,duel,evening,crest,revisit,returnFront,turnAway})=>{
    const g=window.tide
    g.mode='export'
    const {world:w,screen,moment:m,timer,settings:s}=g
    const r=screen.renderer,gl=r.getContext(),dt=1/fps
    Object.assign(s,{hints:false,quality:'ultra',steady:reef||bank,light:carve||reef||bank||evening?'sunset':'passage'})
    g.setShore()
    w.previewLight=-1
    w.sim.launch()
    w.gates.reset(s.light)
    r.setSize(width,height,false)
    w.camera.aspect=width/height;w.camera.updateProjectionMatrix()
    const offline=new OfflineAudioContext(2,frames*rate/fps,rate)
    const mixer=new window.studio.TideMixer(offline,s,await window.studio.loadTracks(offline))
    const events=[]
    let frame=0,audible=true
    for(const key of ['cross','trigger','motion','step','encounter','rush']){
      g.audio[key]=(...args)=>{
        if(!audible)return
        if(key!=='motion')events.push([frame,key,...args])
        else args.splice(4,0,m.amount)
        mixer[key](...args)
      }
    }
    mixer.setTime(0)
    mixer.begin()
    if(rush){w.nav.flow.start(rushSeed,true,!wild);w.nav.release()}
    if(expedition){w.nav.release();w.nav.toggle(true)}
    const raw=new Uint8Array(width*height*4),stats=[]
    async function send(path,body){
      const result=await fetch(server+path,{method:'POST',body:new Blob([body])})
      if(!result.ok)throw Error('Capture failed on '+frame)
    }
    if(carve)stats.push(...await window.study({g,chapters,width,height,fps,frames,send,clock:(id,on)=>{
      frame=id;audible=on
      mixer.setTime(id/fps)
    }}))
    let jump=false
    if(!carve)for(;frame<frames;frame++){
      const t=frame/fps
      mixer.setTime(t)
      const pad=expedition||rush?window.traceInput(t,w.sim.state,turnAway):window.traceInput(t)
      if(duel){pad.slow=false;pad.look=0}
      if(expedition||rush)w.nav.rear=pad.rear
      w.view=pad.view
      jump||=pad.jump
      const alpha=timer.advance(m.step(dt,pad.slow,pad.look),()=>{
        pad.jump=jump
        w.advance(1/120,pad)
        jump=false
      })
      w.present(alpha,dt)
      if(reef||bank){
        const c=w.camera
        if(bank)c.position.set(167,11,-38)
        else c.position.set(-36,8,-108)
        c.up.set(0,1,0)
        if(bank)c.lookAt(177,5,-122)
        else c.lookAt(2,5,-146)
        c.fov=bank?47:53
        c.updateProjectionMatrix()
        c.updateMatrixWorld(true)
      }
      if(portrait)w.remember(dt)
      else await capture(frame,w.sim.value,pad)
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
    async function capture(frame,a,pad){
      const t=frame*dt
      screen.draw(w)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,raw)
      if(gl.isContextLost())throw Error('Lost context')
      await send('/frame',raw)
      // Large Blobs are charged to the external binary heap. Bound that
      // heap even though JS allocations alone would not induce a collection.
      if(!(frame%10))globalThis.gc?.()
      const record=[t,a.time,a.s,a.u,a.speed,a.curl,a.lean,a.height,w.gates.light.w,...w.camera.position,...w.camera.quaternion,w.camera.fov]
      if(rush)record.push(a.orbit,a.coil,a.picked,a.laps,a.x,a.y,a.kick,a.wind,a.featherHit,a.locked,a.waveAlong,a.waveAcross,a.links)
      if(air||reef||wild)record.push(a.flip,a.cork,a.spin,a.grab,a.quality,a.streak,a.alignment,a.waveX,a.waveZ,a.waveAge,a.rebound)
      if(wild)record.push(a.seaTime,a.front,a.waveSide,a.window,a.waveBreak,a.keel,a.land,a.turns,a.somersaults,a.rolls,a.gripped,a.waterPitch,a.opposed,a.backwash,a.washed,a.waveYaw,pad.steer,pad.gas,pad.brake,a.glideLift,a.pops,a.rides)
      stats.push(record.map(x=>+x.toFixed(6)))
      if(!(frame%120))console.log('frame',frame,'/',frames,Math.round(a.s)+'m',w.gates.crosses+' gates')
    }
    if(expedition&&!events.some(e=>e[2]==='open')&&frames>=1400)throw Error('Moon gate missed during capture')
    if(head&&frames>=600&&(!w.sim.state.picked||!w.sim.state.laps||!w.gates.crosses))throw Error('First-person loop interrupted')
    if(air&&frames>=Math.round(airSeconds*fps)&&(w.sim.state.bestStreak<3||w.sim.state.airBest<2||w.sim.state.pops<3))throw Error('The aerial line did not link all three launches')
    if(reef&&frames>=550&&(!w.sim.state.pops||!w.sim.state.bestStreak))throw Error("Missed the moving wave")
    if(flow&&frames>=Math.round(seaSeconds*fps)&&(w.sim.state.bestStreak<2||w.sim.state.laps!==1||w.sim.state.pops!==2))throw Error('Follow camera ride lost a jump or loop')
    if(ocean&&!flow&&frames>=Math.round(seaSeconds*fps)&&(w.sim.state.bestStreak<4||w.sim.state.pops!==4||w.sim.state.laps||w.sim.state.picked<5))throw Error('Free surfing missed a crest or lost the chain')
    if(revisit&&frames>=1130){
      const hit=stats.find(r=>r[54]>0)
      const enter=stats.find(r=>r[26])
      if(hit?.[55]!==returnFront||enter?.[42]!==returnFront||enter[43]!==-1||enter[44]<=0||
        enter[44]>1||!w.sim.state.bestStreak||w.sim.state.pops!==1||w.sim.state.laps)throw Error('Failed to round the same wave')
    }
    if(crest&&frames>=Math.round(crestSeconds*fps)&&(!w.sim.state.airTotal||!w.sim.state.bestStreak||w.sim.state.laps||!stats.some(r=>r[60]>8)))throw Error("Missed the unassisted takeoff")
    if(duel&&ocean&&frames>850&&w.sim.state.pops!==1)throw Error('Missed the early window')
    if((bank||late)&&w.sim.state.rides)throw Error('A late arrival was credited with a barrel')
    if(rush&&!head&&!air&&!reef&&!wild&&frames>=1200&&(w.sim.state.picked<3||w.sim.state.laps<2||!w.gates.crosses)){
      throw Error('The selected route missed a pickup, loop or the light portal')
    }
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
  },{flow,airSeconds,crestSeconds,carve,chapters,server,width,height,fps,frames,seaSeconds,rate,expedition,portrait,rush,head,air,reef,wild,ocean,late,bank,duel,evening,crest,revisit,returnFront,turnAway:paired&&!evening,rushSeed:paired?pairedSeed:revisit?returnSeed:crest?crestSeed:wild?seaSeed:reef?reefSeed:air?airSeed:head?headSeed:rushSeed})
  if(failure)throw failure
  await writeFile(base+'.json',JSON.stringify(trace))
  video.stdin.end()
  const [code]=await done
  if(code!==0||frame!==frames)throw Error('Video stream did not finish')
  const packed=base+'.ready.mp4'
  const title=flow?'逐浪跟拍':openLine?'四浪连滑':faces?'初晴与珊瑚':carve?'手动控浪':revisit?'绕回同一道浪':crest?'越过浪脊':paired?(opposed?'逆浪':'顺浪'):ocean?'追浪无界':late?'错过一浪':bank?'浪起浪落':reef?'浪的行进':air?'凌空逐浪':head?'第一人称回旋':rush?'追风回旋':portrait?'人像回放':expedition?'灵兽追逐':'特阿胡波奥'
  execFileSync(ff,['-y','-nostdin','-loglevel','error','-i',base+'.silent.mp4','-f','f32le','-ar',String(rate),'-ac','2','-i',base+'.f32','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart','-metadata','title=听潮 · '+title,'-metadata','artist=Wildflow',packed])
  await rename(packed,dest)
  console.log('Saved',dest,width+'x'+height,frame+'f',Math.round((Date.now()-start)/1000)+'s')
}finally{
  // No more uploads once capture has ended. Close the local listener
  // first so shutdown does not wait on a renderer's keep-alive socket.
  relay.close()
  relay.closeAllConnections()
  if(video.exitCode===null)video.kill('SIGTERM')
  await browser.close()
}
// All frame uploads, encoder streams and the capture browser have closed.
// Some packaged Node runtimes keep an internal IPC pipe referenced here.
if(process.connected)process.disconnect()
