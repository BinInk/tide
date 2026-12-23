import { clamp, mix, smooth } from '../core/math.ts'
import { vicinity } from './sets.ts'
import type { SurfState } from '../levels/wave.ts'

const {abs,min,max,hypot,sqrt}=Math
const gravity=23.1

// On an abrupt face, the rail travels along an incline. Only use the
// slope at this instant, so the rising tide itself does not slow a turn.
export function surfaceRun(horizontal:number,rise:number){
  const length=abs(horizontal)
  if(length<.001)return 1
  const weight=smooth(.46,.93,abs(rise)/length)
  return mix(1,length/hypot(length,rise),weight)
}

// Water can push up beneath a board but it cannot pull it down a
// plunging face. Carry momentum across the lip until the moving surface
// catches up. This clearance gives no points, boost or forced rotation.
export class Glide {
  lift=0
  private descent=0
  private free=false
  reset(){this.lift=this.descent=0;this.free=false}
  // Small skips keep their steering. A genuine drop has enough time
  // to tuck, grab a rail and open the stance again before contact.
  launch(a:SurfState,available:boolean){
    if(!this.free||this.lift<.54)return 0
    this.free=false
    if(!available||a.speed<14||a.brake>.32||a.hunt||a.opposed||a.backwash)return 0
    const h=a.ground+this.lift
    if(h<4.1)return 0
    const remaining=(sqrt(this.descent*this.descent+2*gravity*h)-this.descent)/gravity
    if(remaining<.806)return 0
    const wave=vicinity(a.ocean,a.seaTime,a.x,a.z,40)[0]?.w
    // A shove at the plunging end must never turn into a rewarded
    // launch a moment later as the board leaves the wash.
    if(!wave||wave.id===a.washed||a.speed*Math.cos(a.keel-wave.yaw)-wave.along<3.24)return 0
    return remaining
  }
  advance(a:SurfState,p:SurfState,dt:number){
    if(!this.lift){
      const fall=(p.ground-a.ground)/dt
      // A trough can fall below mean sea level. Even a low ridge
      // releases the board when the face retreats faster than it can fall.
      const plunge=p.ground>1.9||fall>16.8&&a.shore< -8
      if(a.ocean<=0||a.reefBand<1||a.land||a.hollow||a.backwash||p.whitewater||
        fall<=10.5||!plunge)return 0
      this.free=!a.opposed&&!p.opposed&&!a.hunt&&!a.freestyle&&!p.freestyle&&p.ground>4.7
      this.descent=clamp(-p.pitch*abs(p.speed),min(3.64,fall*.171),7.21)
    }
    const h=p.ground+this.lift-(this.descent+.5*gravity*dt)*dt
    this.descent+=gravity*dt
    this.lift=max(0,h-a.ground)
    // Restore the fin angle as contact returns. During a long drop
    // the nose follows the trajectory instead of copying the ripples.
    const air=smooth(.009,1.31,this.lift)
    a.pitch=mix(a.pitch,mix(p.pitch,-min(.47,this.descent/max(12,abs(a.speed))*.76),1-Math.exp(-6.1*dt)),air)
    a.roll=mix(a.roll,p.roll*Math.exp(-4.1*dt),air)
    return this.lift
  }
}
