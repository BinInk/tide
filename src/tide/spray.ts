import * as T from 'three'
import { clamp, rng, smooth } from '../core/math'
import { airFrame, bank, centre, nose } from '../air/attitude'
import { surfFrame } from '../rush/mount'
import { gridIndex, type Node, v3 } from '../world/graphics'
import type { TideSky } from './sky'
import { portalGLSL } from './passage'
import { SprayHistory } from './history'
import { openField } from '../cove/water'
import { waveField, type SurfState } from '../levels/wave'

const {sin,cos,abs}=Math
const sprayVertex=`
  attribute vec3 source,velocity;
  attribute vec4 config;
  uniform float clockTime,pixel,speed;
  uniform vec3 sun;
  varying vec2 uvp;
  varying vec4 drop;
  varying vec2 lighting;
  varying vec3 splash;
  varying float clearance;
  ${waveField}
  ${openField}
  // Approximate the nearest point on the rounded shoulder at each corner,
  // then taper the mist in signed distance to the moving water sheet.
  float signedHeight(vec3 p){
    float s=-p.z,t=clockTime;
    if(openSea>=1.){
      float edge=beachDistance(p.xz),f;
      return p.y-shoaling(p.xz,t,seaHeight(p.xz,t,edge,windField(p.xz,edge)),f);
    }
    if(rollSize.w>.0&&pocketAt(p.xz)>.94){
      // The inner sheet has two heights at the same chart point.
      // Let the depth buffer clip spray around the inversion.
      return max(.0,p.y-tideFloor(p.xz,t));
    }
    if(p.x< -5.||p.x>3.2){
      float u0=p.x>0.?p.x+5.1:p.x;
      float d;
      vec3 base=water(u0,s,t,barrel(s,t));
      return p.y-shoal(base,u0,t,d).y;
    }
    float r=backwash(s,t);
    vec2 a=p.xy-vec2(swell(s,t)-1.13,r);
    float u=a.x>0.?min(5.,3.16*atan(a.x,-a.y)):a.x;
    float k=barrel(s,t);
    float edge;
    vec2 pos=shoal(water(u,s,t,k),u,t,edge).xy;
    vec2 tang=normalize(shoal(water(u+.039,s,t,k),u+.039,t,edge).xy-pos);
    return dot(p.xy-pos,vec2(-tang.y,tang.x));
  }
  void main(){
    float age=clockTime-config.x,life=config.y;
    float q=age/max(life,.001);
    if(q>=1.||q<0.||life<=0.){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float rnd=fract(config.x*52.173+config.y*9.42);
    float mode=floor(config.w);
    float a=fract(config.w);
    float gravity=mode>1.5?1.5:4.91;
    vec3 p=source+velocity*age*(1.-q*.198);
    p.y-=age*age*gravity;
    vec3 vel=velocity*(1.-q*.396)-vec3(0.,age*2.*gravity,-speed);
    vec4 mv=viewMatrix*vec4(p,1.);
    float d=-mv.z;
    float size=config.z;
    float rad=mode<.5?size*(1.-q*.21):size*(.66+.97*q);
    float unit=max(.00001,.5*d/(pixel*projectionMatrix[1][1]));
    a*=smoothstep(.084,.719,d)*(1.-smoothstep(.33,1.,q));
    vec2 offset=position.xy;
    uvp=offset;
    vec2 motion=(mat3(viewMatrix)*vel).xy;
    float m=length(motion);
    vec2 axis=m>.0001?motion/m:vec2(0.,1.);
    float blur=1.-smoothstep(.21,2.1,d);
    if(mode<.5){
      float kernel=max(unit*1.43,blur*blur*.006);
      float radius=max(rad,kernel);
      a*=min(1.,rad/radius);
      // Expose faster drops over a slightly longer track in the focal plane.
      float stretch=min(radius*2.7,.00084*m);
      offset*=vec2(radius+stretch,radius);
    } else {
      offset*=vec2(rad*1.29,rad);
    }
    vec2 delta=axis*offset.x+vec2(-axis.y,axis.x)*offset.y;
    mv.xy+=delta;
    clearance=1.;
    if(mode>.5){
      vec3 world=p+vec3(delta,0.)*mat3(viewMatrix);
      clearance=signedHeight(world)/(.036+.43*rad);
    }
    gl_Position=projectionMatrix*mv;
    float eclipse=dot(normalize(p-cameraPosition),sun);
    drop=vec4(mode,q,rnd,a);
    splash=p;
    lighting=vec2(max(0.,eclipse),blur);
  }
`

