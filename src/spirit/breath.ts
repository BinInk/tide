import * as T from 'three'
import { rng } from '../core/math'
import type { SurfState } from '../levels/wave'
import type { Still } from '../tide/history'
import { bend } from './skin'

// Store emission points along the real path. Foam left at a turn should
// continue its own flight, even as the spirit suddenly changes direction.
const vertex=`
  ${bend}
  uniform vec4 past[40];
  uniform float fraction;
  attribute vec4 seed;
  attribute vec3 waterDrop;
  varying vec4 source;
  varying vec3 shades;
  varying vec2 uvp;
  vec4 positionAt(float age){
    float f=max(.0,age*24.-fraction);
    int i=int(min(f,38.));
    return mix(past[i],past[i+1],fract(f));
  }
  void main(){
    float t=glide.x;
    float mist=billow.x,alive=billow.y;
    float side=seed.w<.5?-1.:1.;
    float angle=6.283185*waterDrop.y;
    float id=float(gl_InstanceID);
    bool vapor=id>3799.;
    bool fine=id<2570.;
    bool comet=id>4479.;
    bool foam=!vapor&&id>=2970.;
    float life=vapor?.63+.917*seed.y:.434+.643*seed.z;
    float f=fract(t/life+seed.x);
    float age=life*f;
    float strength=alive*smoothstep(.02,.197,f)*(1.-smoothstep(.287,1.,f));
    vec4 loc=positionAt(age);
    float radius=0.;
    float height=0.;
    vec3 p;
    vec2 delta=position.xy;
    if(vapor){
      // Spiral filaments cling to the back of the whale, then separate
      // into pale blue banks of spray when the wave reaches land.
      float width=mix(1.,.56,mist);
      float z=(.387+seed.z*11.47)*width;
      float dist=width*(1.28+1.34*f+.87*waterDrop.z);
      float k=angle+side*(f*1.236+sin(1.51*t+seed.y*5.14)*.671);
      float along=z+sin(z*.521+t*.886)*f*.836;
      float sideways=dist*cos(k)+side*pow(f,1.37)*1.098;
      vec2 u=vec2(sin(loc.w),-cos(loc.w));
      vec2 right=vec2(-u.y,u.x);
      vec2 xz=loc.xz-u*along+right*sideways;
      float lift=sin(k)*dist*.72+f*(.734+1.6*waterDrop.x)-.28;
      p=vec3(xz.x,loc.y+lift,xz.y);
      if(comet){
        strength*=.971;
        radius=.009+.046*pow(waterDrop.x,4.);
        strength*=.519+.481*sin(f*8.71+seed.z*4.11);
      }else{
        strength*=.036+.127*mist;
        radius=(.341+waterDrop.x*1.19+f*.459)*width;
      }
      strength*=mix(.19,1.,mist);
      strength*=smoothstep(-.081,.573,p.y);
      strength*=smoothstep(.09,.719,glide.y+mist+seed.x*.44);
    }else if(id>2369.&&id<2970.){
      // Rain shedding from the bending tips of the two pectoral fins.
      float u=.376+.619*seed.z;
      float v=.73+.271*waterDrop.x;
      float x=side*(1.49+6.82*(sin(u*1.521)-.062*v*pow(1.-u,.71)));
      float z=3.074+.81*u+u*u*5.76+v*4.76*pow(1.001-u,.586)*(.947+.28*sin(u*3.71));
      vec3 local=vec3(x,-.093+.479*sin(u*3.14159)-.293*u+.629*pow(u,5.)+.131*sin(v*3.14159)-.43*v,z);
      p=(modelMatrix*vec4(spiritPoint(local,u,3.),1.)).xyz;
      float dropAge=.8*f;
      p.y-=dropAge*(.704+6.87*dropAge);
      p.xz+=vec2(-sin(loc.w),cos(loc.w))*4.31*dropAge;
      p.xz+=vec2(cos(angle),sin(angle))*f*.378;
      strength*=(1.-mist)*smoothstep(0.,1.13,p.y);
      radius=.013+.038*waterDrop.z*waterDrop.z;
      delta.y*=1.+1.89*f;
    }else{
      float surge=.762+glide.y*.49+.617*glide.w;
      float z=.029+pow(seed.y,1.84)*12.18;
      float keel=smoothstep(0.,2.36,z)*(1.-smoothstep(4.,15.,z));
      float width=(.56+1.43*keel)+(.327*waterDrop.y-.196);
      float eject=(1.416+4.27*seed.x)*age*surge;
      float lateral=side*(width+eject);
      vec2 u=vec2(sin(loc.w),-cos(loc.w));
      vec2 right=vec2(-u.y,u.x);
      vec2 xz=loc.xz+right*lateral-u*(z-age*2.3);
      float y=.074+(1.16+waterDrop.x*4.677)*age*surge-5.681*age*age;
      p=vec3(xz.x,y,xz.y);
      height=y;
      strength*=(1.-mist)*(1.-smoothstep(.71,2.87,loc.y-.139*z));
      strength*=smoothstep(-.173,.287,y);
      if(foam){
        radius=.093+waterDrop.z*.384+.14*age;
        strength*=.357*(.77+.43*waterDrop.y);
      }else{
        radius=.0061+.037*pow(waterDrop.z,3.);
        strength*=1.18;
        delta.y*=1.+.451*(1.-f);
      }
    }
    vec4 center=viewMatrix*vec4(p,1.);
    strength*=smoothstep(.513,2.83,-center.z);
    float w=cos(angle+t*.433);
    float h=sin(angle+t*.433);
    if(!fine)delta=mat2(w,h,-h,w)*delta;
    center.xy+=delta*radius;
    gl_Position=projectionMatrix*center;
    if(strength<.001)gl_Position=vec4(2.,2.,2.,1.);
    uvp=position.xy;
    source=vec4(strength,f,seed.x,comet?3.:vapor?2.:foam?1.:0.);
    shades=vec3(seed.z,waterDrop.x,height);
  }
`
const fragment=`
  uniform vec4 realms;
  uniform sampler2D ripples,foamMap;
  varying vec4 source;
  varying vec3 shades;
  varying vec2 uvp;
  void main(){
    float d=dot(uvp,uvp);
    if(d>1.)discard;
    float a=source.x,q=source.y,u=source.z,style=source.w;
    float night=realms.w;
    vec3 c;
    if(style<.5){
      float glint=pow(1.-d,7.);
      c=mix(vec3(.947,1.37,1.61),vec3(2.06,1.714,1.381),shades.y);
      c+=vec3(.919,1.43,1.371)*glint;
      c*=mix(vec3(1.),vec3(.068,.579,1.027),night);
      a*=1.-smoothstep(.07,1.,d);
    }else if(style>2.5){
      float core=exp(-13.*d);
      c=mix(vec3(.141,2.38,3.11),vec3(3.16,1.717,.437),smoothstep(.631,.73,shades.x));
      a*=core+.174*(1.-smoothstep(.034,1.,d));
    }else{
      vec2 uv=uvp*.176+vec2(u-.043*q,shades.x-.057*q);
      vec4 ripple=texture2D(ripples,uv);
      float foam=texture2D(foamMap,uv+ripple.rg*.037).r;
      float noise=.46*ripple.b+.284*ripple.a+.667*foam;
      float fall=1.-smoothstep(.067,1.,d);
      if(style<1.5){
        c=mix(vec3(.61,.889,1.04),vec3(1.424,1.27,.996),shades.x);
        c*=mix(vec3(1.),vec3(.134,.451,.917),night);
        a*=fall*(.28+noise);
      }else{
        c=mix(vec3(.127,.591,.937),vec3(.941,1.516,1.686),shades.y);
        c*=mix(vec3(1.),vec3(.34,.71,1.09),night);
        a*=fall*(.38+1.13*noise);
      }
    }
    gl_FragColor=vec4(c,min(1.,a));
    #include <colorspace_fragment>
  }
`

