import * as T from 'three'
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
    if(a.u<.32||a.air>.64||a.u>3.36||(a.free&&cos(a.yaw)<.47))return
    const s=-p.z,h=p.y-.074
    let start=.04,end=5.78
    for(let n=0;n<10;n++){
      const m=(start+end)*.5
      if(wave(m,s,a.time,a.tideOffset).y>h)end=m
      else start=m
    }
    const limit=wave((start+end)*.5,s,a.time,a.tideOffset)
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
  pose(a:SurfState,view=0) {
    const {rig:r}=this
    const {lean:l,drive,air,brake,trick,impact,gather,grab}=a
    const wave=smooth(-.51,1.56,a.u)*smooth(8.9,3.7,a.u),tuck=a.curl*wave
    const carve=abs(l),edge=a.roll*(1-.84*air)
    const cycle=a.driveCycle
    const pump=(.5+.5*sin(cycle))*(.27+.73*drive)
    const load=.099+drive*.149+carve*.612+.57*tuck+.68*air+impact*.689+pump*.163+.478*gather
    const bend=1.115*Math.tanh(load*1.22)
    const height=.818-.264*bend+.012*sin(a.s*.362)-.074*grab-.035*gather
    const bank=edge*.43-.12*l+.11*air
    const chest=-.41-.553*bend-.082*brake+.063*sin(cycle+.35)-.179*grab-.08*gather
    const heading=-a.yaw*(a.free?1:.91)+a.spin
    // Lead the board into the turn with the chest, catch up with the
    // rear hip and look at the exit instead of looking up the incline.
    this.board.rotation.set(a.pitch+.028+.573*trick,-a.yaw+a.spin,edge-l*.122+.239*air,a.free?'YXZ':'ZXY')
    r.root.rotation.set(a.pitch*.62,heading,bank,a.free?'YXZ':'ZXY')
    if(a.handoff){
      // Blend the two rotation orders during a turn or a corkscrew.
      const q=this.bodyQ
      this.board.quaternion.slerp(q.setFromEuler(this.gaze.set(a.pitch+.028+.573*trick,-a.yaw+a.spin,edge-l*.122+.239*air,'ZXY')),a.handoff)
      r.root.quaternion.slerp(q.setFromEuler(this.gaze.set(a.pitch*.62,-a.yaw*.91+a.spin,bank,'ZXY')),a.handoff)
    }
    const relative=this.inverse.copy(r.root.quaternion).invert()
    // Keep the shoulder open and the head inside the barrel as the
    // upper rail reaches the steepest part of the rising face.
    const shoulderIn=smooth(2.17,3.02,a.u)*smooth(.42,.93,a.curl)*(1-.64*air)
    const sway=-.084+.117*l+.047*a.attack+.093*edge-.065*tuck+.021*grab-.072*shoulderIn
    const back=-.008+.081*brake+.043*trick-.042*drive+.073*impact+.021*air+.045*gather
    this.temp.set(sway,height,back)
    const twist=-.792-.262*l-.117*a.attack+.46*trick+.127*tuck-.071*cos(cycle*.67)+.119*gather
    r.posture(this.temp,chest,twist,.067*edge-.217*l-.12*tuck+.189*shoulderIn,0,0)
    r.hip.rotation.set(-.222-.118*bend,-1.094-l*.108+.217*trick,.081*edge-.07*l,'YXZ')
    this.gaze.set(-.067-.061*wave+.081*air+.058*l,heading-.094-a.steer*.29+.27*trick+.061*sin(a.time*1.8),-.113*l+.11*edge,'YXZ')
    r.head.quaternion.setFromEuler(this.gaze).premultiply(relative)
    relative.multiply(this.board.quaternion)
    const open=1-smooth(.04,.893,tuck)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const [x,y,z]=stance[i]
      this.temp.set(x,y,z).applyQuaternion(relative)
      const toe=i?-1.464:-.856
      this.bend.set(i?.718:.824,.11,i?-.778-.44*bend:-.804-.322*air)
      r.leg(i,this.temp,this.bend,i?.061:.094,toe)
      r.feet[i].quaternion.premultiply(relative)
      this.temp.copy(r.shoulders[i])
      if(i===0) {
        this.temp.x-=.239+.121*open-.107*l+.17*air
        this.temp.y+=-.27-.212*l+.176*air+.046*drive+.089*sin(cycle*.71)-trick*.296-.116*tuck+.103*grab-.141*gather
        this.temp.z-=.433-.152*l-.223*air-.13*tuck
      }else{
        this.temp.x+=.208+.251*(1-open)-.079*l+.121*air
        this.temp.y+=-.232+.187*l+.108*sin(cycle*.63+1.3)+.129*air+trick*.484-.128*tuck
        this.temp.z+=.41+.074*l-.056*drive-.126*air-.143*tuck
        this.skim(a)
        if(grab>0)this.temp.lerp(this.grip.copy(this.rail).applyQuaternion(relative),grab)
      }
      r.reach(i,this.temp,i*grab)
      const pole=this.bend.set(i?-.82:-.48,mix(.345,.724,air),i?.81:.64)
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
