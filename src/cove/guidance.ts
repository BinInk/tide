import * as T from 'three'
import { mix, smooth, rng } from '../core/math'
import type { SurfState } from '../levels/wave'
import { ground } from './shore'
import { fromOffshore, sampleSea } from './water'

const samples=35
// The leading sparks live in the same arc-length coordinates as the
// rider. This lets them climb a breaker and skim the actual grass, even
// as the island or the camera passes behind the player.
export class Guidance {
  private line=Array.from({length:samples},()=>new T.Vector3())
  private motion=new T.Vector4()
  private points
  constructor(scene:T.Scene){
    const r=rng(35083)
    const g=new T.BufferGeometry()
    const seed=new Float32Array(4*557)
    for(let i=0;i<seed.length;i+=4){
      seed[i]=r();seed[i+1]=r();seed[i+2]=r();seed[i+3]=r()
    }
    g.setAttribute('position',new T.Float32BufferAttribute(seed.length/4*3,3))
    g.setAttribute('salt',new T.Float32BufferAttribute(seed,4))
    const pixels={value:1}
    const material=new T.ShaderMaterial({
      uniforms:{curve:{value:this.line},drift:{value:this.motion},pixels},
      depthWrite:false,transparent:true,blending:T.AdditiveBlending,
      vertexShader:`
        attribute vec4 salt;
        uniform vec3 curve[${samples}];
        uniform vec4 drift;
        uniform float pixels;
        varying vec4 sparkle;
        void main(){
          float t=drift.y;
          float f=fract(salt.x+t*(.237+.031*salt.z));
          float id=f*${(samples-1).toFixed(1)};
          int k=int(floor(id));
          vec3 a=curve[k],b=curve[k+1];
          vec3 p=mix(a,b,fract(id));
          vec2 across=normalize(vec2(b.z-a.z,a.x-b.x)+vec2(.00001));
          float angle=f*21.+salt.y*6.283+t*1.67;
          float dist=f*drift.x;
          float lead=smoothstep(.0,.307,f);
          float fray=salt.w*salt.w;
          p.xz+=across*((.194+.121*lead)*sin(1.181*dist-3.75*t)+(.083+.68*fray)*sin(angle));
          p.y+=.27+.631*fray+.114*cos(angle)+.103*sin(1.315*dist-t*3.83);
          vec4 eye=viewMatrix*vec4(p,1.);
          float pulse=.5+.5*cos(dist*1.495-6.73*t);
          float flicker=.736+.264*sin(12.66*salt.x+4.26*t);
          float extent=smoothstep(.0,.209,f)*(1.-smoothstep(.811,1.,f))*drift.z;
          float gleam=pow(salt.z,5.);
          float size=.026+.067*gleam+.039*pulse;
          gl_PointSize=clamp(pixels*size/max(.1,-eye.z),1.14,32.);
          gl_Position=projectionMatrix*eye;
          vec3 amber=mix(vec3(2.18,.941,.132),vec3(2.69,2.039,.824),gleam);
          vec3 aqua=mix(vec3(.178,1.543,2.339),vec3(.84,1.91,2.241),gleam);
          vec3 color=mix(amber,aqua,max(drift.w,smoothstep(.79,1.,salt.y)));
          sparkle=vec4(color,extent*flicker*(.24+.53*pulse+.4*gleam)*smoothstep(.3,1.6,-eye.z));
        }
      `,
      fragmentShader:`
        varying vec4 sparkle;
        void main(){
          vec2 p=gl_PointCoord-.5;
          float d=dot(p,p);
          float star=exp(-29.*abs(p.x)-4.6*abs(p.y))+exp(-29.*abs(p.y)-4.6*abs(p.x));
          gl_FragColor=vec4(sparkle.rgb,sparkle.a*(exp(-24.*d)+.128*star));
          #include <colorspace_fragment>
        }
      `
    })
    this.points=new T.Points(g,material)
    this.points.frustumCulled=false
    this.points.renderOrder=6
    this.points.onBeforeRender=r=>{pixels.value=r.domElement.height}
    scene.add(this.points)
  }
  show(a:SurfState){
    const du=fromOffshore(a.destinationX)-a.u
    const ds=-a.destinationZ-a.s
    const d=Math.hypot(du,ds)
    const active=a.hunt>.5&&Math.abs(a.outcome)<.5&&d>2.56
    this.points.visible=active
    if(!active)return
    const length=Math.min(d-1.2,mix(28.5,17.3,a.land))
    const light=smooth(0,.662,a.duration)*smooth(2.56,5.5,d)*(1-smooth(.84,1,a.pulse))
    this.motion.set(length,a.time,light,a.collection>2.5?1:0)
    for(let i=0;i<samples;i++){
      const f=(1.06+(length-1.06)*i/(samples-1))/d
      const s=a.s+ds*f
      const {x,y}=sampleSea(a.u+du*f,s,a)
      const floor=ground(x,-s)
      this.line[i].set(x,Math.max(floor+.219,y),-s)
    }
  }
}
