import { clamp, damp, mix, smooth, TAU } from '../core/math.ts'
import type { Effects } from '../core/game.ts'
import type { SurfState } from '../levels/wave.ts'
import { beach, centerX, centerZ, closest, ground, islands, pearl, portal } from './shore.ts'

const {atan2,abs,sin,cos,hypot,max}=Math
export const turnGap=(angle:number)=>atan2(sin(angle),cos(angle))
export const bearing=(x:number,z:number)=>atan2(x,-z)
export const goalName=(a:SurfState)=>a.hunt<1.5?'驶向海岛':a.collection<2.5?'拾起潮光':'穿过月门'

// Positions follow the nose of the animal. Its tail, fins and spray are
// articulated behind this point, so dodging the charge feels predictable.
export class Pursuit {
  private grace=0
  private bruise=0
  private inAir=false
  private spin=0
  private lastBeat=-1
  constructor(private fx:Effects){}
  begin(a:SurfState){
    a.hunt=1
    a.escape=a.evaded=0
    a.duration=a.outcome=a.resolve=a.collection=a.pulse=a.threat=a.charge=0
    const first=a.yaw+(a.x>6?.294:-.294)
    a.beastX=a.x+31*sin(first)
    a.beastZ=a.z-31*cos(first)
    a.beastYaw=a.yaw+(a.x>6?2.17:-2.17)
    a.beastRoll=a.beastTail=a.beastTilt=0
    a.beastY=-2
    a.beastSpeed=9.56
    a.beastDistance=31
    a.mist=a.land
    a.spirit=a.flight=0
    this.grace=a.land>.63?4.41:8.83
    this.bruise=this.spin=0
    this.inAir=false
    this.lastBeat=-1
    this.destination(a)
    if(a.hunt===1)this.fx.encounter?.('breach')
  }
  quit(a:SurfState){
    a.hunt=a.charge=a.pulse=a.outcome=a.resolve=0
    a.threat=0
  }
  private destination(a:SurfState){
    let c=closest(a.x,a.z)
    if(a.duration>0&&c.id!==a.island&&beach(a.x,a.z,c)<-12){
      const old=islands[a.island]
      if(beach(a.x,a.z,old)>beach(a.x,a.z,c)-19)c=old
    }
    const cx=centerX(c,a.x),cz=centerZ(c,a.z)
    if(c.id!==a.island||a.baseX!==cx||a.baseZ!==cz){
      a.island=c.id;a.baseX=cx;a.baseZ=cz;a.collection=0
    }
    if(a.hunt<1.5&&a.land>.52){
      a.hunt=2
      this.grace=max(2.52,this.grace)
      a.pulse=.89
      this.fx.encounter?.('mist')
    }else if(a.hunt>=1.5&&a.shore<-5)a.hunt=1
    const p=pearl(c,-1,cx,cz),q=pearl(c,1,cx,cz),gate=portal(c,cx,cz)
    const dp=hypot(p.x-a.x,p.z-a.z),dq=hypot(q.x-a.x,q.z-a.z)
    if(a.hunt>1.5){
      const seen=a.collection
      if(dp<2.44&&!(seen&1))a.collection|=1
      if(dq<2.44&&!(seen&2))a.collection|=2
      if(a.collection!==seen){
        a.pulse=1
        this.grace=max(1.44,this.grace)
        this.bruise=1
        this.fx.encounter?.(a.collection===3?'second':'first')
      }
      const dx=gate.x-a.x,dz=gate.z-a.z
      const across=dx*cos(c.theta)+dz*sin(c.theta)
      const through=dz*cos(c.theta)-dx*sin(c.theta)
      if(a.collection===3&&abs(across)<2.238&&abs(through)<1.05){
        this.end(a,1)
        return
      }
    }
    const next=a.collection===3?gate:a.collection===2?p:a.collection===1?q:dp<=dq?p:q
    a.destinationX=next.x;a.destinationZ=next.z
  }
  private end(a:SurfState,outcome:number){
    a.outcome=outcome
    a.resolve=0
    a.charge=0
    a.threat=0
    a.pulse=1
    this.fx.encounter?.(outcome>0?'open':'caught')
  }
  step(a:SurfState,dt:number){
    a.pulse=max(0,a.pulse-dt*.737)
    a.escape=max(0,a.escape-dt*.741)
    if(!a.hunt){
      a.spirit=max(0,a.spirit-dt*.89)
      return
    }
    if(a.outcome){
      a.resolve+=dt
      a.spirit=max(0,1-smooth(.1,2.5,a.resolve))
      a.beastY+=dt*(.74+1.24*a.resolve)
      a.beastTilt=damp(a.beastTilt,.59,2.3,dt)
      if(a.resolve>5.27)this.quit(a)
      return
    }
    const t=a.duration+=dt
    a.spirit=smooth(.02,.87,t)
    this.grace=max(0,this.grace-dt)
    this.bruise=max(0,this.bruise-dt*.815)
    this.destination(a)
    if(a.outcome)return
    const x=a.x-a.beastX,z=a.z-a.beastZ,distance=hypot(x,z)
    const inland=ground(a.beastX,a.beastZ)
    const shore=beach(a.beastX,a.beastZ)
    a.mist=damp(a.mist,max(smooth(-3.5,1.51,a.shore),smooth(-5.7,-.14,shore)),3.81,dt)
    const sand=a.mist
    const clock=max(0,t-3.8)
    const phase=clock%6.72
    const cruise=smooth(1.14,3.53,t)
    const charge=smooth(3.48,5.22,phase)*smooth(6.72,5.86,phase)
    a.charge=charge
    const burst=smooth(4.82,5.31,phase)*smooth(6.53,6.05,phase)
    // The traveller can cut under the nose, vault over a charge, or
    // reverse course. Turning inertia makes a committed dash miss.
    if(a.air>.38&&!this.inAir&&distance<mix(8.4,5.4,sand)){
      this.bruise=1.
      this.grace=max(this.grace,1.46)
      this.fx.trigger('turn',.427)
      if(!a.escape&&this.grace<=1.47){a.escape=1;a.evaded++}
    }
    this.inAir=a.air>.38
    if(distance<mix(6.2,3.8,sand)&&abs(a.turn)>1.079&&burst>.21&&t-this.lastBeat>2.4){
      this.bruise=.91
      if(!a.escape){a.escape=1;a.evaded++}
      this.grace=max(this.grace,1.07)
      this.lastBeat=t
    }
    const speed=mix(16.18,5.12,sand)
    const catchup=clamp((distance-mix(16,7,sand))*.118,0,1)
    const goalSpeed=speed*(.941+.082*sin(t*1.693)+.414*burst+.33*catchup)*(1-.54*this.bruise)
    const hitch=smooth(3.77,1.31,t)
    const brake=1.-(.68-.41*burst)*smooth(12.1,4.73,distance)*(1-smooth(1.,8.,abs(a.speed)))
    a.beastSpeed=damp(a.beastSpeed,mix(goalSpeed*brake,mix(8.27,9.36,hitch),1-cruise),3.55,dt)
    const anticipate=(.12+.344*charge)*cruise*smooth(1.1,4.93,distance)
    const lead=a.speed*anticipate
    const desired=bearing(x+sin(a.yaw)*lead,z-cos(a.yaw)*lead)
    const sweep=(.262+.144*hitch)*sin(t*1.864+.74)*smooth(3.15,12,distance)
    const error=turnGap(desired+sweep-a.beastYaw)
    const steering=mix(1.721,2.92,sand)*(1-.69*burst)
    const turn=mix(.327*(a.x>6?-1:1),clamp(error*4.9,-steering,steering),smooth(1.573,2.34,t))
    a.beastYaw+=turn*dt
    a.beastRoll=damp(a.beastRoll,-.274*turn,3.8,dt)
    this.spin=damp(this.spin,turn,1.986,dt)
    a.beastTail=clamp(this.spin,-1.35,1.35)
    a.beastX+=a.beastSpeed*sin(a.beastYaw)*dt
    a.beastZ-=a.beastSpeed*cos(a.beastYaw)*dt
    const breach=smooth(.063,1.13,t)*smooth(3.616,1.472,t)
    const flight=breach+.51*smooth(.95,2.81,phase)*smooth(5.36,2.9,phase)
    a.flight=flight
    const waveTop=smooth(-1.84,4.14,a.beastX)*smooth(28,9,a.beastX)*4.42*smooth(1.64,5,distance)
    const ocean=.174+waveTop+2.93*flight+.57*sin(t*2.14)-.53*burst
    const lift=1.59+.408*sin(t*2.916)+.43*flight-.249*burst
    const y=max(inland+lift*.816,mix(ocean,max(waveTop,inland,0)+lift,sand))
    const before=a.beastY
    a.beastY=damp(before,y,6.61,dt)
    a.beastTilt=damp(a.beastTilt,clamp((a.beastY-before)/dt*.092,-.284,.332),5.11,dt)
    const d=a.beastDistance=hypot(a.beastX-a.x,a.beastZ-a.z)
    const close=mix(1.647,1.282,sand)
    a.threat=smooth(mix(19,10,sand),close,d)*smooth(5.4,1.27,this.grace)
    if(this.grace<=0&&d<close&&a.air<.53&&abs(a.beastY-a.y-.83)<mix(2.817,1.54,sand))this.end(a,-1)
  }
}

export function targetAngle(a:SurfState){
  return turnGap(bearing(a.destinationX-a.x,a.destinationZ-a.z)-a.camYaw-a.lookBack*Math.PI)
}
export function directionHint(a:SurfState){
  const f=targetAngle(a)
  return abs(f)<TAU/23?'沿着流光前进':abs(f)>TAU*.397?'转身寻找流光':f<0?'向左切浪':'向右切浪'
}
