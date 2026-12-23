import { clamp, mix, smooth } from '../core/math.ts'
import { lipEdge } from '../rush/lip.ts'
import type { SetWave } from './sets.ts'

const {sin,cos,PI,max}=Math

// The long slope behind the curl is a second, surfable sheet. Looking up
// the outer skin here, separately from the trough, lets someone approach
// broadside, pass over the crown and drop onto the foaming side. The
// underside stays hollow for a rider following the peel.
export function shoulder(w:SetWave,d:number,v:number,t:number){
  const s=d/w.span
  const offset=10.81*(1-smooth(-16,0,d)+smooth(0,16,d-w.span))
  const r=w.radius+.21*sin(d*.146+w.phase-t*.62)+.104*sin(d*.287+t*.53)
  const edge=lipEdge(w.span,w.phase,d,t)
  const arc=Math.min(PI,edge),nose=sin(arc)*r
  const x=v-offset-nose
  const width=25.7+1.24*r+2.49*sin(.168*d-.952*t+w.phase)
  if(x>width||x< -2.01*r-3.37)return 0
  const arrival=.67*clamp(s)
  const lift=smooth(0,1.21,w.age-arrival)
  const loss=mix(-47,w.span+42,w.breakage*(1.48-.48*w.breakage))
  const ragged=2.29*sin(.391*d-1.13*t)+.94*sin(.811*d+t)
  const fold=w.amplitude*lift*smooth(loss-18,loss+18,d+ragged)*smooth(-18,3,d)*smooth(18,-3,d-w.span)
  if(!fold)return 0
  const bend=(.5-.5*cos(arc))*(.674*sin(arc*1.42+.127*d+w.phase-.841*t)+.423*cos(2.97*arc-.093*d+.816*t)+.174*sin(5.74*arc+.311*d-.595*t))
  const h=r-cos(arc)*(r+bend)+.756+.121*sin(.27*d-1.61*t)
  const back=max(0,x)/width
  // Before the curl reaches the overhead position, the near side
  // climbs out of the trough. A closed barrel's roof would otherwise
  // lift a crossing board several metres above visibly empty water.
  const wall=1-smooth(0,max(1.32,nose),-x)
  const extent=r*(.662+.44*smooth(PI,4.71,edge))+.82+2.95*(1-fold)
  const roof=1-smooth(.157*r,extent,-x)
  const front=mix(wall*wall*wall,roof,smooth(2.38,3.31,edge))
  const ripples=.426*sin(.397*x-.587*d+2.31*t)+.216*cos(.763*x+.214*d-1.46*t)
  const rise=(h+4*back*(1-back)*ripples)*(1-smooth(0,1,back))*front
  return max(0,(rise-.619*back*back)*fold-.23*(1-fold)-.016)
}

export const shoulderGLSL=`
  float shoulderOffset(float d){
    return 10.81*(1.-smoothstep(-16.,.0,d)+smoothstep(.0,16.,d-rollSize.x));
  }
  vec2 shoulderPoint(float d,float radius,float angle,float t,float arc){
    float p=clamp((arc-angle)/arc,0.,1.);
    float u=p*(.49+.51*p);
    float width=25.7+1.24*radius+2.49*sin(.168*d-.952*t+rollSize.z);
    float x=u*width;
    float h=radius-cos(arc)*(radius+bendWave(d,arc,t))+.756+.121*sin(.27*d-1.61*t);
    float chop=.426*sin(.397*x-.587*d+2.31*t)+.216*cos(.763*x+.214*d-1.46*t);
    float y=(h+4.*u*(1.-u)*chop)*(1.-smoothstep(.0,1.,u))-.619*u*u;
    return vec2(x+sin(arc)*radius,y);
  }
`
