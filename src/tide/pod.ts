import * as T from 'three'
import { chartU } from '../rush/field'
import { mix, rng, TAU } from '../core/math'
import { beach } from '../cove/shore'
import { mooring, fleet } from '../cove/boats'
import { openField, offAxis, sampleSea } from '../cove/water'
import { swell, waveField, type SurfState } from '../levels/wave'
import { duskGLSL, type TideSky } from './sky'

const {cos,sin,pow}=Math

// A single continuous loft from beak to peduncle. Sections follow the
// silhouette of a long-beaked dolphin, with a deep chest and raised melon.
export function spinner(){
  const vertices:number[]=[],colors:number[]=[],faces:number[]=[]
  const body=[
    [-1.236,-.045,.004,.004],[-1.219,-.043,.019,.018],[-1.181,-.041,.024,.024],
    [-1.071,-.037,.033,.033],[-1.003,-.033,.046,.046],[-.976,-.024,.057,.06],
    [-.94,.002,.073,.095],[-.899,.022,.098,.126],[-.846,.033,.125,.151],
    [-.754,.034,.151,.171],[-.622,.029,.171,.194],[-.439,.018,.183,.216],
    [-.21,.012,.191,.233],[.024,.017,.178,.218],[.235,.02,.151,.192],
    [.47,.015,.107,.145],[.712,.003,.069,.103],[.92,-.021,.04,.068],
    [1.023,-.032,.035,.047],[1.085,-.039,.032,.026],[1.122,-.043,.009,.006]
  ]
  const profile=(i:number,f:number,k:number)=>{
    const a=body[Math.max(0,i-1)][k],b=body[i][k],c=body[i+1][k],d=body[Math.min(body.length-1,i+2)][k]
    return b+.5*f*((c-a)+f*(2*a-5*b+4*c-d+f*(3*b-3*c+d-a)))
  }
  function loft(n:number,m:number,point:(u:number,a:number)=>number[],swap=false){
    const start=vertices.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<m;j++){
      const [x,y,z,h,k,l]=point(i/n,j/m*TAU)
      vertices.push(x,y,z);colors.push(h,k,l)
      if(i===n)continue
      const a=start+i*m+j,b=start+i*m+(j+1)%m
      if(swap)faces.push(a,a+m,b,b,a+m,b+m)
      else faces.push(a,b,a+m,b,b+m,a+m)
    }
  }
  const count=body.length-1
  loft(4*count,44,(u,a)=>{
    const i=Math.min(Math.floor(count*u),count-1)
    const p=(k:number)=>profile(i,count*u-i,k)
    return [p(2)*cos(a),p(1)+p(3)*sin(a),p(0),sin(a),0,cos(a)]
  })
  // Dorsal and pectoral fins have a rounded leading edge, a swept
  // tip, a thin trailing edge and separate root sections.
  loft(20,18,(t,a)=>{
    const tip=pow(1-t,.51)
    const front=-.194+.396*pow(t,.75)
    const back=.229-.08*sin(t*3.14)+.009*t
    const q=.5+.5*cos(a)
    return [.033*sin(a)*tip*(1.2-.53*q),.201+.333*t,mix(front,back,q),.84,1,0]
  })
  for(const side of [-1,1]){
    loft(22,16,(t,a)=>{
      const f=pow(1-t,.52)
      const front=-.619+.139*t+.18*t*t
      const back=-.383+.115*t-.056*sin(Math.PI*t)
      const q=.5+.5*sin(a)
      return [side*(.125+.289*t+.048*sin(Math.PI*t)),-.055-.267*t+.023*f*cos(a),mix(front,back,q),.35,1,side]
    },side<0)
    // Two separate hydrofoil-shaped flukes leave a real central notch.
    loft(24,18,(t,a)=>{
      const f=pow(1-t,.435)
      const front=.87+.142*t+.128*t*t
      const back=1.105+.089*t+.066*sin(4.16*t)+.063*sin(Math.PI*t)
      const q=.5+.5*sin(a)
      const rise=.034*sin(4.75*t)-.009*t
      return [side*(.398*t),-.041+rise+.024*f*cos(a)*(1.19-.66*q),mix(front,back,q),.31,1,side]
    },side<0)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('marking',new T.Float32BufferAttribute(colors,3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}
const skinVertex=`
  attribute vec3 marking;
  varying vec3 nWorld,wp,mark,bind;
  uniform float phase,arch;
  void main(){
    bind=position;
    mark=marking;
    vec3 p=position;
    // The tail beats vertically. The dolphin rolls slightly around its
    // spine and arches into the water on the descending half of the leap.
    float z=p.z;
    float k=smoothstep(.06,1.08,z);
    float beat=phase-2.64*z;
    p.y-=arch*(z+.13)*(z+.13);
    p.y+=.097*k*sin(beat);
    float slope=-2.*arch*(z+.13)+.097*(sin(beat)*6.*k*(1.-k)-2.64*k*cos(beat));
    vec3 n=normal;
    n.z-=n.y*slope;
    nWorld=normalize(mat3(modelMatrix)*n);
    wp=(modelMatrix*vec4(p,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const skinFragment=`
  ${duskGLSL}
  varying vec3 nWorld,wp,mark,bind;
  void main(){
    vec3 n=normalize(nWorld);
    vec3 v=normalize(cameraPosition-wp);
    float night=nightAt(wp);
    vec3 key=normalize(mix(sun,moon,night));
    float facing=sat(dot(n,v));
    float rim=pow(1.-facing,2.47);
    float z=bind.z;
    float cape=mark.x+.16*sin(3.67*z)-.09*cos(z*7.9);
    float belly=smoothstep(-.56,-.36,cape);
    vec3 col=mix(vec3(.495,.483,.458),vec3(.124,.191,.245),belly);
    col=mix(col,vec3(.021,.047,.079),max(smoothstep(.026,.346,cape),mark.y));
    float eye=length((bind.zy-vec2(-.792,.015))*vec2(.86,1.));
    float band=abs(bind.y-(.009+.081*sin(5.08*(bind.z+.775))));
    float stripe=(1.-smoothstep(.007,.047,band))*(1.-smoothstep(-.75,-.511,z));
    float smile=abs(bind.y+.044-.041*max(0.,z+1.18));
    col*=1.-.71*max(stripe,.91*(1.-smoothstep(.002,.007,smile))*(1.-smoothstep(-1.02,-.832,z)));
    col=mix(col,vec3(.003),1.-smoothstep(.011,.019,eye));
    vec3 env=twilightAt(reflect(-v,n),night);
    vec3 sunTint=mix(vec3(1.,.62,.311),vec3(.17,.48,.89),night);
    vec3 ambient=mix(vec3(.26,.38,.45),vec3(.893,.722,.68),sat(n.y+.41));
    ambient*=mix(vec3(1.),vec3(.092,.208,.332),night);
    vec3 lit=col*(ambient+1.1*sunTint*sat(dot(n,key)));
    float shine=sat(dot(n,normalize(v+key)));
    lit+=min(env,vec3(3.))*(.175+.641*rim)*(.67+.33*n.y);
    vec3 r=reflect(-v,n);
    float line=smoothstep(.109,.231,r.y)*(1.-smoothstep(.227,.421,r.y));
    lit+=(.114*line+.057*pow(sat(n.y),5.))*mix(vec3(.68,.88,1.),vec3(.04,.13,.28),night);
    lit+=sunTint*.49*pow(sat(dot(n,normalize(key+v+vec3(0.,.41,0.)))),87.);
    lit+=sunTint*(.181*pow(shine,29.)+1.48*pow(shine,186.)+.427*rim*sat(dot(n,key)+.51));
    lit+=vec3(.008,.038,.053)*(1.-sat(n.y+.43));
    float bead=fract(sin(dot(floor(bind.zx*269.),vec2(17.51,47.562)))*5836.);
    lit+=.194*sunTint*pow(bead,26.)*sat(n.y)*(1.-smoothstep(.002,.013,length(fwidth(bind.zx))));
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`


function impact(scene:T.Scene,sky:TideSky,foam:T.Texture){
  const node=new T.Group()
  const center=new T.Vector3()
  const pixels={value:1},time={value:0}
  const uniforms={...sky.uniforms,center:{value:center},pixels,age:time,foam:{value:foam}}
  const ring=new T.Mesh(new T.PlaneGeometry(6,6,42,42),new T.ShaderMaterial({
    depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,uniforms,
    vertexShader:`
      ${waveField}
      ${openField}
      uniform vec3 center;
      uniform float clockTime;
      varying vec2 local;
      void main(){
        local=position.xy;
        vec2 pos=local+center.xz;
        float s=-pos.y;
        float offset=1.13-swell(s,clockTime),u=pos.x+offset;
        if(pos.x>0.)u=pos.x+5.1;
        else for(int i=0;i<3;i++)u=pos.x+offset*(1.-freeMix(u));
        float edge;
        vec3 p=shoal(water(u,s,clockTime,0.),u,clockTime,edge);
        p.y+=.029;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D foam;
      uniform float age;
      uniform vec4 realms;
      varying vec2 local;
      void main(){
        vec2 uv=local*mat2(.82,.572,-.572,.82);
        uv.x*=.814;
        float k=max(0.,age);
        float f=texture2D(foam,.37*uv-vec2(.14,.064)*k).r;
        float r=length(uv)+f*.17;
        float front=.26+1.413*k/(1.+.48*k);
        float rim=1.-smoothstep(.0,.288+.203*k,abs(r-front));
        float wash=(1.-smoothstep(.0,front,r))*(.6+f);
        float value=(rim*(.38+f*1.82)+wash)*smoothstep(-.031,.18,age)*(1.-smoothstep(.211,1.867,k));
        vec3 c=mix(vec3(1.36,1.07,.89),vec3(.014,.581,.908),realms.w);
        gl_FragColor=vec4(c,min(.81,.74*value));
        #include <colorspace_fragment>
      }`
  }))
  node.add(ring)
  ring.frustumCulled=false
  const specks=new T.BufferGeometry()
  specks.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:4524},rng(8835)),3))
  const beads=new T.Points(specks,new T.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms,
    vertexShader:`
      uniform float pixels,age;
      uniform vec3 center;
      varying vec4 mist;
      void main(){
        float r=position.x*6.28318;
        vec2 outwards=vec2(cos(r),sin(r));
        float k=position.y;
        float a=max(0.,age-position.z*.246);
        float d=fract(position.x*751.31);
        float kind=fract(position.z*713.29);
        float duration=.219+.687*position.y*(.57+.6*d);
        float q=clamp(a/duration,0.,1.);
        vec3 p=center;
        p.xz+=outwards*(.066+(1.-.701*k)*a*2.74);
        p.xz+=vec2(.73,-.47)*(a*.914+position.z-.5)*1.073;
        p.y+=4.91*a*(duration-a)+.031;
        vec4 v=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        float rad=kind>.864?.114+.239*d:.0063+.025*d*d;
        gl_PointSize=clamp(pixels*rad*(1.+q*.411)/max(1.,-v.z),1.,54.);
        mist=vec4((1.-q*q)*smoothstep(.0,.053,a),k,d,kind);
      }`,
    fragmentShader:`
      uniform vec4 realms;
      uniform sampler2D foam;
      varying vec4 mist;
      void main(){
        vec2 pos=gl_PointCoord-.5;
        float r=dot(pos,pos);
        float a=.877*(1.-smoothstep(.018,.243,r));
        float f=mist.z;
        if(mist.w>.864){
          float lace=texture2D(foam,vec2(f,mist.y)+pos*vec2(.191,.256)).r;
          a*=.026+.715*lace;
          f=lace;
        }
        vec3 c=mix(vec3(1.38,1.214,.999),vec3(.071,.632,.983),realms.w);
        gl_FragColor=vec4(c*(.724+.311*mist.y+.721*f*f),a*mist.x);
        #include <colorspace_fragment>
      }`
  }))
  beads.frustumCulled=false
  beads.onBeforeRender=r=>{pixels.value=r.domElement.height}
  beads.renderOrder=4
  node.add(beads)
  node.visible=false
  scene.add(node)
  return (age:number,x:number,s:number,a:SurfState)=>{
    node.visible=age>0&&age<1.88
    if(node.visible){
      const h=surface(x,s,a,a.time)
      center.set(x,h,-s)
      time.value=age
    }
  }
}


// The line of travel triggers the encounter. After that the leap is
// ballistic in the same clock as the wave, independent of the rider's speed.
const arrivals=[151,1109]
export function dolphinClock(){return {start:-100,x:0,s:0,yaw:0,side:1}}
type Leap=ReturnType<typeof dolphinClock>
function surface(x:number,s:number,a:SurfState,t:number){
  if(a.ocean&&a.reefBand===1)return sampleSea(chartU(x),s,a,t).y
  const shift=1.13-swell(s,t,a.reefBand)
  let u=x+5.1
  if(x<0){
    u=x+shift
    for(let i=0;i<3;i++)u=x+shift*(1-offAxis(u))
  }
  return sampleSea(u,s,a,t).y
}
function arc(clock:Leap,i:number){
  const c=cos(clock.yaw),h=sin(clock.yaw)
  const across=(-17.86-3.179*i)*clock.side,ahead=6.22*i
  const vx=(7.42-.31*i)*clock.side,vs=4.59+.62*i
  const x=clock.x+across*c+ahead*h,s=clock.s+ahead*c-across*h
  const dx=vx*c+vs*h,ds=vs*c-vx*h
  const v=6.43-.723*i
  return {x,s,dx,ds,v,flight:v/4.905}
}
// In an open ride use the distance sailed, even if travelling south.
// Check both trajectories before committing the pair to a leap.
function clear(clock:Leap){
  for(let i=0;i<2;i++){
    const {x,s,dx,ds,flight}=arc(clock,i)
    for(let k=0;k<=4;k++){
      const f=flight*.25*k,u=x+dx*f,v=s+ds*f
      if((u>-6.1&&u<51)||beach(u,-v)>-8)return false
      for(const b of fleet){
        const p=mooring(b,clock.start+i*.423+f,u,v)
        if(Math.hypot(u-p.x,v+p.z)<6.7)return false
      }
    }
  }
  return true
}
export class Pod {
  private clock=dolphinClock()
  private next=0
  private last=-100
  private distance=arrivals[0]
  private side=1
  private pair
  constructor(scene:T.Scene,sky:TideSky,foam:T.Texture){
    const body=spinner()
    this.pair=[0,1].map(i=>{
      const phase={value:0},arch={value:0}
      const animal=new T.Mesh(body,new T.ShaderMaterial({
        uniforms:{...sky.uniforms,phase,arch},vertexShader:skinVertex,fragmentShader:skinFragment
      }))
      animal.scale.setScalar(i?.897:1.113)
      animal.layers.enable(1);animal.visible=false
      scene.add(animal)
      const exit=impact(scene,sky,foam),entry=impact(scene,sky,foam)
      return (a:SurfState,clock:Leap)=>{
        const start=clock.start+.423*i,age=a.time-start
        const {x,s,dx,ds,v,flight}=arc(clock,i)
        animal.visible=age>-.3&&age<flight+.299
        if(animal.visible){
          const out=surface(x,s,a,start)
          const land=surface(x+dx*flight,s+ds*flight,a,start+flight)
          animal.position.set(x+age*dx,(v-4.905*age)*age+mix(out,land,age/flight),-s-age*ds)
          animal.rotation.set(Math.atan2(v-9.81*age+(land-out)/flight,Math.hypot(dx,ds)),-Math.atan2(dx,ds),
            (i?-1:1)*.37*sin(.4+age*2.83),'YXZ')
          arch.value=.081+.056*sin(age*2.411)
          phase.value=age*7.186+1.8
        }
        exit(age-.015,x,s,a)
        entry(age-flight+.109,x+dx*flight,s+ds*flight,a)
      }
    })
  }
  step(a:SurfState){
    if(a.time<this.last)this.reset()
    this.last=a.time
    if(a.free){
      if(a.hunt||a.land>.01){
        this.distance=Math.max(this.distance,a.distance+238)
        return
      }
      if(a.distance<this.distance||a.speed<4||Math.abs(a.turn)>.32||a.lookBack>.1||a.curl>.5)return
      const ahead=Math.max(15,1.463*a.speed)
      const clock={start:a.time+.266,x:a.x+sin(a.keel)*ahead,s:a.s+cos(a.keel)*ahead,yaw:a.keel,side:this.side}
      if(!clear(clock)){
        clock.side=-this.side
        if(!clear(clock)){this.distance=a.distance+12;return}
      }
      Object.assign(this.clock,clock)
      this.side=-clock.side
      this.distance=a.distance+391+74*sin(a.time)
      return
    }
    const start=arrivals[this.next]
    if(this.next<arrivals.length&&a.s>=start){
      this.next++
      if(a.s-start<1){
        this.clock.start=a.time+.266
        this.clock.s=start+Math.max(14,1.463*a.speed)
        this.distance=a.s+384
      }
    }
  }
  reset(){
    this.clock=dolphinClock();this.next=0;this.last=-100
    this.distance=arrivals[0];this.side=1
  }
  remember(clock:Leap){Object.assign(clock,this.clock)}
  present(a:SurfState,clock=this.clock){
    for(const leap of this.pair)leap(a,clock)
  }
}
