import * as T from 'three'
import type { SurfState } from '../levels/wave'
import { nearestLight } from '../sea/gates.ts'
import { sampleSea } from '../cove/water.ts'
import { chartU } from '../rush/field.ts'
import { swell } from '../levels/wave'
import { mix, rng, smooth, TAU } from '../core/math'

export type LightMode='passage'|'sunset'|'moonlight'
const peaks=[1,3,5]
const distanceAt=(peak:number,t:number)=>(peak*TAU+Math.PI*.5+.58+.057*t)/.037

// Extend the travelling sequence through the open sea in both directions.
// Portals are spaced two whole wave periods apart.
export function nearestPassage(s:number,t:number){
  const count=(s*.037-.057*t-.58-Math.PI*.5)/TAU
  return distanceAt(2*Math.round((count-1)/2)+1,t)
}
const within=(u:number)=>u>=-1.78&&u<=3.36
const drift=.057/.037

// A passage moves with a particular breaker. The decision is taken at the
// board, not at the follow camera. Missing it leaves this sea unchanged.
export class Passage {
  readonly plane=new T.Vector4()
  readonly light=new T.Vector4()
  readonly hinge=new T.Vector2(0,1)
  readonly uniforms={gateAxis:{value:this.hinge},opening:{value:this.plane},realms:{value:this.light}}
  mode:LightMode='passage'
  crosses=0
  private visited=0
  private current=0
  private beforeS=0
  private beforeT=0
  private beforeU=0
  private charted=false
  private aft=false
  private prior=0
  private crossed=false
  private frame=-1
  private index=0
  private realm:LightMode='passage'
  private ring?:T.Group
  reset(mode=this.mode){
    this.hinge.set(0,1)
    this.mode=this.realm=mode
    this.visited=this.index=this.crosses=0
    this.prior=this.current=mode==='moonlight'?1:0
    this.crossed=this.aft=this.charted=false
    this.frame=-1
  }
  advance(a:SurfState) {
    if(this.realm!==this.mode||a.time<this.frame)this.reset()
    if(this.mode!=='passage')return false
    this.frame=a.time
    const t=a.time-a.tideOffset
    if(a.free&&a.ocean){
      const {x,z,gate:{nx,nz}}=nearestLight(a.x,a.z)
      const dx=a.x-x,dz=a.z-z
      const now=dx*nx+dz*nz,was=(this.beforeU-x)*nx+(-this.beforeS-z)*nz
      this.aft=now<=0
      const hit=this.charted&&this.aft!==(was<=0)
      const k=hit?was/(was-now):0
      const across=mix(this.beforeU-x,dx,k)*nz-mix(-this.beforeS-z,dz,k)*nx
      this.beforeS=a.s;this.beforeT=t;this.beforeU=a.x;this.charted=true
      if(!hit||Math.abs(across)>4.03)return false
      this.current=1-this.current;this.crosses++
      return true
    }
    if(a.free){
      const distance=nearestPassage(a.s,t)-a.s
      const previous=distance+a.s-this.beforeS-(t-this.beforeT)*drift
      this.aft=distance<=0
      const moved=this.charted&&this.aft!==(previous<=0)
      const through=moved&&within(mix(this.beforeU,a.u,previous/(previous-distance)))
      this.charted=true
      this.beforeS=a.s;this.beforeT=t;this.beforeU=a.u
      if(!through)return false
      this.current=1-this.current
      this.crosses++
      return true
    }
    this.charted=true
    this.beforeS=a.s;this.beforeT=t;this.beforeU=a.u
    while(this.index<peaks.length){
      const s=distanceAt(peaks[this.index],a.time-a.tideOffset)
      if(a.s<s)return false
      const centered=a.u>=-1.78
      this.prior=this.current
      this.visited=this.index++
      this.crossed=centered
      if(centered){
        this.current=1-this.current
        this.crosses++
        return true
      }
    }
    return false
  }
  present(a:SurfState) {
    if(this.mode!==this.realm)this.reset()
    if(a.free&&a.ocean&&this.mode==='passage'){
      const {x,z,gate:{nx,nz},distance}=nearestLight(a.x,a.z)
      const d=(a.x-x)*nx+(a.z-z)*nz
      const v=Math.abs((a.x-x)*nz-(a.z-z)*nx)
      const centered=smooth(5.87,3.49,v),near=Math.abs(d)
      const through=v<4.03&&near<13
      const lower=through&&this.aft?1-this.current:this.current
      const cover=smooth(95,39,distance)*mix(centered,1,smooth(2.7,14.2,near))
      const expand=1.46+centered*.46*smooth(8.2,1.56,near)
      const height=cover?sampleSea(chartU(x),-z,a).y:0
      this.plane.set(x,2.53+height*.52,z,expand)
      this.hinge.set(nx,nz)
      this.light.set(lower,cover,through?1:0,through?mix(lower,1-lower,smooth(2.16,-2.16,d)):this.current)
      this.place()
      return
    }
    this.hinge.set(0,1)
    if(a.free&&this.mode==='passage'){
      const s=nearestPassage(a.s,a.time-a.tideOffset),d=s-a.s
      const near=Math.abs(d)
      const centered=smooth(-2.79,-1.43,a.u)*smooth(4.44,2.97,a.u)
      const cover=smooth(63,23,near)*smooth(109,44,Math.abs(a.u))*mix(centered,1,smooth(2.2,10.2,near))
      const expand=1+centered*.62*smooth(7.2,1.56,near)
      const linked=within(a.u)&&near<12
      // Until the lens itself crosses, the area outside the aperture
      // retains the sky on the viewer's side of the water.
      const lower=linked&&this.aft?1-this.current:this.current
      const light=linked?mix(lower,1-lower,smooth(1.92,-1.92,d)):this.current
      this.plane.set(swell(s,a.time,a.reefBand)-.93,2.099+.077*Math.sin(a.time*.84),-s,expand)
      this.light.set(lower,cover,linked?1:0,light)
      this.place()
      return
    }
    const aft=this.index>this.visited&&a.s-distanceAt(peaks[this.visited],a.time-a.tideOffset)<67
    const i=aft?this.visited:this.index
    const before=aft?this.prior:this.current
    const on=this.mode==='passage'&&i<peaks.length
    const s=on?distanceAt(peaks[i],a.time-a.tideOffset):a.s+150
    const ds=s-a.s
    const pass=aft?(this.crossed?1:0):smooth(-2.71,-1.29,a.u)
    const active=on?smooth(61,24,ds)*smooth(-51,-15,ds):0
    const cover=active*mix(1,pass,smooth(9.8,2.2,ds))
    const expand=1+pass*.62*smooth(7.2,1.56,Math.abs(ds))
    this.plane.set(swell(s,a.time,a.reefBand)-.93,2.099+.077*Math.sin(a.time*.84),-s,expand)
    const light=mix(before,1-before,smooth(1.8,-2.25,ds)*cover)
    this.light.set(before,cover,aft&&this.crossed?1:0,aft&&this.crossed?mix(before,this.current,smooth(1.64,-2.12,ds)):light)
    // Once the pass is behind the camera the local illumination stays
    // in the new realm even while the receding entrance dissolves.
    if(!on)this.light.set(this.current,0,0,this.current)
    this.place()
  }
  recall(plane:T.Vector4,light:T.Vector4,hinge?:T.Vector2){
    // Preserve only the appearance. Visiting a photo must never count
    // as passing through a gate or change the pending decision.
    if(hinge)this.hinge.copy(hinge)
    this.plane.copy(plane)
    this.light.copy(light)
    this.place()
  }
  private place(){
    if(this.ring){
      const {x,y,z,w}=this.plane
      this.ring.visible=this.light.y>.001
      this.ring.position.set(x,y,z)
      this.ring.rotation.y=Math.atan2(this.hinge.x,this.hinge.y)
      this.ring.scale.set(3.14*w,2.573*w,1)
    }
  }
  attach(scene:T.Scene,uniforms:Record<string,T.IUniform>){
    const ring=this.ring=new T.Group()
    scene.add(ring)
    const geo=new T.PlaneGeometry(2.67,2.67)
    const glow=new T.Mesh(geo,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      side:T.DoubleSide,forceSinglePass:true,uniforms,
      vertexShader:`
        varying vec2 p;
        void main(){
          p=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying vec2 p;
        ${portalGLSL}
        void main(){
          float a=atan(p.y,p.x),r=length(p);
          float d=r-aperture(p);
          float t=clockTime;
          float lace=.72+.19*sin(71.*a+3.4*t)+.09*sin(47.*a-9.*t);
          float arc=.5+.5*cos(2.*a+.69*t);
          float v=abs(d);
          float w=.031*sin(8.*a+t*3.)+.018*sin(23.*a+2.1*t);
          float silk=.19*exp(-abs(d+w)*84.)+.29*exp(-abs(d-w*.54-.018)*137.);
          float l=exp(-v*245.)*(1.74+.6*arc)+.72*exp(-v*54.)+.23*exp(-v*13.)+silk;
          vec3 amber=vec3(2.99,1.23,.305);
          vec3 foam=vec3(.261,1.664,2.156);
          vec3 rim=mix(amber,foam,.192+.73*arc);
          vec3 c=rim*l*lace+vec3(1.7)*exp(-v*262.);
          float fade=realms.y*smoothstep(.45,1.68,abs(cameraPosition.z-opening.z));
          gl_FragColor=vec4(c,fade);
          #include <colorspace_fragment>
        }
      `
    }))
    glow.renderOrder=6;ring.add(glow)
    const sparks=new T.BufferGeometry()
    const r=rng(8793)
    sparks.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:4308},r),3))
    const pixels={value:1}
    const beads=new T.Points(sparks,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{...uniforms,pixels},
      vertexShader:`
        ${portalGLSL}
        uniform float pixels;
        varying vec3 light;
        void main(){
          float q=fract(position.y+clockTime*(.36+.32*position.z));
          float a=position.x*6.283185+clockTime*.58+q*.35;
          vec2 n=vec2(cos(a),sin(a));
          vec2 p=n*(aperture(n)+q*q*(.027+.183*position.z));
          vec4 eye=modelViewMatrix*vec4(p,(q-.5)*.47,1.);
          gl_Position=projectionMatrix*eye;
          gl_PointSize=clamp(pixels*(.002+.015*position.z*position.z)/max(.3,-eye.z),1.,17.);
          light=mix(vec3(1.5,.849,.36),vec3(.29,1.41,2.8),.5+.5*cos(2.*a+clockTime*.69));
          light*=3.6*realms.y*sin(q*3.14159)*smoothstep(.6,1.74,-eye.z);
        }
      `,
      fragmentShader:`
        varying vec3 light;
        void main(){
          vec2 v=gl_PointCoord-.5;
          gl_FragColor=vec4(light,exp(-dot(v,v)*19.));
          #include <colorspace_fragment>
        }
      `
    }))
    beads.frustumCulled=false
    glow.frustumCulled=false
    beads.renderOrder=7
    beads.onBeforeRender=r=>{pixels.value=r.domElement.height*.5}
    ring.add(beads)
  }
}

