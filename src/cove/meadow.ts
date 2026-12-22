import * as T from 'three'
import { rng, TAU } from '../core/math'
import { type Island, closest, centerX, centerZ } from './shore'
import type { SurfState } from '../levels/wave'
import { duskGLSL } from '../tide/sky'
import { canopyShade } from './canopy'
import { directLight } from '../tide/shade'

const {cos,sin}=Math
export interface HeightMap {data:T.DataTexture;u:number;v:number}
export function makeMap(heights:Float32Array,width:number,height:number,hx:number,hz:number){
  const packed=new Uint16Array(heights.length)
  for(let i=0;i<packed.length;i++)packed[i]=T.DataUtils.toHalfFloat(heights[i])
  const data=new T.DataTexture(packed,width,height,T.RGBAFormat,T.HalfFloatType)
  data.minFilter=data.magFilter=T.LinearFilter
  data.needsUpdate=true
  return {data,u:(width-1)/(width*hx*2),v:(height-1)/(height*hz*2)}
}

// Each cell carries a small thicket of curved, tapered blades. Cells wrap
// in world space outside the visible region. Heights come from the same
// samples used to construct the island, even on steep dunes.
function turf(flowers:boolean){
  const random=rng(flowers?4981:62714)
  const pos:number[]=[],stem:number[]=[],index:number[]=[]
  for(let i=0;i<(flowers?4:8);i++){
    const angle=TAU*random(),length=random()*.57
    const x=cos(angle)*length,z=sin(angle)*length
    const offset=random()
    const base=pos.length/3
    function vertex(t:number,w:number,s:number,id=0){
      pos.push(t,w,s);stem.push(x,z,offset,id)
    }
    vertex(0,-1,0);vertex(0,1,0)
    vertex(.61,-.71,0);vertex(.61,.69,0)
    vertex(1,0,0)
    index.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4)
    if(flowers){
      for(let j=0;j<5;j++){
        const theta=j*TAU/5
        const k=pos.length/3
        vertex(1,0,0,1)
        vertex(1.036,.736*cos(theta-.46),.736*sin(theta-.46),2)
        vertex(1.076,cos(theta),sin(theta),2)
        vertex(1.03,.73*cos(theta+.46),.73*sin(theta+.46),2)
        index.push(k,k+1,k+2,k,k+2,k+3)
      }
    }
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('sprig',new T.Float32BufferAttribute(stem,4))
  geo.setIndex(index)
  return geo
}
const vertex=`
  attribute vec4 sprig;
  uniform vec2 dimensions;
  uniform sampler2D upland;
  uniform vec4 patchInfo,coveContact;
  uniform float clockTime;
  varying vec3 wp;
  varying vec4 color;
  vec3 hash(vec2 p){
    vec3 k=fract(vec3(p.x,p.y,p.x)*vec3(.11369,.13787,.09987));
    k+=dot(k,k.yzx+19.343);
    return fract((k.xxy+k.yzz)*k.zyx);
  }
  void main(){
    float count=dimensions.x,d=dimensions.y;
    float id=float(gl_InstanceID);
    vec2 p=vec2(mod(id,count),floor(id/count))-floor(count*.5)+floor(coveContact.xz/d);
    vec3 random=hash(p);
    vec2 mid=(p+.51*(random.xy-.5)+sprig.xy)*d;
    vec2 uv=(mid-patchInfo.xy)*patchInfo.zw+.5;
    vec4 bank=texture2D(upland,uv);
    vec2 rel=mid-coveContact.xz;
    float dst=length(rel);
    float clear=smoothstep(1.36,3.37,bank.b+bank.a*1.67);
    float wet=smoothstep(3.3,9.1,bank.g+1.43*bank.a);
    float lush=wet*clear;
    float sunspot=smoothstep(-.14,.581,bank.a);
    float spread=.43+sunspot*.514;
    float height=.206+.177*random.b+.172*sprig.z;
    float width=.012+.012*random.g;
    float blade=position.x;
    float flower=step(.5,sprig.w);
    #ifdef BLOOM
      lush*=smoothstep(.12,.55,bank.a)*step(.314,random.x)*(1.-smoothstep(16.,26.,dst));
      height+=.131;
      width=.008;
    #elif defined(WIDE)
      lush*=smoothstep(5.4,11.,dst)*(1.-smoothstep(23.,32.,dst));
      width*=2.76;
      height*=1.23;
    #else
      lush*=1.-smoothstep(9.,13.4,dst);
    #endif
    if(lush<.027||dst>count*d*.5-.336){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float f=min(1.,blade);
    float theta=6.2831853*(sprig.z+random.r);
    vec2 dir=vec2(cos(theta),sin(theta)),span=vec2(-dir.y,dir.x);
    float sway=sin(mid.x*1.42+mid.y*.712-clockTime*2.12+bank.a)+.42*sin(mid.y*2.41+clockTime*2.);
    float wind=(.042+.118*random.r)*f*f*sway;
    float press=(1.-smoothstep(.17,.689,dst))*coveContact.w;
    float h=height*spread*lush;
    wp=vec3(mid.x,bank.r-.052+blade*h*(1.-.61*press),mid.y);
    wp.xz+=dir*(random.x*.513+.156)*h*f*f+vec2(wind,wind*.361)+rel*(.514*f*press);
    wp.xz+=mix(span*width*position.y,(position.y*span+position.z*dir)*(.041+.037*random.b),flower);
    wp.y+=flower*position.z*.012;
    float hue=fract(random.z+sprig.z*.361);
    vec3 base=mix(vec3(.024,.079,.039),vec3(.192,.329,.054),hue);
    base=mix(base,vec3(.414,.369,.131),smoothstep(.69,.97,hue)*f);
    base*=.277+1.186*f;
    #ifdef BLOOM
      vec3 rose=mix(vec3(1.073,.214,.127),vec3(1.217,.891,.499),smoothstep(.236,.721,random.r));
      rose=mix(rose,vec3(.781,.442,1.136),smoothstep(.81,.872,random.r));
      base=mix(base,mix(vec3(1.,.291,.03),rose,smoothstep(1.,1.79,sprig.w)),flower);
    #endif
    color=vec4(base,flower);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const fragment=`
  ${duskGLSL}
  ${canopyShade}
  ${directLight}
  varying vec3 wp;
  varying vec4 color;
  void main(){
    vec3 v=normalize(wp-cameraPosition);
    vec3 sky=vec3(0.,1.,0.);
    float night=realms.w;
    float light=1.-.91*max(shadeTree(wp,sky),shadeAt(wp,sky,2.37));
    float scatter=pow(sat(dot(v,sun)),5.);
    vec3 direct=vec3(1.341,.806,.334)*light*(.631+.89*scatter);
    vec3 fill=vec3(.431,.463,.653);
    vec3 lit=color.rgb*(fill+direct);
    lit+=vec3(.011,.017,.028)+color.w*vec3(.327,.203,.068)*color.rgb;
    vec3 edge=vec3(.049,.107,.19)*(1.+light);
    lit=mix(lit,lit*edge+color.w*vec3(.147,.297,.411),night);
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`
export class Meadow {
  private maps=new Map<Island,HeightMap>()
  private plane=new T.Vector4()
  private upland={value:null as T.Texture|null}
  readonly root=new T.Group()
  constructor(scene:T.Scene,uniforms:Record<string,T.IUniform>){
    for(let i=0;i<3;i++){
      const count=[128,87,72][i]
      const pitch=[.217,.792,.753][i]
      const mat=new T.ShaderMaterial({
        uniforms:{...uniforms,dimensions:{value:new T.Vector2(count,pitch)},upland:this.upland,patchInfo:{value:this.plane}},
        defines:i===2?{BLOOM:1}:i===1?{WIDE:1}:{},side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment
      })
      const g=turf(i===2)
      g.instanceCount=count*count
      const mesh=new T.Mesh(g,mat)
      mesh.frustumCulled=false
      this.root.add(mesh)
    }
    scene.add(this.root)
  }
  add(c:Island,map:HeightMap){
    this.maps.set(c,map)
    if(!this.upland.value)this.upland.value=map.data
  }
  show(a:SurfState){
    this.root.visible=!!a.free&&a.shore> -26
    if(!this.root.visible)return
    const c=closest(a.x,a.z),m=this.maps.get(c)!
    this.plane.set(centerX(c,a.x),centerZ(c,a.z),m.u,m.v)
    this.upland.value=m.data
  }
  dispose(){for(const m of this.maps.values())m.data.dispose()}
}
