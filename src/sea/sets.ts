import { clamp, rng, smooth, TAU } from '../core/math.ts'
import { lights } from './gates.ts'
import { fleet } from '../cove/boats.ts'
import { beach, chartDepth, chartWidth, islands } from '../cove/shore.ts'

// Time and seed are the only inputs to the swell forecast. No board
// position, heading, control, score or camera enters the event clock.
// Positions can be unwrapped into any visible copy of the archipelago.
const {max,min,abs,sin,cos,round,floor,hypot}=Math
export const localX=(dx:number)=>dx-chartWidth*round(dx/chartWidth)
export const localZ=(dz:number)=>dz-chartDepth*round(dz/chartDepth)
const interval=.224,preroll=22
export const waterRange=240
export const localCount=8

// A reef can focus an incoming set. The coordinates here give its
// upstream mouth at a given age. They are never updated after birth.
type Reef={yaw:number;age:number;side?:number}

export class SetWave{
  readonly cx:number
  readonly cz:number
  readonly dx:number
  readonly dz:number
  readonly side:number
  readonly yaw:number
  readonly phase:number
  readonly span:number
  readonly size:number
  readonly reach:number
  readonly opens:number
  readonly breaks:number
  readonly falls:number
  readonly end:number
  readonly cross:number
  readonly along:number
  readonly heat:number
  readonly offset:number
  // Spatial data below belongs to one evaluation of the forecast. Always
  // resample on a rewind. Do not keep references in the replay buffer.
  age=0
  x=0
  z=0
  vx=0
  vz=0
  amplitude=0
  breakage=0
  foam=0
  radius=1
  constructor(readonly id:number,readonly start:number,x:number,z:number,random:()=>number,reef?:Reef){
    this.yaw=reef?(reef.yaw+TAU)%TAU:random()*TAU
    this.side=reef?.side??(random()<.5?1:-1)
    this.dx=sin(this.yaw);this.dz=-cos(this.yaw)
    this.phase=random()*TAU
    this.heat=reef?.side ? .495+.385*random() : random()
    this.size=3.73+this.heat*3.61
    this.span=33+this.size*2.89+random()*17
    this.opens=reef?2.38+random()*.78:2.27+random()*1.57
    this.breaks=this.opens+(reef?7.44+random()*3.13:4.65+random()*5.31)
    this.falls=2.33+random()*1.49
    this.end=this.start+this.breaks+this.falls
    this.cross=-this.side*(reef?2.31+random()*1.17:2.55+random()*2.88)
    // Positive d runs from the open shoulder to the outlet. Drift,
    // the falling curtain and a rider all move down that same line.
    this.along=1.35+random()*2.26
    this.offset=.5*this.breaks
    this.reach=this.span*.5+18
    if(reef){
      const slip=(this.drift(reef.age)-this.drift(this.offset))*this.cross
      const peel=this.along*(reef.age-this.offset)-this.span*.5-16
      x-=this.dx*peel-this.dz*slip
      z-=this.dz*peel+this.dx*slip
    }
    this.cx=localX(x);this.cz=localZ(z)
  }
  // A moving section peels along the line of the reef as the body of
  // the wave advances across it. Shoaling reduces the cross-shore speed.
  drift(t:number){return t-.285*t*t/this.breaks}
  radiusAt(t:number,up=smooth(0,this.opens,t)){
    return this.size*(.78+.22*up+.077*sin(1.48*t+this.phase)+.045*sin(.83*t+1.39*this.phase))
  }
  evaluate(time:number){
    const age=this.age=time-this.start
    const t=min(age,this.breaks+this.falls)
    const slip=(this.drift(t)-this.drift(this.offset))*this.cross
    const peel=this.along*(t-this.offset)-this.span*.5
    this.x=this.cx+this.dx*peel-this.dz*slip
    this.z=this.cz+this.dz*peel+this.dx*slip
    const lateral=this.cross*(1-.57*t/this.breaks)
    this.vx=this.dx*this.along-this.dz*lateral
    this.vz=this.dz*this.along+this.dx*lateral
    this.breakage=clamp((age-this.breaks)/this.falls)
    this.foam=max(0,age-this.breaks)
    const up=smooth(0,this.opens,age)
    const drop=1-smooth(.43,1,this.breakage)
    this.amplitude=up*drop
    // Grow up out of a low shoulder, breathe in sets and pitch down
    // into foam. This profile is shared by every camera and the rails.
    this.radius=this.radiusAt(t,up)
    return this
  }
}

