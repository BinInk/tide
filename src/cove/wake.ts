import * as T from 'three'
import { clamp, smooth, TICK } from '../core/math'
import type { SurfState } from '../levels/wave'

// A wake is a history of contacts on the two-dimensional chart of the
// water. Rasterise a widening ribbon onto that chart. Self-intersections
// and loops survive subsequent turns, even under a rolling breaker.
export class Wake {
  private readonly scene=new T.Scene()
  private readonly camera=new T.Camera()
  private readonly target=new T.WebGLRenderTarget(640,640,{depthBuffer:false})
  private readonly count=361
  private readonly strip=new T.BufferAttribute(new Float32Array(this.count*2*3),3)
  private readonly load=new T.BufferAttribute(new Float32Array(this.count*2*3),3)
  private readonly color=new T.Color()
  private readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  private readonly box=new T.Vector2()
  readonly uniforms={ribbon:{value:this.target.texture},ribbonCenter:{value:this.box}}
  constructor(){
    const geo=new T.BufferGeometry(),indices=[]
    this.strip.setUsage(T.DynamicDrawUsage)
    this.load.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position',this.strip)
    geo.setAttribute('weight',this.load)
    for(let j=2;j<this.count*2;j+=2)indices.push(j-2,j-1,j,j,j-1,j+1)
    geo.setIndex(indices)
    const mat=new T.ShaderMaterial({
      side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,depthTest:false,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.MaxEquation,
      vertexShader:`
        attribute vec3 weight;
        varying vec4 trail;
        void main(){
          trail=vec4(position.z,weight);
          gl_Position=vec4(position.xy/26.,0.,1.);
        }
      `,
      fragmentShader:`
        varying vec4 trail;
        void main(){
          float d=abs(trail.x);
          float width=trail.y;
          float edge=1.-smoothstep(.02,.243+width*.283,abs(d-width));
          float inner=1.-smoothstep(.091,.232+.71*width,d);
          gl_FragColor=vec4(edge*trail.z,inner*trail.z,trail.w*trail.z,1.);
        }
      `
    })
    this.mesh=new T.Mesh(geo,mat)
    this.mesh.frustumCulled=false
    this.scene.add(this.mesh)
  }
  stamp(a:SurfState,trace:Float32Array){
    const index=(Math.round(a.time/TICK)%512)*4
    trace[index]=a.u;trace[index+1]=a.s;trace[index+2]=a.time
    trace[index+3]=smooth(.42,3.8,Math.abs(a.speed))*(1-a.land)*(1-smooth(.014,.306,a.height))*
      (.68+.4*Math.abs(a.lean)+.147*a.impact+.21*a.wind)*(1-smooth(.015,.185,a.orbit)*(1-smooth(.84,1,a.orbit)))
  }
  draw(r:T.WebGLRenderer,a:SurfState,trace:Float32Array){
    const center=Math.round(a.time/TICK)
    this.box.set(Math.round(a.u*5)*.2,Math.round(a.s*5)*.2)
    let path=0,tx=0,tz=1
    for(let i=0;i<this.count;i++){
      const j=((center-i+512)&511)*4
      const age=a.time-trace[j+2]
      if(Math.abs(age-i*TICK)>.032||!trace[j+2]){this.mesh.geometry.setDrawRange(0,Math.max(0,i-1)*6);break}
      const prev=(j-4)&2047,next=i===0?j:(j+4)&2047
      const u=trace[j],s=trace[j+1]
      const du=trace[next]-u,ds=trace[next+1]-s
      path+=Math.hypot(du,ds)
      if(Math.abs(trace[prev+2]-trace[j+2])<.019){
        const x=trace[next]-trace[prev],z=trace[next+1]-trace[prev+1]
        const length=Math.hypot(x,z)
        if(length>.005){tx=x/length;tz=z/length}
      }
      const width=.175+Math.min(3.4,path*.156)
      const load=smooth(.04,.67,path)*trace[j+3]*smooth(2.88,.47,age)*smooth(25.66,17,path)
      for(let k=0;k<2;k++){
        const d=(2*k-1)*(.51+1.46*width)
        const n=i*2+k
        this.strip.setXYZ(n,u-this.box.x+tz*d,s-this.box.y-tx*d,d)
        this.load.setXYZ(n,width,load,clamp(.89-.53*age))
      }
      if(i===this.count-1)this.mesh.geometry.setDrawRange(0,i*6)
    }
    this.strip.needsUpdate=this.load.needsUpdate=true
    const old=r.getRenderTarget(),alpha=r.getClearAlpha()
    r.getClearColor(this.color)
    r.setClearColor(0,0)
    r.setRenderTarget(this.target)
    r.render(this.scene,this.camera)
    r.setRenderTarget(old);r.setClearColor(this.color,alpha)
  }
  dispose(){
    this.target.dispose();this.mesh.geometry.dispose();this.mesh.material.dispose()
  }
}
