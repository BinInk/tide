import { clamp, mix, smooth, TAU } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'

// The fall front travels along the crest, not along the direction of
// travel of the board. A fast rail can escape it, a stalled rail cannot.
export function support(a:SurfState){
  if(!a.waveBreak)return a.swellUp
  const d=a.waveAlong
  const loss=mix(-47,a.waveSpan+42,a.waveBreak*(1.48-.48*a.waveBreak))
  const lip=2.29*Math.sin(.391*d-1.13*a.time)+.94*Math.sin(.811*d+a.time)
  return a.swellUp*smooth(loss-18,loss+18,d+lip)
}

// Released from a failing wall, carry the last tangent into the spray.
// The rolling frame levels progressively while normal steering resumes.
// No launch charge or rotation credit survives a broken section.
export class Whitewater {
  private height=0
  private rise=0
  private vx=0
  private vz=0
  private spin=0
  private heading=0
  private bank=0
  private thread=0
  private camera=0
  private curl=0
  private time=0
  private duration=1
  start(a:SurfState,prev:SurfState,dt:number){
    this.time=0
    this.height=a.y
    this.rise=clamp((a.y-prev.y)/dt,-19,10)
    this.vx=clamp((a.x-prev.x)/dt-Math.sin(a.keel)*a.speed,-24,24)
    this.vz=clamp((a.z-prev.z)/dt+Math.cos(a.keel)*a.speed,-24,24)
    this.duration=clamp(.53+.041*a.y+.012*this.rise,.61,1.31)
    this.spin=a.coil
    this.heading=TAU*Math.round(a.coil/TAU)
    this.bank=a.bankRide
    this.thread=a.thread
    this.camera=a.camRide
    this.curl=a.curl
    a.locked=a.primed=a.catchAir=a.celebrate=0
    a.boostLeft=a.rebound=a.links=a.streak=a.chainTime=0
    a.quality=a.touchdown=0
    a.whitewater=1
  }
  driftX(){return this.vx*smooth(.449,0,this.time)}
  driftZ(){return this.vz*smooth(.449,0,this.time)}
  settle(a:SurfState,dt:number){
    const t=this.time+=dt
    const f=clamp(t/this.duration)
    const progress=smooth(0,1,f)
    const remaining=a.whitewater=1-progress
    const gap=this.height-a.ground
    // A cubic with the last vertical velocity at release and zero
    // relative velocity at reunification with the moving surface.
    const lift=gap*remaining+this.rise*t*(1-f)**2
    a.ground+=Math.max(0,lift)
    a.y=a.ground
    a.air=.64*Math.sin(Math.PI*f)
    a.coil=mix(this.spin,this.heading,progress)
    a.thread=this.thread*remaining
    a.bankRide=this.bank*remaining
    a.curl=this.curl*remaining
    a.camRide=this.camera*remaining
    if(f===1){
      a.air=a.orbit=0
      a.touchdown=1
      a.skid=.48*a.waveSide
    }
  }
}