const sprayFragment=`
  ${portalGLSL}
  varying vec3 splash;
  varying float clearance;
  uniform sampler2D foam,pattern;
  uniform float hood;
  varying vec2 uvp;
  varying vec4 drop;
  varying vec2 lighting;
  void main(){
    vec2 p=uvp;
    float r=dot(p,p);
    if(r>1.)discard;
    float kind=drop.x,q=drop.y,seed=drop.z,a=drop.w,focus=lighting.y;
    float back=pow(lighting.x,3.);
    vec3 ambient=vec3(.399,.745,.884)*(1.-.39*hood);
    vec3 sunbeam=vec3(2.157,1.294,.713)*(.27+back)*(1.-.63*hood);
    vec3 c;
    if(kind<.5){
      float rim=pow(r,.86);
      vec2 point=p+vec2(.083,.383);
      float inner=exp(-dot(point,point)*8.);
      float spot=exp(-dot(point,point)*26.);
      float light=seed*seed*(1.+.25*sin(q*6.167+seed*23.73));
      c=ambient*(.56+rim*.93)+sunbeam*(.16+light+inner+4.33*spot*light);
      c+=vec3(.839,1.119,1.35)*pow(seed,9.);
      c=mix(c,ambient+sunbeam*(.24+light),focus);
      a*=1.-smoothstep(.31-.31*focus,.99,r);
      a*=mix(.66+.33*rim,1.,focus);
    }else{
      vec2 uv=p*vec2(.139,.108)+vec2(seed+.027*q,1.7*seed+.011*q);
      vec4 noise=texture2D(pattern,uv);
      float lace=texture2D(foam,uv+(noise.rb-.5)*.033).r;
      float fall=(1.-smoothstep(.0,1.,r))*smoothstep(-.023,1.,clearance);
      if(kind<1.5){
        a*=fall*(.114*noise.b+1.33*lace);
        c=ambient+sunbeam*(.57+.618*lace+.27*noise.r);
      }else{
        a*=fall*(.24+.76*noise.b+.24*lace);
        c=ambient*.91+sunbeam*.63;
      }
    }
    float lunar=nightAt(splash);
    vec3 nightColor=c*vec3(.059,.563,.925)+vec3(.031,.583,1.16)*pow(seed,4.)*(1.-q);
    gl_FragColor=vec4(mix(c,nightColor,lunar),min(1.,a));
    #include <colorspace_fragment>
  }
`
const capacity=12288
export class Spray {
  private readonly seed=rng(0x57a18)
  private readonly sources=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  private readonly speeds=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  private readonly data=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  private readonly history=new SprayHistory([this.sources.array,this.speeds.array,this.data.array] as Float32Array[],capacity)
  mark(){return this.history.mark(this.head)}
  clearMarks(){this.history.clear()}
  seek(mark:number){
    this.history.seek(mark)
    for(const stream of [this.sources,this.speeds,this.data]){
      stream.clearUpdateRanges()
      stream.needsUpdate=true
    }
  }
  private readonly reef=new T.Group()
  private readonly pixel={value:1}
  private readonly speed={value:1}
  private readonly hood={value:0}
  private readonly across=v3()
  private readonly along=v3()
  private readonly up=v3()
  private readonly frame=new T.Quaternion()
  private readonly lastRotation=new T.Quaternion()
  private readonly boardQ=new T.Quaternion()
  private readonly rotation=new T.Euler()
  private readonly railOrigin=v3()
  private readonly priorOrigin=v3()
  private readonly point=v3()
  private readonly prior=v3()
  private droplets=0
  private airborne=false
  private readonly p=v3()
  private readonly force=v3()
  private head=0
  private dirty=0
  private owed=0
  private lastTime=-1
  private readonly focusPoint=v3()
  constructor(parent:Node,sky:TideSky,foam:T.Texture,pattern:T.Texture){
    const geo=new T.InstancedBufferGeometry()
    geo.instanceCount=capacity
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    geo.setIndex([0,1,2,0,2,3])
    for(const [key,attr] of Object.entries({source:this.sources,velocity:this.speeds,config:this.data}))
      geo.setAttribute(key,attr.setUsage(T.DynamicDrawUsage))
    this.data.onUpload(()=>{this.dirty=0})
    const uniforms={...sky.uniforms,focusPoint:{value:this.focusPoint},pixel:this.pixel,speed:this.speed,hood:this.hood,foam:{value:foam},pattern:{value:pattern}}
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms,vertexShader:sprayVertex,fragmentShader:sprayFragment
    })
    const mesh=new T.Mesh(geo,mat)
    mesh.renderOrder=9;mesh.frustumCulled=false
    mesh.onBeforeRender=r=>{this.pixel.value=r.domElement.height*.5}
    parent.add(mesh)
    parent.add(this.reef)
    whitewater(this.reef,uniforms)
  }
  private drop(t:number,p:T.Vector3,v:T.Vector3,life:number,size:number,kind:number,power:number){
    const n=this.head
    this.sources.setXYZ(n,p.x,p.y,p.z)
    this.speeds.setXYZ(n,v.x,v.y,v.z)
    this.data.setXYZW(n,t,life,size,kind+clamp(power,.001,.999))
    this.head=(n+1)%capacity
    this.dirty++
  }
  // Throw droplets from the rotating rail. Differencing the *same*
  // material point over a physics step includes board spin, the pivot
  // shift due to the tuck, and the rider's forward velocity.
  private flick(a:SurfState,dt:number){
    const {p,force,seed:r,prior,point}=this
    const pivot=centre(a)
    const base=airFrame(a,this.frame)
    this.railOrigin.set(0,-pivot,0).applyQuaternion(base)
    this.railOrigin.x+=a.x;this.railOrigin.y+=a.y+pivot;this.railOrigin.z+=a.z
    const q=this.boardQ.setFromEuler(this.rotation.set(nose(a),-a.yaw,bank(a),'YXZ')).premultiply(base)
    if(this.airborne){
      const spin=Math.min(1,Math.hypot(a.corkRate,a.yawRate,a.flipRate)*.121)
      const wet=Math.exp(-3.64*a.airClock)
      this.droplets+=dt*(301+561*spin)*wet*(1-a.land)*smooth(.043,.18,a.height)
      while(this.droplets>=1){
        this.droplets--
        const d=r()*1.61-.828
        const side=r()>.5?1:-1
        point.set(side*(.26-.151*d*d-.035*d),.056+.034*d*d,d)
        prior.copy(point).applyQuaternion(this.lastRotation).add(this.priorOrigin)
        p.copy(point).applyQuaternion(q).add(this.railOrigin)
        force.subVectors(p,prior).multiplyScalar((.896+.139*r())/dt)
        force.add(this.up.set(side*(.38+1.38*r()),.871*(r()-.58),.73*r()).applyQuaternion(q))
        const age=dt*r()
        p.addScaledVector(force,-age)
        this.drop(a.time-age,p,force,.267+.347*r(),.0014+.0059*r()**2,0,.42+.54*r())
      }
    }else this.droplets=0
    this.airborne=true
    this.priorOrigin.copy(this.railOrigin)
    this.lastRotation.copy(q)
  }
  step(a:SurfState,dt:number){
    if(a.time<this.lastTime){
      this.data.array.fill(0);this.head=0;this.dirty=capacity
    }
    this.lastTime=a.time
    if(a.freestyle&&a.airClock<.855)this.flick(a,dt)
    else this.airborne=false
    if(a.whitewater>.028||a.height>.17||a.land>.946||abs(a.speed)<.27)return
    const {p,force,seed:r,across,along,up}=this
    const steer=abs(a.lean)
    const punch=smooth(.781,.973,a.touchdown)
    const wash=smooth(.07,.63,a.backwash)*smooth(1,.79,a.backwash)
    const pressure=steer+1.09*wash+.74*a.impact+.196*a.wind+.163*a.kick+.282*a.rebound*punch+.415*abs(a.skid)
    const co=cos(a.yaw),si=sin(a.yaw),sl=sin(a.roll),cl=cos(a.roll)
    along.set(si*cl,si*sl+sin(a.pitch),-co).normalize()
    across.set(co*cl,co*sl,si).normalize()
    if(a.free){
      along.set(si*cos(a.pitch),sin(a.pitch),-co*cos(a.pitch))
      across.set(co*cl,sl,si*cl).normalize()
    }
    if(a.bankRide){
      surfFrame(a,this.frame)
      across.applyQuaternion(this.frame);along.applyQuaternion(this.frame)
    }
    up.crossVectors(across,along).normalize()
    if(a.speed<0)along.negate()
    this.owed+=dt*(6200+5400*pressure)*(.11+a.power)*(1-a.land)
    const air=(1-smooth(.018,.169,a.height))*smooth(.15,2.47,abs(a.speed))
    const level=clamp((abs(a.speed)-4)/12)
    while(this.owed>1){
      this.owed--
      const shift=r()*dt
      const side=r()>.51+.29*a.lean+.242*a.skid?1:-1
      const edge=.08+.73*r(),kind=r(),fine=kind<.846,cloud=kind>.961
      const tail=edge+shift*abs(a.speed)-wash*(.477+1.15*edge)
      const jet=clamp(.64-.59*side*a.lean,.35,1)
      const surge=(.37+.73*level)*(.71+jet*.33+.81*pressure)
      p.set(a.x,a.ground+.019,a.z).addScaledVector(across,side*(.231-.067*edge*edge+.033*r()))
        .addScaledVector(along,-tail).addScaledVector(up,.034*r()-.018)
      const spread=(1.29+3.39*r())*surge*(1+.26*punch+.11*abs(a.skid))
      const h=(.574+2.88*r()**2+.38*sin(a.time*25.7+side))*surge
      // Centripetal spray fans outward from each rail. The inside rail
      // cuts into the water while the outside fan rides high on a carve.
      force.copy(across).multiplyScalar(side*spread)
        .addScaledVector(up,h).addScaledVector(along,a.speed*(.12+.56*r()))
      force.z+=a.current*a.speed
      if(wash){
        force.x+=a.sweepX*wash*.39
        force.z+=a.sweepZ*wash*.39
        force.y+=1.78*wash
      }
      if(pressure>.26&&r()<.147)force.addScaledVector(up,2.1*pressure)
      const size=fine?.0017+.0081*r()**3:cloud?.101+.075*r():.027+.095*r()
      const power=(fine?.74+.25*r():cloud?.072:.437+.37*r())*air
      this.drop(a.time-shift,p,force,.208+.392*r(),size,fine?0:cloud?2:1,power)
    }
  }
  skim(a:SurfState,fingers:T.Vector3,wet:number,dt:number){
    if(wet<.01||dt<=0)return
    const r=this.seed
    const count=Math.floor(Math.min(.055,dt)*713*wet+r())
    for(let i=0;i<count;i++){
      const shift=dt*r()
      const p=this.p.copy(fingers)
      p.z+=shift*a.speed
      p.y+=.023*(r()-.5)
      const v=this.force.set(-.14-1.32*r(),.33+1.31*r(),-a.speed*(.19+r()*.31))
      const fine=i%5!==0
      this.drop(a.time-shift,p,v,.12+.18*r(),fine?.002+.004*r():.024+.03*r(),fine?0:1,.37+.56*r())
    }
  }
  show(a:SurfState){
    this.reef.visible=!a.ocean||a.reefBand<1
    this.focusPoint.set(a.x,a.y+.764,a.z)
    this.speed.value=abs(a.speed)
    this.hood.value=a.curl
    if(this.dirty){
      const len=Math.min(this.dirty,capacity)
      for(const attr of [this.sources,this.speeds,this.data]){
        const n=attr.itemSize
        attr.clearUpdateRanges()
        if(this.head>=len)attr.addUpdateRange((this.head-len)*n,len*n)
        else{
          const last=len-this.head
          if(this.head)attr.addUpdateRange(0,this.head*n)
          attr.addUpdateRange((capacity-last)*n,last*n)
        }
        attr.needsUpdate=true
      }
    }
  }
}

