import * as T from 'three'
import type { SurfState } from '../levels/wave'
import { playerEye, freeAngle } from '../cove/view'
import { mix, smooth } from '../core/math'
import { v3 } from '../world/graphics'

const vertical=v3(0,1,0)
const fingers=[v3(-.351,-.893,-.281).normalize(),v3(.351,-.893,-.281).normalize()]
const palm=[v3(1,-.395,0).normalize(),v3(-1,-.395,0).normalize()]
const {sin,cos}=Math

export const raisedEye=(a:SurfState)=>a.camHead+.992+a.elevate*(1.572-.433*a.air)

// First-person shoulders are attached to the stabilized head mount, not
// the horizon. The wrists lag behind a change of edge. Looking sideways
// leaves both hands fixed to the body.
export class Outride {
  readonly shoulder=v3()
  readonly elbow=v3()
  readonly wrist=v3()
  readonly q=new T.Quaternion()
  private drift=v3()
  private aim=v3()
  private normal=v3()
  private target=v3()
  private cross=v3()
  private heading=new T.Quaternion()
  private rotation=new T.Quaternion()
  private back=new T.Quaternion()
  place(a:SurfState,body:T.Quaternion,view:number,i:number){
    const side=i?1:-1
    const {camTurn:turn,lean,curl,power,air}=a
    const rise=smooth(.69,2.63,a.u)*smooth(7,3.3,a.u)
    const tilt=a.free?mix(freeAngle(a),turn*.371+.058,a.handoff):turn*.371+.058
    this.back.copy(body).invert()
    this.heading.setFromAxisAngle(vertical,-tilt).premultiply(this.back)
    if(a.free)this.drift.set(-.168*(1-a.land),playerEye(a)-a.y,.198).applyQuaternion(this.heading)
    else this.drift.set(-.19-.25*turn,raisedEye(a)-a.y,.23).applyQuaternion(this.back)
    if(a.handoff)this.drift.lerp(this.target.set(-.19-.25*turn,raisedEye(a)-a.y,.23).applyQuaternion(this.back),a.handoff)
    // Ease the shoulders down while the chase camera is still above them.
    const run=a.land,v=a.pace
    const swing=-side*sin(a.stride+.133)
    const reach=(.5+.5*swing)*v
    const low=.47*smooth(.988,.808,view)+.72*smooth(.109,.447,a.lookBack)
    const phase=a.driveCycle*.64
    this.shoulder.set(.183*side,-.18-low+side*.031*lean,mix(i?.109:.038,.063-.067*reach,run))
      .applyQuaternion(this.heading).add(this.drift)
    const height=.034*cos(phase+side*1.3)+.067*air+.058*side*lean-.027*power
    const forward=i?.119+.061*curl+.062*rise:.22-.045*lean-.008*rise
    this.elbow.set(side*mix(i?.18:.143,.056+.111*air,run),mix(-.147+height+.021*curl,-.217-.059*reach,run),mix(-forward,.194*v-.411*reach,run))
      .setLength(.306).applyQuaternion(this.heading).add(this.shoulder)
    this.wrist.set(mix(i?.169-.088*rise:-.04+.079*lean+.029*sin(phase),side*(.051-.097*reach),run),
      mix(.052+height*.8+.059*curl-.03*rise,-.246+.252*v+.173*reach,run),mix(-.264,-.116-.173*v,run))
      .setLength(.282).applyQuaternion(this.heading).add(this.elbow)
    const aim=this.aim.set(mix(-side*.357+.098*sin(phase),-.233*side,run),mix(-.085-.106*rise+.128*side*lean,.038+.476*reach,run),-.858)
      .normalize().applyQuaternion(this.heading)
    this.q.setFromUnitVectors(fingers[i],aim)
    const own=this.normal.copy(palm[i]).applyQuaternion(this.q)
    own.addScaledVector(aim,-own.dot(aim)).normalize()
    const toward=this.target.set(-side*(.042+run*.875),-1+run*.806,-.02).applyQuaternion(this.heading)
    toward.addScaledVector(aim,-toward.dot(aim)).normalize()
    const twist=Math.atan2(this.cross.crossVectors(own,toward).dot(aim),own.dot(toward))
    this.q.premultiply(this.rotation.setFromAxisAngle(aim,twist+side*mix(.108+.371*sin(phase),.039+.089*swing,run)))
  }
}