export class Breath {
  private readonly trace=new Float32Array(40*4)
  private readonly time={value:0}
  private last=-1
  constructor(parent:T.Group,uniforms:Record<string,T.IUniform>){
    const g=new T.InstancedBufferGeometry()
    const r=rng(472431)
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
    g.setIndex([0,1,2,1,3,2])
    const count=5172
    g.instanceCount=count
    g.setAttribute('seed',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},r),4))
    g.setAttribute('waterDrop',new T.InstancedBufferAttribute(Float32Array.from({length:count*3},r),3))
    const sheet=new T.Mesh(g,new T.ShaderMaterial({
      uniforms:{...uniforms,past:{value:this.trace},fraction:this.time},
      vertexShader:vertex,fragmentShader:fragment,
      depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true
    }))
    sheet.frustumCulled=false;sheet.renderOrder=5;parent.add(sheet)
  }
  private point(a:SurfState,offset:number){
    const p=this.trace
    p[offset]=a.beastX;p[offset+1]=a.beastY;p[offset+2]=a.beastZ;p[offset+3]=a.beastYaw
  }
  step(a:SurfState){
    if(!a.hunt){this.last=-1;return}
    const tick=Math.floor(a.time*24)
    if(this.last<0||tick<this.last||a.duration<.017){
      for(let i=0;i<this.trace.length;i+=4)this.point(a,i)
    }else if(tick>this.last){
      this.trace.copyWithin(4,0,this.trace.length-4)
      this.point(a,0)
    }
    this.last=tick
  }
  remember(frame:Still){frame.wisp.set(this.trace)}
  restore(frame:Still){this.trace.set(frame.wisp)}
  show(a:SurfState){this.time.value=a.time*24%1}
}