// Conservative swept corridor. Each sample tests two rails and the
// centre, both early and late, so that waves miss the wooded beaches,
// anchored boats and shallows even when no one is there to ride them.
function wet(w:SetWave){
  // The sheltered launch cove opens onto the first reef. Reserve enough
  // room for the hull, the curl and the chase boom. Check the moving
  // sheet over the first few seconds, even for an older, fading set.
  if(w.end>0&&w.start<4&&abs(w.cx)<110&&abs(w.cz)<164){
    for(let t=0;t<=4;t+=.5){
      if(t<w.start||t>w.end)continue
      w.evaluate(t)
      if(w.amplitude<.15)continue
      for(let z=0;z>=-50;z-=10){
        if(nearestFrame(w,1.5,z).distance<11+w.radius)return false
      }
    }
  }
  const margin=w.reach+.74*w.breaks*hypot(w.cross,w.along)+26
  for(const c of lights){
    const dx=localX(c.x-w.cx),dz=localZ(c.z-w.cz)
    if(abs(dx)>margin||abs(dz)>margin)continue
    if(abs(dx*w.dz-dz*w.dx)<.48*w.breaks*abs(w.cross)+12&&
      abs(dx*w.dx+dz*w.dz)<w.reach+.57*w.breaks*abs(w.along)+4)return false
  }
  for(const b of fleet){
    const x=localX(b.x-w.cx),z=localZ(-b.s-w.cz)
    if(abs(x)>margin||abs(z)>margin)continue
    const d=x*w.dx+z*w.dz,v=z*w.dx-x*w.dz
    // Minimise the distance from the mooring to the swept segment.
    for(let t=-w.offset;t<=w.offset+1.55;t+=1.5){
      const cross=(w.drift(t+w.offset)-w.drift(w.offset))*w.cross
      if(abs(v-cross)<15.9&&abs(d-w.along*t)<w.reach+13)return false
    }
  }
  let nearby=false
  for(const i of islands){
    const r=margin+1.21*max(i.rx,i.rz)
    if(abs(localX(i.x-w.cx))<r&&abs(localZ(i.z-w.cz))<r){nearby=true;break}
  }
  if(!nearby)return true
  for(const phase of [w.offset,.62,w.breaks+1.43]){
    const across=(w.drift(phase)-w.drift(w.offset))*w.cross
    for(const p of [0,-1,1,.51,-.51]){
      const d=p*w.reach+w.along*(phase-w.offset)
      const x=w.cx+d*w.dx-across*w.dz,z=w.cz+d*w.dz+across*w.dx
      if(beach(x,z)>-22)return false
    }
  }
  return true
}

function separated(a:SetWave,b:SetWave){
  const x=localX(a.cx-b.cx),z=localZ(a.cz-b.cz)
  if(abs(x)>184||abs(z)>184||x*x+z*z>184**2)return true
  // Check the oriented, travelling crests, not just two centre points.
  const start=max(a.start,b.start)+.61,end=min(b.end-.41,a.end-.41)
  for(let now=start;now<=end+.8;now+=2.18){
    const ta=now-a.start,tb=now-b.start
    const ax=(ta-a.offset)*a.along,az=(a.drift(ta)-a.drift(a.offset))*a.cross
    const bx=(tb-b.offset)*b.along,bz=(b.drift(tb)-b.drift(b.offset))*b.cross
    const dx=x+a.dx*ax-a.dz*az-b.dx*bx+b.dz*bz
    const dz=z+a.dz*ax+a.dx*az-b.dz*bx-b.dx*bz
    const dot=abs(a.dx*b.dx+a.dz*b.dz),skew=abs(a.dx*b.dz-a.dz*b.dx)
    const ra=a.span*.5+10,rb=b.span*.5+10
    if(abs(dx*a.dz-dz*a.dx)>skew*rb+34||abs(dx*b.dz-dz*b.dx)>skew*ra+34)continue
    if(abs(dx*a.dx+dz*a.dz)>ra+dot*rb+33||abs(dx*b.dx+dz*b.dz)>rb+dot*ra+33)continue
    return false
  }
  return true
}

