import * as T from 'three'
import { rng, smooth } from '../core/math'
import type { SurfState } from '../levels/wave'

// Threads of spray catch up with the rider just before the guardian. The
// same particles separate into two arcs around a successful vault, curl
// into mist on contact, or open out like a flower at the moon gate.
export class Filament {
  private readonly pose=new T.Vector4()
  private readonly tide=new T.Vector4()
  private readonly points
  constructor(scene:T.Scene){
    const g=new T.BufferGeometry()
    const n=2084,r=rng(43572)
    g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:3*n},r),3))
    g.setAttribute('drop',new T.Float32BufferAttribute(Float32Array.from({length:2*n},r),2))
    const pixels={value:1}
    const points=this.points=new T.Points(g,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{state:{value:this.pose},ribbon:{value:this.tide},pixels},
      vertexShader:`
        uniform vec4 state,ribbon;
        uniform float pixels;
        attribute vec2 drop;
        varying vec3 color;
        varying float glitter;
        void main(){
          float t=state.x,pressure=state.y,success=state.z,age=state.w;
          float f=fract(position.x+t*(.431+.126*position.y));
          float signX=position.z>.5?1.:-1.;
          float d=fract(position.z*2.);
          float twist=f*4.12+t*2.39+signX;
          float spread=drop.x*drop.x;
          float ahead=1.38*f;
          vec3 p;
          float a=pressure*pow(f,.766);
          float sparkle=smoothstep(.863,.993,position.y);
          float width=.024+.064*drop.y*drop.y+.211*sparkle;
          if(abs(success)<.5){
            float reach=mix(3.11,.89,pressure);
            float peel=1.-ribbon.z;
            p.x=signX*(reach+.732*spread+.35*sin(twist)+1.863*ribbon.z);
            p.y=.127+f*f*(.51+spread)+.201*cos(twist)+ribbon.z*(.66+d);
            p.z=mix(4.57,-1.49,f)+.61*d;
            a*=.46*(1.-smoothstep(.67,1.,f));
            a+=.646*ribbon.z*sin(3.14159*f);
            a*=1.-smoothstep(.29,.87,position.y)*peel;
          }else{
            float bloom=smoothstep(.0,1.78,age);
            float angle=position.x*6.2832+signX*1.69*bloom+spread*.56;
            float petal=.19*cos(5.*angle+1.38*bloom);
            float radius=.73+spread*.831+bloom*(4.13+petal+spread);
            if(success<0.){
              angle+=age*2.189;
              radius=1.37+.526*spread-.673*sin(bloom*3.14159)+1.11*bloom;
            }
            p=vec3(radius*sin(angle),.113+.77*d+(.74+2.75*position.y)*bloom,radius*cos(angle));
            a=smoothstep(.0,.162,age)*(1.-smoothstep(.45,2.28,age));
            width*=1.+.426*bloom;
          }
          vec3 world=(modelMatrix*vec4(p,1.)).xyz;
          vec4 view=viewMatrix*vec4(world,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(pixels*width/max(.1,-view.z),1.,86.);
          glitter=sparkle;
          vec3 glacial=mix(vec3(.155,1.18,1.571),vec3(.763,1.292,2.13),drop.y);
          vec3 gold=mix(vec3(2.64,.764,.126),vec3(2.119,1.712,.576),drop.y);
          color=mix(glacial,gold,max(.84*ribbon.z,step(.5,success)*smoothstep(.17,.57,drop.x)));
          color*=a*(.54+.36*sin(3.73*t+position.y*13.27)+.29*d)*smoothstep(.641,1.46,-view.z);
          if(a<.003)gl_Position=vec4(2.,2.,2.,1.);
        }
      `,
      fragmentShader:`
        varying vec3 color;
        varying float glitter;
        void main(){
          vec2 q=gl_PointCoord-.5;
          float d=dot(q,q);
          float k=exp(-26.*d)*.84;
          k=mix(k,.087*exp(-12.*d)+.65*exp(-156.*d),glitter);
          gl_FragColor=vec4(color,k);
          #include <colorspace_fragment>
        }
      `
    }))
    points.renderOrder=8;points.frustumCulled=false
    points.onBeforeRender=r=>{pixels.value=r.domElement.height}
    scene.add(points)
  }
  show(a:SurfState){
    const p=this.points
    const danger=smooth(.327,.892,a.threat)
    p.visible=!!a.hunt&&a.resolve<2.3&&(danger>.003||!!a.outcome||a.escape>.001)
    if(!p.visible)return
    p.position.set(a.x,a.ground,a.z)
    p.rotation.y=-a.yaw
    this.pose.set(a.time,danger,a.outcome,a.resolve)
    this.tide.set(a.x,a.z,Math.sin(a.escape*Math.PI),a.charge)
  }
}
