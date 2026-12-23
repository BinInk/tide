import type { Controls, Effects } from '../core/game.ts'
import { clamp, damp, mix, rng, smooth, TAU } from '../core/math.ts'
import type { SurfSim, SurfState } from '../levels/wave.ts'
import { nearestPassage } from '../tide/passage.ts'
import { support, Whitewater } from '../sea/spill.ts'
import { nearestGift, rememberGift } from '../sea/gold.ts'
import { canCatch, observeSea } from '../sea/approach.ts'
import { moveCrest, pushAt, spill } from './current.ts'
import { turnGap } from '../cove/pursuit.ts'
import { beach } from '../cove/shore.ts'
import { fleet, mooring } from '../cove/boats.ts'
import { sampleSea } from '../cove/water.ts'
import { railPace, steerRail, wakeLine } from './carve.ts'
import { canPop, lipAt } from './lip.ts'
import { bend, chartU, chartX, floorLevel, radius, waveAcross, waveAlong } from './field.ts'

const {cos,sin,abs,hypot,max,min}=Math
const throat=16
// Same expanding lower edge as shoulderOffset in the water shader.
const flare=(d:number)=>10.81*smooth(0,16,d)
const lowRail=1.116
const clearOfBoat=(x:number,z:number,time:number,margin:number)=>{
  for(const boat of fleet){
    const b=mooring(boat,time,x,-z)
    if(hypot(x-b.x,z-b.z)<margin)return false
  }
  return true
}
// Check the forecast path of the breaker before choosing a swell.
function clearChannel(x:number,z:number,yaw:number,span:number,time:number){
  const dx=sin(yaw),dz=-cos(yaw)
  for(let d=-20;d<=span+28;d+=7){
    const wx=x+dx*d,wz=z+dz*d
    if(beach(wx,wz)>-17||!clearOfBoat(wx,wz,time,14))return false
    // Avoid folding a day/night doorway into an unrelated breaking crest.
    if(abs(wx)<14&&abs(nearestPassage(-wz,time+6)+wz)<15)return false
  }
  return true
}
export class Currents {
  enabled=false
  readonly spill=new Whitewater()
  private random=rng(1)
  private reefTime=0
  private growth=1.94
  private featherDue=0
  private waveDue=0
  private spent=0
  private lettingGo=0
  private timeout=0
  private firstWave=true
  private firstGift=true
  private entrance=0
  private drift=0
  private gradient=0
  private approachHeight=0
  private axis=0
  private push=0
  private preload=.083
  private held=0
  private cutHeight=0
  private cutsAtEntry=0
  private ocean=0
  private seed=0
  private punch=0
  private advance=1
  private charge=0
  private settle=0
  constructor(private sim:SurfSim,private fx:Effects){}
  start(seed:number,enabled=true,practice=false){
    this.ocean=practice?0:enabled?1+(seed>>>0):-1
    this.random=rng(seed)
    this.seed=enabled?.37+this.random()*26:0
    this.enabled=enabled
    this.reefTime=0
    this.featherDue=.21+this.random()*.27
    this.waveDue=.63+this.random()*.46
    this.firstWave=this.firstGift=true
    this.spent=this.lettingGo=this.timeout=this.charge=this.settle=0
    this.punch=0
    this.push=0
  }
  release(){
    this.sim.state.tideSeed=this.sim.prev.tideSeed=this.seed
    this.sim.state.ocean=this.sim.prev.ocean=this.ocean
  }
  private castGift(a:SurfState){
    const r=this.random
    const first=this.firstGift
    const along=(first?32+8*r():30+23*r()+max(0,a.speed-14)*.71)
    const offset=(2*r()-1)*(first?.69:1.35+4.5*r())
    const course=a.keel+.069*a.turn
    const u=a.u+along*sin(course)+offset*cos(course)
    const s=a.s+along*cos(course)-offset*sin(course)
    if(u>3.4&&u<18)return false
    const p=sampleSea(u,s,a)
    if(beach(p.x,-s)>-21||!clearOfBoat(p.x,-s,a.time,9))return false
    if(a.swellUp&&waveAlong(a,p.x,-s)>-27)return false
    if(abs(u)<9&&abs(s-nearestPassage(s,a.time-a.tideOffset+2))<17)return false
    a.featherU=u;a.featherS=s
    a.featherYaw=course
    this.firstGift=false
    this.spent=0
    this.featherDue=0
    return true
  }
  private castWave(a:SurfState){
    const r=this.random,first=this.firstWave
    const linking=!first&&a.streak>0&&a.chainTime>2
    // The first set offers a gentle introduction. Later sets present
    // oblique entries on both rails and a wider spread of radii.
    for(let i=0;i<6;i++){
      const yaw=a.keel+clamp(a.turn*.064,-.1,.1)
      const gap=first?94+r()*14:linking?clamp(a.speed*2.18+8,77,103)+r()*9:clamp(48+a.speed*2.48,69,99)+r()*32
      const offset=(r()*2-1)*(first?1.47:linking?1.48+.46*i:4.83+i*1.84)
      const angle=r()-.5
      const x=chartX(a.u+sin(yaw)*gap+cos(yaw)*offset)
      const z=a.z-cos(yaw)*gap+sin(yaw)*offset
      const size=first?5.6+r()*.99:4.82+2.49*r()
      const length=first?56+size*1.2+r()*6:43+size*2.41+r()*19
      // Aim the *predicted* mouth at a navigable point. Form the set
      // farther offshore, then let its own motion carry it across the line.
      const phase=r()*TAU,side=r()>.5?1:-1
      const drift=-side*(first?2.41+.46*sin(phase):2.85+.89*sin(phase))
      const travel=-(first?4.45+.71*cos(phase):5.49+1.72*cos(phase))
      const meet=first?3.81:linking?(gap-8)/max(22.1,a.speed-3.8):clamp((gap-9)/max(13.7,a.speed),2.04,5.39)
      const carry=drift*(pushAt(meet+2.56)-pushAt(meet))
      const axis=yaw+(first?-(offset+.63+carry)/(length+64)+angle*.0058:linking?angle*.092:angle*.213)
      const c=cos(axis),s=sin(axis)
      if(!clearChannel(x,z,axis,length,a.time-a.tideOffset))continue
      const reach=-travel*meet,across=-drift*pushAt(meet)
      const wx=x+s*reach+c*across,wz=z-c*reach+s*across
      if(!first&&(!clearChannel(wx,wz,axis,length,a.time-a.tideOffset)||
         beach(x+carry*c,z+carry*s)>-21))continue
      this.growth=linking?1.594:1.94
      a.waveYaw=axis;a.waveX=wx;a.waveZ=wz
      a.waveSpan=length;a.waveRadius=size;a.wavePhase=phase
      a.waveSide=side
      a.waveDrift=drift;a.waveTravel=travel;a.waveAge=0
      a.orbit=a.bankRide=a.coil=a.thread=0
      a.waveBreak=0
      this.timeout=0;this.lettingGo=0
      this.firstWave=false
      this.waveDue=0
      return true
    }
    return false
  }
  private stage(a:SurfState,dt:number){
    const straight=abs(a.turn)<.675&&a.brake<.3&&a.speed>5&&!a.land
    const open=straight&&a.shore< -17&&!a.handoff
    if(this.waveDue>0&&open&&(!a.hunt||a.duration>9)){
      this.waveDue-=dt
      if(this.waveDue<=0&&!this.castWave(a))this.waveDue=.743
    }
    if(this.waveDue>0)return
    moveCrest(a,dt)
    this.timeout+=dt
    const d=a.waveAlong=waveAlong(a,a.x,a.z)
    const v=a.waveAcross=waveAcross(a,a.x,a.z)
    const gap=turnGap(a.keel-a.waveYaw)
    const wrong=abs(gap)>1.35||a.speed<0
    if(!this.lettingGo&&!a.locked){
      this.lettingGo=Number(this.timeout>18.4||d> -12.8||d< -195||abs(v)>89||
        (d<0&&d> -34&&(wrong||abs(v)>27))||(d> -19&&(abs(v)>7.4||a.land>.02)))
    }
    if(this.lettingGo){
      if(this.lettingGo===1)spill(a,d>a.waveSpan)
      this.lettingGo+=dt
      // Hold the trough open until the tail has cleared the peeling lip.
      const fade=this.lettingGo-1
      const passed=d>a.waveSpan
      // A near miss opens down the length of the barrel before the old
      // reef comes back. The retreat never steers or launches the player.
      a.waveBreak=max(a.waveBreak,clamp(fade/(passed?2.26:1.52)))
      a.swellUp=min(a.swellUp,smooth(passed?2.62:1.97,passed?.92:.57,fade))
      a.waveDoor=min(a.waveDoor,smooth(.57,0,fade))
      if(!a.swellUp){
        this.waveDue=a.streak?.04+.138*this.random():1.54+this.random()*3.76
        a.waveDoor=a.coil=a.thread=a.orbit=a.bankRide=0
        a.waveAlong=-999
      }
    }else{
      a.swellUp=smooth(0,this.growth,a.waveAge)
      a.waveDoor=a.swellUp*smooth(3,-17,d)
    }
  }
  private gift(a:SurfState,dt:number){
    if(this.featherDue>0){
      if(a.handoff||a.land||a.shore>-12||a.speed<3.4||abs(a.turn)>.94||a.locked||
        (a.hunt&&a.duration<6.8)||(this.waveDue===0&&a.waveAlong> -55&&a.waveAlong<a.waveSpan))return
      this.featherDue-=dt
      if(this.featherDue<=0&&!this.castGift(a))this.featherDue=.395
      if(this.featherDue>0)return
    }
    a.featherHit=max(0,a.featherHit-dt*1.142)
    if(!a.featherHit){
      const p=sampleSea(a.featherU,a.featherS,a)
      a.featherX=p.x;a.featherZ=-a.featherS
      a.featherY=p.y
    }
    const dx=a.featherX-a.x,dz=a.featherZ-a.z
    const gap=hypot(dx,dz)
    const ahead=dx*sin(a.keel)-dz*cos(a.keel)
    this.spent+=dt
    const fade=gap>109||this.spent>10.37||ahead< -4.3||a.locked||a.land>.2
    if(this.spent<0||fade){
      a.feather=max(0,a.feather-dt*(this.spent<0?7.8:2.5))
      if(!a.feather&&!a.featherHit){
        const chain=this.spent<0&&a.links===1&&!a.swellUp&&this.random()<.438
        this.featherDue=chain?.107+.192*this.random():this.spent<0?1.93+this.random()*3.44:.955+this.random()*1.51
        this.spent=0
      }
      return
    }
    a.feather=smooth(0,.55,this.spent)
  }
  // Called once per 120 Hz step. Presentation and replay never roll dice.
  update(a:SurfState,dt:number){
    if(a.foamAge<7.1)a.foamAge+=dt
    a.touchdown=max(0,a.touchdown-.553*dt)
    a.backwash=max(0,a.backwash-dt*1.19)
    a.missedPop=max(0,a.missedPop-dt)
    if(!a.freestyle&&a.skid){
      a.skid=damp(a.skid,0,1.82+8.25*smooth(.99,.795,a.touchdown),dt)
      if(abs(a.skid)<.00012)a.skid=0
    }
    a.rebound=max(0,a.rebound-dt*(.48+2.6*a.brake+4*a.land))
    if(a.chainTime&&!a.locked&&!a.freestyle){
      a.chainTime=max(0,a.chainTime-dt*(1+4*a.brake+14*a.land))
      if(!a.chainTime||a.land>.43)a.chainTime=a.streak=0
    }
    if(a.ocean){
      a.seaTime+=dt
      a.reefBand=smooth(0,1.92,a.seaTime)
    }else if(this.enabled&&a.tideSeed)a.reefBand=smooth(0,2.06,this.reefTime+=dt)
    a.celebrate=max(0,a.celebrate-dt*.623)
    this.punch=max(0,this.punch-dt*1.331)
    a.kick=damp(a.kick,smooth(0,.88,this.punch),22.34,dt)
    if(a.kick<.0001&&!this.punch)a.kick=0
    if(!this.enabled&&!a.swellUp&&!a.feather&&!a.featherHit&&!a.rush&&!a.kick&&!a.wind&&!a.camRide)return
    if(a.ocean>0)observeSea(a)
    else if(this.enabled||this.waveDue===0)this.stage(a,dt)
    if(a.ocean>0)nearestGift(a,dt)
    else if(this.enabled||this.featherDue===0)this.gift(a,dt)
    this.charge=max(0,this.charge-dt*(1+5.4*a.brake+14*a.land))
    a.boostLeft=this.charge
    if(!this.charge)a.links=0
    a.rush=damp(a.rush,smooth(0,1.67,this.charge),this.charge>1.67?14:6.45,dt)
    if(a.rush<.0001&&!this.charge)a.rush=0
    const flow=smooth(17.9,38.5,a.speed)*(1-a.land)
    a.wind=damp(a.wind,flow,flow>a.wind?8.3:4.2,dt)
    if(!flow&&a.wind<.0001)a.wind=0
    if(!a.locked&&a.camRide&&!a.whitewater){
      this.settle+=dt
      a.camRide=min(a.camRide,smooth(a.lipAir?.821:.77,0,this.settle))
    }
    if(this.enabled){
      const swell=sin(a.time*.837+a.tideSeed+sin(a.s*.043)+a.x*.05)
      const riding=a.speed>3.4&&a.land<.001
      const gain=clamp(1.06*swell+.61*sin(a.time*2.91)-sin(a.pitch)*6.03,-2.37,3.94)
      a.glideBonus=damp(a.glideBonus,riding?gain:0,3.84,dt)
    }
  }
  speed(a:SurfState,sail:number){
    if(a.locked)return max(1.1,min(44.1,a.speed+railPace(a)/4.13))
    if(a.whitewater)return sail*(1-.66*a.whitewater)
    if(a.backwash)return sail*(1-.84*smooth(.09,.81,a.backwash))
    if(!this.enabled&&!a.rush)return sail
    if(sail<=0||a.land>.31)return sail
    const drag=a.quality<0?smooth(.54,.97,a.touchdown):0
    return (1-.64*drag)*min(44.1,sail+a.glideBonus*(.47+.53*a.drive)+a.rush*(20.8+1.14*a.drive+(a.links>1?3.4:0))+a.rebound*(7.84+.92*min(3,a.streak)))
  }
  private collect(a:SurfState){
    if(!a.feather||a.featherHit||this.spent<0||a.locked||a.land>.1)return
    // Distance to the actual sweep of the deck, including the vertical
    // gap while jumping. A high-speed diagonal skim cannot tunnel through it.
    const p=this.sim.prev
    const dx=a.x-p.x,dy=a.y-p.y,dz=a.z-p.z
    const x=a.featherX-p.x,y=a.featherY-p.y+.54,z=a.featherZ-p.z
    const h=clamp((dx*x+dy*y+dz*z)/max(1e-8,dx*dx+dy*dy+dz*dz))
    const gap=(x-dx*h)**2+(z-dz*h)**2+1.38*(y-h*dy)**2
    if(gap>(a.ocean?3.12:2.25)**2||a.speed<.37||a.brake>.54)return
    if(a.ocean)rememberGift(a)
    else this.spent=-2
    a.links=this.charge>.01?a.links+1:1
    a.picked++
    a.featherHit=1
    this.pulse(3.9);a.boostLeft=this.charge
    this.fx.rush?.('feather',a.featherX-a.x>0?1:-1)
  }
  touchdown(a:SurfState){
    if(!this.enabled)return
    if(a.quality<0){
      this.charge=this.punch=0
      a.boostLeft=a.rebound=a.links=0
      a.rush*=.27
      return
    }
    if(a.quality<2)return
    const clean=a.quality===3
    const reward=clean?1:.33
    a.rebound=reward
    a.links=0
    this.pulse(clean?3.67+min(.52,.132*a.streak):1.174)
    this.punch=reward
    a.boostLeft=this.charge
    if(clean){
      if(!a.ocean&&this.waveDue>0)this.waveDue=min(this.waveDue,.289)
      this.fx.trigger('chain',.53+min(.21,a.streak*.051))
    }
  }
  private pulse(life:number){
    this.charge=max(this.charge,life)
    this.punch=1
  }
  enter(a:SurfState,available:boolean){
    this.collect(a)
    if(!this.enabled||a.locked)return
    if(a.ocean){
      a.waveAlong=waveAlong(a,a.x,a.z)
      a.waveAcross=waveAcross(a,a.x,a.z)
      if(a.opposed&&a.front!==a.washed&&!a.backwash&&a.waveAlong-a.waveSpan<11.33&&
        abs(a.waveAcross)<9.18&&abs(a.speed)>3.41&&a.land<.06&&(a.air<.03||a.y<2*a.waveRadius*a.swellUp-.3)){
        // The opposing current checks the board and washes it towards
        // the open face. Preserve steering and never snap to the barrel.
        a.washed=a.front;a.backwash=1
        const force=clamp(abs(a.speed)*.55,5.14,14.7)
        const x=sin(a.waveYaw),z=-cos(a.waveYaw)
        a.sweepX=force*x+1.8*a.waveVX+6.41*z*a.waveSide
        a.sweepZ=force*z+1.8*a.waveVZ-6.41*x*a.waveSide
        this.punch=this.charge=0
        a.boostLeft=a.rebound=a.links=a.streak=a.chainTime=0
        a.quality=a.touchdown=0
        return
      }
      // A short hop can carry the rail through the open end before it
      // makes contact. Once under the roof, stay on the lower sheet.
      // This earns neither a ride nor a free turn up the wall.
      if(a.front&&!a.hollow&&a.air>.03&&a.waveAlong> -7.6&&a.waveAlong< -5.8&&
        a.swellUp>.97&&a.window>0&&!a.opposed&&!a.backwash&&a.speed>6.61&&
        Math.cos(a.keel-a.waveYaw)>.88&&abs(a.waveAcross)<a.waveRadius*.81&&
        a.y+.57<a.waveRadius*1.13&&a.ground<2.34)a.hollow=a.front
      if(!available||!canCatch(a)||a.hunt&&a.duration<6)return
    }else if(!available||this.lettingGo||this.waveDue>0||a.swellUp<.99999)return
    const d=waveAlong(a,a.x,a.z)
    if(!a.ocean&&d< -throat)return
    if(!a.ocean&&d> -12.8){this.lettingGo=1;return}
    const x=waveAcross(a,a.x,a.z),gap=turnGap(a.keel-a.waveYaw)
    if(!a.ocean&&(abs(x)>5.32||abs(gap)>.652||a.speed<6.61||a.brake>.36||a.air>.03||a.land>0)){
      if(d> -13.1)this.lettingGo=1
      return
    }
    const sideways=a.waveVX*cos(a.waveYaw)+a.waveVZ*sin(a.waveYaw)
    const along=a.speed*cos(gap)-a.waveTravel
    this.entrance=d;this.drift=x;this.gradient=(a.speed*sin(gap)-sideways)/along
    if(a.ocean)this.gradient=clamp(this.gradient,-1.62,1.62)
    this.axis=a.keel-gap
    this.advance=clamp(along/a.speed,.17,1.83)
    this.push=this.held=this.settle=this.cutHeight=0
    this.cutsAtEntry=a.carves
    a.railHeight=a.railSpeed=a.railPeak=a.railTime=a.missedPop=0
    a.wakeArc=a.wakeBend=a.wakeDrift=0
    a.primed=a.stall=a.loose=a.celebrate=0
    a.rides++
    a.locked=1;a.waveAlong=d;a.waveAcross=x
    if(a.ocean){
      a.hollow=a.front
      if(a.washed===a.front)a.washed=0
    }
    this.approachHeight=a.y-sampleSea(a.u,a.s,a).y
    this.fx.rush?.('rise',a.waveSide)
  }
  // Transition back to free steering. The last direction of the rail
  // determines the heading on the water, independently of camera yaw.
  private leave(a:SurfState,full:boolean,sideways=0){
    if(!a.ocean)this.lettingGo=1
    a.locked=a.primed=a.bankRide=a.gather=0
    a.keel=this.axis+sideways
    a.yaw=a.heading=a.keel
    a.turn=full?0:this.held*.47
    a.coil=full?TAU*a.waveSide:0
    a.thread=0
    a.railSpeed=a.railHeight=0
    a.exitKind=full?3:a.stall?0:a.carves>this.cutsAtEntry?2:1
    a.celebrate=1
    if(full){
      a.laps++
      this.pulse(2.34);a.boostLeft=this.charge;a.links=0
    }
    if(a.railPeak>.65||full)this.fx.rush?.('release',a.waveSide)
  }
  private lose(a:SurfState,dt:number,stall:boolean){
    this.punch=this.charge=this.push=0
    if(!a.ocean)this.lettingGo=1
    a.loose=stall?1:0
    this.spill.start(a,this.sim.prev,dt)
  }
  ride(a:SurfState,dt:number,input:Controls){
    if(input.jump&&!this.push){
      if(canPop(a)){
        // At the edge of a fast folding shoulder the legs are already
        // loaded. Release sooner instead of driving into the curtain.
        this.preload=.083-.048*smooth(.29,.393,a.orbit)*smooth(16,32,a.speed)
        this.push=this.preload
        a.primed=1
      }
      else a.missedPop=.46
    }
    a.railTime+=dt
    const span=a.waveSpan
    const old=this.sim.prev,from=old.waveAlong
    const yaw=this.axis,c=cos(yaw),s=sin(yaw)
    const before=a.coil*a.waveSide
    const {q:wish,drop}=steerRail(a,dt)
    let q=wish,phi=q*a.waveSide
    const length=a.speed*dt
    const soft=before<lowRail&&wish<lowRail
    const startFlare=flare(from-span)
    // Follow the instantaneous tangent. Account for the distance spent
    // carving across the face, plus the movement and breathing of the
    // local water. Forward progress never determines the turn angle.
    let step=length*this.advance
    let k=0,r=0,warp=0,weight=1
    let priorStep=step,priorError=0
    for(let i=0;i<7;i++){
      const d=from+step
      k=clamp((d-this.entrance)/-this.entrance)
      const slide=this.drift*(1-smooth(0,1,k))+this.gradient*k*(1-k)**2*-this.entrance
      // Project onto the actual moving edge during each distance solve.
      // The last few centimetres of the falling sheet meet the trough.
      const cap=lipAt(a,d)
      q=min(wish,cap+smooth(5.86,6.134,cap)*(TAU-cap))
      r=radius(a,d)
      warp=bend(a,d,q)
      const across=a.waveAcross=slide+a.waveSide*(startFlare+(r+warp)*sin(q))
      // A low rail rides onto the widening apron beyond the curl.
      // Maintain world-space lateral velocity and invert the varying
      // radius for the new contact angle as the water fans away.
      if(soft&&d>span&&q>0){
        const hit=max(0,a.waveSide*across-flare(d-span))
        for(let i=0;i<3;i++){
          q=Math.asin(min(.999,hit/(r+warp)))
          warp=bend(a,d,q)
        }
      }
      phi=q*a.waveSide
      a.x=a.waveX+s*d+c*across
      a.z=a.waveZ-c*d+s*across
      const floor=floorLevel(a.x,a.z,a.time)
      a.railHeight=r-(r+warp)*cos(phi)
      a.y=floor+a.railHeight
      if(d<0){
        const water=sampleSea(chartU(a.x),-a.z,a).y
        a.y=water+this.approachHeight*smooth(1,0,k)+a.railHeight*smooth(-4.72,0,d)
      }
      if(d>span&&soft){
        const water=sampleSea(chartU(a.x),-a.z,a).y
        const apron=a.railHeight*smooth(18,0,d-span)
        const next=max(0,water-floor)
        const height=hypot(apron,next)
        // Blend the normals as the incoming swell lifts the underside
        // of the board. Height and vertical velocity meet continuously.
        weight=height>.0001?apron/height:0
        a.railHeight=height-next
        a.y=water+a.railHeight
      }else if(d>span-9&&a.waveBreak){
        const water=sampleSea(chartU(a.x),-a.z,a).y
        a.y+=smooth(span-9,span,d)*(water-floor)
      }
      if(i<6){
        const error=length-hypot(a.x-old.x,a.y-old.y,a.z-old.z)
        if(abs(error)<1e-7)break
        const delta=priorError-error
        const scale=i&&abs(delta)>1e-8?clamp((step-priorStep)/delta,.13,2.35):min(1.48,this.advance)
        priorStep=step;priorError=error
        const lower=max(length*.093,dt*(.76-a.waveTravel))
        step=clamp(step+error*scale,lower,max(lower,length*2.41))
      }
    }
    if(q<wish&&!soft)a.railSpeed=max(-a.speed*.81,min(a.railSpeed,(q-before)*r/dt))
    const d=a.waveAlong=from+step
    this.advance=clamp(step/length,.093,2.41)
    const dv=-6*this.drift*k*(1-k)/-this.entrance+this.gradient*(1-k)*(1-3*k)
    const f=a.orbit=clamp(d/span)
    a.coil=phi
    this.cutHeight=max(this.cutHeight,a.railHeight)
    a.railPeak=max(a.railPeak,a.railHeight)
    a.highMark=max(a.highMark,a.railHeight)
    a.s=-a.z;a.u=chartU(a.x)
    a.ground=a.y
    a.camRide=smooth(this.entrance,span*.086,d)
    a.bankRide=smooth(this.entrance,0,d)
    const lateral=(a.x-old.x)*c+(a.z-old.z)*s,dy=a.y-old.y
    const forward=cos(phi)*lateral+sin(phi)*dy,up=cos(phi)*dy-sin(phi)*lateral
    const net=step+dt*a.waveTravel
    const thread=smooth(-3.81,.42,d)*Math.atan2(forward,net)
    a.thread=damp(a.thread,thread,33.7,dt)
    // Bank the deck on the two derivatives of the instantaneous sheet.
    // The angle of a moving contact point alone also includes the current
    // and vertical motion of the swell. Neither is a slope of the surface.
    const floorX=.02838*cos(a.x*.66-a.z*.44-2.4*a.time)-.00976*cos(.32*a.z-.16*a.x+1.57*a.time)
    const floorZ=-.01892*cos(a.x*.66-a.z*.44-2.4*a.time)+.01952*cos(.32*a.z-.16*a.x+1.57*a.time)
    const crossSlope=floorX*c+floorZ*s,alongSlope=floorX*s-floorZ*c
    const dx=.19,da=.021
    const ridge=(radius(a,d+dx)-radius(a,d-dx))/(2*dx)
    const riseD=(bend(a,d+dx,q)-bend(a,d-dx,q))/(2*dx)
    const riseQ=a.waveSide*(bend(a,d,q+da)-bend(a,d,q-da))/(2*da)
    const R=r+warp,C=cos(phi),S=sin(phi)
    const radial=crossSlope*(R*C+riseQ*S)
    const acrossSlope=(C*radial-riseQ)/max(.4,R+S*radial)
    const downSlope=(C-acrossSlope*S)*(alongSlope+ridge)-ridge-riseD
    const st=sin(a.thread),ct=cos(a.thread)
    const tilt=Math.atan(acrossSlope*st+downSlope*ct)
    const edge=Math.atan((acrossSlope*ct-downSlope*st)*cos(tilt))
    const contact=smooth(-2.17,.32,d)*(1-smooth(0,1.58,d-span))
    const pitch=mix(Math.atan2(up,hypot(net,forward)),tilt,contact)
    a.pitch=damp(a.pitch,clamp(pitch,-.73,.82),36.4,dt)
    const flatten=phi*(1-weight)*ct
    a.roll=damp(a.roll,-a.steer*.054+clamp(edge-flatten,-.55,.55),d>span?45.6:28.5,dt)
    a.keel=yaw+Math.atan2(dv*step+(a.waveVX*c+a.waveVZ*s)*dt*(1-k),net)
    a.heading=damp(a.heading,a.keel,20,dt)
    a.yaw=a.heading
    a.curl=smooth(-throat,span*.22,d)*smooth(1,.79,f)
    a.land=a.height=a.air=a.grab=a.spin=a.trick=0
    a.lateral=(a.u-old.u)/dt
    a.distance+=hypot(a.x-old.x,a.y-old.y,a.z-old.z)
    a.shore=beach(a.x,a.z)
    this.held=damp(this.held,input.steer,7,dt)
    wakeLine(a,old,dt)
    if(a.ocean&&a.waveBreak&&f<.94&&support(a)<.949){
      this.lose(a,dt,false)
      return
    }
    if(this.push){
      this.push=max(0,this.push-dt)
      a.gather=.84*(this.preload/.083)*sin(Math.PI*this.push/this.preload)
      if(!this.push){
        if(a.speed>=9.69&&q>.28&&q<2.64&&!a.stall&&lipAt(a)<3.11){
          if(!a.ocean)this.lettingGo=1
          a.locked=a.primed=0;a.catchAir=1
          a.gather=0
          a.pops++
          this.fx.rush?.('release',a.waveSide)
          return
        }
        a.primed=0;a.missedPop=.41
      }
    }
    if(drop||a.speed<4.45&&a.railTime>.21||d>=span-.35&&!soft&&q<TAU-.18){
      this.lose(a,dt,true)
      return
    }
    if(before<Math.PI&&q>=Math.PI)this.fx.rush?.('dive',a.waveSide)
    // A complete rotation is earned at the trough, not the outlet.
    if(q>=TAU){
      this.leave(a,true)
      return
    }
    if(soft&&d>span&&before>0){
      if(q===0||d>span+11.5){
        this.leave(a,false,clamp(a.thread,-.76,.76))
        if(!a.stall&&this.cutHeight>.07)a.exitKind=4
      }
      return
    }
    if(q===0&&before>0){
      const angle=clamp(a.thread,-.926,.926)
      // Re-entering the face starts a new descent. A tiny correction
      // at the trough must not inherit an earlier turn's peak.
      const height=this.cutHeight
      this.cutHeight=0
      if(height>.62&&!a.stall){
        a.carves++
        this.fx.trigger('turn',.51)
      }
      // Follow through an outward cut or trim along the trough and
      // pump up the face again if the rider still has room.
      if((this.held*a.waveSide<-.49&&height>.24)||a.stall){
        a.yaw=this.axis+angle
        this.leave(a,false,angle)
        return
      }
      a.railSpeed=0
      a.stall=0
    }
    if(q===0){
      a.railSpeed=max(0,a.railSpeed)
      if(this.held*a.waveSide<-.72&&a.railTime>.16){
        this.leave(a,false,-.346*a.waveSide)
        return
      }
    }
    if(d>=span){
      this.leave(a,false,clamp(a.thread,-.46,.46))
    }
  }
}
