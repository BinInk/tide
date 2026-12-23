import { clamp, mix, smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import type { Controls } from '../core/game.ts'
import { chartU } from '../rush/field.ts'
import { pushOff, flightGravity as gravity } from '../rush/lip.ts'
import { sampleSea } from '../cove/water.ts'
import { field } from '../sea/sets.ts'

const {sin,cos,min,max,sqrt,abs}=Math

// A launch starts at the actual point of release on the wall. Solve
// time-to-water along the horizontal tangent against the same sea the
// board will see at touchdown. Keep the ballistic arc in world space.
export class Takeoff {
  readonly duration:number
  readonly above:number
  readonly height:number
  private readonly rise:number
  private initial=[0,0,0]
  constructor(a:SurfState,keys:Controls){
    const crest=a.ocean>0?field(a.ocean,a.seaTime).find(w=>w.id===a.front):undefined
    const strike=pushOff(a,crest)
    this.height=a.y
    this.rise=strike.lift
    this.above=.5*this.rise**2/gravity
    a.speed=strike.speed
    a.keel=strike.yaw
    a.turn=0
    a.lipAir=1;a.lipSide=a.waveSide
    a.bankRide=1
    this.initial=[keys.spin??keys.steer,keys.flip||0,keys.cork||0]
    const vx=sin(a.keel)*a.speed,vz=-cos(a.keel)*a.speed
    const future={...a}
    const time=(height:number)=>(this.rise+sqrt(max(0,this.rise**2+2*gravity*height)))/gravity
    let left=this.rise/gravity,right=time(this.height+4.8)
    if(a.ocean>0){
      // Forecasting is a read-only seek. Rewind the cached time for
      // other systems sharing the same 120 Hz physics step.
      for(let i=0;i<11;i++){
        const mid=(left+right)*.5
        future.seaTime=a.seaTime+mid
        const target=sampleSea(chartU(a.x+vx*mid),a.s-vz*mid,future,a.time+mid).y
        if(this.at(mid)>target)left=mid
        else right=mid
      }
      field(a.ocean,a.seaTime)
    }else left=right=time(this.height)
    this.duration=clamp((left+right)*.5,.56,2.62)
  }
  private at(t:number){return this.height+t*(this.rise-gravity*.5*t)}
  // Rolling off the takeoff key must not secretly start an aerial
  // trick. Reversing or moving any other axis works immediately.
  controls(keys:Controls){
    const axis=(n:number,v:number)=>{
      const hold=this.initial[n]
      if(abs(hold)>.178&&v*hold>0&&abs(v)>.124)return 0
      this.initial[n]=0
      return v
    }
    return {...keys,spin:axis(0,keys.spin??keys.steer),flip:axis(1,keys.flip||0),cork:axis(2,keys.cork||0)}
  }
  pose(a:SurfState,t:number){
    const f=clamp(t/this.duration)
    const left=1-f
    const gap=this.at(min(this.duration,t))-a.ground
    const correction=smooth(.838,1,f)*(a.ground-this.at(this.duration))
    const height=max(0,gap+correction)
    // Absorb the drop in elevation with the chase boom. Avoid following
    // the now distant floor on the first frame over the edge.
    const line=mix(this.height,a.ground,smooth(0,1,f))
    a.lipRise=line-a.ground
    a.elevate=max(0,height-a.lipRise)*(.765+.235*sin(f*Math.PI))
    // The wall and flight share bankRide. Starting a separate blend at
    // zero caused one fractional render frame to stand upright at launch.
    a.bankRide=1-smooth(0,min(.57,.481*this.duration),t)
    a.height=left>0?height:0
    if(!a.bankRide)a.thread=a.coil=0
  }
}
