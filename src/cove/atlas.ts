import type { SurfState } from '../levels/wave'
import { clamp, mix, rng, TAU } from '../core/math'
import { $, all, label } from '../ui/menu'
import { icon } from '../ui/icons'
import { frontId, hitCrest, WaveSearch, paintForecast, refreshMark, type Mark, type Projection, type Patch } from '../sea/forecast'
import { lights, nearestLight, gateImage } from '../sea/gates'
import { nearestPassage } from '../tide/passage'
import { islands, closest, centerX, centerZ, sandbar, shoreDistance, type Island } from './shore'

const {cos,sin,hypot,round,min,max,abs}=Math
const key='wildflow:footprints:1',moonLog='wildflow:moon:1'
const waveSlot=islands.length,pinSlot=waveSlot+1,setSlot=pinSlot+1
const waveId=-1,pinId=-2
function readLog(name:string){
  const list=new Set<number>()
  try{
    const found=JSON.parse(localStorage.getItem(name)||'[]')
    if(Array.isArray(found))for(const id of found)if(Number.isInteger(id)&&islands[id])list.add(id)
  }catch{/* A private window can keep the log in memory. */}
  return list
}
function record(log:Set<number>,name:string,id:number){
  if(!islands[id]||log.has(id))return false
  log.add(id)
  try{localStorage.setItem(name,JSON.stringify([...log]))}catch{}
  return true
}
type Point=Mark
type ScreenPoint={x:number;y:number}
const meters=(n:number)=>n>=1000?(n/1000).toFixed(2)+' km':round(n)+' m'
const edge=(c:Island,t:number)=>{
  let lo=.68,hi=1.29
  for(let n=0;n<10;n++){
    const f=(lo+hi)/2
    if(shoreDistance(c,c.rx*cos(t)*f,c.rz*sin(t)*f)>0)lo=f
    else hi=f
  }
  return (lo+hi)*.5
}
// Only the island perimeter needs to be tessellated. Elevation, shoreline,
// discovery and the actual waypoint all use the same chart in metres.
const rims=islands.map(c=>Array.from({length:128},(_,i)=>{
  const t=i/128*TAU,f=edge(c,t)
  return {x:c.rx*cos(t)*f,z:c.rz*sin(t)*f}
}))
export class Atlas{
  private visits=readLog(key)
  private escaped=readLog(moonLog)
  private points:Point[]=[]
  private selected=-1
  private patches:Patch[]=[]
  private project?:Projection
  private heading=0
  private current:ScreenPoint={x:0,y:0}
  private dots:ScreenPoint[]=[]
  private field?:CanvasRenderingContext2D
  private width=0
  private height=0
  route?:Point
  private search=new WaveSearch()
  get next(){return !this.route&&!this.search.active?this.search.mark:undefined}
  get waiting(){return this.search.active&&!this.route}
  get following(){return this.search.active||this.route?.id===frontId}
  reset(){this.route=undefined;this.search.clear()}
  seek(a:SurfState){
    if(this.following){this.reset();return '已停止寻浪'}
    this.reset()
    this.search.active=true
    this.search.step(a)
    this.route=this.search.mark
    return this.route?'':'正在寻找下一道浪'
  }
  nextWave(a:SurfState){
    const index=this.patches.findIndex(r=>r.mark.front===this.points[this.selected]?.front)
    const mark=this.patches[(index+1)%this.patches.length]?.mark
    if(mark)this.selectWave(a,mark)
  }
  private selectWave(a:SurfState,p:Point){
    if(!this.project)return
    this.points[setSlot]={...p}
    this.dots[setSlot]=this.project(p.x,p.z)
    this.choose(setSlot,a)
  }
  tick(a:SurfState){
    if(!a.free)return ''
    if(this.following&&(a.hunt||a.locked&&!this.search.active))this.reset()
    if(!this.route||this.search.active){
      this.search.step(a)
      if(this.search.active)this.route=this.search.mark
    }
    const p=this.route
    if(a.hunt&&a.outcome>0)record(this.escaped,moonLog,a.island)
    if(p?.id===frontId&&!this.search.active){
      if(!refreshMark(p,a)){this.route=undefined;return '浪口合拢了'}
    }
    if(p?.id===pinId&&hypot(p.x-a.x,p.z-a.z)<5.74){
      this.route=undefined
      return '抵达海上标记'
    }
    if(a.ocean&&p?.id===waveId){
      if(hypot(a.x-p.x,a.z-p.z)<4.1){
        this.route=undefined
        return '抵达'+p.title
      }
    }else if(p?.id===waveId&&p.title==='穿浪光圈')p.z=-nearestPassage(-p.z,a.time-a.tideOffset)
    if(!a.ocean&&p?.id===waveId&&abs(a.u)<4.3&&abs(a.z-p.z)<17){
      this.route=undefined
      return '已回到浪壁'
    }
    if(a.land<.69)return ''
    const c=closest(a.x,a.z)
    const arrival=c.id===p?.id
    if(arrival)this.route=undefined
    if(!record(this.visits,key,c.id))return arrival?'抵达'+c.title:''
    return c.title+'　·　探索岛屿 '+this.visits.size+' / '+islands.length
  }
  open(panel:HTMLElement,a:SurfState,passage:boolean){
    this.points=islands.map(c=>({x:centerX(c,a.x),z:centerZ(c,a.z),title:c.title,id:c.id}))
    const gate=nearestPassage(a.s,a.time-a.tideOffset)
    const sun=nearestLight(a.x,a.z)
    if(a.ocean)this.points.push({id:waveId,x:sun.x,z:sun.z,title:passage?'穿浪光圈':'外海'})
    else this.points.push({id:waveId,x:-.73,z:passage?-gate:a.z-(cos(a.keel)>0?1:-1)*62,title:passage?'穿浪光圈':'翡翠浪壁'})
    const hunting=!!a.hunt&&!a.outcome
    const points=this.points.slice(0,-1).map(p=>{
      const found=this.visits.has(p.id)
      const done=this.escaped.has(p.id)
      return '<button class="isle'+(found?' found':'')+(done?' cleared':'')+'" data-action="mark-'+p.id+'" '+
        'title="'+p.title+'　'+meters(hypot(a.x-p.x,a.z-p.z))+(done?'　已穿过月门':'')+'">'+p.title+'</button>'
    }).join('')
    const main=this.points[waveSlot]
    if(this.route?.id===pinId)this.points.push({...this.route})
    if(this.route?.id===frontId)this.points[setSlot]={...this.route}
    const choose=a.ocean>0&&!hunting?'<button id="findSet" data-action="find" title="选择附近的浪口">'+icon('wave')+'寻浪</button>':''
    const built='<div class="head"><h2 id="heading">海图</h2><span class="log">已登岸　'+this.visits.size+' / '+islands.length+
      (this.escaped.size?'<span>月门　'+this.escaped.size+' / '+islands.length+'</span>':'')+
      '</span>'+choose+'<button id="homeBreak" data-action="mark-'+islands.length+'">'+(a.ocean?'':icon('wave'))+main.title+'</button><button class="round" aria-label="关闭海图" data-action="back">'+icon('close')+'</button></div>'+
      '<div id="sheet"><canvas aria-label="海岛、浪壁和当前位置"></canvas><canvas id="course" aria-hidden="true"></canvas>'+points+
      '</div>'+ 
      '<div id="plot"><div id="isleLabel" aria-live="polite"><strong></strong><span></span></div>'+
      '<div class="plotButtons">'+(this.route&&!hunting?'<button data-action="unmark">清除</button>':'')+
      '<button data-action="'+(hunting?'back':'sail')+'" class="mainButton">'+(hunting?'继续追逐':'指引方向')+'</button></div></div>'
    panel.innerHTML=built
    if(this.route?.id===waveId&&a.ocean)this.points[waveSlot]={...this.route}
    const current=this.route?.id
    const near=closest(a.x,a.z).id
    this.selected=hunting?a.island:current===waveId?waveSlot:current===pinId?pinSlot:current===frontId?setSlot:
      current??(a.land>.5?(near+1)%islands.length:near)
    this.draw(panel,a,passage)
  }
  choose(i:number,a:SurfState){
    if(!this.points[i])return
    this.selected=i
    this.routeInk(a)
  }
  sail(){
    this.reset()
    this.route={...this.points[this.selected]}
    return this.route.title
  }
  draw(panel:HTMLElement,a:SurfState,passage:boolean){
    const sheet=$('#sheet',panel)
    const w=this.width=sheet.clientWidth,h=this.height=sheet.clientHeight
    if(!w||!h)return
    const vertical=h>w*1.09
    const canvas=all<HTMLCanvasElement>('#sheet canvas',panel)
    const density=min(3,max(2,window.devicePixelRatio))
    for(const c of canvas){
      c.width=round(w*density);c.height=round(h*density)
      c.getContext('2d')!.scale(density,density)
    }
    const g=canvas[0].getContext('2d')!
    this.field=canvas[1].getContext('2d')!
    const played=this.points.slice(0,islands.length)
    const X=[a.x,...played.map(p=>p.x)]
    const Z=[a.z,...played.map(p=>p.z)]
    const x1=min(...X)-93,x2=max(...X)+115,z1=min(...Z)-100,z2=max(...Z)+105
    const sx=(vertical?w:h)/(x2-x1),sz=(vertical?h:w)/(z2-z1)
    const unit=min(sx,sz)
    const project=(x:number,z:number)=>vertical?
      {x:(x-x1)*sx,y:(z-z1)*sz}:{x:(z2-z)*sz,y:(x-x1)*sx}
    this.project=project
    // Resolve a mark in chart metres at click time. Rebuild this inverse
    // with the projection on rotation, even if the chart stays open.
    const locked=a.hunt&&!a.outcome
    sheet.classList.toggle('pick',!locked)
    sheet.onclick=locked?null:event=>{
      if((event.target as Element).closest('button'))return
      const rect=sheet.getBoundingClientRect()
      const px=(event.clientX-rect.left)*w/rect.width,py=(event.clientY-rect.top)*h/rect.height
      const x=x1+(vertical?px:py)/sx
      const z=vertical?z1+py/sz:z2-px/sz
      for(const p of played){
        const q=this.dots[p.id]
        if(shoreDistance(islands[p.id],x-p.x,z-p.z)>-.45||hypot(px-q.x,py-q.y)<10){
          this.choose(p.id,a)
          return
        }
      }
      const wave=hitCrest(this.patches,px,py)
      if(wave){this.selectWave(a,wave);return}
      if(passage&&a.ocean){
        for(const l of lights){
          const c=gateImage(l,a.x,a.z),dot=project(c.x,c.z)
          if(hypot(dot.x-px,dot.y-py)>8.8)continue
          this.points[waveSlot]={...c,id:waveId,title:'穿浪光圈'}
          this.dots[waveSlot]=dot
          this.choose(waveSlot,a)
          return
        }
      }
      this.points[pinSlot]={id:pinId,x,z,title:'海上标记'}
      this.dots[pinSlot]={x:px,y:py}
      this.choose(pinSlot,a)
    }
    const gradient=g.createLinearGradient(0,h,w,0)
    gradient.addColorStop(0,'#0a293b');gradient.addColorStop(.61,'#124055');gradient.addColorStop(1,'#122f43')
    g.fillStyle=gradient;g.fillRect(0,0,w,h)
    const random=rng(3773)
    function line(u:ScreenPoint,v:ScreenPoint,tone:string,l:number){
      g.strokeStyle=tone;g.lineWidth=l
      g.beginPath();g.moveTo(u.x,u.y);g.lineTo(v.x,v.y);g.stroke()
    }
    for(let x=Math.ceil(x1/100)*100;x<=x2;x+=100)line(project(x,z1),project(x,z2),'#ace6ec1c',.67)
    for(let z=Math.ceil(z1/100)*100;z<=z2;z+=100)line(project(x1,z),project(x2,z),'#ace6ec1c',.67)
    // Fine currents and contour lines echo the in-game foam streaks.
    g.lineCap='round'
    for(let j=0;j<1170;j++){
      const x=mix(x1,x2,random()),z=mix(z1,z2,random())
      const start=project(x,z),length=3+random()**2*39
      const dir=(vertical?-1.54:0)+.432*sin(x*.013+z*.008)+.17*sin(x*.034-z*.01)
      line(start,{x:start.x+length*cos(dir),y:start.y+length*sin(dir)},j%7?'#abe8ea10':'#9dd1d42e',.47)
    }
    this.patches=a.ocean>0?paintForecast(g,project,a):[]
    if(!a.ocean)for(let i=-6;i<=6;i++){
      const path=new Path2D()
      for(let j=0;j<=290;j++){
        const z=mix(z1,z2,j/290)
        const u=i*2.9+sin(z*.014)*3.9+sin(z*.042+i*.23)*1.82
        const p=project(u,z)
        path.lineTo(p.x,p.y)
      }
      g.lineWidth=i?.68:1.36
      g.strokeStyle=i?'#82eee24a':'#d1fffcaa'
      g.stroke(path)
    }
    if(passage){
      const q=this.points[islands.length]
      const places=a.ocean?lights.map(l=>gateImage(l,a.x,a.z)):
        Array.from({length:11},(_,i)=>({x:0,z:q.z+(i-5)*TAU*2/.037}))
      for(const c of places){
        const p=project(c.x,c.z)
        g.beginPath();g.arc(p.x,p.y,5,0,TAU);g.strokeStyle='#ffe8baea';g.lineWidth=1.22;g.stroke()
        g.beginPath();g.arc(p.x,p.y,1.4,0,TAU);g.fillStyle='#fff0b9';g.fill()
      }
    }
    const labels=all<HTMLElement>('#sheet .isle',panel)
    this.dots=this.points.map(p=>project(p.x,p.z))
    for(const p of played){
      const c=islands[p.id],pool=this.dots[p.id]
      const outline=(size:number)=>{const s=new Path2D()
        for(const q of rims[p.id]){
          const pt=project(p.x+q.x*size,p.z+q.z*size)
          s.lineTo(pt.x,pt.y)
        }
        s.closePath()
        return s
      }
      for(const size of [2.24,1.91,1.67,1.51,1.34,1.21,1.11]){
        const rim=outline(size)
        g.lineWidth=.7;g.strokeStyle='#9ae5cf33';g.fillStyle=size<1.3?'#83d8c736':'#60bba412'
        g.stroke(rim);g.fill(rim)
      }
      const r=outline(1)
      g.fillStyle='#e4c797';g.fill(r)
      g.strokeStyle='#f0deb3';g.lineWidth=.8;g.stroke(r)
      const tree=outline(.876)
      g.fillStyle='#729980';g.fill(tree)
      g.save();g.clip(tree)
      for(let j=0;j<c.rx*c.rz*.44;j++){
        const x=c.rx*(random()*2-1),z=c.rz*(random()*2-1)
        const q=project(p.x+x,p.z+z)
        const relief=sandbar(c,x,z)
        g.fillStyle=relief+.88*random()>3.86?'#315a54ab':random()<.5?'#2e6f60aa':'#c1c68988'
        const d=unit*(1.5+2.8*random())
        g.fillRect(q.x,q.y,d,d)
      }
      g.restore()
      const b=labels[p.id]
      const left=clamp(pool.x,b.offsetWidth*.5+3,w-b.offsetWidth*.5-3)
      const f=vertical?c.rz*sz:c.rx*sx
      b.style.left=left+'px'
      b.style.top=clamp(pool.y+f+8,13,h-16)+'px'
      b.style.setProperty('--island',Math.max(3,f+4)+'px')
    }
    this.current=project(a.x,a.z)
    this.heading=Math.atan2(sin(a.keel)*sx,cos(a.keel)*sz)+(vertical?0:Math.PI/2)
    this.routeInk(a)
  }
  private routeInk(a:SurfState){
    const g=this.field
    if(!g)return
    const n=this.selected
    const p=this.points[n],dest=this.dots[n],origin=this.current
    const gap=hypot(a.x-p.x,a.z-p.z)
    label('#isleLabel strong',p.title)
    const extra=p.id===frontId?((p.left??0).toFixed(1)+' 秒后合拢'+((p.margin??0)<-.1?' · 较远':'')):p.id===pinId?'自选航点':p.id===waveId?'':this.escaped.has(p.id)?'已穿过月门':this.visits.has(p.id)?'已登岸':'待探索'
    label('#isleLabel span',meters(gap)+(extra?'　·　'+extra:''))
    for(const b of all<HTMLButtonElement>('#sheet button,#homeBreak')){
      b.setAttribute('aria-pressed',String(b.dataset.action==='mark-'+n))
    }
    g.clearRect(0,0,this.width,this.height)
    const path=p.bypass?.map(q=>this.project!(q.x,q.z))??[]
    const last=path[path.length-1]??origin
    const angle=Math.atan2(dest.y-last.y,dest.x-last.x)
    const r=16+min(6,gap*.021)
    const end={x:dest.x-cos(angle)*r,y:dest.y-sin(angle)*r}
    g.save()
    g.strokeStyle='#ffe6b3';g.lineWidth=1.66
    g.shadowColor='#06152f';g.shadowBlur=4
    if(hypot(dest.x-origin.x,dest.y-origin.y)>r+19){
      g.beginPath();g.moveTo(origin.x,origin.y)
      for(const at of path)g.lineTo(at.x,at.y)
      if(hypot(dest.x-last.x,dest.y-last.y)>r)g.lineTo(end.x,end.y)
      g.setLineDash([2,6]);g.stroke();g.setLineDash([])
    }
    g.beginPath();g.arc(dest.x,dest.y,r,0,TAU);g.stroke()
    if(p.id===pinId){
      g.beginPath();g.arc(dest.x,dest.y,3.5,0,TAU)
      g.fillStyle='#ffdf99';g.fill()
    }
    g.translate(origin.x,origin.y);g.rotate(this.heading)
    g.shadowColor='#fff1af';g.shadowBlur=13
    g.fillStyle='#fff2ce';g.strokeStyle='#503e35';g.lineWidth=.81
    g.beginPath();g.moveTo(0,-12);g.lineTo(8,9);g.lineTo(0,5);g.lineTo(-8,9);g.closePath()
    g.stroke();g.fill()
    g.restore()
  }
}
