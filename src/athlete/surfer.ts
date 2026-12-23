import * as T from 'three'
import { airFrame, bank as deckBank, centre, nose } from '../air/attitude'
import { surfFrame } from '../rush/mount'
import { Rig } from './rig'
import { group, v3, type Node } from '../world/graphics'
import { wave, type SurfState } from '../levels/wave'
import { mix, smooth } from '../core/math'
import { Stride } from '../hero/stride'
import { Athlete } from '../tide/athlete'
import { palmRotation, wristPoint } from '../tide/grip'
import { Shortboard, stance } from '../tide/board'
import type { TideSky } from '../tide/sky'

const {abs,sin,cos}=Math
export class Surfer {
  readonly root:T.Group
  private athlete?:Athlete
  private plank?:Shortboard
  readonly rig
  readonly board
  private readonly inverse=new T.Quaternion()
  private readonly temp=v3()
  private readonly bend=v3()
  private readonly gaze=new T.Euler()
  private readonly hook=palmRotation
  private readonly rail=wristPoint
  private readonly grip=v3()
  readonly fingertips=v3()
  contact=0
  private readonly stride=new Stride()
  private readonly bodyQ=new T.Quaternion()
  constructor(parent:Node) {
    const root=this.root=group(parent)
    this.board=group(root)
    this.rig=new Rig('surf',root,true)
  }
  get face(){return this.athlete!.head}
  equip(sky:TideSky,body:ArrayBuffer) {
    this.athlete=new Athlete(this.rig,sky,body)
    this.plank=new Shortboard(this.board,sky)
  }
  // Solve for the wave at wrist height, stopping on the rising face
  // even when the upper lip curls far beyond vertical.
  private skim(a:SurfState){
    const q=this.rig.root.quaternion
    const p=this.fingertips.copy(this.temp).applyQuaternion(q)
    p.x+=a.x;p.y+=a.y;p.z+=a.z
    this.contact=0
    if(a.ocean&&a.reefBand>.45||a.freestyle||a.locked||a.camRide>.05||a.u<.32||a.air>.64||a.u>3.36||(a.free&&cos(a.yaw)<.47))return
    const s=-p.z,h=p.y-.074
    let start=.04,end=5.78
    for(let n=0;n<10;n++){
      const m=(start+end)*.5
      if(wave(m,s,a.time,a.tideOffset,0,a.reefBand).y>h)end=m
      else start=m
    }
    const limit=wave((start+end)*.5,s,a.time,a.tideOffset,0,a.reefBand)
    const strength=smooth(.32,1.12,a.u)*smooth(.64,.024,a.air)
    const aim=limit.x-.093
    const gap=aim-p.x
    this.contact=smooth(.153,-.063,gap)*strength
    const slide=Math.max(0,.224-Math.abs(gap))
    p.x-=(Math.max(0,-gap)+slide*slide/ .896)*strength
    p.z+=.053*this.contact
    this.temp.set(p.x-a.x,p.y-a.y,p.z-a.z).applyQuaternion(this.bodyQ.copy(q).invert())
    p.x=limit.x-.012;p.y=limit.y;p.z+=.066
  }
  pose(a:SurfState,view=0,steady=false) {
    const {rig:r}=this
    this.root.position.set(a.x,a.y,a.z)
    // Reduced-motion head view uses a stabilized shoulder rig. Photos
    // and the orbit cameras always use the full rotation of the body.
    if(a.freestyle&&!(steady&&view>.74)){
      const pivot=centre(a)
      airFrame(a,this.root.quaternion)
      // Tuck around the hips in the board frame, then carry that entire
      // frame off the wall. A grab must not orbit the hips around the fins.
      this.temp.set(0,-pivot,0).applyQuaternion(this.root.quaternion)
      this.temp.y+=pivot
      if(a.lipAir&&a.bankRide){
        this.root.quaternion.premultiply(surfFrame(a,this.bodyQ))
        this.temp.applyQuaternion(this.bodyQ)
      }
      this.root.position.add(this.temp)
    }else surfFrame(a,this.root.quaternion)
    const {lean:l,drive,air,brake,trick,impact,gather,grab}=a
    // During a loop the reef coordinate passes in and out of the
    // regular barrel. Load the feet from the actual turn instead.
    const wave=mix(smooth(-.51,1.56,a.u)*smooth(8.9,3.7,a.u),.437+.229*sin(Math.PI*a.orbit),a.camRide)
    const tuck=a.curl*wave
    const carve=abs(l),edge=a.roll*(1-.84*air)
    const twistRate=Math.tanh(.162*a.yawRate)*air
    const flip=Math.tanh(.138*a.flipRate)*air
    const cork=Math.tanh(.138*a.corkRate)*air
    const rotation=Math.hypot(twistRate,flip,cork)
    const cycle=a.driveCycle
    const pump=(.5+.5*sin(cycle))*(.27+.73*drive)
    const wind=a.wind*(1-a.land)*(1-.6*air)
    // Read the board's velocity over the water, not a timer. The chest
    // leads a top turn, the legs extend up the face and load on descent.
    const onFace=a.bankRide*smooth(.018,.89,1-cos(a.coil))
    const rise=onFace*Math.tanh(.119*a.railSpeed)
    const reach=onFace*a.waveSide
    const edgeLook=onFace*(.63*a.steer-.33*Math.tanh(a.thread))
    const load=.099+.191*wind+.14*a.kick+drive*.149+carve*.612+.57*tuck+.68*air+impact*.689+pump*.163+.571*gather+.131*rotation-.198*rise
    const bend=1.115*Math.tanh(load*1.22)
    // The rail engages before the hips compress. The chest comes through
    // and the shoulders release as the board accelerates out of the turn.
    const water=(1-air)*(1-a.land)
    const lead=(a.steer*.7+.3*l)*water
    const flow=water*(.28+.72*drive)
    const release=cos(cycle-.24)*flow
    const height=.838-.265*bend+.028*rise+.012*sin(a.s*.362)-.074*grab-.035*gather+.024*release
    const skid=a.skid
    const bank=edge*.43-.12*l+.11*air+.091*cork-.152*skid-.047*edgeLook
    const chest=-.288-.106*wind-.455*bend+.121*rise-.084*carve-.043*release-.082*brake+.063*sin(cycle+.35)-.267*grab-.08*gather+.062*flip-.046*a.tweak
    const spin=a.freestyle?0:a.spin
    const heading=-a.yaw*(a.free?1:.91)+spin+.314*skid
    // Lead the board into the turn with the chest, catch up with the
    // rear hip and look at the exit instead of looking up the incline.
    this.board.rotation.set(nose(a)+.073*abs(skid),-a.yaw+spin+.49*skid,deckBank(a)+.128*skid,a.free?'YXZ':'ZXY')
    r.root.rotation.set(a.pitch*.62*(1-.72*a.freestyle*a.air),heading,bank,a.free?'YXZ':'ZXY')
    if(a.handoff){
      // Blend the two rotation orders during a turn or a corkscrew.
      const q=this.bodyQ
      this.board.quaternion.slerp(q.setFromEuler(this.gaze.set(a.pitch+.028+.573*trick,-a.yaw+a.spin,edge-l*.122+.239*air,'ZXY')),a.handoff)
      r.root.quaternion.slerp(q.setFromEuler(this.gaze.set(a.pitch*.62,-a.yaw*.91+a.spin,bank,'ZXY')),a.handoff)
    }
    const relative=this.inverse.copy(r.root.quaternion).invert()
    // Keep the shoulder open and the head inside the barrel as the
    // upper rail reaches the steepest part of the rising face.
    const shoulderIn=(1-a.camRide)*smooth(2.17,3.02,a.u)*smooth(.42,.93,a.curl)*(1-.64*air)
    const sway=-.084+.117*l-.041*reach+.047*a.attack+.093*edge-.065*tuck+.021*grab-.133*shoulderIn+.029*cork+.014*grab*a.freestyle-.056*skid
    const back=-.008+.108*a.kick-.053*wind+.081*brake+.043*trick-.042*drive-.044*rise+.073*impact+.021*air+.045*gather-.087*a.tweak+.014*flip
    this.temp.set(sway+.041*lead,height,back+water*(.043+.051*bend-.043*release))
    const twist=-.891-.143*l-.249*lead-.176*edgeLook-.117*a.attack+.46*trick+.127*tuck-.071*cos(cycle*.67)+.119*gather+.159*twistRate-.13*a.tweak
    r.posture(this.temp,chest,twist,.067*edge-.229*l+.074*reach+.042*release-.12*tuck+.189*shoulderIn+.112*cork-.15*skid,0,0)
    r.hip.rotation.set(-.143-.131*bend,-1.202-l*.135-.061*edgeLook+.217*trick-.084*twistRate,.081*edge-.07*l,'YXZ')
    this.gaze.set(-.068-.051*wave+.095*rise+.081*air+.058*l-.17*flip-.173*a.tweak,heading+.319*twistRate-.103-a.steer*.287-.121*lead+.142*reach-.196*edgeLook+.27*trick+.044*sin(a.time*1.8),-.121*l-.144*reach+.11*edge-.112*cork,'YXZ')
    r.head.quaternion.setFromEuler(this.gaze).premultiply(relative)
    relative.multiply(this.board.quaternion)
    const open=1-smooth(.04,.893,tuck)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const [x,y,z]=stance[i]
      this.temp.set(x,y,z).applyQuaternion(relative)
      const toe=i?-1.464:-.856
      this.bend.set(i?.94:.83,.11,i?-.169-.484*bend+.167*lead-.161*rise:-.74-.322*air-.17*lead)
      r.leg(i,this.temp,this.bend,i?.061:.094,toe)
      r.feet[i].quaternion.premultiply(relative)
      // Let the shoulder girdle rotate over the rib cage. Keep the
      // original grip position throughout the airborne grab.
      r.shoulders[i].set(side*(.193-.016*water),.449+water*.01+side*(.024*lead+.009*release-.047*reach),-.011*water)
        .applyQuaternion(r.torso.quaternion).add(r.hip.position)
      this.temp.copy(r.shoulders[i])
      if(i===0) {
        this.temp.x+=.083*edgeLook-.063*onFace
        this.temp.y+=.16*rise+.086*reach+.043*onFace
        this.temp.z+=.054*rise
        this.temp.x-=.189+.104*open-.107*l+.17*air-.131*rotation
        this.temp.y+=-.313-.212*l+.176*air+.046*drive+.089*sin(cycle*.71)-trick*.296-.116*tuck+.103*grab-.141*gather+.169*cork+.12*flip+.192*a.tweak
        this.temp.z-=.433-.152*l-.223*air-.13*tuck+.204*twistRate+.132*grab*a.freestyle
        this.temp.x+=water*(.113-.133*carve)+.045*lead
        this.temp.y+=water*(-.016+.074*carve)+.064*release
        this.temp.z+=water*(.079+.038*sin(cycle-.42))-.051*lead
      }else{
        this.temp.x+=.093*onFace-.123*edgeLook
        this.temp.y-=.095*rise+.103*reach-.038*onFace
        this.temp.z+=.092*rise
        this.temp.x+=.208+.251*(1-open)-.079*l+.121*air
        this.temp.y+=-.288+.187*l+.108*sin(cycle*.63+1.3)+.129*air+trick*.484-.128*tuck
        this.temp.z+=.41+.074*l-.056*drive-.126*air-.143*tuck
        this.temp.x+=water*(.094-.075*tuck)
        this.temp.y+=water*(-.1+.059*carve)-.07*release
        this.temp.z-=water*(.113-.087*carve-.032*sin(cycle+.51))
        this.skim(a)
        if(grab>0){
          this.grip.copy(this.rail)
          this.grip.z-=.238*a.tweak
          this.grip.y+=.006*a.tweak
          this.temp.lerp(this.grip.applyQuaternion(relative),grab)
        }
      }
      if(skid){
        this.temp.x+=side*abs(skid)*.105
        this.temp.y+=.236*abs(skid)+side*.268*skid
        this.temp.z-=.095*skid
      }
      if(wind){
        this.temp.y-=.058*wind*(1-grab)
        this.temp.z+=(i?.151:.096)*wind*(1-grab)
        this.temp.x+=side*.069*wind*(1-grab)
      }
      r.reach(i,this.temp,i*grab)
      const pole=this.bend.set(i?-.82+.473*water:-.48-.131*water,
        mix(-.287,.724,air)+water*(i?-.153:-.01),i?.81:.64)
      r.arm(i,this.temp,pole,i?2.13:3.91,-.23,side*-.55)
      if(i&&grab>0)r.hands[i].quaternion.copy(relative).multiply(this.hook)
    }
    this.board.visible=a.land<.944
    this.board.position.set(-.831*sin(a.yaw)*a.land,-.29*a.land,.831*cos(a.yaw)*a.land)
    this.board.scale.set(1-.561*a.land,1-.791*a.land,1-.353*a.land)
    if(a.land>0)this.stride.adjust(r,a)
    this.athlete?.pose(a,view)
    if(!this.board.visible)return
    this.plank?.update(a,this.bend.copy(r.joints[1]).applyQuaternion(relative.invert()),this.temp.copy(r.joints[0]).applyQuaternion(relative),view)
  }
}
