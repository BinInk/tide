import * as T from 'three'
import { Dolly } from '../tide/framing.ts'
import type { SurfState } from '../levels/wave.ts'
import { mix, smooth, TAU } from '../core/math.ts'
import { bend, floorLevel, pocket, radius, waveAcross, waveAlong } from './field.ts'

const {sin,cos}=Math
// The knees absorb the impulse first. Continue the same eased eye
// trajectory on both mounts when a launch overlaps the lens handoff.
export function eyeRise(a:SurfState){
  const rise=a.elevate*(1.307-.251*a.air)
  // Limit crouch on the tallest launches so the nose cannot sweep
  // through the camera. Preserve the zero velocity at takeoff.
  const drop=Math.max(0,a.height-a.glideLift-a.lipRise-rise-.17)
  return rise+drop-.29*Math.tanh(drop/.29)
}
// Rotate around the longitudinal axis of the water, then toe the board
// towards its helical velocity. This leaves the rail normal on the radius.
const yAxis=new T.Vector3(0,1,0)
const zAxis=new T.Vector3(0,0,1)
const q=new T.Quaternion()
const neutral=new T.Quaternion()
export function surfFrame(a:SurfState,out:T.Quaternion){
  if(!a.bankRide)return out.identity()
  out.setFromAxisAngle(yAxis,-a.yaw)
    .multiply(q.setFromAxisAngle(zAxis,a.coil))
    .multiply(q.setFromAxisAngle(yAxis,a.yaw-a.thread))
  if(a.lipAir)out.slerp(neutral,1-a.bankRide)
  return out
}
export function insideCrest(a:SurfState,point:T.Vector3){
  if(!a.swellUp)return
  const d=waveAlong(a,point.x,point.z),v=waveAcross(a,point.x,point.z)
  const envelope=smooth(-7,4,d)*smooth(a.waveSpan+7,a.waveSpan-2,d)*a.swellUp
  const travel=Math.max(a.camRide,a.bankRide)
  const free=1-smooth(-.37,-2.47,v*a.waveSide)*(1-smooth(.44,.77,d/a.waveSpan))
  const fit=travel*envelope*free*(a.lipAir?a.bankRide*a.bankRide:1)
  if(fit<=0)return
  const axis=radius(a,d)
  const dy=point.y-floorLevel(point.x,point.z,a.time)-axis
  const r=Math.hypot(v,dy)
  let theta=Math.atan2(v*a.waveSide,-dy)
  if(theta<0)theta+=TAU
  const safe=axis+Math.min(0,bend(a,d,theta))-.43
  if(r>safe){
    const squeeze=fit*(safe/r-1)
    point.x+=cos(a.waveYaw)*v*squeeze
    point.z+=sin(a.waveYaw)*v*squeeze
    point.y+=dy*squeeze
  }
}
// A chase boom rides partway in from the tube wall. The rider makes
// the full turn in frame while the skyline stays readable. The head
// camera can follow the whole roll if already selected on entry.
export class CrestMount {
  private readonly target=new T.Vector3()
  private readonly offset=new T.Vector3()
  private gaze=new Dolly()
  private spinning=false
  private active=false
  private release=0
  blend(a:SurfState,eye:T.Vector3,aim:T.Vector3,close:number,first:number,aspect:number,steady:boolean,roll:number,dt:number){
    const k=a.camRide
    if(k<.001){
      if(this.active)this.gaze=new Dolly()
      this.active=false
      this.release=0
      return roll
    }
    if(!this.active){
      this.active=true
      this.spinning=first>.69&&!steady
    }
    const phase=a.coil*(a.lipAir?a.bankRide:1)
    const up=cos(phase),across=sin(phase)
    const yaw=a.waveYaw,c=cos(yaw),s=sin(yaw)
    const bow=sin(a.orbit*Math.PI)
    const sweep=bow*bow*(2-bow*bow)
    const look=a.lookBack*Math.PI
    const back=cos(look),side=sin(look)
    const w=1-smooth(.55,1.26,aspect)
    const reach=4.24+.429*sweep-1.12*close+.54*w
    // Stay aft up the open face. The old side boom first looked into
    // the wall and then had to swing back twice as far at takeoff.
    const face=smooth(.13,1.36,Math.abs(phase))*smooth(.73,.45,a.orbit)*(1-first)
    const off=mix(-.94-.139*close+(.86-a.waveSide*1.29)*sweep,-.24+.38*a.waveSide,face)
    const gap=reach*back+off*side
    const shift=off*back-reach*side
    const twist=smooth(.04,.81,first)
    const radius=1.26+sweep*(1.29-.42*close)*(1-face)+.26*side+.14*w
    const lift=mix(radius,1.072,first)+.873*sin(Math.PI*first)
    const lateral=mix(shift,-.167*back-.198*side,first)
    const dx=lateral*up-lift*across
    const dy=lateral*across+lift*up
    const dist=mix(gap,.198*back,first)
    const rise=(mix(a.elevate*.68,eyeRise(a),first)-a.height+a.lipRise)*(1-a.lipAir)
    this.offset.set(a.x+c*dx-s*dist,a.y+dy+rise,a.z+s*dx+c*dist)
    // Lead with the eyes. Looking all the way down the rail during the
    // inversion loses the opening on narrow displays. Let the board
    // turn beneath the gaze while keeping the exit in peripheral view.
    const rail=Math.abs(a.thread)
    const toe=rail<.49?a.thread:Math.sign(a.thread)*(.49+.25*Math.tanh((rail-.49)*4))
    const t=this.gaze.step(toe*mix(.774,.27,w)*(1-.41*a.lookBack)*smooth(1,.86,a.orbit),dt,33.6)
    const B=mix(.861+.214*sweep-.16*close,.804+.413*sweep,first)
    const lead=mix(-.37+.49*close+.49*w+(.32+.539*a.waveSide)*sweep,.18*a.waveSide,face)
    const L=mix(lead,3.7*sin(t),first)*back+mix(.37,3.66,first)*side
    const fwd=mix(2.72-sweep*.813,3.68*cos(t),first)*back
    const cross=L*up-B*across
    this.target.set(a.x+c*cross+s*fwd,a.y+L*across+B*up+rise,a.z+s*cross-c*fwd)
    eye.lerp(this.offset,k);aim.lerp(this.target,k)
    insideCrest(a,eye)
    const bank=(.313+.343*close)*across*(1-.33*face)
    if(!this.spinning)return mix(roll,bank,k)
    // While under the crest even switching lenses must not unwind a
    // multiple of 2 pi at the exit. Remove the completed turn as a unit.
    if(phase*a.waveSide>Math.PI)this.release=TAU*a.waveSide
    if(!a.locked&&Math.abs(phase)<.25)this.release=0
    const angle=phase-this.release
    return mix(roll,angle,k)+bank*(1-twist)
  }
}
export function recovery(a:SurfState){return pocket(a,a.x,a.z)}

