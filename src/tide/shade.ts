import * as T from 'three'
import { v3 } from '../world/graphics'

const resolution=1024

// The light frustum travels with the athlete. Sample offsets are in
// meters on a 3.6 m orthographic plane, independent of screen resolution.
export const directLight=`
  uniform highp sampler2DShadow solarDepth;
  uniform mat4 solarClip;
  uniform float shadowWeight;
  float shadeAt(vec3 p,vec3 n,float radius){
    if(shadowWeight<.001)return 0.;
    vec3 uv=(solarClip*vec4(p+n*.0071,1.)).xyz*.5+.5;
    float fade=1.-smoothstep(.389,.49,max(abs(uv.x-.5),abs(uv.y-.5)));
    if(fade<=0.||uv.z<.0||uv.z>1.)return 0.;
    uv.z-=.00054;
    vec3 a=vec3(.00152,.00058,0.)*radius;
    vec3 b=vec3(-a.y,a.x,0.);
    float sun=2.*texture(solarDepth,uv)+texture(solarDepth,uv+a)+texture(solarDepth,uv-a)
        +texture(solarDepth,uv+b)+texture(solarDepth,uv-b);
    return shadowWeight*fade*(1.-sun*(1./6.));
  }
`
export class SunShade{
  private primed=false
  private readonly depth=new T.DepthTexture(resolution,resolution,T.UnsignedIntType)
  private readonly mat=new T.Matrix4()
  private readonly weight={value:1}
  readonly uniforms={solarDepth:{value:this.depth},solarClip:{value:this.mat},shadowWeight:this.weight}
  private readonly target:T.WebGLRenderTarget
  private readonly view=new T.OrthographicCamera(-1.8,1.8,1.8,-1.8,.1,8.5)
  private readonly scene=new T.Scene()
  private readonly center=v3()
  private parts:{object:T.Mesh,depth:T.Mesh<T.BufferGeometry,T.ShaderMaterial>}[]=[]
  private root?:T.Object3D
  constructor(){
    this.depth.compareFunction=T.LessEqualCompare
    this.depth.magFilter=this.depth.minFilter=T.LinearFilter
    this.target=new T.WebGLRenderTarget(resolution,resolution,{depthTexture:this.depth,depthBuffer:true})
  }
  attach(root:T.Object3D){
    this.root=root
    // Share the actual dual quaternion skinning and wet-hair displacement,
    // leaving the color pass and its lighting uniforms untouched.
    root.traverseVisible(o=>{
      if(!(o instanceof T.Mesh)||o.material.transparent||!o.geometry.index)return
      const shader=o.material instanceof T.ShaderMaterial?o.material:null
      const material=new T.ShaderMaterial({
        uniforms:shader?.uniforms??{},colorWrite:false,
        vertexShader:shader?.vertexShader??'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'void main(){gl_FragColor=vec4(1.);}',
        side:T.DoubleSide
      })
      const depth=new T.Mesh(o.geometry,material)
      depth.frustumCulled=false
      depth.matrixAutoUpdate=false
      this.scene.add(depth)
      this.parts.push({object:o,depth})
    })
  }
  draw(r:T.WebGLRenderer,point:T.Vector3,sun:T.Vector3,weight:number){
    this.weight.value=weight
    if((weight<.001&&this.primed)||!this.root)return
    this.primed=true
    const old=r.getRenderTarget()
    this.root.updateWorldMatrix(true,true)
    for(const {object,depth} of this.parts){
      let ancestor:T.Object3D|null=object
      while(ancestor?.visible)ancestor=ancestor.parent
      depth.visible=!ancestor
      depth.matrix.copy(object.matrixWorld)
      depth.matrixWorldNeedsUpdate=true
    }
    const c=this.view
    this.center.copy(point);this.center.y+=.626
    c.position.copy(this.center).addScaledVector(sun,4)
    c.lookAt(this.center)
    c.updateMatrixWorld(true)
    this.mat.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    r.setRenderTarget(this.target)
    r.render(this.scene,c)
    r.setRenderTarget(old)
  }
  dispose(){
    this.target.dispose()
    for(const {depth} of this.parts)depth.material.dispose()
    this.parts.length=0
  }
}
