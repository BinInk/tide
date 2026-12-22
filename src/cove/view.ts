import * as T from 'three'
import { smooth, mix, clamp, damp } from '../core/math'
import { v3 } from '../world/graphics'
import { type SurfState, swell } from '../levels/wave'
import { ground, closest, obstacles, centerX, centerZ } from './shore'
import { sampleSea } from './water'

const {sin,cos,abs,min,max,hypot}=Math
function top(a:number,b:number,width=.671){
  const t=max(0,width-abs(b-a),0)
  return max(a,b)+t*t/(4*width)
}

export const playerEye=(a:SurfState)=>a.camHead+mix(1.073,1.593,a.land)+a.elevate*(1.307-.251*a.air)
export function freeAngle(a:SurfState){
  return a.camYaw+a.lookBack*Math.PI
}
export class SeaView {
  private current=v3()
  private spring=0
  private pole=v3()
  private old=0
  private y=0
  private vy=0
  private tilt=0
  private tiltSpeed=0
  readonly eye=v3()
  readonly aim=v3()
  yaw=0
  fov=55
  roll=0
  // Intersect the view ray against nearby trunks and rocks, easing the
  // distance back out on exit. A large tree cannot swallow the subject.
  private clearance(a:SurfState,eye:T.Vector3){
    const c=closest(a.x,a.z)
    const x=a.x-centerX(c,a.x),z=a.z-centerZ(c,a.z)
    const v=this.pole.set(eye.x-a.x,eye.y-a.y-.916,eye.z-a.z)
    const length=hypot(v.x,v.z)
    if(length<.1)return 1
    let near=length
    const vx=v.x/length,vz=v.z/length
    for(const o of obstacles[c.id]){
      const dx=o.x-x,dz=o.z-z
      const d=dx*vx+dz*vz
      const r=o.r+.217
      if(d<.33||d-r>near||o.h<a.height+.737+v.y*d/length)continue
      const side=abs(dx*vz-dz*vx)
      if(side>r)continue
      const t=d-Math.sqrt(max(0,r*r-side*side))-.114
      near=min(near,mix(near,t,smooth(r,r*.62,side)))
    }
    return clamp(.817+.183*near/length,.817,1)
  }
  constrain(a:SurfState,eye:T.Vector3,photo=false){
    const {time}=a
    const line=swell(-eye.z,time)-1.13
    const open=Math.max(smooth(.279,.891,a.pass),smooth(2.91,3.94,a.u))
    const near=open<1
    const face=eye.x-line
    if(near&&face>1.35){
      const limit=(2.63-.212*a.curl)
      const d=top(-limit,-face,.923)
      eye.x=mix(line-d,eye.x,open)
    }
    const roof=a.curl*(1-open)*smooth(-4.86,-1.,a.u)
    if(near&&roof>.003)eye.y=mix(eye.y,-top(-3.32,-eye.y,.67),roof)
    const x=eye.x,z=eye.z
    let u=x< -13?x:x>34?x+5.1:x-line
    if(x>-19&&x<51){
      // Keep following the same side of the folded sheet until the
      // whole camera boom has cleared the crown. A binary crop at the
      // lip can move the eye by metres when surfing in the reverse direction.
      let lo=-23,hi=mix(3.34,7.58,smooth(.226,.846,a.pass))
      hi=mix(hi,62,Math.max(smooth(.883,1,a.pass),smooth(3.39,8.75,a.u)))
      for(let j=0;j<13;j++){
        const mid=(lo+hi)*.5
        if(sampleSea(mid,-z,a).x<x)lo=mid;else hi=mid
      }
      u=(lo+hi)*.5
    }
    const surface=sampleSea(u,-z,a).y
    const land=ground(x,z)
    const floor=max(surface,land)
    eye.y=top(eye.y,floor+.458,.843)
    if(photo&&land>-.5){
      const fraction=this.clearance(a,eye)
      if(fraction<.999)eye.lerp(this.current.set(a.x,a.y+.925,a.z),1-fraction)
    }
  }
  follow(a:SurfState,close:number,inside:number,aspect:number,steady:boolean,dt:number){
    const eye=this.eye,aim=this.aim
    const run=a.land,portrait=1-smooth(.61,.95,aspect)
    const width=smooth(.68,1.53,aspect)
    const turn=a.camTurn,cu=a.curl,tilt=steady?0:.084*sin(a.time*.842)+.066*sin(a.time*1.093)
    const angle=this.yaw=freeAngle(a)
    const c=cos(angle),s=sin(angle)
    const straight=cos(a.lookBack*Math.PI)
    const rear=1-straight*.5-.5
    const forward=(a.camX-a.x)*s-(a.camZ-a.z)*c
    const lag=(a.camX-a.x)*c+(a.camZ-a.z)*s
    const side=mix(-1.059,-1.093,run)-turn*.311-.189*close-.101*cu+tilt-.42*a.current*width
    const up=.4*smooth(2.3,6.9,a.u)*smooth(24,9,a.u)
    const dz=3.86-.893*close-.14*cu+.115*a.thrust-.17*a.power+(.347+.11*close)*a.elevate
      +(.21+.701*portrait)*a.current+run*.639+rear*.716
    const dx=side+lag*.661
    const lift=.663*run+.38*rear+up+.32*smooth(-4,3,a.shore)
    const h=1.248-.114*close-.07*cu-.035*a.power-.064*a.thrust+lift
    eye.set(a.x+c*dx-s*dz,a.camY+h+.507*a.elevate,a.z+s*dx+c*dz)
    const center=lag*.347+.74*turn+.147*a.camLean-.456*width+.278*(1-width)+.42*close-a.current*(.916*width+.159)
    const gy=.97-.082*close-.167*cu+a.camY*.284+a.camHead*.716+a.elevate*(1.037-.279*run)-(.24+1.44*portrait)*a.current
    const offset=center*(1-.16*run)-.107*run
    const reach=3.417-1.086*run
    aim.set(a.x+c*offset+s*reach,gy-.143*run+.085*rear,a.z+s*offset-c*reach)
    let arc=0
    if(inside>.001){
      const head=playerEye(a)
      arc=sin(Math.pow(inside,1.152)*Math.PI)*1.451
      const off=-.168*(1.-run)
      eye.x=mix(eye.x,a.x+c*off-.198*s,inside)
      eye.y=mix(eye.y,head+(steady?0:.013*a.pace*cos(2*a.stride-.521)),inside)+arc
      eye.z=mix(eye.z,a.z+s*off+.198*c,inside)
      aim.x=mix(aim.x,a.x+3.65*s,inside)
      aim.z=mix(aim.z,a.z-3.65*c,inside)
      aim.y=mix(aim.y,head-.29+.32*run*a.landSlope,inside)+arc*1.176
    }
    const snap=a.time<this.old||this.old===0||a.time-this.old>.35
    const cut=run>.01&&inside<.97?this.clearance(a,eye):1
    this.spring=snap?cut:damp(this.spring,cut,cut<this.spring?7.73:3.92,dt)
    if(this.spring<.9999){
      eye.lerp(this.current.set(a.x,a.y+.938,a.z),1-this.spring)
      eye.y+=.43*(1-this.spring)
    }
    this.constrain(a,eye)
    // A separate mount absorbs the short ripples under the boom when the
    // camera looks back or follows a turn away from the steep wall.
    // The lens already follows a critically damped arc. Apply the
    // surface suspension to its base and add the arc after the spring.
    const dest=eye.y-arc
    if(snap){this.y=dest;this.vy=0}
    const k=18.5+12.1*inside
    const delta=this.y-dest
    const b=this.vy+k*delta
    const f=Math.exp(-k*dt)
    this.y=dest+(delta+b*dt)*f
    this.vy=(this.vy-k*b*dt)*f
    this.y=top(this.y,dest-.338,.487)
    eye.y=mix(this.y+arc+.026*clamp(forward,-1,1),eye.y,inside)
    // As the board drops over a crest, the camera is still on the
    // higher side. Look down the face ahead of the rider, then recover
    // as the mount settles. Keep the horizon quiet on ordinary swells.
    const cross=max(smooth(2.87,12.3,abs(a.lateral)),a.shoulder)*smooth(-8.17,-1.37,a.u)*smooth(25,12.1,a.u)
    let correct=0
    if(cross>.001&&inside<.99){
      const lead=.079*cross*(1.-a.air)
      const sample=sampleSea(a.u+a.lateral*lead,a.s+cos(a.keel)*a.speed*lead,a)
      const focus=mix(a.ground,sample.y,.82)+.761+.819*a.elevate
      const ideal=focus+(focus-eye.y)*reach/dz
      correct=cross*clamp(ideal-aim.y,-3.59,2.43)
    }
    const omega=19.43,w=Math.exp(-omega*dt)
    const gap=this.tilt-correct,slope=this.tiltSpeed+omega*gap
    this.tilt=snap?correct:correct+(gap+slope*dt)*w
    this.tiltSpeed=snap?0:(this.tiltSpeed-omega*slope*dt)*w
    aim.y+=this.tilt*(1-smooth(.014,.87,inside))*.903
    this.old=a.time
    this.roll=-a.camLean*(.093-.038*run)*straight+cu*.008
    this.fov=52.6+a.power*5.17+inside*12.14+close*3.87+a.thrust*3.4+cu*.89+run*2.17+rear*4.1
  }
}
