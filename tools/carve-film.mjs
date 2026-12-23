// Runs inside the same WebGL player as the regular film recorder. Only the
// keyboard legend and metric captions are composited over the camera frames.
export async function study({g,chapters,width,height,fps,frames,send,clock}){
  const {world:w,screen,moment,timer}=g
  const render=screen.renderer,gl=render.getContext()
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  ctx.scale(width/1920,height/1080)
  const font='-apple-system, "PingFang SC", sans-serif'
  const label=(x,y,text,size,weight=500,fill='#fff',align='left')=>{
    ctx.font=weight+' '+size+'px '+font
    ctx.textAlign=align;ctx.fillStyle=fill
    ctx.fillText(text,x,y)
  }
  const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x))
  const wash=ctx.createLinearGradient(0,784,0,1080)
  wash.addColorStop(0,'rgba(4,27,46,0)')
  wash.addColorStop(.62,'rgba(4,27,46,.46)')
  wash.addColorStop(1,'rgba(5,18,35,.65)')
  const highlight='#ffe5aa',blue='#b8f5ef'
  function overlay(a,p,c,i,progress){
    const {id,title,practice}=c
    ctx.save()
    ctx.fillStyle=wash;ctx.fillRect(0,784,1920,296)
    ctx.shadowColor='rgba(0,10,26,.38)';ctx.shadowBlur=6*width/1920
    ctx.shadowOffsetY=1*height/1080
    const hero=id==='portrait'
    label(82,913,hero?'听 潮    /    角 色 近 景':(practice?'01    右 浪 壁':'02    左 浪 壁')+'      /      0'+(i%3+1),23,550,blue)
    label(79,983,title,46,600)
    if(!hero){
      const keys=[]
      if(p.gas)keys.push('W')
      if(p.steer)keys.push(p.steer>0?'D':'A')
      if(p.flip)keys.push('↑')
      if(p.grab)keys.push('空格')
      if(p.slow)keys.push('Shift')
      const measure=k=>k==='空格'?102:k==='Shift'?113:69
      let x=960-(keys.reduce((n,k)=>n+measure(k)+13,-13))/2
      for(const key of keys){
        const length=measure(key)
        ctx.beginPath();ctx.roundRect(x,926,length,62,12)
        ctx.fillStyle=key==='空格'?highlight:'rgba(245,255,255,.95)';ctx.fill()
        ctx.save();ctx.shadowColor='transparent'
        label(x+.5*length,967,key,28,660,'#123b4c','center')
        ctx.restore();x+=length+13
      }
      if(moment.amount>.06)label(960,902,'慢放   × '+(1-moment.amount*2/3).toFixed(2),22,590,highlight,'center')
      const air=a.freestyle,now=!!a.locked
      const h=air?a.height:now?a.railHeight:a.highMark
      const last=!air&&!now&&a.rides
      const metric=air?'离 水':last?'最 高 爬 壁':'爬 壁'
      label(1574,920,metric+'   /   m',21,520,blue,'right')
      label(1574,984,Math.max(0,h).toFixed(1),51,510,'white','right')
      label(1832,920,'板 速   /   km/h',21,520,blue,'right')
      label(1832,984,String(Math.round(3.6*a.speed)),51,510,'white','right')
      ctx.fillStyle='rgba(255,255,255,.37)';ctx.fillRect(1662,912,1.5,71)
    }
    ctx.shadowColor='transparent'
    if(!hero){
      const left=82,width=1750
      ctx.fillStyle='rgba(255,255,255,.25)';ctx.fillRect(left,1027,width,3)
      ctx.fillStyle=blue;ctx.fillRect(left,1027,width*progress,3)
    }
    ctx.restore()
  }
  let frame=0
  const stats=[]
  for(const [i,c] of chapters.entries()){
    clock(frame,false)
    g.setShore()
    w.previewLight=-1
    w.camera.clearViewOffset()
    w.camera.aspect=width/height;w.camera.updateProjectionMatrix()
    const hero=c.id==='portrait'
    const action=window.carveControls(c.id)
    if(!hero){
      w.sim.launch()
      w.gates.reset(g.settings.light)
      w.nav.flow.start(c.seed,true,!!c.practice)
      w.nav.release()
    }else{
      g.mode='menu';g.command('closet');g.mode='export'
      g.dressing.view=0
    }
    const start=Math.round((c.from||0)*fps),count=Math.round(c.seconds*fps)
    let jump=false,stall=false
    const a=w.sim.state,dt=1/fps
    const first=frame
    for(let tick=0;tick<count+start&&frame<frames;tick++){
      const now=tick-start
      if(now>=0)clock(frame,!hero)
      const p=action(tick*dt,a)
      if(!hero){
        jump||=p.jump
        const alpha=timer.advance(moment.step(dt,p.slow,p.look),()=>{
          w.advance(1/120,{...p,jump})
          jump=false
          stall||=!!a.stall
        })
        w.present(alpha,dt)
      }else{
        g.dressing.azimuth=-.699+1.167*smooth((now/count+.165)/1.33)
        g.dressing.draw(dt)
        w.camera.clearViewOffset()
      }
      if(now<0)continue
      screen.draw(w)
      if(gl.isContextLost())throw Error('Lost context')
      ctx.drawImage(render.domElement,0,0,1920,1080)
      overlay(w.sim.value,p,c,i,(now+1)/count)
      const last=c.id==='portrait'
      const fade=1-Math.min(smooth(frame/14),smooth((frames-frame-1)/35),smooth((now+7)/12),smooth((count-now+6)/12))
      if(fade>.0001){
        ctx.fillStyle='rgba(6,23,36,'+fade*(last||!i?1:.48)+')'
        ctx.fillRect(0,0,1920,1080)
      }
      await send('/frame',ctx.getImageData(0,0,width,height).data)
      if(!(frame%10))globalThis.gc?.()
      if(!(frame%120))console.log('frame',frame,'/',frames,c.id)
      frame++
    }
    const result={id:c.id,first,frame,peak:a.highMark,laps:a.laps,turns:a.carves,takeoff:a.pops,stall,quality:a.quality,flip:a.somersaults,grab:a.gripped}
    stats.push(result)
    console.log(JSON.stringify(result))
    if(frame-first===count&&!hero){
      const ok={straight:a.rides===1&&a.highMark===0&&!a.locked,ease:a.carves===1&&a.highMark>3,cut:a.carves===1&&a.highMark<3,
        slow:stall&&!a.locked,low:a.pops===1&&a.highMark<2&&a.quality>=2,high:a.pops===1&&a.highMark>5&&a.quality===3&&a.gripped&&a.somersaults}
      if(a.laps||!ok[c.id])throw Error('Missed the requested manoeuvre on '+c.id)
    }
    if(frame>=frames)break
  }
  return stats
}
