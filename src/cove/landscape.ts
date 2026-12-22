import * as T from 'three'
import { group, type Assets, gridIndex } from '../world/graphics'
import type { SurfState } from '../levels/wave'
import { directLight } from '../tide/shade'
import { type TideSky } from '../tide/sky'
import { maritime } from './atmosphere'
import { tideGLSL, swashGLSL } from './water'
import { makeMap, Meadow } from './meadow'
import { Moon } from './moon'
import { Oasis } from './oasis'
import { Footprints } from './imprints'
import { type Island, islands, centerX, centerZ, sandbar, shoreDistance } from './shore'
import { fbm } from '../core/math'

const {ceil,hypot,max,cos,sin}=Math
type Uniforms=Record<string,T.IUniform>
const groundVertex=`
  varying vec3 wp,n;
  varying vec2 pattern;
  attribute vec2 bank;
  void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    n=mat3(modelMatrix)*normal;
    pattern=bank;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const groundFragment=`
  ${maritime}
  ${directLight}
  ${tideGLSL}
  ${swashGLSL}
  varying vec3 wp,n;
  varying vec2 pattern;
  uniform sampler2D beachColor,beachNormals,stoneColor,stoneNormals,footChart;
  uniform vec2 stepCenter;
  uniform float coveAir;
  const mat2 turn=mat2(.917,.399,-.399,.917);
  void main(){
    vec3 eye=cameraPosition-wp;
    vec3 v=normalize(eye);
    float d=length(eye);
    float night=nightAt(wp);
    vec3 beam=normalize(mix(sun,moon,night));
    vec3 key=normalize(vec3(beam.x,.537,beam.z));
    vec2 uv=wp.xz;
    float gap=pattern.x;
    vec3 sand=texture2D(beachColor,uv*.344).rgb;
    vec3 small=texture2D(beachColor,turn*uv*.89).rgb;
    vec3 rock=texture2D(stoneColor,uv*.092).rgb;
    vec3 macro=texture2D(stoneColor,turn*uv*.038).rgb;
    vec2 shore=texture2D(beachNormals,uv*.344).xy-.5;
    shore+=(texture2D(beachNormals,turn*uv*.89).xy-.5)*turn*.53;
    vec2 grit=texture2D(stoneNormals,uv*.092).xy-.5;
    float rim=length(fwidth(uv));
    float pebbles=dot(rock,vec3(.4,.7,-.5));
    float trail=(pattern.y-.743)+4.1*(rock.r-.104)+4.6*(macro.r-.16);
    float forest=smoothstep(5.4,12.4,gap+pebbles*4.)*smoothstep(.08,2.56,trail);
    float path=smoothstep(6.9,11.7,gap);
    float grass=smoothstep(.006,.121,rock.g-rock.b+macro.g*.23+pebbles*.21);
    vec3 normal=normalize(n);
    normal=normalize(normal+mix(shore,grit*1.24,forest).xxy*vec3(1.16,0.,1.16));
    vec3 base=mix(sand,small,.283);
    base=mix(base*vec3(1.94,2.01,2.26),vec3(.779,.576,.383),.59);
    base*=.83+.258*pebbles+.298*macro.r;
    base=mix(base,base*vec3(.849,.678,.574),path);
    vec3 foliage=mix(rock*vec3(1.375,1.581,1.22),vec3(.066,.138,.046)*(macro.r*2.28+.431),.844*grass);
    base=mix(base,foliage,forest);
    float wet=1.-smoothstep(.122,.82,wp.y+rock.r*.164+sin(gap*1.94+clockTime)*.042);
    float damp=smoothstep(.013,.057,abs(.18-wp.y+.077*sin(uv.y*1.68+rock.r)));
    base*=mix(vec3(1.),vec3(.591,.541,.581),wet);
    vec2 pos=.5+(wp.xz-stepCenter)/10.94;
    vec2 prints=texture2D(footChart,pos).rg*(1.-smoothstep(.421,.499,max(abs(pos.x-.5),abs(pos.y-.5))));
    prints*=1.-forest*.713;
    base*=1.-.417*prints.r+.162*prints.g;
    float direct=sat(dot(key,normal));
    float cloud=shadeTree(wp,normal);
    float light=(1.-.853*cloud);
    vec3 skyLight=mix(vec3(.213,.24,.318),vec3(.529,.531,.684),sat(normal.y));
    float brightness=dot(normal,beam)*.5+.5;
    vec3 diffuse=base*(skyLight*(1.-.171*cloud)+vec3(1.67,.931,.477)*light*(.278*brightness+.754*direct));
    float facing=1.-sat(dot(normal,v));
    float sheen=.051+.79*pow(facing,4.);
    vec3 reflected=reflect(-v,normal);
    vec3 sky=twilightAt(normalize(vec3(reflected.x,max(reflected.y,.014),reflected.z)),night);
    float shiny=pow(sat(dot(beam,reflected)),256.)*1.13+pow(sat(dot(key,reflected)),67.)*.227;
    vec3 gold=vec3(1.24,.693,.294)*shiny*light;
    vec3 twilight=base*vec3(.104,.229,.439)*(.7+.62*light*brightness);
    vec3 lit=mix(diffuse,twilight,night);
    lit=mix(lit,sky,wet*wet*sheen*(.784+.194*damp)*(1.-.571*cloud));
    lit+=gold*(.01+.73*wet)*mix(vec3(1.),vec3(.119,.414,.84),night);
    lit+=night*vec3(.017,.139,.232)*wet*(.2+.53*pebbles);
    if(gap<3.3&&d<74.){
      float head=wp.y-waterline(uv,clockTime,gap);
      vec3 swash=washAt(uv,head,clockTime,gap);
      float fade=1.-smoothstep(46.,74.,d);
      vec3 sheet=mix(lit*vec3(.807,.831,.902),sky,.19+.34*sheen);
      lit=mix(lit,sheet,swash.z*fade*(.212+.613*swash.x));
      lit=mix(lit,wetSand(lit,swash,night,head),fade);
      lit=mix(lit,frothAt(night,swash.y),min(.961,swash.y*fade)*(.77+.23*light));
    }
    vec3 delta=wp-coveContact.xyz;
    if(dot(delta,delta)<49.){
      float occlusion=shadeAt(wp,normal,2.14);
      float foot=exp(-dot(delta.xz,delta.xz)*5.6)*coveContact.w;
      lit*=1.-max(.561*foot*(1.-coveAir),.577*occlusion);
      lit+=vec3(.21,.627,.889)*prints.g*night;
    }
    lit*=1.-.107*smoothstep(.142,.61,rim)*forest;
    gl_FragColor=vec4(coastLight(lit,wp,night),1.);
    #include <colorspace_fragment>
  }
