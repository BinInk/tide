import { clamp, damp, mix, smooth, TAU } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import { bend, radius } from './field.ts'
import { lipAt } from './lip.ts'

const {abs,max,min,sin,cos,sqrt}=Math
const gravity=18.7

// Speed along the board is a finite energy budget. Turning a rail
// transfers some of it across the face. There is no motor on a vertical
// wall. Pumping and the rush work best down in the moving trough.
export function railPace(a:SurfState){
  const arc=a.coil*a.waveSide
  const fall=1-smooth(.16,1.43,arc)*smooth(TAU-.15,TAU-1.36,arc)
  const running=8.72+13.36*a.drive+(19.12+1.56*a.drive)*a.rush
  const headroom=running-a.speed
  const drive=headroom*(headroom<0?.36+.27*fall:1.57*fall)
  const wet=.011*abs(a.railSpeed)+.12*(1-fall)+.162*a.brake
  const drag=wet+max(0,a.speed-39)*.05
  return drive-1.4*drag-3.43*a.speed*a.brake
}

export function steerRail(a:SurfState,dt:number){
  const turn=clamp(a.steer*a.waveSide,-1,1)
  const q=a.coil*a.waveSide
  const d=a.waveAlong
  const r=radius(a,d)
  const v=a.speed
  const up=smooth(-5.23,1.13,d)
  const above=smooth(1.39,2.32,q)
  const returning=smooth(4.31,5.52,q)
  const steer=turn*(.76+.24*abs(turn))
  // The two rails have different jobs. Pressure toward the wall turns
  // up the face. Releasing lets weight bring the board down. Pressure
  // on the other side makes a positive top turn, not a reversed loop.
  const strength=smooth(5.72,21.4,v)
  let across=a.railSpeed
  let input=steer
  if(a.stall&&q<Math.PI)input=min(0,steer)
  // As foot pressure eases, gravity turns the nose back down the
  // face. Project a part of the existing board speed into that turn.
  // A deliberate cut uses the opposite rail and bites more sharply.
  const downhill=smooth(.0,.58,q)*smooth(2.48,1.84,q)
  const free=downhill*(1-smooth(.062,.686,abs(input)))
  const drift=.476*free*(.42+.58*strength)
  const aim=v*(mix(.79,.974,above)*input-drift)*up
  const response=(2.49+1.71*abs(input)+.865*max(0,-input)+1.684*free)*(.57+.43*strength)
  const weight=gravity*sin(q)
  const traction=aim>0&&q<Math.PI?mix(.32,1,strength):1
  const change=(aim*traction-across)*response-weight
  across+=change*dt
  // The board can trim along a free edge. It cannot climb into air or
  // be dragged upwards by a rising lip once the rider lets go.
  const lip=lipAt(a)
  const room=max(0,(lip-q)*r)
  if(across>0&&q<5.65){
    const running=max(0,lipAt(a,d+.72)-lip)*r/.72
    const ratio=running/Math.hypot(1,running)
    const limit=(max(0,v-a.waveTravel)*ratio*.854+room*6.64)
    across=min(across,limit)
  }
  // A low-speed climb runs out of planing lift. Do not let a held
  // button stick to a contour or harvest thrust while it slides back.
  if(q>.127&&q<2.71&&turn>.32&&v<11.94&&across<1.31)a.stall=1
  if(a.stall&&q>0&&q<Math.PI)across=min(across,a.railSpeed-dt*(4.8+weight*.56))
  // On the falling side gravity brings the board back under the lip.
  // This only applies after the rider has crossed the overhead section.
  if(q>Math.PI&&across>0)across*=1-.674*returning*smooth(5.31,TAU,q)*dt*3.82
  // Traverse arc length, including the change of radius in a bulging
  // section. Leave enough speed along the peel to ride out of the turn.
  const thickness=bend(a,d,q)
  const dr=(bend(a,d,q+.025)-bend(a,d,q-.025))/.05
  const metric=Math.hypot(r+thickness,dr)
  const edge=v*(.818+.104*above)
  const trim=sqrt(max(.002,(TAU-q)*.96))
  const bottom=sqrt(.001+1.04*q)
  const runout=mix(bottom,.769,smooth(.12,.613,-input))
  const rate=clamp(across,-min(.769,runout)*v,min(edge,trim*v))
  const step=clamp(q+dt*(a.railSpeed+rate)*.5/metric,0,TAU)
  a.railSpeed=rate
  if(q<1.66&&v<6&&a.railHeight>.33)a.stall=1
  // A planing rail near the foaming rim can bear some of its weight
  // on the rising water. Farther under the roof only curvature holds it.
  const rim=(1-smooth(1.8,2.61,q))*smooth(11.1,23.9,v)*11.88
  const shed=q>1.712&&q<4.61&&rate*rate/max(1.5,r)+gravity*cos(q)+rim<-.85
  // No extra power from the fall, just the return of the kinetic
  // energy invested during the climb. The moving swell itself doesn't
  // count as a player action.
  const work=2*gravity*((r+bend(a,d,step))*cos(step)-(r+thickness)*cos(q))
  a.speed=clamp(sqrt(max(1.21,v*v+work)),1.1,44.1)
  return {q:step,drop:shed}
}

// The last few positions on the sheet define a short local fit of the
// real rail track for the water shader. It travels with the same wave.
export function wakeLine(a:SurfState,prior:SurfState,dt:number){
  const q=a.coil*a.waveSide
  const delta=q-prior.coil*a.waveSide
  const step=max(.003,a.waveAlong-prior.waveAlong)
  const slope=clamp(delta/step,-.343,.49)
  a.wakeArc=q
  a.wakeBend=damp(a.wakeBend,clamp((slope-a.wakeDrift)/max(.092,step),-.074,.074),12,dt)
  a.wakeDrift=damp(a.wakeDrift,slope,24,dt)
}
