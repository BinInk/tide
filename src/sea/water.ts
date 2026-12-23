import { clamp, mix, smooth } from '../core/math.ts'
import { floorLevel } from '../rush/field.ts'
import type { SurfState } from '../levels/wave.ts'
import { shoulder } from './shoulder.ts'
import { field, localCount, localX, localZ } from './sets.ts'

const {sin,cos,abs,max}=Math

// A slowly changing wind field, shadowed by the island shelves. The two
// incident trains refract across the contours at different frequencies.
// The short wind chop dies away first in the lee of the islands.
export function exposure(x:number,z:number,edge:number,seed:number){
  const shelf=smooth(-5,-55,edge)
  const lee=sin(.029*x+.014*z+seed+.87*sin(.019*z-.013*x))
  const open=cos(.016*x-.024*z+.53*seed+1.14*sin(.007*x+.01*z))
  return (.21+.79*shelf)*(.12+.88*smooth(-1.07,1.14,lee+.71*open))
}
export function seaState(x:number,z:number,edge:number,seed:number){
  if(edge> -18)return '浅礁'
  const e=exposure(x,z,edge,seed)
  return e<.34?'背风水域':e<.7?'交叉涌浪':'迎风外海'
}
export function undulation(x:number,z:number,t:number,edge:number,seed:number){
  const e=exposure(x,z,edge,seed)
  const a=.092*x+.048*z-1.052*t+seed+1.37*sin(.015*z-.009*x+.127*t)
  const b=.042*x-.124*z+1.19*t+seed*.79+1.46*cos(.022*x+.011*z-.24*t)
  const c=cos(a+.341*sin(b))
  const r=cos(b)
  const gain=smooth(-.46,.83,cos(.277*a+.435*b)+.43*sin(.016*x-.017*z-.49*t))
  const bias=cos(.177*x-.115*z-1.68*t+.48*sin(.052*z))
  const chop=.091*sin(.58*x-.32*z+1.97*t)+.066*cos(.39*x+.72*z-2.19*t)+.043*sin(1.215*x-.47*z+3.23*t)
  const face=max(0,c+.06*r-.06),p=face*face*face*face
  const crest=(p*p*p-.061)*(.52+1.54*gain)
  const height=(.73+.91*gain)*(c+.27*c*c-.126)+.81*r+.217*r*r-.111+crest
  const short=.42*bias+.118*cos(2*b+.69)+chop
  const swell=(.14+.96*e)*height+(.21+.94*e)*short
  const low=.061*sin(.191*x+.303*z-1.63*t)+.046*cos(.104*x-.159*z+1.81*t)
  const coast=.085*sin(edge*1.17-2.13*t+.097*z-.04*x)+.071*sin(1.1*t+x*.11+z*.21)+.049
  const calm=seed>0?1:.41
  return mix(low+calm*swell,coast,smooth(-21,-.27,edge))
}

