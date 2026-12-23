import * as T from 'three'
import { aperture, backdrop, bokeh, defocus, pupil } from './focus'
import { WetLens } from './lens'
import { v3 } from '../world/graphics'

const vertexShader=`
  varying vec2 st;
  void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}
`
// Eight centered subpixel positions. During a still exposure only, the
// pose, shutter time and particle stream are held fixed between samples.
const jitter=[[-7,1],[-5,-5],[-3,5],[-1,-1],[1,7],[3,-3],[5,3],[7,-7]]
const downsample=`
  uniform sampler2D img;
  uniform vec2 texel;
  uniform bool threshold;
  varying vec2 st;
  vec3 pick(vec2 p) {
    vec3 c=texture2D(img,p).rgb;
    if(!threshold)return c;
    // A soft knee lets the sunlit rim and spray bloom but leaves the
    // shadows rich. Clamp hot subpixel sparks before building the pyramid.
    float b=max(c.x,max(c.y,c.z));
    return min(c,vec3(7.))*smoothstep(.49,1.62,b);
  }
  void main(){
    vec2 d=texel*.755;
    vec3 c=pick(st)*4.;
    c+=pick(st+d)+pick(st-d)+pick(st+vec2(d.x,-d.y))+pick(st+vec2(-d.x,d.y));
    gl_FragColor=vec4(c*.125,1.);
  }
`
const finish=`
  varying vec2 st;
  uniform sampler2D img,nearBloom,midBloom,wideBloom,veil;
  uniform vec2 uvSun,texel;
  uniform bool smoothEdges;
  uniform float ratio,light,openWater,intensity,focus,night,impulse;
  #ifdef PORTRAIT
    ${bokeh}
  #endif
  vec3 develop(vec3 x){
    // A film toe with a long, hue-preserving shoulder. Use display-linear
    // values throughout so the froth rolls into the sky without clipping.
    x=max(x,vec3(0.));
    vec3 p=x*(1.16*x+.29);
    vec3 y=p/(x*(1.146*x+.425)+.116);
    return mix(y,x*.92,.17)*.952;
  }
  float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  float noise(vec2 x){
    return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))));
  }
  float perceived(vec3 col){
    float y=luma(col);
    return y/(y+.302);
  }
  // At very high pixel densities, reconstruct antialiasing along isolated
  // contrast edges during grading. Keep the full-bandwidth image intact
  // in low contrast regions and at small isolated specular highlights.
  vec3 resolveEdge(vec3 center){
    vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
    float L=perceived(texture2D(img,st-dx).rgb);
    float R=perceived(texture2D(img,st+dx).rgb);
    float U=perceived(texture2D(img,st+dy).rgb);
    float D=perceived(texture2D(img,st-dy).rgb);
    float M=perceived(center);
    float lo=min(min(L,R),min(U,D)),hi=max(max(L,R),max(U,D));
    float range=hi-lo;
    vec2 normal=vec2(R-L,U-D);
    if(range<max(.046,hi*.146)||M>hi+.021||M<lo-.021||dot(normal,normal)<.32*range*range)return center;
    vec2 perpendicular=normalize(normal);
    vec2 tangent=perpendicular.yx*vec2(-1.,1.);
    // Place two samples close to the tangent and bias toward the
    // midpoint of the span, avoiding the halo across strongly lit rims.
    float asymmetry=.25*(L+R+U+D)-M;
    float tilt=clamp(asymmetry/range,-.36,.36);
    vec2 uv=st+texel*perpendicular*(tilt*.72);
    vec2 reach=texel*tangent*.808;
    vec3 pair=.5*(texture2D(img,uv+reach).rgb+texture2D(img,uv-reach).rgb);
    float f=abs(perceived(pair)-M)/range;
    return mix(center,pair,.783*(1.-smoothstep(.42,.85,f)));
  }
  void main(){
    vec3 base=texture2D(img,st).rgb;
    #ifdef PORTRAIT
      float blur=circle();
      if(smoothEdges&&blur<2.63)base=resolveEdge(base);
      base=softLight(base,blur);
    #else
      if(smoothEdges)base=resolveEdge(base);
      // A travelling shutter opens briefly at the very edge of the
      // image. Protect the rider, the line of sight and all stills.
      if(impulse>.001){
        vec2 flow=st-vec2(.5,.527);
        float d=dot(flow,flow);
        float rim=smoothstep(.086,.387,d);
        vec2 shift=flow*(impulse*rim*.00467);
        if(rim>.026){
          vec3 smear=texture2D(img,st-shift).rgb+texture2D(img,st+shift).rgb;
          smear+=.54*(texture2D(img,st-2.*shift).rgb+texture2D(img,st+2.*shift).rgb);
          base=mix(base,smear/3.08,.784*rim);
        }
      }
    #endif
    vec3 a=texture2D(nearBloom,st).rgb;
    vec3 b=texture2D(midBloom,st).rgb;
    vec3 c=texture2D(wideBloom,st).rgb;
    vec3 d=texture2D(veil,st).rgb;
    vec3 bloom=.102*a+.106*b+.134*c+.126*d;
    vec2 screen=st-.5;
    vec2 delta=(st-uvSun)*vec2(ratio,1.);
    float rr=dot(delta,delta);
    float hood=light*openWater;
    vec3 flare=mix(vec3(1.,.473,.182),vec3(.025,.115,.23),night)*hood*(.033/(1.+rr*16.)+
      .048*exp(-abs(delta.y)*111.-abs(delta.x)*3.1));
    // Specular detail on the water should stay legible beneath the bloom.
    vec3 value=base*intensity+bloom+flare;
    vec3 color=develop(min(value,vec3(2.9)));
    float lum=luma(color);
    color=mix(vec3(lum),color,1.053);
    color+=vec3(.0019,.0034,.009)*(1.-lum);
    vec3 shadow=vec3(.989,1.018,1.055),highs=vec3(1.033,1.006,.966);
    color*=mix(shadow,highs,smoothstep(.031,.86,lum));
    float vignette=dot(screen,screen);
    color*=1.-vignette*(.31+.18*focus);
    float white=max(color.r,max(color.g,color.b));
    if(white>.914) {
      float mapped=.914+.086*(1.-exp(-11.6*(white-.914)));
      color=mix(color*(mapped/white),vec3(mapped),.44*smoothstep(1.,1.39,white));
    }
    gl_FragColor=vec4(max(vec3(0.),color),1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=(noise(gl_FragCoord.xy)-.5)*.0038;
  }
`
function target(hdr:boolean,depthBuffer=false,samples=0){
  return new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer,samples})
}
export class Film {
  // Do not introduce a multisample resolve just as the automatic
  // resolution controller is taking load off the GPU.
  reduced=false
  readonly glass
  private readonly image
  private cold=true
  private readonly samples:number
  private readonly glow
  private readonly camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  private readonly down
  private readonly combine
  private readonly portrait
  private readonly depth=new T.DepthTexture(1,1,T.UnsignedIntType)
  private readonly soft
  private readonly gather
  private readonly blur
  private readonly bokeh
  private readonly aperture=new T.Vector2()
  private readonly exposure
  private readonly quad
  private readonly sunUV=v3()
  private readonly viewport=new T.Vector2()
  private readonly step=new T.Vector2()
  private readonly drift=new T.Vector2()
  constructor(private renderer:T.WebGLRenderer) {
    const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
    const canMSAA=renderer.capabilities.maxSamples>=2
    this.samples=canMSAA?2:0
    this.image=target(hdr,true,this.samples)
    this.image.resolveDepthBuffer=false
    this.glass=new WetLens(this.image.texture,this.drift,this.viewport)
    this.glow=Array.from({length:6},()=>target(hdr))
    this.down=new T.ShaderMaterial({
      uniforms:{img:{value:this.image.texture},texel:{value:this.step},threshold:{value:true}},
      vertexShader,fragmentShader:downsample,depthTest:false,depthWrite:false
    })
    this.exposure=new T.ShaderMaterial({
      vertexShader,fragmentShader:`
        uniform sampler2D img;
        uniform float weight;
        varying vec2 st;
        void main(){gl_FragColor=vec4(texture2D(img,st).rgb,weight);}`,
      uniforms:{img:{value:this.image.texture},weight:{value:1}},
      transparent:true,depthWrite:false,depthTest:false
    })
    this.combine=new T.ShaderMaterial({
      uniforms:{img:{value:this.image.texture},texel:{value:this.step},smoothEdges:{value:false},uvSun:{value:this.drift},
        nearBloom:{value:this.glow[0].texture},midBloom:{value:this.glow[2].texture},
        wideBloom:{value:this.glow[4].texture},veil:{value:this.glow[5].texture},
        impulse:{value:0},ratio:{value:1},night:{value:0},light:{value:1},intensity:{value:1},openWater:{value:1},focus:{value:0}},
      vertexShader,fragmentShader:finish,depthTest:false,depthWrite:false
    })
    this.soft=target(hdr)
    this.soft.texture.generateMipmaps=true
    this.soft.texture.minFilter=T.LinearMipmapLinearFilter
    const lens={zMap:{value:this.depth},coc:{value:this.aperture}}
    this.gather=new T.ShaderMaterial({
      uniforms:{...lens,img:{value:this.image.texture},texel:{value:this.step}},
      vertexShader,fragmentShader:backdrop,depthTest:false,depthWrite:false
    })
    this.bokeh=target(hdr)
    this.blur=new T.ShaderMaterial({
      uniforms:{...lens,farLayer:{value:this.soft.texture},texel:{value:this.step}},
      vertexShader,fragmentShader:defocus,depthTest:false,depthWrite:false
    })
    this.portrait=new T.ShaderMaterial({
      defines:{PORTRAIT:1},uniforms:{...this.combine.uniforms,...lens,backLayer:{value:this.bokeh.texture}},
      vertexShader,fragmentShader:finish,depthTest:false,depthWrite:false
    })
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    this.quad=new T.Mesh(geo,this.down)
    this.quad.frustumCulled=false
  }
  private prepare(scene:T.Scene,camera:T.Camera){
    // The title cannot see the dolphin splash or the gateway. Prime
    // their pipelines with the actual HDR color and sample formats.
    // Compiling against the default canvas alone misses those variants.
    const r=this.renderer,prior=r.getRenderTarget()
    const hidden:T.Object3D[]=[]
    scene.traverse(o=>{if(!o.visible){hidden.push(o);o.visible=true}})
    try{
      this.image.setSize(24,14)
      for(const n of this.samples?[0,this.samples]:[0]){
        this.image.dispose()
        this.image.samples=n
        r.setRenderTarget(this.image)
        r.render(scene,camera)
        r.setRenderTarget(prior)
      }
      this.cold=false
    }finally{
      for(const o of hidden)o.visible=false
      r.setRenderTarget(prior)
    }
  }
  private expose(scene:T.Scene,camera:T.PerspectiveCamera,plate:T.WebGLRenderTarget,focusDistance:number){
    const r=this.renderer,old=r.autoClear,before=r.getRenderTarget()
    const matrix=camera.projectionMatrix,e=matrix.elements,x=e[8],y=e[9]
    const inv=camera.projectionMatrixInverse
    const origin=camera.position.clone()
    const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion)
    const up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion)
    const samples=focusDistance>0?40:jitter.length
    this.quad.material=this.exposure
    try{
      let count=0
      for(let n=0;n<samples;n++){
        const [dx,dy]=jitter[n%jitter.length]
        e[8]=x+dx/(8*plate.width)
        e[9]=y+dy/(8*plate.height)
        // Thin lens sampled on a Fibonacci disc. Compensating the off-axis
        // projection pins the eyes in place while distant light falls soft.
        if(focusDistance>0){
          const rad=pupil*Math.sqrt((n+.5)/samples),angle=n*2.399963
          const u=rad*Math.cos(angle),v=rad*Math.sin(angle)
          camera.position.copy(origin).addScaledVector(right,u).addScaledVector(up,v)
          e[8]-=u*e[0]/focusDistance;e[9]-=v*e[5]/focusDistance
          camera.updateMatrixWorld(true)
        }
        inv.copy(matrix).invert()
        r.autoClear=true
        r.setRenderTarget(this.image)
        r.render(scene,camera)
        r.autoClear=false
        this.exposure.uniforms.weight.value=1/++count
        r.setRenderTarget(plate)
        r.render(this.quad,this.camera)
      }
    }finally{
      r.autoClear=old
      r.setRenderTarget(before)
      e[8]=x;e[9]=y
      camera.position.copy(origin);camera.updateMatrixWorld(true)
      inv.copy(matrix).invert()
    }
  }
  draw(scene:T.Scene,camera:T.PerspectiveCamera,sun:T.Vector3,tube:number,focus:number,quality:string,night=0,dry=false,photograph=false,focusDistance=0,speed=0){
    const r=this.renderer
    r.getDrawingBufferSize(this.viewport)
    const {x:w,y:h}=this.viewport
    const start=r.getRenderTarget()
    if(this.cold)this.prepare(scene,camera)
    this.combine.uniforms.impulse.value=dry||photograph?0:speed*(1-focus*.94)
    const portrait=!photograph&&focusDistance>0
    const samples=photograph||portrait||this.reduced||w*h>=5_600_000||quality==='low'?0:this.samples
    if(this.image.samples!==samples||!!this.image.depthTexture!==portrait){
      this.image.dispose()
      this.image.samples=samples
      this.image.depthTexture=portrait?this.depth:null
      this.image.resolveDepthBuffer=portrait
      if(!portrait){this.soft.setSize(1,1);this.bokeh.setSize(1,1)}
    }
    this.combine.uniforms.smoothEdges.value=samples===0&&!photograph
    this.image.setSize(w,h)
    const plate=photograph?target(this.image.texture.type===T.HalfFloatType):this.image
    try{
      if(photograph){
        plate.setSize(w,h)
        this.expose(scene,camera,plate,focusDistance)
      }else{
        r.setRenderTarget(this.image)
        r.render(scene,camera)
      }
      if(portrait){
        aperture(camera,focusDistance,h,this.aperture)
        this.soft.setSize(Math.max(1,Math.round(w*.5)),Math.max(1,Math.round(h*.5)))
        this.step.set(1/w,1/h)
        this.quad.material=this.gather
        r.setRenderTarget(this.soft)
        r.render(this.quad,this.camera)
        this.bokeh.setSize(this.soft.width,this.soft.height)
        this.quad.material=this.blur
        r.setRenderTarget(this.bokeh)
        r.render(this.quad,this.camera)
      }
      this.compose(plate,camera,sun,tube,focus,quality,night,dry,start,w,h)
    }finally{
      if(photograph){
        this.combine.uniforms.img.value=this.image.texture
        plate.dispose()
      }
    }
  }
  private compose(src:T.WebGLRenderTarget,camera:T.PerspectiveCamera,sun:T.Vector3,tube:number,focus:number,quality:string,night:number,dry:boolean,start:T.WebGLRenderTarget|null,w:number,h:number){
    const r=this.renderer
    const high=quality!=='low'
    this.combine.uniforms.img.value=src.texture
    this.quad.material=this.down
    for(let i=0;i<this.glow.length;i++) {
      const buf=this.glow[i]
      this.down.uniforms.threshold.value=i===0
      this.down.uniforms.img.value=src.texture
      this.step.set(1/src.width,1/src.height)
      const div=i===0?(high?2:4):2
      buf.setSize(Math.max(1,Math.round(src.width/div)),Math.max(1,Math.round(src.height/div)))
      r.setRenderTarget(buf)
      r.render(this.quad,this.camera)
      src=buf
    }
    const p=this.sunUV.copy(camera.position).addScaledVector(sun,370).project(camera)
    this.drift.set(.5+.5*p.x,.5+.5*p.y)
    const u=this.combine.uniforms
    u.ratio.value=w/h;u.night.value=night
    u.light.value=p.z>1?0:1
    u.focus.value=focus
    u.openWater.value=1-.93*tube
    u.intensity.value=.955+.08*tube
    this.step.set(1/w,1/h)
    this.quad.material=this.image.depthTexture?this.portrait:this.combine
    r.setRenderTarget(start)
    r.render(this.quad,this.camera)
    if(!dry)this.glass.draw(r,this.camera,w/h,night)
  }
  dispose(){
    this.glass.dispose()
    this.portrait.dispose();this.gather.dispose();this.soft.dispose()
    this.blur.dispose();this.bokeh.dispose()
    this.image.dispose()
    this.glow.forEach(t=>t.dispose())
    this.quad.geometry.dispose()
    this.down.dispose();this.combine.dispose();this.exposure.dispose()
  }
}
