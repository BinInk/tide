import * as T from 'three'
import { clamp, rng } from '../core/math'
import type { SurfState } from '../levels/wave'

const capacity=64
const vertexShader=`
  attribute vec4 bead,motion;
  uniform float clockTime,ratio;
  varying vec2 plane;
  varying vec4 drop;
  varying vec2 point;
  void main(){
    float t=clockTime-motion.x;
    float f=t/max(.00001,motion.y);
    if(motion.y<=0.||f>=1.||f<0.){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float alpha=smoothstep(0.,.105,f)*(1.-smoothstep(.19,1.,f));
    float seed=motion.w;
    float speed=1.-exp(-t*13.1);
    float sag=(.2+.8*seed)*t*t;
    vec2 uv=bead.xy+vec2(motion.z*speed/ratio,.022*speed-.063*sag);
    float spread=bead.z*(.66+.43*speed-.33*f*f);
    vec2 unit=vec2(1./ratio,1.)*min(1.,ratio*1.2);
    float scale=1.+.18*seed+.38*sag;
    vec2 p=position.xy*vec2(1.,scale);
    p.x+=motion.z*.69*p.y;
    plane=position.xy;
    drop=vec4(alpha*bead.w,spread,seed,sag);
    point=uv;
    gl_Position=vec4((uv+p*unit*spread)*2.-1.,0.,1.);
  }
`
const fragmentShader=`
  varying vec2 plane,point;
  varying vec4 drop;
  uniform vec2 uvSun,resolution;
  uniform float ratio,night;
  uniform sampler2D image;
  void main(){
    float k=drop.z;
    vec2 p=plane;
    p.x*=1.+.11*p.y*(.6+k);
    p.x+=.047*sin(3.4*p.y+31.*k)*p.y;
    p.y+=.047*sin(5.7*p.x-17.*k)*p.x;
    float radius=length(p);
    if(radius>1.)discard;
    vec2 uv=gl_FragCoord.xy/resolution;
    vec2 scale=vec2(1./ratio,1.);
    float size=drop.y;
    float r=min(radius,.752)/.757;
    float nz=sqrt(max(0.,1.-r*r));
    vec2 rim=p/max(.002,radius);
    vec2 key=normalize((uvSun-point)/scale+vec2(-.148,.305));
    vec2 bend=rim*r*(.44+.61*(1.-nz));
    vec2 focus=uv-bend*scale*(.017+.61*size);
    // Soft focus across the bead and a displaced, inverted reflection
    // of the bright rim. Only the tiny covered area is shaded twice.
    vec2 spread=scale*(.0016+.194*size);
    vec3 c=texture2D(image,focus).rgb*2.;
    c+=texture2D(image,focus+spread).rgb;
    c+=texture2D(image,focus-spread).rgb;
    c+=texture2D(image,focus+vec2(-spread.x,spread.y)).rgb;
    c+=texture2D(image,focus+vec2(spread.x,-spread.y)).rgb;
    c=c*.1667;
    float diffuse=exp(-dot(p+key*.396,p+key*.396)*11.);
    float arc=exp(-pow(abs(radius-.583)*5.9,2.));
    float side=.5+.5*dot(rim,key);
    float sun=exp(-dot(p-key*.519,p-key*.519)*39.);
    float lip=arc*pow(side,3.);
    vec3 light=mix(vec3(1.,.832,.574),vec3(.152,.551,.872),night);
    light*=.341+.61*k;
    c*=.91+.25*diffuse-.41*arc*(1.-side);
    c+=light*(.13*diffuse+.24*lip+.47*sun+.019*arc);
    c=c/(.892+c*.42);
    float mask=1.-smoothstep(.377,.969,radius);
    gl_FragColor=vec4(c,drop.x*mask);
    #include <colorspace_fragment>
  }
`

// A small set of short-lived drops on the front element. Each cluster
// starts at a physics event. No constant spray on a clean lens.
export class WetLens {
  private seed=rng(23873891)
  private beads=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  private motion=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  private batch:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  private primed=false
  private time=-1
  private next=-1
  private until=0
  private head=0
  private impact=0
  private curl=0
  constructor(image:T.Texture,uvSun:T.Vector2,resolution:T.Vector2){
    const geo=new T.InstancedBufferGeometry()
    geo.instanceCount=capacity
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    geo.setAttribute('bead',this.beads.setUsage(T.DynamicDrawUsage))
    geo.setAttribute('motion',this.motion.setUsage(T.DynamicDrawUsage))
    geo.setIndex([0,1,2,0,2,3])
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,depthTest:false,
      uniforms:{image:{value:image},uvSun:{value:uvSun},resolution:{value:resolution},clockTime:{value:0},ratio:{value:1},night:{value:0}},
      vertexShader,fragmentShader
    })
    this.batch=new T.Mesh(geo,mat)
    this.batch.frustumCulled=false
  }
  reset(){
    this.motion.array.fill(0)
    this.motion.needsUpdate=true
    this.head=this.impact=this.until=this.curl=0
    this.time=this.next=-1
  }
  private cluster(side:number,count:number,energy:number){
    const r=this.seed
    const y=.159+r()*.494
    const x=side>0?.872+r()*.067:.059+r()*.081
    for(let i=0;i<count;i++){
      const height=i%5===0?.012+.014*r():.0024+.0111*r()**2
      const radius=height*(.81+.47*energy)
      const u=clamp(x+.236*(r()-.5),.008,.992)
      const v=clamp(y+.43*(r()-.5),.016,.945)
      const start=this.time+.094*r()
      const life=.508+(.441+.689*energy)*r()
      this.beads.setXYZW(this.head,u,v,radius,(.36+.44*energy)*(.66+.34*r()))
      this.motion.setXYZW(this.head,start,life,side*(.011+.066*r()),r())
      this.until=Math.max(this.until,start+life)
      this.head=(this.head+1)%capacity
    }
    this.beads.needsUpdate=this.motion.needsUpdate=true
  }
  step(a:SurfState){
    if(a.time<this.time)this.reset()
    this.time=a.time
    if(a.land>.58){this.impact=a.impact;return}
    if(this.impact<=.18&&a.impact>.18){
      this.cluster(-1,9,.87);this.cluster(1,11,.94)
      this.next=a.time+.87
    }else if(a.time>this.next&&a.air<.02){
      if(Math.abs(a.lean)>.413&&a.power>.69){
        this.cluster(a.lean>0?-1:1,8,.68)
        this.next=a.time+1.44
      }else if(a.curl>.84&&this.curl<=.84&&a.u<.92){
        this.cluster(-1,7,.51)
        this.next=a.time+.97
      }
    }
    this.impact=a.impact;this.curl=a.curl
  }
  draw(r:T.WebGLRenderer,camera:T.Camera,ratio:number,night:number){
    // Compile the transparent screen pass on the first title frame.
    // Its inactive instances are clipped in the vertex shader.
    if(this.primed&&(this.time<0||this.time>=this.until))return
    this.primed=true
    const u=this.batch.material.uniforms
    u.clockTime.value=this.time
    u.ratio.value=ratio;u.night.value=night
    const before=r.autoClear
    r.autoClear=false
    r.render(this.batch,camera)
    r.autoClear=before
  }
  dispose(){this.batch.geometry.dispose();this.batch.material.dispose()}
}
