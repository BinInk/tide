import { clamp, smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import { turnGap } from '../cove/pursuit.ts'
import { waveAcross, waveAlong } from '../rush/field.ts'
import { field, localX, localZ, mouth, nearestFrame, timeToClose, type Section } from './sets.ts'

const {sin,cos,abs,max,min,atan2,hypot}=Math

// A chart marker describes a moving end of one particular wave. The
// intercept is a forecast for aiming only, never an autopilot command.
export function intercept(p:Section,a:SurfState){
  const w=p.w
  const closing=timeToClose(w)
  const pace=max(18.9,min(38,.52*abs(a.speed)+10.76))
  let eta=0,target=mouth(p),distance=0,heading=0,turn=0
  for(let j=0;j<3;j++){
    if(j)target=mouth(p,min(eta,max(0,closing)))
    const dx=target.x-a.x,dz=target.z-a.z
    distance=hypot(dx,dz)
    heading=atan2(dx,-dz)
    turn=turnGap(heading-a.keel)
    eta=distance/pace+.65*abs(turn)
  }
  const error=abs(turnGap(heading-w.yaw))
  const gap=closing-eta
  return {x:target.x,z:target.z,distance,heading,turn,error,eta,closing,gap,id:w.id}
}

export function bindSection(a:SurfState,p:Section){
  const w=p.w
  a.front=w.id
  a.window=timeToClose(w)
  a.waveYaw=w.yaw
  a.waveX=p.x;a.waveZ=p.z
  a.waveSpan=w.span;a.waveRadius=w.radius;a.wavePhase=w.phase
  a.waveSide=w.side;a.waveAge=w.age
  a.waveVX=w.vx;a.waveVZ=w.vz
  a.waveTravel=w.along
  a.waveBreak=w.breakage
  a.swellUp=w.amplitude*a.reefBand
  a.waveAlong=waveAlong(a,a.x,a.z)
  a.waveAcross=waveAcross(a,a.x,a.z)
}

// Select the surface that could actually touch the rails. Visibility,
// lifetime and travel of all other waves are unaffected by selection.
export function observeSea(a:SurfState){
  // Once inside a hollow, stay on its lower sheet until the board
  // clears the wave, even if the camera has already levelled out.
  if(a.hollow){
    const w=field(a.ocean,a.seaTime).find(k=>k.id===a.hollow)
    if(!w||!w.amplitude||nearestFrame(w,a.x,a.z).distance>58)a.hollow=0
  }
  const engaged=a.locked||a.camRide>0||a.catchAir||a.whitewater||a.bankRide>0
  let best=1e6,choice:Section|undefined
  a.approaching=a.waveDoor=a.opposed=0
  // Backing down under the lip still encounters the outgoing bore.
  // Only a forward-facing rail can take the opening at the other end.
  const direction=a.speed<0?-1:1
  const sx=direction*sin(a.keel),sz=-direction*cos(a.keel)
  for(const w of field(a.ocean,a.seaTime)){
    if(engaged&&a.front===w.id){
      const d=a.waveAlong
      bindSection(a,nearestFrame(w,a.x,a.z))
      if(a.locked)a.waveAlong=d
      return
    }
    if(engaged||!w.amplitude)continue
    const rx=localX(a.x-w.x),rz=localZ(a.z-w.z)
    if(abs(rx)>210||abs(rz)>210)continue
    const v=rz*w.dx-rx*w.dz
    if(abs(v)>80)continue
    const d=rx*w.dx+rz*w.dz
    const face=sx*w.dx+sz*w.dz
    const cross=sz*w.dx-sx*w.dz
    // Identical local axes for either observer. A board running into
    // the outlet can hit the bore, but cannot remount it in reverse.
    if(face<-.51){
      const u=d-w.span
      const miss=v-u*cross/face
      if(u> -1.8&&u<56&&abs(v)<30&&abs(miss)<11+.11*u&&w.amplitude*a.reefBand>.79&&w.breakage<.45){
        const score=hypot(u-6,v)+max(0,.88+face)*13
        if(score<best){best=score;choice=nearestFrame(w,a.x,a.z);a.opposed=1}
      }
      continue
    }
    if(direction<0||d< -126||d>14||face<.237)continue
    const distance=hypot(v,d+16)
    const score=distance+max(0,.86-face)*27+max(0,d+6)*4+.16*abs(v)
    if(score<best){
      choice=nearestFrame(w,a.x,a.z)
      best=score
      a.opposed=0
    }
    if(distance<92&&face>.42){
      const axis=(d+16)*face+v*cross
      const projected=Math.sqrt(max(0,distance*distance-axis*axis))
      if(axis<6&&projected<19+.29*distance)a.approaching=1
    }
  }
  if(!engaged){
    a.orbit=a.bankRide=a.thread=a.coil=0
    if(choice){
      bindSection(a,choice)
      const facing=cos(a.keel-a.waveYaw)
      a.waveDoor=a.swellUp*smooth(4,-16,a.waveAlong)*smooth(-.05,.88,a.window)*
        smooth(.36,.8,facing)*smooth(51,12,abs(a.waveAcross))
    }else{
      a.window=a.front=a.swellUp=a.waveBreak=0
      a.waveAlong=-999
    }
  }
}

export function canCatch(a:SurfState){
  if(!a.front||a.front===a.hollow||a.opposed||a.backwash||a.window<=0||a.swellUp<.979||a.waveBreak>0)return false
  if(a.waveAlong< -20||a.waveAlong> -7.6||a.speed<6.61||a.brake>.36||a.air>.03||a.land>0||a.ground>2.34)return false
  const yaw=turnGap(a.keel-a.waveYaw)
  // Both the nose and the velocity relative to the travelling lip
  // must run downstream. Merely touching the opening is insufficient.
  if(abs(yaw)>.979||a.speed*cos(yaw)-a.waveTravel<3.24)return false
  const sideways=a.waveVX*cos(a.waveYaw)+a.waveVZ*sin(a.waveYaw)
  const speed=a.speed*cos(yaw)-a.waveTravel
  const correction=(a.speed*sin(yaw)-sideways)/speed
  // Permit an oblique carve that is coming into the opening but do not
  // pull in a rider skimming the outside in the opposite direction.
  const lead=a.waveAcross+clamp(correction,-1.32,1.32)*(-a.waveAlong*.35)
  return abs(a.waveAcross)<8.2&&abs(lead)<8.61
}
