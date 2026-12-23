// The fitting room, two real rides and the built-in portrait replay.
// Separate takes change the cosmetic preset, time of day and lens only.
export const shots=[
  {name:'初晴',face:1,angle:[-1.09,.35],angleY:[.11,.022],distance:[.887,.732],seconds:3.47,from:.23},
  {name:'探身',face:1,action:'ease',seed:243,practice:true,from:3.95,seconds:2.62,pan:[.048,-.038],distance:[1.57,1.08]},
  {name:'发带',face:1,angle:[-2.06,-3.51],angleY:[.06,.18],distance:[1.435,1.39],chest:.079,from:.53,seconds:2.23},
  {name:'珊瑚',face:0,angle:[.69,-.87],angleY:[.09,0],distance:[.903,.75],seconds:3.22,from:.1},
  {name:'出浪',face:0,action:'high',seed:306,from:7.19,seconds:4.13},
  {name:'月下',face:1,hair:1,suit:3,night:true,angle:[-.54,.79],angleY:[.124,.014],distance:[1.28,.91],chest:.046,seconds:3.44,from:.09}
]
export async function studyPeople({g,chapters,width,height,fps,frames,send,clock}){
  const {world:w,screen,moment,timer,settings:s}=g
  const r=screen.renderer,camera=w.camera
  const gl=r.getContext(),canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  const ease=t=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u)}
  let frame=0
  const stats=[],dt=1/fps
  const shoot=async()=>{
    screen.draw(w)
    if(gl.isContextLost())throw Error('Lost rendering context')
    ctx.drawImage(r.domElement,0,0,width,height)
    const fade=1-Math.min(ease(frame/22),ease((frames-1-frame)/48))
    if(fade>0){
      ctx.fillStyle='rgba(8,19,29,'+fade+')';ctx.fillRect(0,0,width,height)
    }
    await send('/frame',ctx.getImageData(0,0,width,height).data)
    if(!(frame%10))globalThis.gc?.()
    if(!(frame%120))console.log('frame',frame,'/',frames)
    frame++
  }
  for(const take of chapters){
    clock(frame,false)
    s.light=take.night?'moonlight':'sunset'
    g.setShore()
    g.mode='menu';g.command('closet');g.mode='export'
    const choose=(k,i)=>document.querySelector('[data-pick="'+k+'"][data-index="'+i+'"]').click()
    choose('face',take.face)
    for(const k of ['hair','suit'])if(take[k]!=null)choose(k,take[k])
    const start=Math.round(take.from*fps)
    const count=Math.min(frames-frame,Math.round(take.seconds*fps))
    const first=frame
    const t=i=>ease((i/count+.177)/1.354)
    const mix=([a,b],x)=>a+(b-a)*x
    if(take.action){
      g.dressing.close(true)
      g.setShore();w.previewLight=-1
      w.sim.launch();w.gates.reset(s.light)
      w.nav.flow.start(take.seed,true,!!take.practice);w.nav.release()
      const action=window.carveControls(take.action)
      let jump=false
      const a=w.sim.state
      for(let i=0;i<count+start;i++){
        const tick=i-start
        if(tick>=0)clock(first+tick,true)
        const pad=action(i*dt,a)
        jump||=pad.jump
        w.view=1
        const alpha=timer.advance(moment.step(dt,pad.slow,pad.look),()=>{
          w.advance(1/120,{...pad,jump});jump=false
        })
        w.present(alpha,dt)
        if(tick<0)continue
        if(take.pan)w.remember(dt)
        else await shoot()
      }
      if(take.pan){
        if(w.recent.count<count)throw Error('Portrait replay was truncated')
        w.setPhoto(true);w.frameFace()
        let x=0,y=0,zoom=1
        for(let i=0;i<count;i++){
          w.seekPhoto(i)
          const u=t(i),pan=mix(take.pan,u),tilt=-.027+.021*u
          const d=mix(take.distance,u)
          w.orbit(pan-x,tilt-y,d/zoom);x=pan;y=tilt;zoom=d
          await shoot()
        }
        w.setPhoto(false)
      }
    }else{
      const d=g.dressing
      d.view=0;d.time=take.from
      for(let i=0;i<count;i++){
        clock(frame,false)
        const u=t(i),azimuth=mix(take.angle,u)
        d.azimuth=azimuth
        d.draw(dt)
        const distance=mix(take.distance,u)
        const target=d.focus.clone()
        target.y-=take.chest||0
        camera.clearViewOffset()
        camera.position.set(Math.sin(azimuth)*distance,mix(take.angleY,u)*distance,-Math.cos(azimuth)*distance).add(target)
        camera.lookAt(target)
        camera.fov=37;camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
        w.lensDistance=distance-.053*Math.cos(azimuth)
        await shoot()
      }
      g.dressing.close(true)
    }
    const result={name:take.name,first,frame,action:take.action,peak:w.sim.state.highMark,air:w.sim.state.pops}
    stats.push(result);console.log(JSON.stringify(result))
    if(frame>=frames)break
  }
  return stats
}
