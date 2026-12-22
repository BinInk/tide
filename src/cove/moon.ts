import * as T from 'three'
import type { SurfState } from '../levels/wave'
import { group, v3 } from '../world/graphics'
import { mix, smooth, TAU, rng } from '../core/math'
import { Guidance } from './guidance'
import { maritime } from './atmosphere'
import { islands, ground, pearl, portal, sandbar, type Island } from './shore'

const {sin,cos,pow,PI,max,abs}=Math
type Uniforms=Record<string,T.IUniform>
type Vec=T.Vector3

// Two tapering arcs grow out of the island, enclosing a walkable opening.
// Inlays, individually cut blocks and translucent stone share one palette.
class Sculpt {
  p:number[]=[]
  uvw:number[]=[]
  ids:number[]=[]
  surface(id:number,n:number,k:number,point:(u:number,f:number)=>Vec){
    const head=this.p.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<=k;j++){
      const u=i/n,f=j/k
      point(u,f).toArray(this.p,this.p.length)
      this.uvw.push(u,f,id)
      if(i<n&&j<k){
        const a=head+i*(k+1)+j,b=a+k+1
        this.ids.push(a,b,a+1,a+1,b,b+1)
      }
    }
  }
  shape(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('ornament',new T.Float32BufferAttribute(this.uvw,3))
    g.setIndex(this.ids);g.computeVertexNormals()
    return g
  }
}
function moonStone(){
  const m=new Sculpt()
  for(const side of [-1,1]){
    const sector=(u:number)=>mix(-.901,1.399,u)
    const width=(u:number)=>.411*(1.-smooth(.26,1.14,u))+.187*(1-smooth(.816,1,u))
    const globe=(a:number,r:number,z:number)=>v3(cos(a)*r*side,sin(a)*r,z)
    m.surface(0,97,22,(u,f)=>{
      const a=sector(u),t=f*TAU
      const w=width(u)
      return globe(a,3.11+cos(t)*w,sin(t)*w)
    })
    for(let i=0;i<14;i++){
      m.surface(1,9,20,(u,f)=>{
        const sample=(i+.017+.966*u)/14,a=sector(sample),t=f*TAU
        const w=width(sample)*(.991+.115*pow(max(0,sin(PI*u)),.33))
        const r=cos(t)*w*(1.+.046*cos(t*4.))
        return globe(a,3.11+r,sin(t)*w)
      })
    }
    for(const d of [-1,0,1]){
      m.surface(2,96,8,(u,f)=>{
        const a=sector(u),t=f*TAU
        const size=width(u)*1.097
        const r=d===0?.043:.029
        return globe(a,3.11+(d===0?-.983:.007)*size+r*cos(t),size*d+r*sin(t))
      })
    }
    for(let j=0;j<5;j++){
      const base=.73-j*.181
      m.surface(1,21,12,(u,f)=>{
        const a=base+.656*u-.143*u*u
        const w=pow(abs(sin(PI*u)),.693)
        const radius=.331*pow(1.-u,.936)
        return globe(a,3.026+(.87+.221*sin(j))*w+.396*u+radius*cos(f*TAU),.231*w*sin(f*TAU))
      })
      m.surface(2,31,6,(u,f)=>{
        const a=base+.643*u-.14*u*u
        const w=pow(abs(sin(PI*u)),.693)
        return globe(a,3.042+(.87+.221*sin(j))*w+.39*u+.328*pow(1.-u,.936)+.023*cos(f*TAU),.023*sin(f*TAU))
      })
    }
    for(let j=0;j<4;j++){
      m.surface(j===2?2:1,7,9,(u,f)=>{
        const y=-2.87+j*.455+u*.453
        const w=1.123-.116*j+.064*sin(PI*u)
        return v3(side*(2.986+cos(f*TAU)*w),y,sin(f*TAU)*w)
      })
    }
    m.surface(3,91,7,(u,f)=>{
      const a=mix(-.924,1.559,u)
      return globe(a,2.591+.019*cos(f*TAU),.019*sin(f*TAU))
    })
    m.surface(2,53,7,(u,f)=>{
      const angle=u*PI
      const w=.46+.023*cos(f*TAU)
      return v3(side*w*sin(angle),3.068+cos(angle)*.687,.023*sin(f*TAU))
    })
  }
  m.surface(4,15,12,(u,f)=>{
    const r=.249*(1-abs(2*u-1))**.693
    return v3(r*cos(f*TAU),3.068+.904*(u-.5),r*sin(f*TAU))
  })
  return m.shape()
}
const gateVertex=`
  attribute vec3 ornament;
  varying vec3 wp,n,coords,local;
  void main(){
    local=position;
    coords=ornament;
    wp=(modelMatrix*vec4(position,1.)).xyz;
    n=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const gateFragment=`
  ${maritime}
  varying vec3 wp,n,coords,local;
  uniform sampler2D stoneColor,stoneNormals,ripples;
  uniform vec4 sanctuary;
  void main(){
    clearSight(wp);
    vec3 v=normalize(cameraPosition-wp);
    vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
    float night=nightAt(wp);
    vec3 beam=normalize(mix(sun,moon,night));
    vec3 key=normalize(vec3(beam.x,.541,beam.z));
    float activation=sanctuary.z*(1.-smoothstep(5.,12.,length(wp.xz-sanctuary.xy)));
    vec2 uv=vec2(local.x+.519*local.z,local.y-.328*local.z);
    vec3 stone=texture2D(stoneColor,uv*.212).rgb;
    vec2 vein=texture2D(stoneNormals,uv*.212).xy-.5;
    vec4 flow=texture2D(ripples,uv*.127-vec2(.033,.076)*clockTime);
    float t=coords.z;
    float d=length(local.xy);
    float groove=smoothstep(.0,.137,min(coords.x,1.-coords.x));
    float line=cos(84.*coords.y);
    vec3 ivory=vec3(.237,.446,.432)*(.468+stone.g*1.786);
    vec3 bronze=vec3(.963,.49,.113);
    vec3 color=mix(vec3(.026,.071,.094),ivory,groove);
    color*=.861+.139*line;
    color=mix(color,bronze,smoothstep(1.47,1.94,t));
    if(t<1.5)normal=normalize(normal+vec3(vein*.43,.0));
    float shade=shadeTree(wp,normal);
    float direct=sat(.21+.81*dot(normal,key))*(1.-.917*shade);
    float up=sat(.47+.53*normal.y);
    float glitter=pow(sat(dot(normal,normalize(key+v))),29.);
    float rim=pow(1.-sat(dot(normal,v)),3.11);
    color*=vec3(.411,.464,.613)*(.641+.532*up)+vec3(1.83,1.09,.611)*direct;
    color+=vec3(1.436,.791,.389)*(glitter*.911+.161*rim);
    color=mix(color,color*vec3(.119,.294,.489),night);
    vec3 fire=vec3(1.873,.783,.19);
    vec3 foam=vec3(.154,1.317,1.551);
    float light=.718+.229*cos(clockTime*2.71+local.y*1.146)+.231*flow.b;
    if(t>1.5)color+=fire*light*(.069+.41*activation);
    if(t>2.5)color+=mix(fire,foam,.692*flow.b)*(.41+1.71*activation);
    if(t>3.5)color+=foam*(.197+flow.b+.881*activation);
    float glow=exp(-5.37*abs(d-2.59));
    color+=glow*(.177+activation)*foam;
    gl_FragColor=vec4(coastLight(color,wp,night),1.);
    #include <colorspace_fragment>
  }