// The cross-section under each breaker joins the open sea to a broad
// shoaling back, a trough and two sloping lips. The lateral wave velocity
// is independent of the direction in which the player crosses the face.
export function oceanHeight(x:number,z:number,edge:number,a:SurfState,t:number){
  let y=undulation(x,z,t,edge,a.tideSeed),upper=-Infinity
  const sea=field(a.ocean,a.seaTime)
  for(const w of sea){
    if(!w.amplitude&&!w.foam)continue
    const rx=localX(x-w.x)
    if(abs(rx)>125)continue
    const rz=localZ(z-w.z)
    if(abs(rz)>125)continue
    const v=(rz*w.dx-rx*w.dz)*w.side
    if(abs(v)>54)continue
    const d=rx*w.dx+rz*w.dz
    if(d< -46||d>w.span+46)continue
    const u=d-w.span
    if(d> -18&&u<18&&w.id!==a.hollow){
      const h=shoulder(w,d,v,t)
      if(h>0)upper=max(upper,h)
    }
    if(abs(v)>40)continue
    const end=abs(d-w.span*.5)-w.span*.5
    const leading=smooth(-46,-19,d)*smooth(46,19,u)
    const keel=(1-2*smooth(.25,.74,d/w.span))
    const along=smooth(21,-6,end)
    const r=abs(v)+.47*sin(.418*d-1.87*t+w.phase)+.17*sin(.757*abs(v)+t)
    const lobe=smooth(w.radius-.38,w.radius+8.1,r)*smooth(39,12,r)
    const back=w.radius*(.083+.213*smooth(-.21,.73,v*keel*.11))*lobe*along
    const lip=.181*w.radius+.17*sin(t*1.64+w.phase+.064*v)
    const kicker=lip*smooth(.36,6.41,end)*smooth(17.3,6.41,end)*smooth(19,5,abs(v))
    const fall=mix(-47,w.span+42,w.breakage*(1.48-.48*w.breakage))
    const weight=w.amplitude*leading*smooth(40,15,abs(v))*smooth(fall-23,fall+9,d)
    const bowl=floorLevel(x,z,t)+kicker+back
    y=mix(y,bowl,weight)
    if(w.foam){
      const eta=clamp((d+47)/(w.span+89))
      const age=w.foam-w.falls*(1.48-Math.sqrt(2.1904-1.92*eta))/.96
      if(age>-.1&&age<4.9){
        const front=-w.radius*.417-age*(3.84-.36*age)
        const q=v-front+1.22*sin(.53*d-1.48*t+w.phase)+.79*cos(d+.93*t)
        const lace=smooth(-5.8,-.43,q)*smooth(11+1.26*age,1.71,q)
        const churn=smooth(-.1,.361,age)*smooth(4.8,.713,age)
        const trace=sin(2.43*d+t*3.29)+.72*cos(1.12*v-t*4.87)+.41*sin(.749*d-1.68*v-2.16*t)
        y+=.163*trace*along*lace*churn
      }
    }
  }
  // Match the thin edge of the mesh as it blends into a trough.
  // In a hollow below sea level the last centimetre of whitewater
  // must not hold the board up and then drop it in a single tick.
  return upper>0?mix(y,max(y,floorLevel(x,z,t)+upper),smooth(.016,.81+1.119*max(0,-y),upper)):y
}

