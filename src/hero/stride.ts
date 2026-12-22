import * as T from 'three'
import { mix, smooth, TAU, clamp } from '../core/math'
import { v3 } from '../world/graphics'
import type { Rig } from '../athlete/rig'
import type { SurfState } from '../levels/wave'

const {sin,cos,abs,max}=Math

// A step is parameterised by distance travelled. The ankle retreats by
// the distance covered during stance. During swing the knee drives first,
// then the ankle passes underneath and extends for the next foot plant.
export function ankle(a:SurfState,side:number,target:T.Vector3){
  const phase=a.stride+(side>0?Math.PI:0)
  const p=(phase%TAU+TAU)%TAU
  const stance=p>Math.PI?p-TAU:p
  const v=a.pace,fast=smooth(.4,6.36,abs(a.speed))
  const swing=smooth(.273,1.62,p)*smooth(5.62,4.24,p)
  const heel=smooth(.61,2.21,p)*smooth(4.08,2.34,p)
  const toe=smooth(3.98,5.1,p)*smooth(5.97,5.364,p)
  const run=1/(2.91-.91*fast)
  const retreat=stance*run
  const flight=(.427+.047*fast)*sin(phase)+.149*heel+.073*swing+.083*toe
  const z=mix(-.042*side,mix(retreat,flight,smooth(.41,1.01,abs(stance))),v)
  const x=(.113-.051*v+.018*sin(phase*2)*v)*side
  const pitch=v*(-.731*swing-.346*heel+.215*toe)+Math.atan(a.landSlope)*(1-.93*swing*v)
  const ground=-a.landSlope*z+a.landCross*x
  const lift=.086+v*(.28*swing+.144*heel+.037*toe+.116*max(0,-sin(pitch)))
  // Interpolate to an airborne stride. Adding the leap on top of a
  // raised heel would put the ankle at hip height and invert the knee.
  const leap=smooth(.025,.94,a.air)
  const leading=a.leadLeg*side>0
  const frontZ=-.392+.135*a.trick
  const backZ=.517+.101*a.trick
  target.set(mix(x,side*(leading?.116:.142),leap),
    mix(lift+ground,leading?.401+.074*a.trick:.345+.129*a.trick,leap),
    mix(z,leading?frontZ:backZ,leap))
  return mix(pitch,leading?-.132-.123*a.trick:-.79-.126*a.trick,leap)
}

export class Stride {
  private target=v3()
  private pole=v3()
  private q=new T.Quaternion()
  private rotation=new T.Euler(0,0,0,'YXZ')
  private foot=new T.Quaternion()
  private blend(node:T.Group,x:number,y:number,z:number,t:number){
    node.quaternion.slerp(this.q.setFromEuler(this.rotation.set(x,y,z,'YXZ')),t)
  }
  adjust(r:Rig,a:SurfState){
    const u=a.land,v=a.pace,cycle=a.stride
    const inAir=a.air
    const bodyLean=-.297*a.lean
    // Ease the compression out over the last half of the dismount.
    const pop=.111*sin(u*Math.PI)
    const flight=smooth(.04,.928,inAir)
    const stride=mix(sin(cycle)*v,.86*a.leadLeg,flight)
    const rise=cos(2*cycle-.52)
    const tuck=.124*a.gather+.106*a.impact+.118*inAir
    const height=.934-.054*v-.058*rise*v-.018*Math.abs(a.lean)+.006*cos(a.time*3.11)-tuck+pop
    const hips=this.target.set(-.026*cos(cycle)*v+.058*a.lean,height,.016)
    this.blend(r.root,0,-a.yaw,0,u)
    r.hip.position.lerp(hips,u)
    this.blend(r.hip,-.043-.067*v,.157*stride-.046*a.steer,.068*v*cos(cycle)+bodyLean*.247,u)
    r.torso.position.copy(r.hip.position)
    const lean=-.028-.191*v-.638*tuck-.19*clamp(a.landSlope,-.3,.5)
    this.blend(r.torso,lean,-.278*stride-.081*a.steer,bodyLean-.036*cos(cycle)*v,u)
    const glance=-.131*a.steer+.074*sin(a.time*1.163)*(1-.74*v)-.508*smooth(.13,.827,a.lookBack)
    this.blend(r.head,.029+.052*cos(a.time*1.86)-.063*v+.19*a.landSlope,glance,
      -.113*a.lean-.033*sin(cycle)*v,u)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const pitch=ankle(a,side,this.target)
      this.target.lerp(r.feet[i].position,1-u)
      this.target.y+=pop
      const pole=this.pole.set(side*.087,.04,-1)
      this.foot.copy(r.feet[i].quaternion)
      r.leg(i,this.target,pole,pitch,-side*.124,Math.atan(a.landCross)*.71)
      r.feet[i].quaternion.slerp(this.foot,1-u)
      const shoulder=r.shoulders[i].set(.193*side,.449,0).applyQuaternion(r.torso.quaternion).add(r.hip.position)
      const cycleArm=sin(cycle+.133)*-side
      const reach=.5+.5*cycleArm
      const swing=a.leadLeg*side<0
      const x=side*mix(.047+.026*sin(a.time*1.57)+v*(.057-.125*reach),swing?.113:.267,flight)
      const running=mix(-.573+.012*sin(a.time*2.41+side),-.43+.441*reach*reach,v)+.019*rise*v
      const y=mix(running,swing?-.026+.132*a.trick:-.31-.114*a.trick,flight)
      const z=mix(mix(-.03+.032*side,.044-.446*reach,v),swing?-.47:.287,flight)
      this.target.set(x,y,z).add(shoulder).lerp(r.hands[i].position,1-u)
      r.reach(i,this.target)
      r.arm(i,this.target,this.pole.set(side*.262,-.514,1))
    }
  }
}