// An incoming train crosses the launch reef once. It keeps travelling
// when the rider brakes, heads for shore or misses the set entirely.
function launchSet(seed:number){
  const r=rng(seed^0x2c9c935d),set:SetWave[]=[]
  const id=floor((preroll-1.84+r()*1.36)/interval)
  const start=id*interval-preroll+r()*interval*.89
  for(let i=0;i<20;i++){
    const side=r()<.5?-1:1
    const yaw=.147*side+.157*(r()-.5)
    const range=66+22*r()
    const reef={side,yaw,age:.94+.037*range-start}
    const w=new SetWave(id+1,start,1.45+.67*side+(r()-.5)*3.19,-range,r,reef)
    if(!wet(w))continue
    set.push(w)
    const next=floor((preroll+3.04+1.15*r())/interval)
    const t=next*interval-preroll+r()*interval*.89
    const second=nextBreak(w,next+1,t,r)
    if(second){
      set.push(second)
      const branch=next+17+floor(r()*10)
      const third=nextBreak(second,branch+1,branch*interval-preroll+r()*interval*.89,r,w=>separated(w,set[0]))
      if(third)set.push(third)
    }
    break
  }
  return set
}

// Refraction around the next shoal turns a train towards a different
// heading. Place its opening beyond the previous outlet with open
// water between them, permitting a cut either way or a complete miss.
function nextBreak(prev:SetWave,id:number,start:number,r:()=>number,clear?:(w:SetWave)=>boolean){
  const t=start-prev.start+2.4
  const forward=prev.span*.5+prev.along*(t-prev.offset)
  const drift=prev.cross*(prev.drift(t)-prev.drift(prev.offset))
  const x=prev.cx+prev.dx*forward-prev.dz*drift
  const z=prev.cz+prev.dz*forward+prev.dx*drift
  const tries=clear?21:52
  for(let n=0;n<tries;n++){
    const spread=n<tries*.45?.33:n<tries*.77?.61:1.13
    const course=prev.yaw-.26*prev.side+(2*r()-1)*spread
    const yaw=course+(r()-.5)*1.04
    const gap=82+36*r()
    const u=x+gap*sin(course)
    const v=z-gap*cos(course)
    const w=new SetWave(id,start,u,v,r,{yaw,age:2.4+gap/32})
    if(separated(w,prev)&&wet(w)&&(!clear||clear(w)))return w
  }
}

