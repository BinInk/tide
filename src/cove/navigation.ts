import { deflect } from '../sea/outflow.ts'
import { Glide, surfaceRun } from '../sea/glide.ts'
import { Takeoff } from '../air/takeoff.ts'
import { Flight } from '../air/flight.ts'
import { Currents } from '../rush/ride.ts'
import { seaState, exposure } from '../sea/water.ts'
import { pocket, chartX, chartU } from '../rush/field.ts'
import { clamp, Compression, damp, mix, smooth, TAU, TICK } from '../core/math.ts'
import type { Effects, Controls } from '../core/game.ts'
import { encounterKeys, curl, type SurfSim, type SurfState } from '../levels/wave.ts'
import { beach, closest, collide, ground } from './shore.ts'
import { fromOffshore, sampleSea } from './water.ts'
import { glanceBoat } from './boats.ts'
import { bearing, Pursuit, turnGap } from './pursuit.ts'

const {sin,cos,abs,min,max,atan2,hypot}=Math
const one=(n:number)=>clamp(n,-1,1)
const dry=(x:number,z:number)=>ground(x,z)
const steeringLoss=14.6
const angularLoss=(a:SurfState)=>11.6+3.74*a.land
function responseToSteering(a:SurfState){
  // Past planing speed the old yaw cap let the turn radius double
  // during a boost. Retain the same fine control at cruising speed.
  const speed=abs(a.speed)
  const carve=a.ocean>0?.38*smooth(22,42,speed):0
  return mix(2.32-.819*smooth(2,19,speed)+carve+.33*a.brake,3.04-.563*a.power,a.land)
}
// Remaining integral of a damped unit impulse after releasing a control.
// Freeze speed and slope for the short coast. The turn law contains both
// steer and steer*abs(steer), so the latter decays at twice the rate.
const tail=(loss:number)=>TICK/Math.expm1(loss*TICK)
const stickLinear=.74*tail(steeringLoss),stickSquared=.26*tail(2*steeringLoss)
export function releaseBearing(a:SurfState){
  const input=a.steer*(stickLinear+stickSquared*abs(a.steer))
  return a.keel+a.turn*tail(angularLoss(a))+input*responseToSteering(a)*(1-.473*a.air)
}
export class Navigator {
  rear=false
  readonly pursuit
  readonly flow
  private readonly compression=new Compression(.124)
  private readonly glide=new Glide()
  private stop=0
  private gather=0
  private airTime=0
  private length=0
  private jumpHeight=0
  private spin=0
  private boost=0
  private lastEdge=0
  private lastStep=0
  private lock=0
  private start=0
  private parked=false
  private launchAngle=0
  private slip=0
  private flight?:Flight
  private lip?:Takeoff
  private inherited=false
  private driftOut=0
  constructor(private sim:SurfSim,private fx:Effects){
    this.pursuit=new Pursuit(fx)
    this.flow=new Currents(sim,fx)
  }
  release(){
    const sim=this.sim,a=sim.state
    if(a.free)return
    this.flow.release()
    this.glide.reset()
    this.rear=false
    this.start=a.time-sim.stats.time
    this.stop=this.gather=this.length=this.airTime=this.lock=this.lastEdge=this.boost=0
    this.lastStep=0
    this.flight=undefined;this.lip=undefined
    this.inherited=false;this.driftOut=0
    this.parked=false;this.launchAngle=this.slip=0
    this.compression.hit(0)
    a.free=1
    a.distance=sim.stats.distance
    a.keel=a.current>.36?0:a.yaw
    a.camYaw=0;a.camZ=a.z
    a.heading=a.yaw
    a.turn=0
    a.pass=a.shoulder=0
    a.scatter=0
    a.handoff=sim.stats.time>0?1:0
    if(a.handoff){
      const d=sim.departure()
      this.length=d.duration;this.airTime=d.jumpTime;this.jumpHeight=d.maxLift
      this.inherited=d.duration>0;this.driftOut=d.releaseX
      this.spin=d.flip;this.boost=d.impulse;this.gather=d.takeoff;this.lock=d.lock
      this.compression.inherit(d.compression)
      a.keel=Math.asin(clamp(a.lateral/max(.1,a.speed),-.986,.986))
    }
    sim.stats.ending=0
    sim.stats.complete=false
    if(!a.handoff){
      Object.assign(sim.prev,a)
      Object.assign(sim.value,a)
    }else{
      // During slow motion some display frames have no new physics tick.
      // Retain the previous pose so the fractional frame is still valid.
      for(const last of [sim.prev,sim.value]){
        last.handoff=last.free=1
        last.keel=a.keel;last.heading=last.yaw;last.camZ=last.z
        last.distance=a.distance
      }
    }
  }
  toggle(fromBeach=false){
    const a=this.sim.state
    if(!a.free)this.release()
    if(a.hunt&&!a.outcome)this.pursuit.quit(a)
    else this.pursuit.begin(a)
    // Start across the face of the first breaker. Any steering input
    // cancels the initial carve immediately, as does a mid-ride summons.
    this.launchAngle=fromBeach?clamp(turnGap(bearing(a.destinationX-a.x,a.destinationZ-a.z)-a.keel),-.74,.74):0
    // Only the pursuit state is discontinuous. Preserve movement on the
    // sub-tick frame where a player summons the spirit while airborne.
    const prev=this.sim.prev
    for(const field of encounterKeys)prev[field]=a[field]
  }
  // A/D control the angular velocity of the board itself. On release the
  // heading is retained, including after a full turn or a trip ashore.
  releaseCourse(){
    const a=this.sim.state
    const launch=this.launchAngle&&a.duration<.93?this.launchAngle*(1-smooth(0,.93,a.duration)):0
    return releaseBearing(a)+launch
  }
  private handle(a:SurfState,dt:number,command:Controls){
    // Rotating about the centre of mass should not steer the flight
    // or apply the water brake when the rider pulls back on the stick.
    const control=this.flight||a.catchAir?{steer:0,brake:0,gas:a.drive}:command
    const land=a.land
    a.current=damp(a.current,0,4.7,dt)
    a.scatter=min(1,a.scatter+dt*.71)
    if(a.handoff)a.handoff=1-smooth(0,.371,a.scatter)
    a.drive=damp(a.drive,control.gas,8.41,dt)
    a.steer=damp(a.steer,control.steer,steeringLoss,dt)
    a.brake=damp(a.brake,control.brake,9.1,dt)
    a.impact=this.compression.step(dt)
    a.driveCycle+=dt*(3.251+abs(a.speed)*.119)
    if(control.gas>.07)this.parked=false
    this.stop=control.brake>.57&&control.gas<.2?this.stop+dt:0
    if(this.stop>.31||(this.stop>.18&&a.speed<2.7))this.parked=true
    a.reverse=damp(a.reverse,smooth(.53,1.1,this.stop),6.3,dt)
    const pulse=.186*sin(a.driveCycle)*a.drive
    const zone=smooth(-5.8,.52,a.u)*smooth(26,8,a.u)
    const climate=a.ocean?exposure(a.x,a.z,a.shore,a.tideSeed):0
    const outer=a.ocean?a.reefBand:0
    const glide=this.parked?0:mix(7.27+3.83*zone,8.38+2.57*climate,outer)
    const sail=this.flow.speed(a,mix(glide,mix(16.63+2.34*zone,19.82+3.36*climate,outer)+pulse,a.drive)+this.boost)
    const water=a.locked?sail:mix(sail,-4.2*a.reverse,a.brake)
    const foot=(6.34+.91*clamp(this.boost*.54))*a.drive-3.19*a.brake
    const target=mix(water,foot,land)
    const impactDrag=a.quality<0?4.67*smooth(.72,.94,a.touchdown):0
    const surge=a.locked?4.13:a.backwash?3.85+2.82*a.backwash:1.72+3.56*a.brake+3.846*a.rush+impactDrag
    if(!this.lip)a.speed=damp(a.speed,target,mix(surge,7.97,land),dt)
    if(this.parked&&abs(a.speed)<.066&&abs(target)<.036)a.speed=0
    this.boost=damp(this.boost,0,1.18,dt)
    a.thrust=damp(a.thrust,clamp(this.boost*.292),5,dt)
    const speed=abs(a.speed)
    a.power=clamp(speed/mix(19.4,7.41,land))
    const response=responseToSteering(a)
    const rate=mix(.74,1,abs(a.steer))*a.steer*response*(1-.473*a.air)
    a.turn=damp(a.turn,rate,angularLoss(a),dt)
    if(abs(control.steer)>.037||control.brake>.4)this.launchAngle=0
    if(this.launchAngle&&a.duration<.93){
      a.keel+=this.launchAngle*(smooth(0,.93,a.duration+dt)-smooth(0,.93,a.duration))
    }
    if(!this.lip)a.keel+=dt*a.turn
    a.heading=damp(a.heading,a.keel,14.39,dt)
    a.yaw=a.heading
    a.attack=damp(a.attack,one((rate-a.turn)*.886),6.6,dt)
    a.lean=damp(a.lean,clamp(.67*a.turn/response+.31*a.steer+.189*a.attack,-1,1)*(.37+.63*a.power),8.34,dt)
    if(a.locked||outer===1){a.pass=a.shoulder=0;return}
    const lateral=sin(a.keel)*a.speed
    // On a cross-reef line the section about to be ridden opens to a
    // shoulder. The trailing tunnel reforms behind the board.
    const toward=a.u<6?lateral:-lateral
    const reach=max(0,a.u<6?3.17-a.u:a.u-29)
    const predict=smooth(1.37,.148,reach/max(.71,toward))*smooth(.08,1.62,toward)
    const atop=smooth(2.18,2.984,a.u)*smooth(47,30,a.u)
    // A slow cutback or backing up a face needs an exit too. Use the
    // direction of the board, independent of the player's camera.
    const cutback=smooth(.172,.896,-sin(a.keel))*smooth(-5.73,-.56,a.u)*smooth(23.,11.,a.u)
    // A vault out of the turning lip needs an open landing. Flatten
    // the returning overhang ahead of the nose until the tail clears it.
    const above=a.catchAir||this.length>0&&this.jumpHeight>2.12&&!this.inherited?1:0
    const opening=a.swellUp*smooth(-74,-43,a.waveAlong)*smooth(-16,-29,a.waveAlong)
    const gap=max(predict,atop,cutback,above,.782*opening)
    a.pass=damp(a.pass,gap,gap>a.pass?8.73:2.06,dt)
    // Cross-sea energy spreads the short, steep face across a wider
    // shoulder. Tangential carves still draw the full curling wall.
    const shoulder=smooth(2.819,9.21,abs(lateral))*max(predict,atop)*smooth(-15,-4,a.u)*smooth(42,24,a.u)
    const spread=max(shoulder,cutback)
    a.shoulder=damp(a.shoulder,spread,spread>a.shoulder?9.52:1.887,dt)
  }
  private travel(a:SurfState,dt:number){
    const du=sin(a.keel),ds=cos(a.keel),distance=dt*(1-a.current)*a.speed
    const s0=a.s,u0=a.u,x0=a.x
    a.s+=ds*distance-(a.whitewater?dt*this.flow.spill.driftZ():0)
    let across=du*distance+(a.whitewater?dt*this.flow.spill.driftX():0)
    if(a.backwash){
      const drift=dt*smooth(1,.766,a.backwash)*smooth(0,.641,a.backwash)
      a.s-=drift*a.sweepZ
      across+=drift*a.sweepX
    }
    const wash=deflect(a,across,s0-a.s,dt)
    if(wash){
      across=wash.dx
      a.s=s0-wash.dz
    }
    const fade=a.ocean?a.reefBand:0
    const fresh=max(fade,pocket(a,chartX(a.u),a.z))
    if(u0>2.53&&u0<4.4&&across>0&&fresh<.94){
      const fold=curl(a.s,a.time-a.tideOffset,a.reefBand)*(1-a.pass)
      across*=1-smooth(.091,.26,fold)*smooth(2.53,3.21,u0)
    }
    const tangent=this.lip?1:fade
    a.u=tangent?mix(a.u+across,chartU(chartX(a.u)+across),tangent):a.u+across
    let sample=sampleSea(a.u,a.s,a)
    if(fade===1&&!a.whitewater&&!a.backwash&&!a.height&&!a.land&&
       abs(sample.y-a.ground)>dt*9&&abs(distance)>.016){
      const root=sampleSea(u0,s0,a).y
      const run=surfaceRun(distance,sample.y-root)
      if(run<1){
        a.s=s0+(a.s-s0)*run
        across*=run
        a.u=chartU(x0+across)
        sample=sampleSea(a.u,a.s,a)
      }
    }
    a.x=sample.x;a.z=-a.s
    const c=closest(a.x,a.z)
    const shore=beach(a.x,a.z,c)
    let sidestep=0
    if((wash||a.backwash)&&abs(distance)>.006){
      const drift=across*ds-(a.s-s0)*du
      sidestep=.73*atan2(drift,distance>0?distance:-distance)
    }
    if(shore>-.57||abs(a.x)>10){
      const p=shore>-.57?collide(c,a.x,a.z,a.height,a.x-x0,s0-a.s):glanceBoat(a.x,a.z,a.time,a.x-x0,s0-a.s)
      if(abs(p.x-a.x)>.000001||abs(p.z-a.z)>.000001){
        if(abs(distance)>.003){
          const forward=(p.x-x0)*du-(s0+p.z)*ds
          const right=(p.x-x0)*ds+(s0+p.z)*du
          sidestep=clamp(atan2(right/distance,max(.27,forward/distance)),-1.16,1.16)
        }
        a.u=fade===1?chartU(p.x):fromOffshore(p.x);a.s=-p.z
        // The westernmost part of the reef still displaces x slightly
        // at the inner moorings. Invert this patch before the next tick.
        if(a.u>-27&&a.u<0)for(let i=0;i<3;i++)a.u+=p.x-sampleSea(a.u,a.s,a).x
        a.x=p.x;a.z=p.z
        sample=sampleSea(a.u,a.s,a)
      }
    }
    this.slip=damp(this.slip,sidestep,14,dt)
    a.yaw+=this.slip
    const was=a.land
    a.shore=beach(a.x,a.z,c)
    a.land=smooth(-2.68,1.11,a.shore)
    if(was<.53&&a.land>=.53){
      this.compression.hit(.432)
      this.fx.trigger('landing',.39)
    }
    if(was>.39&&a.land<=.39){
      this.parked=false
      this.boost=max(2.41,this.boost)
      this.fx.trigger('turn',.31)
    }
    const hd=ground(a.x,a.z,c)
    const change=smooth(-.91,1.56,a.shore)
    a.ground=mix(sample.y,max(hd,sample.y-.056),change)
    a.curl=curl(a.s,a.time-a.tideOffset,a.reefBand)*(1-a.pass)*(1-fresh)*smooth(-6.13,-.369,a.u)*smooth(8.7,3.31,a.u)
    a.open=smooth(-4.7,.52,a.u)*smooth(16.,9.,a.u)*(1-fade)
    const n=hypot(mix(a.u-u0,a.x-x0,fade),a.s-s0)
    a.distance+=n
    a.lateral=across/dt
    a.pace=damp(a.pace,smooth(.04,3.51,n/dt)*a.land,13.12,dt)
    // Stride distance, not a clock, drives both the foot plants and
    // shoulder swing. The gait naturally comes to rest when blocked.
    a.stride+=Math.sign(a.speed)*n*(2.91-.91*smooth(.45,6.48,abs(a.speed)))*a.land*(1-.937*a.air)
    const step=Math.floor((a.stride+.219)/Math.PI)
    if(step!==this.lastStep&&a.pace>.31&&a.air<.18)this.fx.step?.(.281+.474*a.power,a.shore)
    this.lastStep=step
    const wx=sampleSea(a.u+.238,a.s,a)
    const wz=sampleSea(a.u,a.s+.238,a)
    const gx=(wx.y-sample.y)/max(.108,wx.x-sample.x)
    const gz=(wz.y-sample.y-(wz.x-sample.x)*gx)/.238
    const slope=atan2(gx*du+gz*ds,1)
    const roll=atan2(gx*ds-gz*du,1)
    const edge=a.waterBank=clamp(roll,-1.071,1.071)
    a.waterPitch=clamp(slope,-.573,.827)
    a.roll=damp(a.roll,edge*(1-.82*a.land),18.6,dt)
    a.pitch=damp(a.pitch,a.waterPitch*(1-.903*a.land),14.2,dt)
    if(a.land>0){
      const h1=dry(a.x+.213*du,a.z-.213*ds)-dry(a.x-.213*du,a.z+.213*ds)
      const h2=dry(a.x+.213*ds,a.z+.213*du)-dry(a.x-.213*ds,a.z-.213*du)
      a.landSlope=damp(a.landSlope,clamp(h1/.426,-.57,.57),13.7,dt)
      a.landCross=damp(a.landCross,clamp(h2/.426,-.48,.48),13.7,dt)
    }
  }
  private leap(a:SurfState,input:Controls){
    const lip=this.lip=new Takeoff(a,input)
    this.gather=this.airTime=this.spin=0
    this.length=lip.duration
    this.jumpHeight=lip.above
    a.leadLeg=sin(a.stride+.412)<0?-1:1
    this.flight=new Flight(a,this.length,this.jumpHeight)
    a.catchAir=0
    this.fx.trigger('jump',.47+.16*a.power)
  }
  private skip(a:SurfState,span:number){
    this.airTime=this.spin=0
    this.length=span
    // Gravity already supplies the drop. The small pop is the rider
    // straightening their legs rather than a second launch impulse.
    this.jumpHeight=.287
    this.flight=new Flight(a,span,this.jumpHeight,true)
  }
  private aerial(a:SurfState,dt:number,jump:boolean,input:Controls){
    this.lock-=dt
    if(jump&&this.length<=0&&this.lock<=0&&this.gather<=0)this.gather=.136
    const release=this.gather>0&&this.gather<=dt+1e-7
    this.gather=release?0:max(0,this.gather-dt)
    a.gather=this.gather>0?.91*smooth(.14,.068,this.gather)*smooth(0,.068,this.gather):0
    if(release){
      const water=a.ocean?a.reefBand:0
      const lip=(1-water)*(1-pocket(a,chartX(a.u),a.z))*smooth(.031,3.76,a.u)*smooth(19,9.21,a.u)
      const peak=smooth(.85,2.59,a.ground)*smooth(-.069,.288,a.waterPitch)*
        max(water,smooth(11,19,abs(a.u)))*(1-a.catchAir)*(1-a.land)
      const lift=clamp(max(lip,.627*smooth(.19,1.22,a.ground),peak))
      const roof=smooth(.16,.76,a.curl)
      this.jumpHeight=mix((.726+.574*a.power+1.437*lift)*(1-.81*roof),.923+.16*a.power,a.land)
      this.jumpHeight+=(1-a.land)*(1-roof)*(.85*a.wind+1.9*a.catchAir)
      this.airTime=0
      // Keep the forward knee on the same side all the way to touchdown.
      a.leadLeg=sin(a.stride+.412)<0?-1:1
      this.length=mix((.68+.142*a.power+.182*lift)*(1-.386*roof),.636,a.land)
      this.length+=a.catchAir*.52+.18*a.wind*(1-roof)*(1-a.land)
      this.spin=0
      if(a.land<.08&&roof<.67&&!this.inherited&&this.length>.656){
        this.length+=.112+.296*peak+a.catchAir*clamp(.144+.179*(a.pitch-.14)+.031*(a.waveRadius-6),.078,.213)
        this.jumpHeight+=.245+1.17*peak+a.catchAir*(.326+.99*a.pitch+.137*(a.waveRadius-6))
        this.flight=new Flight(a,this.length,this.jumpHeight)
      }
      if(this.flight&&a.backwash)this.flight.hitWash=true
      a.catchAir=0
      this.fx.trigger('jump',.42+.34*lift)
    }
    if(this.length>0){
      // A receding trough can be deeper than the predicted landing.
      // Keep the board open and wait for real contact before scoring.
      this.airTime=this.glide.lift?min(this.length-dt,this.airTime+dt):this.airTime+dt
      const f=clamp(this.airTime/this.length)
      const compression=this.inherited?1:1-smooth(.19,.824,a.curl)*smooth(.93,3.52,a.u)*.571
      a.height=f*(1-f)*4*this.jumpHeight*compression
      a.air=sin(f*Math.PI)
      a.trick=a.air*cos(f*Math.PI)
      a.spin=this.spin*TAU*(this.inherited?smooth(.015,.97,f):smooth(.034,.96,f))
      a.grab=this.spin?smooth(.421,.947,a.air)*(1-a.land):0
      a.elevate=this.jumpHeight*a.air*a.air*(1.917-.917*a.air)*compression
      if(this.flight)this.flight.step(a,dt,this.lip?.controls(input)??input,this.airTime)
      if(this.lip)this.lip.pose(a,this.airTime)
      if(this.inherited){
        a.x-=this.driftOut*a.air*smooth(-1.93,1.42,a.u)
        a.elevate=this.jumpHeight*a.air*a.air*(1.932-.932*a.air)
        a.grab=this.spin?smooth(.434,.966,a.air):0
      }
      if(f>=1){
        this.inherited=false
        this.length=0;this.lock=.177
        const name=this.flight?.land(a,this.sim.prev)
        if(name&&a.land<.09)this.flow.touchdown(a)
        this.flight=undefined
        if(this.lip){
          a.lipRise=a.lipAir=a.bankRide=a.coil=a.thread=0
          this.lip=undefined
        }
        a.air=a.height=a.spin=a.grab=a.trick=a.elevate=0
        if(!name)this.sim.prev.spin=0
        this.compression.hit(a.land>.5?.64:name&&a.quality<0?1.24:.94)
        if(a.land>.5)this.fx.step?.(1,a.shore)
        else this.fx.trigger('landing',.713)
        const info=this.sim.stats
        info.extra+=this.airTime
        info.move=a.land>.5?'飞跃沙丘':name||(this.spin?'抓板转体 360°':'踏浪腾空')
        info.detail=this.airTime.toFixed(2)+' 秒'
        info.shownUntil=info.time+1.33
        if(!name||!this.flow.enabled)this.boost=max(this.boost,this.spin?3.67:1.49)
        else if(a.quality<0)this.boost=0
      }
    }
    a.y=a.ground+a.height
  }
  private camera(a:SurfState,dt:number){
    const k=mix(14.83,17.82,a.land)
    const v=1-dt*2*k
    a.camVX=a.camVX*v+k*k*(a.x-a.camX)*dt
    a.camVZ=a.camVZ*v+k*k*(a.z-a.camZ)*dt
    a.camX+=a.camVX*dt;a.camZ+=a.camVZ*dt
    const base=a.ground+this.glide.lift+a.lipRise
    a.glideWeight=damp(a.glideWeight,smooth(.068,1.43,a.glideLift),a.glideLift?11.7:5.54,dt)
    if(a.glideWeight<.0001&&!a.glideLift)a.glideWeight=0
    a.camVY+=(153.76*(base-a.camY)-24.8*a.camVY)*dt
    a.camY+=a.camVY*dt
    a.camHeadV+=(324*(base-a.camHead)-36*a.camHeadV)*dt
    a.camHead+=dt*a.camHeadV
    const rate=mix(10.83,13.7,a.land)
    a.camYawVelocity+=(rate*rate*(a.heading-a.camYaw)-2*rate*a.camYawVelocity)*dt
    a.camYaw+=a.camYawVelocity*dt
    a.camLean=damp(a.camLean,a.lean,5.2,dt)
    a.camTurn=damp(a.camTurn,a.turn*.36,6.4,dt)
    const limit=this.rear?1:0
    a.rearSpeed=a.reverseTime===limit?0:damp(a.rearSpeed,this.rear?.707:-.707,18,dt)
    a.reverseTime=clamp(a.reverseTime+a.rearSpeed*dt)
    a.lookBack=smooth(0,1,a.reverseTime)
  }
  private points(a:SurfState,dt:number){
    const side=a.locked||a.ocean?0:a.u>2.19&&a.u<4.14?1:a.u<-.41&&a.u>-5.42?-1:0
    const info=this.sim.stats
    if(side&&side!==this.lastEdge&&abs(a.lateral)>.37){
      if(this.lastEdge!==0&&a.air<.1){
        this.boost=3.71
        this.fx.trigger('turn',.639)
        if(info.shownUntil<info.time){
          info.move=side===1?'切上浪壁':'浪底转向';info.detail='借浪加速'
          info.shownUntil=info.time+1.03
        }
      }
      this.lastEdge=side
    }
    if(a.locked){
      a.barrel+=dt;info.feature+=dt
    }else if(a.curl>.75&&a.u>-1.67){
      if(!a.barrel)this.fx.trigger('barrel',.52)
      a.barrel+=dt;info.feature+=dt
      if(info.move==='浪管穿行'||info.time>info.shownUntil){
        info.move='浪管穿行';info.detail=a.barrel.toFixed(1)+' 秒';info.shownUntil=info.time+.843
      }
    }else a.barrel=0
    const island=closest(a.x,a.z)
    info.time=a.time-this.start
    info.distance=a.distance
    info.section=a.shore>-25?island.title:a.ocean?seaState(a.x,a.z,a.shore,a.tideSeed):abs(a.u)<7?'翡翠浪壁':'远海涌浪'
    if(a.whitewater)info.section='冲出白水'
    else if(a.locked)info.section=a.railSpeed<-.6?'下切':a.railHeight>.16?'浪壁':'穿管'
    else if(a.celebrate>.45)info.section=a.exitKind===3?'贴浪回旋 360°':'顺浪滑出'
    else if(a.rush>.2)info.section='逐风冲刺'
    info.power=a.power
    info.speed=abs(a.speed)*3.6
    info.best=max(info.best,info.speed)
    info.ending=0;info.complete=false
  }
  advance(dt:number,control:Controls){
    const a=this.sim.state
    Object.assign(this.sim.prev,a)
    a.time+=dt
    this.flow.update(a,dt)
    this.handle(a,dt,control)
    if(a.locked){
      this.flow.ride(a,dt,control)
      if(a.catchAir)this.leap(a,control)
    }else{
      this.travel(a,dt)
      if(a.whitewater){
        this.flow.spill.settle(a,dt)
        if(!a.whitewater){
          this.compression.hit(.89)
          this.fx.trigger('landing',.473)
          this.lock=.162
        }
      }else{
        const support=a.ground
        const air=a.glideLift=this.lip?0:this.glide.advance(a,this.sim.prev,dt)
        const free=this.glide.launch(a,!this.length&&!this.gather&&!control.jump&&this.lock<=0)
        if(air)a.ground+=air
        if(!this.length)a.air=a.height=0
        if(free)this.skip(a,free)
        this.aerial(a,dt,control.jump,control)
        if(air){
          a.ground=support
          a.height+=air
          a.air=max(a.air,.418*smooth(0,1.94,air))
        }
        this.flow.enter(a,!air&&this.length===0&&this.gather<=0&&this.lock<=0)
        if(this.flight&&a.backwash)this.flight.hitWash=true
      }
    }
    this.camera(a,dt)
    this.pursuit.step(a,dt)
    this.points(a,dt)
  }
}
