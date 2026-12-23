import { chartX, floorLevel, kicker, longSwell, pocket, surgeGLSL } from '../rush/field.ts'
import { oceanHeight, wildWater } from '../sea/water.ts'
import { mix, smooth } from '../core/math.ts'
import { wave, chop, swell, type SurfState } from '../levels/wave.ts'
import { beach, shoreGLSL } from './shore.ts'

const {sin,cos,abs}=Math
export const offAxis=(u:number)=>smooth(-5,-27,u)+smooth(14.6,50,u)
export function breakerGap(a:SurfState,s:number){
  return a.pass*(1-smooth(12,48,abs(s-a.s)))
}
// Offshore swells cross at a shallow angle. A sharpened third harmonic
// carries the white caps. The shelf attenuates the wave into a swash.
export function swellTrain(x:number,s:number,t:number){
  const phase=.176*x+.106*s-1.49*t+.46*sin(.062*s-.21*t)
  const broad=.55+.24*cos(.047*x-.061*s+.26*t)+.15*sin(.051*s+.13*t)
  const c=cos(phase)
  return broad*(c+.23*cos(phase*2)+.087*cos(phase*3))+.239*sin(.094*x-.173*s+t*1.26)
}
export function tideLevel(x:number,z:number,t:number,d:number){
  return .085*sin(d*1.17-2.13*t+.097*z-.04*x)+.071*sin(1.1*t+x*.11+z*.21)+.049
}
export function sampleSea(u:number,s:number,a:SurfState,t=a.time){
  const fade=a.ocean?a.reefBand:0
  if(fade>=1){
    const x=chartX(u)
    return {x,y:oceanHeight(x,-s,beach(x,-s),a,t)}
  }
  const open=offAxis(u)
  const x0=u>0?u-5.1:u
  const p=open<1?wave(u,s,t,a.tideOffset,breakerGap(a,s),a.reefBand):{x:x0,y:chop(u,s,t)}
  if(a.shoulder>.0001&&u>-5&&u<29){
    const effect=a.shoulder*(1-smooth(12,48,abs(s-a.s)))*smooth(-5,-1.18,u)*smooth(29,12.3,u)
    const h=3.21+.281*sin(.17*s-.75*t)+.162*sin(.48*s+t*1.61)
    const height=h*smooth(-2.83,12.08,u)*(1-smooth(12.31,32.62,u))
    const across=u+swell(s,t,a.reefBand)-1.13-3.29*smooth(-1.35,14.53,u)
    p.x=mix(p.x,across,effect)
    p.y=mix(p.y,height+chop(u,s,t),effect)
  }
  if(open){
    const x=p.x=mix(p.x,x0,open)
    const d=beach(x,-s)
    const wash=smooth(-19,-.27,d)
    const h=chop(u,s,t)*(u>0?1:.67)+swellTrain(x,s,t)+longSwell(x,s,t,a.tideSeed)*smooth(-19,-53,d)
    p.y=mix(p.y,mix(h,tideLevel(x,-s,t,d),wash),open)
  }
  if(fade>0){
    const x=chartX(u)
    p.x=mix(p.x,x,fade)
    p.y=mix(p.y,oceanHeight(x,-s,beach(x,-s),a,t),fade)
  }else if(a.swellUp>0){
    const x=chartX(u),weight=pocket(a,x,-s)
    p.x=mix(p.x,x,weight)
    p.y=mix(p.y,floorLevel(x,-s,t)+kicker(a,x,-s,t),weight)
  }
  return p
}
export const fromOffshore=(x:number)=>x>0?x+5.1:x

export const tideGLSL=`
  float waterline(vec2 p,float t,float d){
    return .085*sin(d*1.17-2.13*t+.097*p.y-.04*p.x)+.071*sin(1.1*t+p.x*.11+p.y*.21)+.049;
  }
`