`
function surface(c:Island,meadow:Meadow){
  const a=c.rx*1.244+3.5,b=c.rz*1.244+3.5
  const nx=ceil(2*a/.688),nz=ceil(2*b/.688)
  const count=(nx+1)*(nz+1)
  const vertices=new Float32Array(count*3),data=new Float32Array(count*2)
  const heights=new Float32Array(count*4)
  let j=0
  for(let row=0;row<=nz;row++)for(let i=0;i<=nx;i++,j++){
    const x=(2*i/nx-1)*a,z=(2*row/nz-1)*b
    const d=shoreDistance(c,x,z)
    vertices[j*3]=x
    vertices[j*3+1]=sandbar(c,x,z,d)
    vertices[j*3+2]=z
    data[j*2]=d
    data[j*2+1]=Math.abs(x*cos(c.theta)+z*sin(c.theta))
    heights[j*4]=vertices[j*3+1]
    heights[j*4+1]=d
    heights[j*4+2]=data[j*2+1]
    heights[j*4+3]=fbm(x*.283+13,z*.283-4.2,3)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(vertices,3))
  geo.setAttribute('bank',new T.BufferAttribute(data,2))
  const tris=gridIndex(nx,nz,true),keep:number[]=[]
  for(let i=0;i<tris.length;i+=3){
    const j=tris[i],k=tris[i+1],l=tris[i+2]
    if(max(data[2*j],data[2*k],data[2*l])> -7.13)keep.push(j,k,l)
  }
  geo.setIndex(keep)
  geo.computeVertexNormals()
  meadow.add(c,makeMap(heights,nx+1,nz+1,a,b))
  return geo
}

export class Archipelago {
  readonly feet=new Footprints()
  private readonly meadow:Meadow
  private readonly moon:Moon
  private readonly oasis:Oasis
  private readonly contact={value:new T.Vector4()}
  private readonly air={value:0}
  private readonly groups:T.Group[]=[]
  private readonly uniforms:Uniforms
  constructor(scene:T.Scene,sky:TideSky,assets:Assets){
    const tile=(name:string,aniso=4)=>{
      const t=assets.tile(name,aniso)
      if(name.endsWith('_normal'))t.colorSpace=T.NoColorSpace
      return {value:t}
    }
    this.uniforms={...sky.uniforms,...this.feet.uniforms,coveContact:this.contact,coveAir:this.air,
      bubbles:tile('foam'),beachColor:tile('sand',8),beachNormals:tile('sand_normal',8),
      stoneColor:tile('basalt'),stoneNormals:tile('basalt_normal'),
      bark:tile('palm'),barkNormal:tile('palm_normal')}
    this.oasis=new Oasis(this.uniforms)
    this.moon=new Moon(scene,this.uniforms)
    this.meadow=new Meadow(scene,this.uniforms)
    const material=new T.ShaderMaterial({
      uniforms:this.uniforms,vertexShader:groundVertex,fragmentShader:groundFragment
    })
    for(const c of islands){
      const g=group(scene,c.x,0,c.z)
      const ground=new T.Mesh(surface(c,this.meadow),material)
      ground.layers.enable(1);ground.layers.enable(2)
      g.add(ground)
      this.moon.plant(g,c)
      this.oasis.plant(g,c)
      this.groups.push(g)
    }
    // Reflections, canopy shadows and the actual lens see different parts
    // of each grove. Cull individual instances for the current camera.
    scene.onBeforeRender=(_r,_scene,camera)=>{
      const p=this.contact.value
      for(const c of islands){
        const g=this.groups[c.id]
        if(!g.visible)continue
        const x=p.x-g.position.x,z=p.z-g.position.z
        this.oasis.show(c,x,z,hypot(x,z)-max(c.rx,c.rz),g,camera)
      }
    }
  }
  show(a:SurfState){
    this.contact.value.set(a.x,a.ground,a.z,a.land)
    this.air.value=a.air
    this.moon.show(a)
    this.meadow.show(a)
    // The tour and the helm use the same coast, including its reflections.
    for(const c of islands){
      const g=this.groups[c.id]
      const x=centerX(c,a.x),z=centerZ(c,a.z)
      g.position.set(x,0,z)
      const gap=hypot(a.x-x,a.z-z)-max(c.rx,c.rz)
      g.visible=gap<250
    }
  }
  dispose(){this.feet.dispose();this.meadow.dispose()}
}
