import * as T from 'three'
import { mix, smooth, TAU, clamp } from '../core/math'
import { v3 } from '../world/graphics'
import type { Rig } from '../athlete/rig'
import type { SurfState } from '../levels/wave'

const {sin,cos,abs,max}=Math

function curve(p:number,a:number,b:number,l:number,r:number,dl=0,dr=0){
  const t=(p-a)/(b-a)
  return mix(l,r,t*t*(3-2*t))+(b-a)*t*(1-t)*((1-t)*dl-t*dr)
}

// A step is parameterised by distance travelled. The ankle retreats by
// the distance covered during stance. During swing the knee drives first,
// then the ankle passes underneath and extends for the next foot plant.
export function ankle(a:SurfState,side:number,target:T.Vector3){
  const phase=a.stride+(side>0?Math.PI:0)
  const p=(phase%TAU+TAU)%TAU
  const v=a.pace,fast=smooth(.45,6.48,abs(a.speed))
  const run=1/(2.91-.91*fast)
  const back=.425+.144*fast,front=-.329-.087*fast
  const takeoff=.79-.18*fast,contact=.76-.19*fast
  // Hermite tangents on both sides match the retreat speed of a planted foot.
  const travel=p<takeoff?p*run:
    p<1.67?curve(p,takeoff,1.67,takeoff*run,back,run):
    p<3.54?curve(p,1.67,3.54,back,.04,0,-.441):
    p<5.07?curve(p,3.54,5.07,.04,front,-.441):
    p<TAU-contact?curve(p,5.07,TAU-contact,front,-contact*run,0,run):(p-TAU)*run
  const z=mix(-.083*side,travel,v)
  const x=mix(.105,.062+.011*sin(phase)**2,v)*side
  const push=smooth(takeoff-.29,1.88,p)*smooth(5.23,2.86,p)
  const toe=smooth(4.71,5.35,p)*smooth(6.193,5.58,p)
  const heel=smooth(takeoff+.18,2.64,p)*smooth(5.73,2.71,p)
  const roll=(.91+.19*fast)*push
  const pitch=v*(-roll+(.219-.123*fast)*toe)+Math.atan(a.landSlope)*(1-.92*v*heel)
  const ground=-a.landSlope*z+a.landCross*x
  // Roll over the ball of the foot before pulling the heel under the hip.
  // A little dorsiflexion just before contact keeps the toe off the sand.
  const lift=.085+v*((.143+.16*fast)*heel+.035*toe+.178*max(0,sin(roll)))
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
    const stride=mix(sin(cycle-.074)*v,.86*a.leadLeg,flight)
    const rise=cos(2*cycle-.21)
    const idle=(1-v)*(1-flight)
    const speed=smooth(1.1,6.45,abs(a.speed))
    const breath=cos(a.time*2.23)
    const transfer=idle*(.029+.01*sin(a.time*.91))
    const tuck=.124*a.gather+.106*a.impact+.118*inAir
    const height=.941-(.056+.024*speed)*v-(.024+.016*speed)*rise*v-.014*abs(a.lean)+.003*breath*idle-tuck+pop
    const hips=this.target.set(-.021*cos(cycle-.13)*v+.072*a.lean-transfer,height,.026-.034*v+.009*stride)
    this.blend(r.root,0,-a.yaw,0,u)
    r.hip.position.lerp(hips,u)
    this.blend(r.hip,-.052-.054*v+.021*rise*v,.157*stride-.046*a.steer+.171*idle,
      .052*v*cos(cycle-.15)+bodyLean*.247-transfer*1.47,u)
    // Limit pelvis height against the longer reach on slopes, blending the
    // correction over the last 2 cm instead of popping a straight knee.
    if(u>.02){
      let limit=Infinity
      for(let i=0;i<2;i++){
        const side=i?1:-1
        ankle(a,side,this.target)
        const joint=this.pole.set(side*.097,-.011,0).applyQuaternion(r.hip.quaternion)
        const dx=this.target.x-r.hip.position.x-joint.x
        const dz=this.target.z-r.hip.position.z-joint.z
        limit=Math.min(limit,this.target.y+pop-joint.y+Math.sqrt(max(0,.847**2-dx*dx-dz*dz)))
      }
      const gap=r.hip.position.y-limit
      r.hip.position.y-=u*.5*(gap+Math.hypot(gap,.014))
    }
    r.torso.position.copy(r.hip.position)
    const lean=-.014-v*(.071+.108*speed+.024*rise)-.511*tuck-.17*clamp(a.landSlope,-.3,.5)+.011*breath*idle
    const shoulders=mix(sin(cycle+.187)*v,stride,flight)
    this.blend(r.torso,lean,-.244*shoulders-.103*a.steer-.127*idle,
      bodyLean-.052*cos(cycle+.22)*v-.39*transfer,u)
    const glance=-.131*a.steer+.074*sin(a.time*1.163)*(1-.74*v)-.508*smooth(.13,.827,a.lookBack)
    const nod=(.033*cos(a.time*1.86)+.043)*idle
    this.blend(r.head,.026+.052*idle*cos(a.time*1.86)-nod-.073*v+.018*v*cos(cycle*2-.74)+.163*a.landSlope,glance,
      -.113*a.lean-.033*sin(cycle)*v+idle*(.083+.036*sin(a.time*1.23)),u)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const pitch=ankle(a,side,this.target)
      this.target.lerp(r.feet[i].position,1-u)
      this.target.y+=pop
      const pole=this.pole.set(side*(.13-.088*v),.04,-1)
      this.foot.copy(r.feet[i].quaternion)
      r.leg(i,this.target,pole,pitch,-side*(.177-.117*v),Math.atan(a.landCross)*.71)
      r.feet[i].quaternion.slerp(this.foot,1-u)
      const drive=-side*sin(cycle-.109)
      const shoulder=r.shoulders[i].set(.177*side,.461+.007*v*drive+.0025*breath*idle,-.007-.014*v*drive)
        .applyQuaternion(r.torso.quaternion).add(r.hip.position)
      // Swing from the shoulder, leading the wrist with the elbow.
      const upper=-.291+(.611+.164*speed)*drive
      const lower=upper+1.507+.119*drive+.053*speed+.104*side*cos(cycle)
      const swing=a.leadLeg*side<0
      const x=side*mix(.046+.014*sin(a.time*1.57+side)-v*(.029+.073*drive),swing?.093:.224,flight)
      const running=-.267*cos(upper)-.251*cos(lower)+.006*rise
      const y=mix(mix(-.522+.005*sin(a.time*2.41+side),running,v),swing?-.026+.103*a.trick:-.28-.096*a.trick,flight)
      const z=mix(mix(-.028-.051*side,-.267*sin(upper)-.251*sin(lower),v),swing?-.421:.256,flight)
      this.target.set(x,y,z).add(shoulder).lerp(r.hands[i].position,1-u)
      r.reach(i,this.target)
      r.arm(i,this.target,this.pole.set(side*(.171+.122*v),-.66,1))
    }
  }
}