// A shallow film of backwash climbs past the triangulated shoreline.
// Both surfaces evaluate the same world-space phase and broken edge.
export const swashGLSL=`
  uniform sampler2D bubbles;
  vec3 washAt(vec2 p,float height,float t,float shore){
    vec2 drift=vec2(.043,-.067)*t;
    vec2 flow=p+vec2(.031,.039)*sin(1.41*t+.083*p.x);
    vec2 uv=vec2(dot(flow,vec2(.861,.509)),dot(flow,vec2(-.509,.861)));
    float swirl=texture2D(bubbles,flow*.176+drift*.223).r;
    float lace=texture2D(bubbles,uv*.436+drift*.771+vec2(.041,.037)*swirl).r;
    float beads=texture2D(bubbles,p*1.139-drift*.41+vec2(lace,swirl)*.014).r;
    float breath=sin(.347*p.x+.267*p.y-2.01*t+.69*swirl);
    float gust=sin(.148*p.x-.421*p.y+1.31*t);
    float fringe=.047+.022*breath+.017*gust+.067*(swirl-.27)+.043*lace+.009*beads;
    float width=.071+.038*swirl+.027*gust;
    float d=fringe-height;
    float film=smoothstep(-.012,.013,d)*(1.-smoothstep(.025,.236,-height));
    float rim=1.-smoothstep(.001,.029+.013*swirl,abs(d));
    float back=1.-smoothstep(.012,width,abs(d));
    float seaLace=smoothstep(.15,.67,1.19*lace+.64*beads+.547*swirl);
    float veil=.091+.71*rim+.374*back+.38*seaLace+.41*beads;
    float retained=1.-smoothstep(.021,.079,abs(d-.139-.039*swirl));
    float foam=film*min(1.,(.22+.69*back+.27*retained+.21*seaLace)*veil);
    float damp=1.-smoothstep(.045,.173,height-.039*gust-.067*swirl-.012*lace);
    return vec3(film,foam,damp)*(1.-smoothstep(1.47,3.24,shore));
  }
  vec3 wetSand(vec3 base,vec3 swash,float night,float height){
    float translucence=(1.-smoothstep(.012,.128,abs(height)))*swash.x;
    vec3 tint=mix(vec3(.504,.397,.34),vec3(.026,.087,.129),night);
    return mix(base,tint*(.927+.21*swash.y),translucence*.957);
  }
  vec3 frothAt(float night,float intensity){
    vec3 sunlit=vec3(1.12,1.055,1.089)*(.748+.527*intensity);
    vec3 luminous=vec3(.036,.397,.642)+vec3(.051,.58,.913)*intensity;
    return mix(sunlit,luminous,night);
  }
`
export const openField=`
  ${surgeGLSL}
  ${shoreGLSL}
  uniform float shoulder;
  float freeMix(float u){
    return 1.-smoothstep(-27.,-5.,u)+smoothstep(14.6,50.,u);
  }
  float train(vec2 p,float t){
    float phase=.176*p.x+.106*p.y-1.49*t+.46*sin(.062*p.y-.21*t);
    float broad=.55+.24*cos(.047*p.x-.061*p.y+.26*t)+.15*sin(.051*p.y+.13*t);
    return broad*(cos(phase)+.23*cos(phase*2.)+.087*cos(phase*3.))+.239*sin(.094*p.x-.173*p.y+t*1.26);
  }
  ${tideGLSL}
  ${wildWater}
  vec3 regional(float u,float z,float t,out float edge,out vec2 sea){
    vec2 xz=vec2(chartX(u),z);
    edge=beachDistance(xz);
    float energy=windField(xz,edge),froth;
    float h=shoaling(xz,t,seaHeight(xz,t,edge,energy),froth);
    sea=vec2(energy,froth);
    return vec3(xz.x,h,z);
  }
  vec3 shoalFull(vec3 p,float u,float t,out float edge,out vec2 sea){
    sea=vec2(0.);
    if(openSea>=1.)return regional(u,p.z,t,edge,sea);
    float m=freeMix(u);
    edge=-75.;
    if(shoulder>.0001&&u>-5.&&u<29.){
      float s=-p.z;
      float f=shoulder*(1.-smoothstep(12.,48.,abs(s-channel.x)))*smoothstep(-5.,-1.18,u)*(1.-smoothstep(12.3,29.,u));
      float h=3.21+.281*sin(.17*s-.75*t)+.162*sin(.48*s+t*1.61);
      float height=h*smoothstep(-2.83,12.08,u)*(1.-smoothstep(12.31,32.62,u));
      float across=u+swell(s,t)-1.13-3.29*smoothstep(-1.35,14.53,u);
      p.xy=mix(p.xy,vec2(across,height+rise(u,s,t)),f);
    }
    if(m>0.){
      p.x=mix(p.x,u>0.?u-5.1:u,m);
      edge=beachDistance(p.xz);
      float h=rise(u,-p.z,t)*(u>0.?1.:.67)+train(vec2(p.x,-p.z),t);
      if(tideSeed>0.)h+=longSwell(p.xz,t)*(1.-smoothstep(-53.,-19.,edge));
      p.y=mix(p.y,mix(h,waterline(p.xz,t,edge),smoothstep(-19.,-.27,edge)),m);
    }
    if(openSea>0.){
      vec3 outer=regional(u,p.z,t,edge,sea);
      return mix(p,outer,openSea);
    }
    if(rollSize.w>0.){
      vec2 base=vec2(chartX(u),p.z);
      p.xy=mix(p.xy,vec2(base.x,tideFloor(base,t)),pocketAt(base));
    }
    return p;
  }
  vec3 shoal(vec3 p,float u,float t,out float edge){
    vec2 sea;
    return shoalFull(p,u,t,edge,sea);
  }
`