// All world-space surfaces test the same camera ray against the same
// moving plane. The water visible through the opening remains interactive
// and reflects the new sky before the board actually crosses.
export const portalGLSL=`
  uniform vec4 opening,realms;
  uniform vec2 gateAxis;
  uniform float clockTime;
  float aperture(vec2 p){
    float a=atan(p.y,p.x),t=clockTime;
    return .97+.012*sin(5.*a+t*.87)+.006*sin(19.*a-2.1*t)+.002*sin(43.*a+4.8*t);
  }
  float nightAt(vec3 p){
    float d=dot(cameraPosition.xz-opening.xz,gateAxis);
    float onFarSide=step(d,0.)*realms.z;
    float observer=abs(realms.x-onFarSide);
    if(realms.y<.0001)return observer;
    vec3 dir=p-cameraPosition;
    float u=-d/(dot(dir.xz,gateAxis)+1.e-7);
    if(u<=0.)return observer;
    // Blend the illumination over a short stretch of water along the
    // aperture, leaving the distant view and its rim sharply defined.
    float depth=sign(d)*dot(opening.xz-p.xz,gateAxis);
    float bleed=1.55*smoothstep(.04,2.8,abs(d));
    if(depth< -bleed)return observer;
    vec3 here=cameraPosition+min(1.,u)*dir-opening.xyz;
    vec2 uv=vec2(dot(here.xz,vec2(gateAxis.y,-gateAxis.x)),here.y)/(vec2(3.14,2.573)*opening.w);
    float boundary=length(uv)-aperture(uv);
    float value=(1.-smoothstep(-.009,.013,boundary))*realms.y*smoothstep(-bleed-.0001,bleed+.0001,depth);
    return mix(observer,1.-observer,value);
  }
`