`


function blossom(){
  const model=new Sculpt()
  model.surface(0,24,24,(u,f)=>{
    const r=sin(u*PI)*.194
    return v3(r*cos(TAU*f),.234*cos(PI*u),r*sin(TAU*f))
  })
  for(let i=0;i<5;i++){
    const a=i*TAU/5
    model.surface(1,21,11,(u,v)=>{
      const h=(v-.5)*2
      const t=a+u*.963
      const r=.091+.317*sin(u*PI*.886)
      const d=.124*h*sin(PI*u)
      return v3(cos(t)*r-sin(t)*d,.581*u-.326-.124*sin(u*PI)+.071*h*h,sin(t)*r+cos(t)*d)
    })
  }
  for(let j=0;j<2;j++){
    model.surface(2,63,6,(u,v)=>{
      const a=u*TAU
      const r=(j?.726:.648)+.043*cos(3.*a)+.014*cos(v*TAU)
      return v3(r*cos(a),r*sin(a),.011*sin(TAU*v)).applyAxisAngle(v3(0,1,0),j?1.92:.492)
    })
  }
  return model.shape()
}
const pearlFragment=`
  uniform float clockTime;
  uniform vec4 goal;
  varying vec3 wp,n,coords,local;
  void main(){
    vec3 v=normalize(cameraPosition-wp);
    vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
    float rim=pow(1.-clamp(dot(v,normal),0.,1.),1.63);
    vec3 color=vec3(.991,.381,.019);
    if(coords.z<.5){
      color=vec3(1.31,2.653,2.971)+rim*vec3(1.361,.512,.213);
    }else if(coords.z<1.5){
      color=mix(vec3(.961,.163,.042),vec3(1.243,1.06,.273),coords.x);
      color+=rim*.741+vec3(.941,.737,.203)*(1.-abs(2.*coords.y-1.));
    }else{
      color=vec3(2.13,1.389,.461)*(.713+.463*cos(clockTime*4.43+11.13*coords.x));
    }
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
function lightShaft(parent:T.Group,uniforms:Uniforms){
  const geo=new T.PlaneGeometry(2,2)
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      varying float distanceToEye;
      void main(){
        vec4 o=modelViewMatrix*vec4(0.,0.,0.,1.);
        distanceToEye=-o.z;
        p=position.xy*vec2(3.14,19.);
        o.xy+=p;
        gl_Position=projectionMatrix*o;
      }
    `,
    fragmentShader:`
      varying vec2 p;
      varying float distanceToEye;
      uniform float clockTime;
      uniform vec4 goal;
      void main(){
        float y=p.y;
        float k=exp(-.093*max(.0,y));
        float width=abs(p.x);
        float q=abs(p.x-.163*sin(3.13*y-clockTime*2.61));
        float ray=.065*exp(-width*2.097)+.238*exp(-width*6.531)+.136*exp(-q*12.);
        float haze=ray*k*smoothstep(-1.6,-.24,y)*(1.-smoothstep(12.,19.,y));
        float aura=.33*exp(-.947*dot(p,p))+.076*exp(-.36*dot(p,p));
        float star=exp(-71.*abs(p.y))*exp(-1.71*width);
        float light=(haze+aura+star*.838)*goal.x*smoothstep(1.23,4.51,distanceToEye)*(1.-smoothstep(.0,.189,goal.y));
        gl_FragColor=vec4(vec3(1.23,.692,.142),light);
        #include <colorspace_fragment>
      }
    `
  }))
  mesh.frustumCulled=false;mesh.renderOrder=6;parent.add(mesh)
}
function halo(parent:T.Group,uniforms:Uniforms,gate=false){
  const geo=new T.BufferGeometry(),r=rng(6821)
  const seed=new T.Float32BufferAttribute(Float32Array.from({length:gate?7440:1851},r),3)
  geo.setAttribute('position',seed)
  const pixels={value:1}
  const mote=new T.Points(geo,new T.ShaderMaterial({
    defines:gate?{GATE:1}:{},
    uniforms:{...uniforms,pixels},depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      uniform vec4 goal;
      uniform float pixels,clockTime;
      varying vec3 light;
      void main(){
        float a=position.x*6.283185;
        float t=clockTime;
        float f=fract(position.y+t*(.318+.186*position.z));
        float alpha=goal.x;
        vec3 p;
        #ifdef GATE
          a+=t*.69+f*.296;
          float d=2.534+.247*position.z*sin(a*3.+.65*t)+.841*f*f*position.z;
          p=vec3(d*cos(a),d*sin(a),.963*(position.z-.5)*f+.133*cos(9.*a+t*3.1));
          p+=normalize(p+vec3(.0,.1,1.))*goal.y*goal.y*11.31*position.z;
          p.z+=goal.y*8.*(position.x-.5);
        #else
          a+=t*1.117+f*2.841;
          float d=.47+position.z*.46+f*f*.29;
          p=vec3(d*cos(a),f*3.43-1.31,d*sin(a));
          p+=normalize(p+vec3(.0,.5,.0))*goal.y*goal.y*4.91*position.z;
        #endif
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float size=(.009+.047*pow(position.z,3.)+.029*goal.y);
        gl_PointSize=clamp(pixels*size/max(.1,-eye.z),1.,23.);
        vec3 color=mix(vec3(2.31,.97,.18),vec3(.269,1.613,1.736),smoothstep(.776,.89,position.x));
        light=color*alpha*sin(f*3.14159)*smoothstep(.13,1.16,-eye.z);
      }
    `,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(light,exp(-17.*dot(p,p)));
        #include <colorspace_fragment>
      }
    `
  }))
  mote.frustumCulled=false
  mote.onBeforeRender=r=>{pixels.value=r.domElement.height}
  mote.renderOrder=7
  parent.add(mote)
}
export class Moon {
  private readonly guide:Guidance
  private readonly arch=moonStone()
  private readonly gold=blossom()
  private readonly goal=new T.Vector4()
  private readonly material
  private readonly blooms
  private readonly iris
  private readonly seal=new T.Vector4()
  constructor(scene:T.Scene,uniforms:Uniforms){
    this.guide=new Guidance(scene)
    const shared={...uniforms,sanctuary:{value:this.goal}}
    this.material=new T.ShaderMaterial({uniforms:shared,vertexShader:gateVertex,fragmentShader:gateFragment,side:T.DoubleSide})
    this.blooms=[0,1].map(i=>{
      const node=group(scene),tint=new T.Vector4()
      const u={...shared,goal:{value:tint}}
      const gem=new T.Mesh(this.gold,new T.ShaderMaterial({
        uniforms:u,vertexShader:gateVertex,fragmentShader:pearlFragment,side:T.DoubleSide
      }))
      node.add(gem);gem.layers.enable(1)
      halo(node,u);lightShaft(node,u)
      return {node,tint,gem,side:i?1:-1}
    })
    this.iris=group(scene)
    halo(this.iris,{...shared,goal:{value:this.seal}},true)
  }
  plant(g:T.Group,c:Island){
    const point=portal(c,0,0)
    const h=sandbar(c,point.x,point.z)
    const moon=new T.Mesh(this.arch,this.material)
    moon.rotation.y=-c.theta
    moon.position.set(point.x,h+1.463,point.z)
    moon.layers.enable(1);moon.layers.enable(2)
    g.add(moon)
  }
  show(a:SurfState){
    this.guide.show(a)
    const c=islands[Math.round(a.island)]
    const p=portal(c,a.baseX,a.baseZ)
    const bits=Math.round(a.collection)
    const on=a.hunt>.5
    const won=a.outcome>.5
    const over=abs(a.outcome)>.5
    const fade=smooth(0,.591,a.duration)*(1-smooth(.272,1.43,a.resolve))
    this.goal.set(p.x,p.z,on?fade*(bits===3?1:.327):0,0)
    this.iris.visible=on&&bits===3&&a.resolve<1.731
    this.iris.position.set(p.x,ground(p.x,p.z,c)+1.463,p.z)
    this.iris.rotation.y=-c.theta
    this.seal.set(fade,won?smooth(0,1.48,a.resolve):0,0,0)
    for(let i=0;i<2;i++){
      const {node,tint,side,gem}=this.blooms[i]
      const q=pearl(c,side,a.baseX,a.baseZ)
      const distance=Math.hypot(q.x-a.x,q.z-a.z)
      const picked=(bits&(1<<i))!==0
      const active=!picked&&on&&!over
      const dissolve=picked&&distance<6.3&&!over?a.pulse:0
      const strength=active?fade:dissolve
      node.visible=strength>.001
      if(!node.visible)continue
      const level=ground(q.x,q.z,c)+1.21+.163*sin(a.time*2.07+i)
      node.position.set(q.x,level,q.z)
      gem.visible=active
      gem.rotation.set(.16*sin(a.time),a.time*1.126,.11*cos(a.time*.73))
      gem.scale.setScalar(strength*(1+.086*sin(a.time*3.16)))
      tint.set(strength,picked?1-dissolve:0,0,0)
    }
  }
}
