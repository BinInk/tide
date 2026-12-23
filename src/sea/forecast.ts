import { clamp, smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import { beach } from '../cove/shore.ts'
import { field, mouth, nameOf, nearestFrame, timeToClose, type Section } from './sets.ts'
import { intercept } from './approach.ts'

const {max,min,hypot,abs}=Math
export const frontId=-3
export interface Mark{
  x:number
  z:number
  title:string
  id:number
  front?:number
  side?:number
  left?:number
  growing?:boolean
  margin?:number
  forming?:number
  bypass?:{x:number;z:number}[]
}

function range(p:Section,a:SurfState){
  const m=intercept(p,a)
  let penalty=0
  for(let j=1;j<8;j++){
    const f=j/8
    if(beach(a.x+(m.x-a.x)*f,a.z+(m.z-a.z)*f)>-2)penalty+=6
  }
  // Turning back at speed costs both time and the sight of the crest.
  // Prefer a clear run with time for a reaction and one correction.
  const turn=abs(m.turn)
  const cost=m.eta+1.19*turn+1.47*smooth(1.19,2.64,turn)+max(0,m.error-.46)*4.61
    +3.23*max(0,1.04-m.gap)+penalty+max(0,p.w.opens-p.w.age-m.eta)*1.24
  return {m,cost,blocked:penalty>0}
}

// From beyond the foaming end, a straight bearing to the inlet runs
// through the wave. Round the outside first. The white point and its
// one-way arrow stay on the crest even while the player is turning.
function around(p:Section,a:SurfState){
  const w=p.w
  const x=a.x-p.x,z=a.z-p.z
  const d=x*w.dx+z*w.dz,v=(z*w.dx-x*w.dz)*w.side
  if(d< -10||abs(v)>53+max(0,d-.5*w.span)*.64)return
  const side=v>12?1:-1
  const lane=side<0?-(32+.97*w.radius):28+.42*w.radius
  const at=(u:number,r:number)=>({x:p.x+w.dx*u-w.dz*r*w.side,z:p.z+w.dz*u+w.dx*r*w.side})
  const path=[]
  if(d>w.span&&v*side<12.8)path.push(at(w.span+3.6,side*(16.8+.92*w.radius)))
  path.push(at(-18-.22*min(34,abs(a.speed)),lane))
  return path
}

export function steerTo(mark:Mark){return mark.bypass?.[0]??mark}

// If approaching broadside, first steer towards a point farther off the
// end of the crest. As the rail lines up, ease the mark into the mouth.
export function pointTo(p:Section,a:SurfState,m=intercept(p,a)):Mark{
  const w=p.w
  const extra=-smooth(.45,1.59,m.error)*min(32,m.distance*.53)
  return {id:frontId,x:m.x+extra*w.dx,z:m.z+extra*w.dz,title:nameOf(w),
    bypass:m.error>1.26?around(p,a):undefined,front:w.id,side:w.side,left:m.closing,growing:w.age<w.opens,margin:m.gap,forming:w.opens-w.age}
}
export function refreshMark(route:Mark,a:SurfState){
  const w=field(a.ocean,a.seaTime,true).find(b=>b.id===route.front)
  if(!w||timeToClose(w)<=0)return false
  Object.assign(route,pointTo(nearestFrame(w,a.x,a.z),a))
  return true
}

export function optionsFor(a:SurfState,rangeMax=275,future=true){
  const list=[]
  for(const w of field(a.ocean,a.seaTime,future)){
    if(timeToClose(w)<.08)continue
    const p=nearestFrame(w,a.x,a.z)
    if(p.distance>rangeMax)continue
    const {m,cost,blocked}=range(p,a)
    const mark=pointTo(p,a,m)
    const early=w.opens-w.age-m.eta
    const canReach=!blocked&&w.id!==a.hollow&&m.gap>.26&&m.error<1.21&&m.distance>3.1&&early<.42
    if(w.age<0&&!canReach)continue
    list.push({p,mark,cost:cost+max(0,-w.age)*.47+max(0,early)*1.84,canReach})
  }
  return list.sort((a,b)=>Number(b.canReach)-Number(a.canReach)||a.cost-b.cost)
}

// The search is opt-in. In free play the very same bearing can be
// shown briefly on a drop, without enabling a persistent compass.
export class WaveSearch{
  active=false
  mark?:Mark
  private checkAt=0
  private skipped=0
  clear(){
    this.active=false;this.mark=undefined
    this.checkAt=this.skipped=0
  }
  step(a:SurfState){
    if(a.hunt||a.ocean<=0){this.clear();return}
    const drop=a.lipAir&&a.airClock>.65&&a.timeLeft<.59
    const linking=drop||a.celebrate||a.touchdown&&a.quality>=2&&a.pops
    if(a.locked||a.whitewater||a.catchAir||a.freestyle&&!drop||!this.active&&!linking){
      this.mark=undefined
      this.checkAt=0
      return
    }
    if(this.mark){
      const m=this.mark
      const live=refreshMark(m,a)
      if(live&&(m.margin??0)>-.81)return
      this.skipped=m.front??0
      this.mark=undefined
    }
    if(this.checkAt>a.seaTime)return
    this.checkAt=a.seaTime+.231
    const choice=optionsFor(a,this.active?275:161).find(p=>p.canReach&&(p.mark.left??0)>.85&&p.mark.front!==this.skipped)
    if(choice)this.mark=choice.mark
  }
}

export type MapXY={x:number;y:number}
export type Projection=(x:number,z:number)=>MapXY
export type Patch={p:Section;at:MapXY;end:MapXY;tip?:MapXY;mark:Mark}
export function paintForecast(g:CanvasRenderingContext2D,project:Projection,a:SurfState){
  const patches:Patch[]=[]
  const options=optionsFor(a,1024)
  g.save()
  for(const {p,mark,canReach} of options){
    const w=p.w
    const x=p.x+w.dx*w.span,z=p.z+w.dz*w.span
    const at=project(p.x,p.z),end=project(x,z)
    const dx=end.x-at.x,dy=end.y-at.y,dist=max(.01,hypot(dx,dy))
    const size=clamp(dist*.17,2.67,6.74)*w.side
    const ax=-dy/dist*size,ay=dx/dist*size
    const closing=(mark.left??0)<2.11
    g.save()
    g.lineCap='round'
    if(w.age<0)g.setLineDash([2.1,3])
    const bright=canReach||p.distance<203
    g.globalAlpha=(.41+.59*clamp(w.age/w.opens))*(bright?1:.68)
    g.strokeStyle=closing?'#ffd4ab':canReach?'#9ffdf8':'#70d2de'
    g.shadowColor='#38fbff';g.shadowBlur=bright?5:1.3
    for(const offset of [0,.92]){
      g.globalAlpha*=offset?.49:1
      g.beginPath()
      g.moveTo(at.x+ax*offset,at.y+ay*offset)
      g.quadraticCurveTo(at.x+dx*.48+ax*(1.42+offset),at.y+dy*.48+ay*(1.42+offset),end.x+ax*offset,end.y+ay*offset)
      g.lineWidth=offset?1:bright?2.61:1.55
      g.stroke()
    }
    // Direction remains fixed on the chart even when the player
    // turns around. The white tip always lies upstream of this arrow.
    if(dist>10){
      const reach=clamp(.226*dist,3.19,6.1)
      const x=at.x+.81*dx+.41*ax,y=at.y+.81*dy+.41*ay
      const u=reach*dx/dist,v=reach*dy/dist
      g.beginPath()
      g.moveTo(x-u+v*.72,y-v-u*.72)
      g.lineTo(x+.83*u,y+.83*v)
      g.lineTo(x-u-v*.72,y-v+u*.72)
      g.lineJoin='round';g.setLineDash([])
      g.strokeStyle=closing?'#ffd3ae':'#dafff8'
      g.lineWidth=bright?1.83:1.14
      g.globalAlpha=bright?.98:.55
      g.stroke()
    }
    let tip:MapXY|undefined
    if(bright){
      const o=mouth(p)
      const b=tip=project(o.x,o.z)
      g.fillStyle=closing?'#ffe3af':'#e4fffb';g.globalAlpha=.98
      g.beginPath();g.arc(b.x,b.y,canReach?2.79:1.77,0,Math.PI*2);g.fill()
      if(canReach){
        g.beginPath();g.arc(b.x,b.y,5.29,0,Math.PI*2);g.lineWidth=.92;g.stroke()
      }
    }
    g.restore()
    patches.push({p,at,end,tip,mark})
  }
  g.restore()
  return patches
}
export function hitCrest(patches:Patch[],x:number,y:number){
  let best=10.5,result:Mark|undefined
  for(const {at,end,mark,tip} of patches){
    const dx=end.x-at.x,dy=end.y-at.y
    const t=clamp(((x-at.x)*dx+(y-at.y)*dy)/max(1,dx*dx+dy*dy))
    const d=min(hypot(x-at.x-t*dx,y-at.y-t*dy),tip?hypot(x-tip.x,y-tip.y):Infinity)
    if(d<best){result=mark;best=d}
  }
  return result
}
