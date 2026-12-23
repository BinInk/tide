import { clamp, mix, smooth, TAU } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'

const {sin,cos,max,min}=Math

// Angle of the free edge, measured from the trough, in the plane
// perpendicular to the peel. The exposed shoulder pitches out to sea
// before the falling lip closes over the trough. This is a boundary,
// never a prescribed path for the surfer. It also exists with no rider.
export function lipEdge(span:number,phase:number,d:number,t:number){
  const p=d/span
  const a=sin(.158*d-.927*t+phase)
  const b=sin(.291*d-1.416*t+.56*phase)
  const curl=smooth(.411+.031*sin(phase),.834+.028*cos(phase),p)
  const shoulder=1.824+.101*a+.047*b+.145*smooth(.0,.52,p)
  const spill=TAU-.067+.043*a+.021*b
  const hook=.271*sin(.092*d-1.618*t+phase)+.103*b
  const form=mix(shoulder,spill,curl)+4*curl*(1-curl)*hook
  return mix(1.63,form,smooth(-14,1,d)*smooth(13,0,d-span))
}
export const lipAt=(a:SurfState,d=a.waveAlong)=>lipEdge(a.waveSpan,a.wavePhase,d,a.time)

export const lipGLSL=`
  float lipEdge(float d,float t){
    float p=d/rollSize.x;
    float a=sin(.158*d-.927*t+rollSize.z);
    float b=sin(.291*d-1.416*t+.56*rollSize.z);
    float curl=smoothstep(.411+.031*sin(rollSize.z),.834+.028*cos(rollSize.z),p);
    float shoulder=1.824+.101*a+.047*b+.145*smoothstep(.0,.52,p);
    float spill=6.283185307-.067+.043*a+.021*b;
    float hook=.271*sin(.092*d-1.618*t+rollSize.z)+.103*b;
    float form=mix(shoulder,spill,curl)+4.*curl*(1.-curl)*hook;
    return mix(1.63,form,smoothstep(-14.,1.,d)*(1.-smoothstep(0.,13.,d-rollSize.x)));
  }
`

// A takeoff needs an open face in front of the rail. At the far end
// the rider is under the falling curtain, not on a launch ramp.
export function canPop(a:SurfState){
  if(!a.locked||a.stall||a.brake>.45||a.railSpeed< -2.8||a.speed<10.6)return false
  const theta=a.coil*a.waveSide
  return a.waveAlong>0&&a.waveAlong<a.waveSpan&&theta>.38&&theta<2.42&&lipAt(a)<2.7
}

// Launch velocities in the peel frame, from the board and the leg drive.
// A higher or faster takeoff carries more of the rider's uphill velocity.
// Leave across the exposed side, away from the back of the crest.
export function pushOff(a:SurfState){
  const high=clamp(a.railHeight/max(1,a.waveRadius*1.25))
  const speed=a.speed
  const power=smooth(9,32,speed)
  const tangent=max(0,a.railSpeed)*sin(a.coil*a.waveSide)
  const lift=3.54+2.68*power+high*(2.27+3.32*power)+min(6.1,.353*tangent)
  const along=max(6,speed*(.798-.294*high))
  const out=4.7+speed*(.347+.283*high)
  const yaw=a.keel-a.waveSide*Math.atan2(out,along)
  return {lift,yaw,speed:min(44.1,Math.hypot(out,along))}
}