class Weather{
  private scheduled:SetWave[]=[]
  private live:SetWave[]=[]
  reading:SetWave[]=[]
  private current=-1
  private last=-1
  private readonly reef:SetWave[]
  constructor(readonly seed:number){this.reef=launchSet(seed)}
  at(time:number){
    if(time===this.last)return this.live
    if(time<this.last-18||time<this.current*interval-preroll-26){
      this.current=-1;this.scheduled.length=0
    }
    // Keep a bounded past for the photo reel. A distant random seek
    // can rebuild the same schedule without consuming the play RNG.
    const through=floor((time+preroll+3.76)/interval)
    while(this.current<through){
      const id=++this.current
      const r=rng((this.seed-1)^Math.imul(id+1,0x73eef4bd))
      const t=id*interval-preroll+r()*interval*.89
      const keep=t-36
      while(this.scheduled.length&&this.scheduled[0].end<keep)this.scheduled.shift()
      const crest=this.reef.find(w=>w.id===id+1)
      if(crest){this.scheduled.push(crest);continue}
      const open=(w:SetWave)=>{
        if(this.reef.some(b=>b.start>t&&w.end>b.start&&!separated(w,b)))return false
        for(let j=this.scheduled.length-1;j>=0;j--){
          const other=this.scheduled[j]
          if(t-other.start>19)break
          if(other.end>t&&!separated(w,other))return false
        }
        return true
      }
      // The same refraction also forms groups far offshore.
      const streaming=t>(this.reef.at(-1)?.start??0)
      const train=rng(this.seed^Math.imul(id+1,0x1ac9bc87))
      if(streaming&&train()<.79){
        const prior=id+1-18-floor(train()*9)
        const prev=this.scheduled.find(w=>w.id===prior)
        if(prev){
          const follow=nextBreak(prev,id+1,t,train,open)
          if(follow){this.scheduled.push(follow);continue}
        }
      }
      for(let n=0;n<(streaming?24:14);n++){
        const x=(r()-.5)*chartWidth,z=(r()-.5)*chartDepth
        const w=new SetWave(id+1,t,x,z,r)
        if(beach(x,z)<=-22&&open(w)&&wet(w)){
          this.scheduled.push(w)
          break
        }
      }
    }
    this.last=time
    this.live.length=this.reading.length=0
    this.read(this.scheduled,time)
    return this.live
  }
  private read(list:SetWave[],time:number){
    for(const w of list){
      if(w.start>time+3.76)break
      if(time<w.end+4.75){
        this.reading.push(w.evaluate(time))
        if(w.start<=time)this.live.push(w)
      }
    }
  }
}

const skies:Weather[]=[]
const none:SetWave[]=[]
export function field(seed:number,time:number,forecast=false):readonly SetWave[]{
  if(!(seed>0))return none
  let world=skies.find(k=>k.seed===seed)
  if(!world){
    world=new Weather(seed)
    if(skies.length>=4)skies.shift()
    skies.push(world)
  }
  const now=world.at(max(0,time))
  return forecast?world.reading:now
}

export interface Section{
  w:SetWave
  x:number
  z:number
  distance:number
}
export function nearestFrame(w:SetWave,x:number,z:number){
  const mx=w.x+.5*w.dx*w.span,mz=w.z+.5*w.dz*w.span
  // Shift by whole charts only. Reconstructing the centre by adding
  // the observer back to a delta would change the last bits per rider.
  const tx=chartWidth*round((mx-x)/chartWidth),tz=chartDepth*round((mz-z)/chartDepth)
  const dx=mx-x-tx,dz=mz-z-tz
  const d=max(0,abs(dx*w.dx+dz*w.dz)-w.span*.5)
  const v=dz*w.dx-dx*w.dz
  return {w,x:w.x-tx,z:w.z-tz,distance:Math.sqrt(d*d+v*v)}
}
export function vicinity(seed:number,t:number,x:number,z:number,range=waterRange){
  const list:Section[]=[]
  for(const w of field(seed,t)){
    if(abs(localX(x-w.cx))>range+100||abs(localZ(z-w.cz))>range+100)continue
    const p=nearestFrame(w,x,z)
    if(p.distance<range)list.push(p)
  }
  return list.sort((a,b)=>a.distance-b.distance||a.w.id-b.w.id)
}
// The section peels from d = 0 to span. Leave enough time for a
// gliding board to get ahead of the falling lip, including its drift.
export function timeToClose(w:SetWave){
  const margin=clamp(.69+.024*(w.span-51)+.096*(w.size-5)-.371*(w.falls-3),.48,1.51)
  return w.breaks-w.age-(margin+.068*w.along)
}
export function mouth(p:Section,after=0){
  const w=p.w
  const t=w.age+after
  const adv=w.along*after-16
  const cross=(w.drift(t)-w.drift(w.age))*w.cross
  return {x:p.x+w.dx*adv-w.dz*cross,z:p.z+w.dz*adv+w.dx*cross}
}
export function nameOf(w:SetWave){
  const label=w.size>6.4?'巨型卷浪':w.size>5?'长壁卷浪':'短卷浪'
  return label+(w.side>0?' ↺':' ↻')
}
