import { clamp } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'

// The moving breaker has its own material frame. A peel travels towards
// the open end of the barrel. On the shelf the cross-shore component
// slows while the lip keeps translating along the reef. No rider
// coordinates are consulted between birth and breaking.
const shoalTime=5.64
export function pushAt(age:number){
  const t=clamp(age,0,shoalTime)
  return age-.89*t*(age-.5*t)/shoalTime
}

export function moveCrest(a:SurfState,dt:number){
  const start=a.waveAge
  const end=a.waveAge=start+dt
  const lateral=a.waveDrift*(pushAt(end)-pushAt(start))
  const axial=a.waveTravel*dt
  const c=Math.cos(a.waveYaw),s=Math.sin(a.waveYaw)
  a.waveVX=(s*axial+c*lateral)/dt
  a.waveVZ=(s*lateral-c*axial)/dt
  a.waveX+=a.waveVX*dt
  a.waveZ+=a.waveVZ*dt
}


// Whitewater outlives the sheet it came from. Save a separate frame so
// looking back on the next set never moves the old froth to a new lip.
export function spill(a:SurfState,passed:boolean){
  a.foamAge=0
  a.foamX=a.waveX;a.foamZ=a.waveZ;a.foamYaw=a.waveYaw
  a.foamWidth=a.waveSide*a.waveRadius
  a.foamSpan=a.waveSpan
  a.foamSpeed=a.waveTravel
  a.foamFall=passed?2.26:1.52
}

