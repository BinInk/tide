import * as T from 'three'
import { clamp, mix, smooth, TAU } from '../core/math'
import { group, v3, ring, solid, ellipse } from '../world/graphics'
import { swell, wave, waveRadius, type SurfState } from '../levels/wave'
import { directLight } from './shade'
import { waterBounce } from './bounce'
import { duskGLSL, type TideSky } from './sky'

const {sin,cos,abs,sign}=Math
const power=(x:number,k:number)=>sign(x)*abs(x)**k
// The feet are pinned in board coordinates. The rear deck carries a 13 mm
// traction pad. Each contact is fitted against the heel and forefoot.
export const stance:[number,number,number][]=[[-.059,.147,-.344],[-.068,.162,.388]]
const outline=[
  [-1.076,.001,.208,.01],[-1.051,.045,.187,.029],[-.979,.097,.151,.043],
  [-.793,.166,.108,.059],[-.544,.223,.084,.067],[-.324,.255,.074,.074],
  [-.075,.26,.067,.076],[.22,.246,.071,.071],[.392,.228,.077,.067],
  [.585,.202,.088,.06],[.775,.153,.104,.05],[.88,.103,.119,.038],
  [.908,.051,.124,.033],[.912,.001,.125,.03]
].map(p=>new T.Vector4(...p))
function deckShape(){
  const pos:number[]=[],index:number[]=[],chart:number[]=[]
  const nx=56,ny=(outline.length-1)*9
  function at(i:number){return outline[Math.max(0,Math.min(outline.length-1,i))]}
  for(let i=0;i<=ny;i++){
    const k=Math.min(Math.floor(i/9),outline.length-2),t=(i-9*k)/9
    const a=at(k-1),b=at(k),c=at(k+1),d=at(k+2)
    const section=b.clone().multiplyScalar(1-.5*t*t*(5-3*t))
    section.addScaledVector(a,-.5*t*(1-t)*(1-t)).addScaledVector(c,.5*t*(1+4*t-3*t*t)).addScaledVector(d,-.5*t*t*(1-t))
    const {x:z,y:width,z:h,w:thick}=section
    for(let j=0;j<=nx;j++){
      const q=j/nx*TAU
      const u=power(sin(q),.72),v=power(cos(q),.64)
      const x=u*width,top=smooth(.02,.95,v)
      const traction=smooth(.218,.24,z-.33*abs(x))*smooth(.842,.828,z)*smooth(.84,.79,abs(u))*top
      const pad=traction*(.013+.018*smooth(.72,.832,z))
      const concave=.005*abs(u)**2+.005*top*smooth(.48,.9,z)
      const y=h-thick*.49*(1-v)-concave+pad
      pos.push(x,y,z);chart.push(u,v,traction)
      if(i<ny&&j<nx){
        const n=i*(nx+1)+j
        index.push(n,n+nx+1,n+1,n+1,n+nx+1,n+nx+2)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('rail',new T.Float32BufferAttribute(chart,3))
  geo.setIndex(index);geo.computeVertexNormals()
  return geo
}

const boardVertex=`
  attribute vec3 rail;
  varying vec3 pos,uvt,wp,wn;
  void main(){
    pos=position;uvt=rail;
    wn=mat3(modelMatrix)*normal;
    wp=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const deckFragment=`
  ${duskGLSL}
  ${waterBounce}
  ${directLight}
  varying vec3 pos,uvt,wp,wn;
  uniform float hood,feet,grip,tweak;
  uniform vec3 ankles[2],knees[2],beamLocal;
  float shadeFromLeg(vec3 p,vec3 ankle,vec3 knee) {
    // Closest point on a segment to a ray in the direction of the sun.
    vec3 a=ankle-p,axis=knee-ankle;
    vec3 left=axis-beamLocal*dot(axis,beamLocal);
    float s=sat(-dot(a,left)/max(dot(left,left),.00001));
    vec3 offset=a+s*axis;
    float d=max(0.,dot(offset,beamLocal));
    float dist=length(offset-d*beamLocal);
    float width=.053+.022*s+.007*sin(s*3.1416);
    float penumbra=.011+.082*d;
    return (1.-smoothstep(width-penumbra,width+penumbra,dist))*smoothstep(.004,.069,d);
  }
  float aa(float v){return max(.0001,fwidth(v)*.77);}
  float line(float v,float h){return 1.-smoothstep(h-aa(v),h+aa(v),abs(v));}
  float occlusion(vec2 p,vec2 a,vec2 b) {
    vec2 v=b-a;
    vec2 d=p-a-v*sat(dot(p-a,v)/dot(v,v));
    return .74*exp(-362.*dot(d,d))+.47*exp(-124.*dot(d,d))+.37*(1.-smoothstep(.02,.037,length(d)));
  }
  void main(){
    vec2 p=pos.xz;
    float x=p.x,z=p.y,c=abs(uvt.x);
    vec3 paper=vec3(.83,.839,.751),navy=vec3(.003,.026,.047);
    vec3 gold=vec3(.92,.443,.089),coral=vec3(.893,.086,.022);
    vec3 sea=vec3(.024,.291,.265);
    float over=smoothstep(-.2,.34,uvt.y);
    float stripe=z+.18*x+.106*cos(15.*x);
    vec3 color=paper;
    color=mix(color,coral,smoothstep(.867,.89,c));
    color=mix(color,navy,line(c-.818,.006));
    color=mix(color,gold,line(c-.846,.012));
    color=mix(color,sea,.7*smoothstep(.63,.857,z));
    // Balsa stringer, twin arcs around a rising sun and tail inlays.
    color=mix(color,vec3(.361,.212,.093),line(x,.0027)*.68);
    vec2 crest=vec2(p.x,z+.809);
    float rad=length(crest);
    color=mix(color,navy,1.-smoothstep(.069,.073,rad));
    color=mix(color,paper,1.-smoothstep(.065,.067,rad));
    color=mix(color,coral,1.-smoothstep(.044,.047,rad));
    float curl=z+.809+.008*sin(x*51.);
    color=mix(color,sea,line(curl,.005)*line(x,.064));
    color=mix(color,navy,line(curl-.013,.0034)*line(x,.052));
    color=mix(color,coral,line(stripe-.514,.007));
    color=mix(color,gold,line(stripe-.488,.003));
    float pad=smoothstep(.14,.31,uvt.z);
    vec2 diamond=vec2(1.12*x+z,1.12*x-z)*64.;
    float detail=1.-smoothstep(.29,1.2,length(fwidth(diamond)));
    vec2 groove=abs(fract(diamond)-.5);
    float divot=mix(.55,smoothstep(.038,.18,min(groove.x,groove.y)),detail);
    vec3 rubber=mix(navy,vec3(.017,.081,.098),divot);
    rubber*=.37+.63*smoothstep(.004,.006,abs(abs(x)-.065-.043*abs(z-.46)));
    rubber=mix(rubber,coral,line(z-.759-.23*abs(x),.009));
    rubber=mix(rubber,paper,line(z-.78-.23*abs(x),.002));
    color=mix(color,rubber,pad);
    vec3 n=normalize(wn),v=normalize(cameraPosition-wp),h=normalize(sun+v);
    float facing=sat(dot(v,n)),diffuse=sat(.14+.85*dot(n,sun));
    vec3 range=twilight(reflect(-v,n));
    float spec=pow(sat(dot(h,n)),126.);
    float sheen=pow(1.-facing,3.8);
    float shadow=occlusion(p,vec2(-.089,-.328),vec2(.066,-.457));
    shadow+=occlusion(p,vec2(-.106,.396),vec2(.119,.359));
    float occ=over*min(.954,.696*shadow)*feet;
    // The palm encloses the rail while the thumb presses the deck.
    vec3 thumb=pos-vec3(.227,.056,-.075-.238*tweak);
    float wrap=length(vec2(pos.x-.267,max(0.,abs(pos.z+.238*tweak)-.047)));
    float hand=.58*exp(-1743.*dot(thumb,thumb))+.47*exp(-912.*wrap*wrap);
    occ=1.-(1.-occ)*(1.-hand*grip*feet);
    float silhouette=max(shadeFromLeg(pos,ankles[0],knees[0]),shadeFromLeg(pos,ankles[1],knees[1]));
    float blocked=feet*over*silhouette*smoothstep(-.14,.27,beamLocal.y)*(1.-.8*hood);
    blocked=max(blocked,shadeAt(wp,n,1.28)*(.941-.68*hood));
    vec3 lit=color*(vec3(.53,.66,.78)*(1.-.53*hood)+vec3(1.52,.805,.37)*diffuse*(1.-.83*hood)*(1.-blocked));
    lit+=((.041+.69*sheen)*range+evening*spec*2.8*(1.-blocked))*(1.-.8*pad)*(1.-.69*hood);
    float night=nightAt(wp);
    lit=mix(lit,lit*vec3(.085,.218,.344)+vec3(.009,.099,.16)*(1.-pad)*(.13+.87*sheen),night);
    lit+=bounceLight(wp,n,night,hood)*(.43+.48*sheen);
    gl_FragColor=vec4(lit*(1.-occ)*(1.-.25*blocked),1.);
    #include <colorspace_fragment>
  }
`

function fins(board:T.Group){
  const mat=solid(0x083038,54,0xa3b5bc)
  const wing=new T.Shape()
  wing.moveTo(-.075,0)
  wing.quadraticCurveTo(-.031,-.109,.102,-.139)
  wing.quadraticCurveTo(.087,-.072,.062,-.051)
  wing.quadraticCurveTo(.049,-.014,.069,0)
  const geo=new T.ExtrudeGeometry(wing,{depth:.009,bevelThickness:.002,bevelSize:.003,bevelSegments:3,curveSegments:9})
  for(const side of [-1,0,1]){
    const m=new T.Mesh(geo,mat)
    m.position.set(side*.123,side?.035:.046,side?.527:.735)
    m.rotation.set(0,-Math.PI*.5,side*.107,'ZXY')
    if(side)m.scale.set(.832,.807,.784)
    board.add(m)
  }
}

// A single continuous tether curves from the cuff to the leash plug. It
// is sampled in the moving plane of the deck even when the tail is airborne.
export class Shortboard {
  private readonly hood={value:0}
  private readonly feet={value:1}
  private readonly grip={value:0}
  private readonly tweak={value:0}
  private readonly anchor:T.Group
  private readonly ankles=stance.map(p=>v3(...p))
  private readonly knees=[v3(),v3()]
  private readonly beam=v3()
  private readonly relative=new T.Quaternion()
  private readonly point=v3()
  private readonly normal=v3()
  private readonly mesh:T.BufferGeometry
  private readonly path=new T.CatmullRomCurve3(Array.from({length:8},()=>v3()))
  private readonly cord
  private readonly p=v3()
  private readonly axis=v3()
  private readonly across=v3()
  private readonly out=v3()
  constructor(private root:T.Group,private sky:TideSky){
    this.anchor=group(root)
    const mat=new T.ShaderMaterial({
      vertexShader:boardVertex,fragmentShader:deckFragment,
      uniforms:{...sky.uniforms,hood:this.hood,feet:this.feet,grip:this.grip,tweak:this.tweak,ankles:{value:this.ankles},knees:{value:this.knees},beamLocal:{value:this.beam}}
    })
    root.add(new T.Mesh(deckShape(),mat))
    fins(root)
    const cord=solid(0x101825,37,0x656681)
    const foam=solid(0x102336,21)
    const ivory=solid(0xeeb976)
    this.anchor.position.set(-.068,.215,.39)
    ellipse(this.anchor,foam,0,0,0,.052,.038,.054,18)
    const trim=ring(this.anchor,ivory,0,-.001,0,.049,.0026)
    trim.rotation.x=Math.PI/2
    const plug=ring(root,ivory,0,.132,.852,.021,.006)
    plug.rotation.x=Math.PI/2
    ellipse(root,cord,0,.129,.852,.021,.007,.021)
    const geo=this.mesh=new T.BufferGeometry(),indices:number[]=[]
    for(let i=0;i<38;i++)for(let j=0;j<6;j++){
      const k=i*6+j,l=i*6+(j+1)%6
      indices.push(k,l,k+6,k+6,l,l+6)
    }
    this.cord=new T.BufferAttribute(new Float32Array(39*6*3),3)
    this.cord.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position',this.cord)
    geo.setIndex(indices)
    const line=new Float32Array(39*6)
    for(let i=0;i<39;i++)line.fill(i/38,i*6,i*6+6)
    geo.setAttribute('along',new T.BufferAttribute(line,1))
    const leash=new T.Mesh(geo,new T.ShaderMaterial({
      uniforms:sky.uniforms,transparent:true,depthWrite:true,
      vertexShader:`
        attribute float along;
        varying float travel;
        varying vec3 wn,wp;
        void main(){
          travel=along;
          wp=(modelMatrix*vec4(position,1.)).xyz;
          wn=mat3(modelMatrix)*normal;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }
      `,
      fragmentShader:`
        uniform vec4 realms;
        uniform vec3 sun,moon;
        varying float travel;
        varying vec3 wn,wp;
        void main(){
          vec3 n=normalize(wn),v=normalize(cameraPosition-wp);
          vec3 l=mix(sun,moon,realms.w);
          vec3 vinyl=vec3(.006,.017,.032);
          float guard=smoothstep(.813,.89,travel);
          float phase=1.-smoothstep(.13,.3,abs(fract(travel*67.)-.5));
          vinyl*=1.-.62*guard*phase;
          float rim=pow(1.-abs(dot(v,n)),3.);
          vec3 glint=mix(vec3(.73,.648,.482),vec3(.189,.51,.83),realms.w);
          vec3 color=vinyl+glint*(.177*rim+.789*pow(max(0.,dot(n,normalize(l+v))),29.));
          float wet=smoothstep(.21,.59,travel)*(1.-smoothstep(.68,.93,travel));
          gl_FragColor=vec4(color,.989-.47*wet);
          #include <colorspace_fragment>
        }
      `
    }))
    leash.renderOrder=2
    leash.frustumCulled=false
    root.add(leash)
  }
  private afloat(a:SurfState,p:T.Vector3,offset:number,amount:number){
    // Resolve signed distance on the near side of the curling wave.
    // The tether can trail through foam without vanishing behind a crest.
    const v=this.point.copy(p).applyQuaternion(this.root.quaternion)
    const x=v.x+a.x,s=a.s-v.z,y=v.y+a.y
    if(a.ocean&&a.reefBand>.83){
      const h=a.ground+(x-a.x)*(sin(a.yaw)*a.waterPitch+cos(a.yaw)*a.waterBank)
        +(s-a.s)*(cos(a.yaw)*a.waterPitch-sin(a.yaw)*a.waterBank)
      p.y+=amount*clamp(offset+h-y,-.19,.36)
      return
    }
    const local=x+1.13-swell(s,a.time,a.reefBand)
    const u=local<0?local:Math.asin(clamp(local/waveRadius(s,a.time,a.reefBand),0,.862))*3.16
    const surface=wave(u,s,a.time,a.tideOffset,0,a.reefBand),theta=Math.max(0,u/3.16)
    const distance=(y-surface.y)*cos(theta)-(x-surface.x)*sin(theta)
    const up=this.normal
    const projection=Math.max(.45,up.y*cos(theta)-up.x*sin(theta))
    p.y+=amount*clamp((offset-distance)/projection,-.19,.36)
  }
  update(a:SurfState,calf:T.Vector3,front:T.Vector3,view:number){
    this.feet.value=smooth(.84,.53,view)
    this.grip.value=smooth(.934,1,a.grab)
    this.tweak.value=a.tweak
    this.knees[0].copy(front);this.knees[1].copy(calf)
    this.beam.copy(this.sky.light).lerp(this.sky.moon,this.sky.gates.light.w).normalize()
      .applyQuaternion(this.relative.copy(this.root.parent!.quaternion).multiply(this.root.quaternion).invert())
    this.normal.set(0,1,0).applyQuaternion(this.root.quaternion)
    this.hood.value=a.curl
    const {points}=this.path
    const v=this.axis.copy(calf).sub(this.p.set(...stance[1])).normalize()
    this.anchor.position.copy(this.p).addScaledVector(v,.062)
    this.anchor.quaternion.setFromUnitVectors(this.out.set(0,1,0),v)
    const tail=.167+.051*sin(5.2*a.time)+.117*a.lean+.114*a.air*Math.tanh(.13*a.yawRate)
    const lift=a.air*(.126+.046*Math.tanh(.131*a.flipRate)),back=1.112+.064*sin(a.time*4.2)
    points[0].copy(this.anchor.position).add(this.p.set(-.033,0,.012))
    points[1].copy(points[0]).add(this.p.set(-.071,-.013,.111))
    points[2].set(-.21,.128,.688)
    points[3].set(-.218-.056*a.air,.089+lift,.893)
    points[4].set(-tail,.037+lift,back)
    points[5].set(-.075-tail*.11,.027+lift*1.08,back+.069)
    points[6].set(.027+.023*sin(a.time*5.72),.079+.14*lift,1.053)
    const water=(1-a.camRide)*(1-smooth(.009,.237,a.height))*(a.ocean?1:1-smooth(2.71,3.32,a.u))
    if(water>0){
      this.afloat(a,points[3],.038,water*.69)
      this.afloat(a,points[4],.016,water)
      this.afloat(a,points[5],.019,water)
      this.afloat(a,points[6],.035,water*.94)
    }
    points[7].set(0,.137,.852)
    for(let i=0;i<=38;i++){
      const f=i/38,rad=mix(.0084,.0035,smooth(0,.092,f)*smooth(1,.867,f))
      this.path.getPoint(f,this.p)
      this.path.getTangent(f,this.axis)
      this.across.set(this.axis.z,0,-this.axis.x).normalize()
      this.out.crossVectors(this.axis,this.across)
      for(let j=0;j<6;j++){
        const d=TAU*j/6,l=rad*cos(d),k=rad*sin(d)
        this.cord.setXYZ(i*6+j,this.p.x+l*this.across.x+k*this.out.x,this.p.y+k*this.out.y,this.p.z+l*this.across.z+k*this.out.z)
      }
    }
    this.cord.needsUpdate=true
    this.mesh.computeVertexNormals()
  }
}