export const wildWater=`
  uniform float openSea;
  uniform vec4 sets[${localCount}],slopes[${localCount}],sizes[${localCount}];
  uniform int sweepCount;
  float windField(vec2 p,float edge){
    float shelf=1.-smoothstep(-55.,-5.,edge);
    float lee=sin(.029*p.x+.014*p.y+tideSeed+.87*sin(.019*p.y-.013*p.x));
    float sea=cos(.016*p.x-.024*p.y+.53*tideSeed+1.14*sin(.007*p.x+.01*p.y));
    return (.21+.79*shelf)*(.12+.88*smoothstep(-1.07,1.14,lee+.71*sea));
  }
  float seaHeight(vec2 p,float t,float edge,float e){
    float x=p.x,z=p.y;
    float a=.092*x+.048*z-1.052*t+tideSeed+1.37*sin(.015*z-.009*x+.127*t);
    float b=.042*x-.124*z+1.19*t+tideSeed*.79+1.46*cos(.022*x+.011*z-.24*t);
    float c=cos(a+.341*sin(b)),r=cos(b);
    float gain=smoothstep(-.46,.83,cos(.277*a+.435*b)+.43*sin(.016*x-.017*z-.49*t));
    float bias=cos(.177*x-.115*z-1.68*t+.48*sin(.052*z));
    float chop=.091*sin(.58*x-.32*z+1.97*t)+.066*cos(.39*x+.72*z-2.19*t)+.043*sin(1.215*x-.47*z+3.23*t);
    float face=max(0.,c+.06*r-.06),hi=face*face*face*face;
    float crest=(hi*hi*hi-.061)*(.52+1.54*gain);
    float height=(.73+.91*gain)*(c+.27*c*c-.126)+.81*r+.217*r*r-.111+crest;
    float chopY=.42*bias+.118*cos(2.*b+.69)+chop;
    float swell=(.14+.96*e)*height+(.21+.94*e)*chopY;
    float low=.061*sin(.191*x+.303*z-1.63*t)+.046*cos(.104*x-.159*z+1.81*t);
    return mix(low+(tideSeed>0.?1.:.41)*swell,waterline(p,t,edge),smoothstep(-21.,-.27,edge));
  }
  float shoaling(vec2 p,float t,float y,out float froth){
    froth=0.;
    for(int i=0;i<${localCount};i++){
      if(i>=sweepCount)break;
      vec4 c=sets[i],s=slopes[i],b=sizes[i];
      vec2 q=p-c.xy;
      float d=dot(q,c.zw),v=(q.y*c.z-q.x*c.w)*b.x;
      float u=d-s.x;
      if(abs(v)>40.||d< -46.||u>46.)continue;
      float tip=abs(d-s.x*.5)-s.x*.5;
      float k=1.-2.*smoothstep(.25,.74,d/s.x);
      float along=1.-smoothstep(-6.,21.,tip);
      float fall=mix(-47.,s.x+42.,b.y*(1.48-.48*b.y));
      if(s.w>0.){
        float r=abs(v)+.47*sin(.418*d-1.87*t+s.z)+.17*sin(.757*abs(v)+t);
        float lobe=smoothstep(s.y-.38,s.y+8.1,r)*(1.-smoothstep(12.,39.,r));
        float back=s.y*(.083+.213*smoothstep(-.21,.73,v*k*.11))*lobe*along;
        float lip=.181*s.y+.17*sin(t*1.64+s.z+.064*v);
        float kicker=lip*smoothstep(.36,6.41,tip)*(1.-smoothstep(6.41,17.3,tip))*(1.-smoothstep(5.,19.,abs(v)));
        float leading=smoothstep(-46.,-19.,d)*(1.-smoothstep(19.,46.,u));
        float weight=s.w*leading*(1.-smoothstep(15.,40.,abs(v)))*smoothstep(fall-23.,fall+9.,d);
        float floorY=.043*sin(p.x*.66-p.y*.44-2.4*t)+.061*sin(.32*p.y-.16*p.x+1.57*t)+.019;
        y=mix(y,floorY+kicker+back,weight);
        froth+=s.w*along*smoothstep(.67,.95,lobe)*(.043+.046*sin(.77*v+2.91*t));
        // The plunging end exhales a low fan across the outlet. The
        // widest part of the froth shows which end to avoid riding into.
        float plume=u+.76*sin(.81*v+2.29*t)+.52*sin(1.97*v-3.84*t+s.z);
        float jet=1.-smoothstep(2.1,15.,abs(v+1.12+.24*plume));
        float band=smoothstep(-8.,4.,plume)*(1.-smoothstep(8.,21.,plume));
        float foam=sin(1.52*u-5.72*t+.41*v)+.6*cos(.651*v-2.41*t);
        froth+=weight*jet*band*(.567+.129*foam);
      }
      // Invert the accelerating fall front to leave a wake at the
      // actual instant each patch of the lip hits the water.
      float eta=clamp((d+47.)/(s.x+89.),0.,1.);
      float age=b.z-b.w*(1.48-sqrt(2.1904-1.92*eta))/.96;
      if(b.z>0.&&age>-.1&&age<4.9){
        float front=-s.y*.417-age*(3.84-.36*age);
        float r=v-front+1.22*sin(.53*d-1.48*t+s.z)+.79*cos(d+.93*t);
        float lace=smoothstep(-5.8,-.43,r)*(1.-smoothstep(1.71,11.+1.26*age,r));
        float churn=smoothstep(-.1,.361,age)*(1.-smoothstep(.713,4.8,age));
        float wake=along*lace*churn;
        float trace=sin(2.43*d+t*3.29)+.72*cos(1.12*v-t*4.87)+.41*sin(.749*d-1.68*v-2.16*t);
        y+=.163*trace*wake;
        froth+=wake*(1.193+.126*trace);
      }
    }
    return y;
  }
`