// Looking back on a vertical wall can take the boom straight over the
// surfer. Transport the previous horizon across that pole, then level
// back towards gravity with a finite roll rate. The rider's optional
// head roll is applied separately, after this frame has been built.
export class BoomHorizon {
  readonly up=new T.Vector3(0,1,0)
  private ray=new T.Vector3()
  private previous=new T.Vector3()
  private projected=new T.Vector3()
  private turn=new T.Quaternion()
  private crossing=false
  follow(eye:T.Vector3,aim:T.Vector3,dt:number,turning:boolean,snap:boolean){
    const ray=this.ray.subVectors(aim,eye).normalize()
    const vertical=this.projected.copy(yAxis).addScaledVector(ray,-ray.y)
    const level=vertical.length()
    if(snap)this.crossing=false
    if(turning&&level<.89)this.crossing=true
    if(!this.crossing){
      this.up.copy(yAxis)
      this.previous.copy(ray)
      return
    }
    this.up.addScaledVector(this.previous,-this.up.dot(this.previous)).normalize()
    this.up.applyQuaternion(this.turn.setFromUnitVectors(this.previous,ray))
    if(level>1e-5){
      vertical.divideScalar(level)
      const angle=Math.atan2(this.previous.crossVectors(this.up,vertical).dot(ray),this.up.dot(vertical))
      const amount=dt*3.23*Math.tanh(angle*3.43)*smooth(.081,.82,level)
      this.up.applyAxisAngle(ray,Math.sign(angle)*Math.min(Math.abs(angle),Math.abs(amount)))
      if(Math.abs(angle)<.0001&&(!turning||level>=.89)){
        this.up.copy(yAxis)
        this.crossing=false
      }
    }
    this.previous.copy(ray)
  }
}