// The lip has a moving, perforated, transparent sheet of water. The
// splash at its foot and the airborne mist are shaded separately.
function whitewater(parent:Node,uniforms:Record<string,T.IUniform>){
  const geo=new T.BufferGeometry(),pos:number[]=[]
  const rows=1320,columns=17
  const shift={value:0}
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++)pos.push(i/columns,(j-595)*.168,0)
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setIndex(gridIndex(columns,rows))
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,forceSinglePass:true,depthWrite:false,transparent:true,uniforms:{...uniforms,shift},
    vertexShader:`
      ${waveField}
      ${openField}
      uniform sampler2D pattern;
      uniform float shift,clockTime;
      varying vec4 reach;
      varying vec3 ray;
      void main(){
        float s=shift+position.y,q=position.x,t=clockTime;
        float k=barrel(s,t);
        float bank;
        vec3 tip=shoal(water(10.7,s,t,k),10.7,t,bank);
        vec2 v=vec2(s*.073,q*.26-t*.37);
        vec4 f=texture2D(pattern,v);
        vec4 g=texture2D(pattern,v*2.81);
        float h=smoothstep(.49,.966,k);
        float stretch=(.25+.75*f.b+.17*g.b)*.93;
        vec3 p=tip;
        p.x-=q*h*(.783+.238*f.r+.147*g.r)+.037*(f.r-.5);
        p.y-=q*h*(.65+.35*q)*tip.y*1.1+(1.-h)*q*stretch;
        p.z+=q*(.14*f.g+.063*g.g-.091);
        p.x+=q*(1.-h)*.51;
        float span=abs(s+cameraPosition.z);
        float edge=smoothstep(17.,42.,span)*h;
        p.y-=q*q*edge*.422;
        p.y*=1.-smoothstep(69.,151.,span);
        ray=p-cameraPosition;
        float cover=rollSize.w>0.?pocketAt(vec2(chartX(10.7),-s)):0.;
        reach=vec4(q,s,k,(1.-cover)*(1.-openSea));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D pattern,foam;
      ${portalGLSL}
      uniform vec3 sun,focusPoint;
      varying vec4 reach;
      varying vec3 ray;
      void main(){
        float q=reach.x,k=reach.z,d=length(ray),s=reach.y,t=clockTime;
        vec2 uv=vec2(s*.32,q*.33-t*.693);
        vec4 r=texture2D(pattern,uv*.45);
        vec4 h=texture2D(pattern,uv+(r.rg-.5)*.037);
        float body=texture2D(foam,uv+h.rg*.018).r;
        float mist=texture2D(foam,uv*vec2(2.1,1.22)+h.gr*.047).r;
        float fall=smoothstep(.38,.937,k);
        float grit=max(.006,.26+.4*r.b+.31*h.b-.49*q);
        float light=pow(max(0.,dot(normalize(ray),sun)),6.);
        vec3 shine=vec3(.118,.389,.447)+vec3(1.21,.728,.293)*light;
        vec3 color=mix(shine,vec3(1.34,1.27,1.18),min(1.,body+mist*.49+.2*r.b));
        float density=grit*.634+body*.71+mist*.61;
        density*=1.-smoothstep(.03,1.,q*(1.08-.49*fall));
        density*=.493+.507*fall;
        vec3 eye=focusPoint-cameraPosition;
        float radius=length(ray-eye*clamp(dot(eye,ray)/max(.001,dot(eye,eye)),0.,1.));
        density*=mix(.127,1.,smoothstep(.18,1.51,radius));
        // Close the silhouette of the distant lip as the individual
        // bubbles shrink into a single, sunlit sheet of spindrift.
        float far=smoothstep(18.,49.,d);
        density=mix(density,.47+.34*r.b+.189*body-.219*q,far*fall);
        density*=reach.w*smoothstep(.831,3.527,d)*(1.-smoothstep(76.,99.,d));
        color=mix(color,vec3(.379,.647,.739)+vec3(.794,.518,.162)*light,far*.613);
        float night=nightAt(cameraPosition+ray);
        color=mix(color,color*vec3(.014,.184,.324)+vec3(.01,.644,1.033)*body*mist,night);
        gl_FragColor=vec4(color,min(1.,density));
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false;mesh.renderOrder=3
  mesh.onBeforeRender=(_r,_s,camera)=>{shift.value=Math.floor(-camera.position.z/.168)*.168}
  parent.add(mesh)
  windblown(parent,uniforms)
}

function windblown(parent:Node,uniforms:Record<string,T.IUniform>){
  const r=rng(47102),count=16248
  const geo=new T.InstancedBufferGeometry()
  geo.instanceCount=count
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('scatter',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},r),4))
  geo.setAttribute('spray',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},r),4))
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      ${waveField}
      ${openField}
      uniform float clockTime;
      uniform vec3 focusPoint;
      attribute vec4 scatter,spray;
      varying vec2 uvp;
      varying vec4 detail;
      varying vec3 ray;
      void main(){
        float t=clockTime;
        bool beyond=gl_InstanceID>=13840;
        float range=beyond?204.:56.;
        // The lattice is fixed to the sea. Wrapping happens outside the
        // visible range, never at a fixed point on the screen.
        float anchor=beyond?102.:10.;
        float s0=mod(scatter.x*range+cameraPosition.z+anchor,range)-anchor-cameraPosition.z;
        float life=.37+.713*spray.z;
        float age=fract(t/life+scatter.w);
        float dt=age*life;
        float k=barrel(s0,t-dt);
        bool cloud=beyond||spray.x>.934;
        bool fine=!beyond&&spray.x<.54;
        bool crash=k>.46&&scatter.z>.649;
        float bank;
        vec3 p=shoal(water(10.68,s0,t-dt,k),10.68,t-dt,bank);
        if(crash){
          float down=smoothstep(.48,.967,k);
          p.y=mix(p.y,.09,down)+.059*scatter.y;
          p.x-=down*(.63+.55*spray.w);
        }
        float wind=1.46*spray.w+1.85*spray.y+.42;
        float jump=.41+4.41*scatter.y*scatter.y;
        vec3 v=vec3(-wind,jump,scatter.z*1.8+.19);
        if(crash){v.x=3.17*spray.w-1.38;v.y*=.97;}
        p+=dt*v*(1.-.245*age);
        p.y-=(cloud?1.68:4.91)*dt*dt;
        p.x+=.17*(scatter.y-.5);
        ray=p-cameraPosition;
        vec4 center=viewMatrix*vec4(p,1.);
        float d=length(ray);
        float radius=fine?.007+.026*spray.y:cloud?.53+.59*scatter.z:.11+.247*scatter.z;
        radius*=cloud?.46+age:.73+.54*age;
        vec3 eye=focusPoint-cameraPosition;
        float fall=length(ray-eye*clamp(dot(eye,ray)/max(.001,dot(eye,eye)),0.,1.));
        float clear=mix(fine?.423:.087,1.,smoothstep(.138,1.54,fall));
        float coverage=clear*(1.-smoothstep(23.,45.,d))*smoothstep(.456,3.24,d);
        if(beyond){
          radius*=.86+.54*spray.y;
          coverage=.87*smoothstep(13.,39.,d)*(1.-smoothstep(64.,96.,d));
        }
        if(rollSize.w>0.)coverage*=1.-pocketAt(vec2(chartX(10.68),-s0));
        coverage*=1.-openSea;
        coverage*=1.-.39*shoulder*(1.-smoothstep(6.,35.,abs(s0-channel.x)));
        coverage*=smoothstep(-.09,.29,p.y)*(1.-smoothstep(.23,1.,age))*(.72+.28*k);
        vec2 dir=normalize((mat3(viewMatrix)*(v-vec3(0.,dt*6.5,0.))).xy+.00001);
        center.xy+=radius*(dir*position.x*(fine?1.87:1.26)+vec2(-dir.y,dir.x)*position.y);
        gl_Position=projectionMatrix*center;
        uvp=position.xy;
        detail=vec4(beyond?.98:spray.x,coverage,age,scatter.w);
      }
    `,
    fragmentShader:`
      ${portalGLSL}
      uniform vec3 sun;
      uniform sampler2D foam,pattern;
      varying vec4 detail;
      varying vec3 ray;
      varying vec2 uvp;
      void main(){
        float r=dot(uvp,uvp);
        if(r>=1.||detail.y<.004)discard;
        float kind=detail.x;
        float light=pow(max(0.,dot(normalize(ray),sun)),4.);
        vec3 c=vec3(.429,.621,.87)+vec3(1.226,.648,.177)*light;
        float a=1.-smoothstep(.09,1.,r);
        if(kind<.54){
          c*=.87+1.21*detail.w;
          a*=.69;
        }else{
          vec2 uv=.178*uvp+vec2(detail.w,.28*detail.z);
          float n=texture2D(pattern,uv*.391).b;
          float lace=texture2D(foam,uv+n*.02).r;
          if(kind>.934) a*=.105*(n+.63*lace+.22)*(1.-r);
          else a*=.11*n+lace*.82;
          c*=.76+.33*n+.26*lace;
        }
        float moon=nightAt(cameraPosition+ray);
        c=mix(c,c*vec3(.044,.241,.431)+vec3(.051,.396,.791)*detail.w,moon);
        gl_FragColor=vec4(c,min(1.,a*detail.y));
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false
  mesh.renderOrder=4
  parent.add(mesh)
}
