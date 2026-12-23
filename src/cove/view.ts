import * as T from 'three'
import { smooth, mix, clamp, damp } from '../core/math'
import { Dolly } from '../tide/framing'
import { v3 } from '../world/graphics'
import { type SurfState, swell } from '../levels/wave'
import { ground, closest, obstacles, centerX, centerZ } from './shore'
import { BoomHorizon, CrestMount, eyeRise, insideCrest, recovery } from '../rush/mount'
import { chartU } from '../rush/field'
import { sampleSea } from './water'

const {sin,cos,abs,min,max,hypot}=Math
function top(a:number,b:number,width=.671){
  const t=max(0,width-abs(b-a),0)
  return max(a,b)+t*t/(4*width)
}

export const playerEye=(a:SurfState)=>mix(a.camHead+mix(1.073,1.593,a.land),a.ground+a.lipRise+1.072,a.camRide)+eyeRise(a)
export function freeAngle(a:SurfState){
  return a.camYaw+a.lookBack*Math.PI
}
export class SeaView {
  private readonly mount=new CrestMount()
  readonly horizon=new BoomHorizon()
  private current=v3()
  private spring=0
  private pole=v3()
  private old=0
  private y=0
  private vy=0
  private tilt=0
  private tiltSpeed=0
  private pitch=0
  private pitchRate=0
  private glance=new Dolly()
  private flight=new Dolly()
  private descent=new Dolly()
  private followThrough=new Dolly()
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
    const line=swell(-eye.z,time,a.reefBand)-1.13
    const water=a.ocean?a.reefBand:0
    const open=Math.max(water,recovery(a),smooth(.279,.891,a.pass),smooth(2.91,3.94,a.u))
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
    if(water>=1)u=chartU(x)
    else if(x>-19&&x<51){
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
    if(photo&&a.camRide)insideCrest(a,eye)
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
    // On a narrow phone let the boom reveal the oncoming open end.
    // This affects only the view, never the heading of the board.
    let lead=0
    if(a.ocean>0&&portrait&&a.front&&a.window>0&&!a.locked&&!a.camRide&&a.approaching){
      const dx=a.waveX-a.x,dz=a.waveZ-a.z
      const ahead=dx*sin(a.camYaw)-dz*cos(a.camYaw)
      const cross=dx*cos(a.camYaw)+dz*sin(a.camYaw)
      const angle=Math.atan2(cross,ahead)
      lead=clamp(.71*angle,-.157,.157)*smooth(.81,.37,abs(angle))*smooth(9,39,ahead)*smooth(115,79,ahead)
    }
    const peek=this.glance.step(lead,dt,8.71)*portrait*(1-a.camRide)*(1-inside)*(1-a.lookBack)*(steady?.51:1)
    // The lip mount is already easing out over the first part of a
    // jump. Blend straight to the outgoing course, avoiding a second
    // delayed turn as the water camera catches up with the keel.
    const leadOut=a.lipAir*a.camRide*(1-inside)
    const angle=this.yaw=freeAngle(a)+peek+leadOut*(a.keel-a.camYaw)
    const c=cos(angle),s=sin(angle)
    const straight=cos(a.lookBack*Math.PI)
    const rear=1-straight*.5-.5
    const forward=(a.camX-a.x)*s-(a.camZ-a.z)*c
    const lag=(a.camX-a.x)*c+(a.camZ-a.z)*s
    // Keep the boom in the direction of travel. The rider may spin,
    // but neither a trick nor the handedness of the wave steers the lens.
    const snap=a.time<this.old||this.old===0||a.time-this.old>.35
    if(snap){this.flight=new Dolly();this.descent=new Dolly();this.followThrough=new Dolly()}
    const flying=clamp(this.flight.step(a.freestyle,dt,20))
    const flight=flying*(1-rear)*(1-inside)
    const side=mix(-1.059,-1.093,run)-turn*.311-.189*close-.101*cu+tilt-.42*a.current*width
    const line=mix(side,-.48-.08*close,flight)
    const outer=a.ocean?a.reefBand:0
    const up=.4*smooth(2.3,6.9,a.u)*smooth(24,9,a.u)*(1-outer)+.34*outer*(1-run)
    const speed=a.wind*(steady?.32:1),kick=a.kick*(steady?0:1)
    const fall=smooth(.016,.954,a.glideWeight)
    // Lagging the vertical motion twice (boom and lens) can leave the
    // rider below the frame when the water drops by several metres.
    const relief=outer*(1-a.camRide)*max(fall,smooth(1.18,2.63,a.camY-a.y))
    const descent=relief*Math.min(3.17,.134*max(0,-a.camVY))
    // Ease the lens back with the outgoing foam. The nose can be
    // turned well away from the direction of travel during a wash.
    const wash=smooth(1,.661,a.backwash)*smooth(0,.653,a.backwash)*(1-run)
    // A slow, tall pop has a narrower field of view than a boosted
    // one. Make room for the fins before the lens settles at impact.
    const lookDown=clamp(this.descent.step(smooth(.13,.59,a.airClock),dt,18))
    const tall=this.followThrough.step(a.lipAir*(1-smooth(16,35,a.speed)),dt,14)
    const landingRoom=.73*tall*lookDown*(1-rear)*(1-inside)
    const dz=3.86+(steady?.67:1.14)*wash+.98*fall+.48*speed+.49*kick-.893*close-.14*cu+.115*a.thrust-.17*a.power+(.347+.11*close)*a.elevate
      +(.21+.701*portrait)*a.current+run*.639+rear*.716
      -.214*flight*a.elevate+landingRoom
    const dx=line+lag*.661*(1-flight)
    const lift=.663*run+.38*rear+up+.32*smooth(-4,3,a.shore)
    const h=1.248-.159*speed-.114*close-.07*cu-.035*a.power-.064*a.thrust+lift
    // Let the horizon rise as the landing comes into view. Follow the
    // actual ballistic arc over the hollow instead of the water below.
    const sky=a.y+h+.36+.41*lookDown
    const liftOff=mix(a.camY+h-descent+.507*a.elevate,sky,flight)
    eye.set(a.x+c*dx-s*dz,liftOff,a.z+s*dx+c*dz)
    const center=mix(lag*.347+.74*turn+.147*a.camLean-.456*width+.278*(1-width)+.42*close-a.current*(.916*width+.159),.11,flight)
    const gy=.97-.082*close-.167*cu+a.camY*.284+a.camHead*.716+a.elevate*(1.037-.279*run)-(.24+1.44*portrait)*a.current
    const reach=3.417-1.086*run
    // Extend the ray through the rider to the aim plane. A swept rail
    // can drift well outside the thirds on a phone, especially close up.
    const centered=-dx*reach/dz
    const offset=mix(center*(1-.16*run)-.107*run,centered,portrait*outer*(1-run)*(.727+.106*close))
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
    const k=18.5+12.1*inside+23.8*flight
    const delta=this.y-dest
    const b=this.vy+k*delta
    const f=Math.exp(-k*dt)
    this.y=dest+(delta+b*dt)*f
    this.vy=(this.vy-k*b*dt)*f
    this.y=top(this.y,dest-.338,.487)
    eye.y=mix(this.y+arc+.026*clamp(forward,-1,1),eye.y,inside)
    // As a steep lip heaves under the board, two consecutive springs
    // can leave the lens below the rider. Keep the usual lag over chop,
    // but lift with the rail as it skims above the back of a swell.
    if(outer>0&&inside<1){
      const deck=a.ground+a.glideLift
      const raised=top(eye.y,deck+.679-.057*close,.521)
      eye.y=mix(eye.y,raised,outer*(1-run)*(1-a.camRide)*(1-inside))
    }
    // As the board drops over a crest, the camera is still on the
    // higher side. Look down the face ahead of the rider, then recover
    // as the mount settles. Keep the horizon quiet on ordinary swells.
    const cross=(1-outer)*(1-recovery(a))*max(smooth(2.87,12.3,abs(a.lateral)),a.shoulder)*smooth(-8.17,-1.37,a.u)*smooth(25,12.1,a.u)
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
    if(outer>.001&&inside<.999){
      // Look over the top before the board leaves the crown. Solve the
      // angle in radians so crossing a steep face does not turn a few
      // centimetres of vertical chop into a sudden camera tilt.
      const arm=hypot(aim.x-eye.x,aim.z-eye.z)
      const drop=smooth(1.73,4.39,eye.y-a.ground)
      const pitch=Math.atan2(aim.y-eye.y,arm)
      const pin=Math.atan2(a.y+.798-eye.y,hypot(a.x-eye.x,a.z-eye.z))
      const mounted=1-smooth(.012,.71,inside)
      const surface=(1-a.land)*(1-a.camRide)*(1-smooth(.0,.46,a.air))*(1-rear)
      let turn=0
      if(surface>.001&&a.speed>2){
        const length=clamp(a.speed*.303,2.36,9.61)
        const over=sampleSea(chartU(a.x+sin(a.keel)*length),a.s+cos(a.keel)*length,a)
        const change=Math.atan2(over.y-a.ground,length)
        turn=.451*change*smooth(-.061,-.337,change)*smooth(.236,1.98,a.ground)
        turn-=.113*smooth(.45,2.73,a.ground-over.y)*(1-smooth(1.27,4.93,a.ground))
      }
      // In a drop the previous crest can hold the camera high for
      // another beat. Follow the descending rider before looking ahead.
      const follow=max(fall,smooth(.83,2.03,a.camY-a.y))*(1-rear)*(1-a.camRide)
      const goal=mix(pitch,pin+.102,max(follow,surface*drop))+surface*turn*(1-follow)
      const k=13.71,m=Math.exp(-k*dt)
      const gap=this.pitch-goal,v=this.pitchRate+k*gap
      const cut=snap||!this.old
      this.pitch=cut?goal:goal+(gap+v*dt)*m
      this.pitchRate=cut?0:(this.pitchRate-k*v*dt)*m
      const limit=-top(-this.pitch,-pin-.332+.126*follow+.089*wash,.276)
      // A soft lower bound retains headroom on steep climbs. Include
      // the brief ballistic skim so the lens does not dip on takeoff.
      const frame=top(limit,pin-.204+.058*close,.071)
      const skim=smooth(.0,.62,a.glideLift)*(1-run)*(1-rear)
      const angle=mix(this.pitch,frame,max(surface,follow,skim))
      aim.y=eye.y+arm*Math.tan(mix(pitch,angle,outer*mounted*(1-a.camRide)))
    }
    this.old=a.time
    this.roll=-a.camLean*(.093-.038*run)*straight+cu*.008
    this.roll*=1-.73*flight
    this.roll=this.mount.blend(a,eye,aim,close,inside,aspect,steady,this.roll,dt)
    if(flight>.0001){
      // Hold a stable horizon over the impact. Follow a little of the
      // board's height, then let the water suspension take the load.
      const range=max(1,hypot(eye.x-a.x,eye.z-a.z))
      const arm=hypot(aim.x-eye.x,aim.z-eye.z)
      const deck=(a.y+.78-eye.y)/range+.09
      const slope=mix(-.083-.094*lookDown-.04*close,deck,.13)
      aim.y=mix(aim.y,eye.y+arm*slope,flight*(1-a.camRide))
    }
    this.horizon.follow(eye,aim,dt,!snap&&a.camRide>0&&a.lookBack>0&&a.lookBack<1,snap)
    this.fov=52.6+(steady?0:3.7)*wash+speed*12.12+kick*6.25-1.87*a.camRide+a.power*5.17+inside*12.14+close*3.87+a.thrust*3.4+cu*.89+run*2.17+rear*4.1
  }
}
