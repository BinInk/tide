import * as T from 'three'
import { catalog, type Sport } from '../core/catalog'
import { stats, type World, type Controls, type Env } from '../core/game'
import { clamp, damp, PI, smooth, TAU } from '../core/math'
import { Assets, dispose, v3, Y } from './graphics'

interface Sky {
  width:number
  level:number
  axis:number
  zenith:string
  nadir:string
  height?:number
  rear:string
  offset?:number
}
const skyArt:Record<Sport,Sky>={
  ski:{rear:'alps',width:2.09,level:.56,axis:.02,zenith:'#004785',nadir:'#6683a1'},
  bike:{rear:'coast',width:2.61,level:.55,axis:.28,zenith:'#143759',nadir:'#0c332e'},
  surf:{rear:'pacific',offset:-.057,width:2.46,level:.265,axis:.50,zenith:'#055392',nadir:'#146e8d'},
  climb:{rear:'sierra',width:1.71,height:1.08,level:.588,axis:.31,zenith:'#557397',nadir:'#18312f'}
}
export const panorama=`
    uniform sampler2D sky,rearSky;
    uniform float rearHeight;
    uniform vec2 span;
    uniform vec2 shift;
    uniform vec3 zenith,nadir;
    #ifdef VALLEY
      uniform sampler2D valleyFloor;
    #endif
    // Match the front panorama to a second continuous horizon behind the
    // camera. The same mapping is used for direct views and reflections.
    vec3 vista(float a,float level) {
      a=atan(sin(a),cos(a));
      float side=a/span.x;
      float rearAngle=a+(a<0.?3.141593:-3.141593);
      vec2 uv=vec2(.5+side,level);
      #ifdef ISLAND
        vec2 back=vec2(.5+rearAngle/(6.283185-.90*span.x),level+rearHeight);
        // Join the two western headlands above the waterline.
        back.y-=.071*smoothstep(.89,.996,back.x)*smoothstep(.284,.53,level);
        // Leave the sun and its reflection on the front plate intact.
        float farSide=smoothstep(side<0.?.455:.424,.497,abs(side));
      #else
        vec2 back=vec2(.5+rearAngle/(6.283185-.72*span.x),level+rearHeight);
        float bleed=.006*sin(21.*level+11.*side)+.003*sin(39.*level+72.*side);
        float farSide=smoothstep(.384,.49,abs(side)+bleed);
      #endif
      return mix(texture2D(sky,uv).rgb,texture2D(rearSky,back).rgb,farSide);
    }
    vec3 landscape(vec3 d) {
      float a=atan(d.x,-d.z)-shift.x;
      float level=shift.y+asin(clamp(d.y,-1.,1.))/span.y;
      float wing=smoothstep(.365*span.x,.66*span.x,abs(a));
      // Ease into the upper and lower margins, retaining texture in
      // steeply tilted views without stretching a single row of pixels.
      float sampleY=level;
      if(level<.12)sampleY=.0144/(.24-level);
      if(level>.87)sampleY=1.-.0169/(level-.74);
      vec3 color=vista(a,sampleY);
      color=mix(color,zenith,smoothstep(.936,1.23,level));
      color=mix(color,nadir,1.-smoothstep(-.18,.09,level));
      color=mix(color,mix(nadir,vec3(1.),.45),(.29+.09*wing)*(1.-smoothstep(.11,.61,level)));
      #ifdef VALLEY
        // Project the forest below from the nadir. This removes the pole
        // singularity of a cylindrical panorama when looking straight down.
        float fall=max(0.,-d.y);
        vec2 floorDir=vec2(sin(a),cos(a))*length(d.xz);
        vec2 uvGround=vec2(.501,.495)+.753*floorDir/(1.+fall);
        vec3 ground=texture2D(valleyFloor,uvGround).rgb;
        float haze=mix(.205,.108,smoothstep(.54,.994,fall));
        vec3 floorColor=mix(ground*.83,vec3(.399,.346,.329),haze);
        float blend=smoothstep(.391,.698,fall);
        color=mix(color,floorColor,blend);
      #endif
      return color;
    }
`
const skyShader = {
  vertexShader:`
    varying vec3 vRay;
    void main() {
      vRay=position;
      vec4 view=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
      gl_Position=view.xyww;
    }
  `,
  fragmentShader:`
    varying vec3 vRay;
    ${panorama}
    void main() {
      vec3 color=landscape(normalize(vRay));
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }
  `
}
export abstract class BaseWorld implements World {
  readonly scene=new T.Scene()
  readonly camera=new T.PerspectiveCamera(53,1,.065,1024)
  readonly stats=stats()
  readonly assets=new Assets()
  readonly light=new T.DirectionalLight()
  readonly ambient=new T.HemisphereLight()
  readonly sunDir=v3(.93,.91,-.58).normalize()
  readonly skyOffset=new T.Vector2()
  readonly settings
  readonly fx
  readonly pivot=v3()
  readonly views=['跟随视角','近景跟随','第一人称']
  view=0
  protected tight=0
  protected first=0
  private approach=0
  protected shadowRadius=0
  private reference=v3()
  private look=v3()
  private photoSpherical=new T.Spherical()
  protected shooting=false
  protected orbitFreedom=0
  protected horizon!:Record<string,T.IUniform>
  private savedCam=new T.PerspectiveCamera()
  private photoFov=50
  private photoYaw=0
  private photoOffset=new T.Quaternion()
  private photoTurn=new T.Quaternion()
  private chaseOffset=new T.Quaternion()
  private chaseTurn=new T.Quaternion()
  private chasePoint=v3()
  private snap=true
  constructor(readonly sport:Sport,readonly env:Env) {
    this.settings=env.settings
    this.fx=env.fx
    this.scene.add(this.ambient,this.light,this.light.target)
    const {clientWidth:w,clientHeight:h}=env.renderer.domElement
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
  }
  abstract enter():Promise<void>
  abstract advance(dt:number,input:Controls):void
  abstract present(alpha:number,dt:number):void
  protected async setSky(...tiles:string[]) {
    const s=skyArt[this.sport]
    const key=catalog[this.sport].sky
    await this.assets.load(key,s.rear,...tiles)
    const map=this.assets.maps[key]
    this.skyOffset.set(s.axis,s.level)
    const sky=new T.Mesh(new T.SphereGeometry(400,36,20),new T.ShaderMaterial({
      defines:this.sport==='surf'?{ISLAND:1}:this.sport==='climb'?{VALLEY:1}:{},
      uniforms:this.horizon={
        ...(this.sport==='climb'?{valleyFloor:{value:this.assets.maps.merced}}:{}),
        sky:{value:map},rearSky:{value:this.assets.maps[s.rear]},rearHeight:{value:s.offset??0},
        span:{value:new T.Vector2(s.width,s.height??s.width/2.6)},shift:{value:this.skyOffset},
        zenith:{value:new T.Color(s.zenith)},nadir:{value:new T.Color(s.nadir)}
      }, ...skyShader, depthWrite:false, side:T.BackSide
    }))
    sky.renderOrder=-100
    sky.frustumCulled=false;this.scene.add(sky)
  }
  // Match the colour of distant ridgelines to the exact ray seen in the
  // panorama. This removes bright, flat silhouettes at the terrain cutoff.
  protected fadeIntoSky(material:T.Material,far:number) {
    const original=material.onBeforeCompile.bind(material)
    const key=material.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+'-vista-'+this.sport+far
    material.onBeforeCompile=(shader,r)=>{
      original(shader,r)
      Object.assign(shader.uniforms,this.horizon)
      shader.uniforms.ridgeLimit={value:far}
      shader.vertexShader='varying vec3 vRidge;\n'+shader.vertexShader.replace('#include <fog_vertex>',`
        #include <fog_vertex>
        vRidge=mvPosition.xyz*mat3(viewMatrix);
      `)
      const valley=this.sport==='climb'?'#define VALLEY 1\n':''
      shader.fragmentShader=valley+'varying vec3 vRidge;uniform float ridgeLimit;\n'+panorama+
        shader.fragmentShader.replace('#include <fog_fragment>',`
          #include <fog_fragment>
          float blendRidge=smoothstep(.46,1.,length(vRidge)/ridgeLimit);
          if(blendRidge>0.){
            vec3 distanceColor=landscape(normalize(vRidge));
            gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(distanceColor,1.)).rgb,blendRidge);
          }
        `)
    }
  }
  setShadowQuality(small:boolean) {
    const size=Math.min(this.env.renderer.capabilities.maxTextureSize,small?1024:2048)
    const shadow=this.light.shadow
    if(shadow.mapSize.width===size)return
    shadow.dispose()
    shadow.map=null;shadow.mapPass=null
    shadow.mapSize.set(size,size)
    shadow.needsUpdate=true
  }
  protected lightScene(top:string,bottom:string,hemi:number,sun:string,power:number,radius:number){
    const light=this.light
    this.ambient.color.set(top)
    this.ambient.groundColor.set(bottom)
    this.ambient.intensity=hemi
    light.color.set(sun);light.intensity=power
    this.shadowRadius=radius
    light.castShadow=true
    const shadow=light.shadow
    this.setShadowQuality(this.settings.quality==='low')
    shadow.normalBias=radius*.00097
    shadow.bias=-.00013
    shadow.radius=1.4
    Object.assign(shadow.camera,{left:-radius,right:radius,bottom:-radius,top:radius,near:1,far:radius*6+32})
    shadow.camera.updateProjectionMatrix()
  }
  protected lightAt(pos:T.Vector3, ahead:number) {
    // Lock the orthographic projection to the shadow texel grid to avoid shimmer during fast pans.
    const step=2*this.shadowRadius / this.light.shadow.mapSize.x
    const a=this.light.target.position.copy(pos)
    a.z-=ahead
    const axis=this.sunDir, r=this.reference.set(axis.z,0,-axis.x).normalize()
    const u=this.look.crossVectors(axis,r)
    const sx=a.dot(r),sy=a.dot(u)
    a.addScaledVector(r,Math.round(sx/step)*step-sx).addScaledVector(u,Math.round(sy/step)*step-sy)
    this.light.position.copy(a).addScaledVector(axis,this.shadowRadius*3+14)
  }
  protected shiftView(dt:number) {
    this.tight=damp(this.tight,this.view===1?1:0,5.7,dt)
    const to=this.view===2?1:0
    const d=this.first-to,omega=10.91
    const k=this.approach+omega*d
    const decay=Math.exp(-omega*dt)
    this.first=to+(d+k*dt)*decay
    this.approach=(this.approach-omega*k*dt)*decay
  }
  // Orbit around the athlete while preserving their position in the frame.
  // Keep controls responsive in real time even with the simulation slowed.
  private track(eye:T.Vector3,dt:number){
    const m=this.env.moment
    const climbing=this.sport==='climb',surf=this.sport==='surf'
    // On a board the slow-motion trigger is also used to place the feet
    // for landing. Only a deliberate look input should move the horizon.
    const amount=surf?0:m.amount,glance=surf?m.orbit:m.glance
    const chase=climbing?1:1-smooth(.02,.82,this.first)
    const level=(1-this.stats.ending)*chase
    const manual=-glance*(climbing?.59:surf?.94:1.07)
    const slow=this.settings.steady?0:amount
    const arc=climbing?-.23:this.sport==='ski'?-.61:-.485
    let turn=(manual+arc*slow*(1-Math.abs(glance)))*level
    const intensity=Math.max(Math.abs(glance),slow)*level
    if(intensity<.00001)return 0
    const camera=this.camera,pivot=this.pivot
    const offset=this.chasePoint.copy(eye).sub(pivot)
    const current=Math.atan2(offset.x,offset.z)
    if(climbing)turn=clamp(current+turn,-1.25,.65)-current
    if(surf&&this.orbitFreedom<1){
      // Round off the two stops at the wave wall so the camera does
      // not snap into motion when the player releases a held glance.
      const width=.298
      function limit(x:number){
        const near=Math.max(0,width-Math.abs(x-.08))
        const far=Math.max(0,width-Math.abs(x+1.34))
        return clamp(x,-1.34,.08)+(far*far-near*near)/(4*width)
      }
      // The same limiter defines zero as well as the destination so the
      // onset follows the spring, even if a rail is already near a stop.
      const limited=limit(current+turn)-limit(current)
      turn=limited+(turn-limited)*this.orbitFreedom
    }
    const approach=slow*level
    offset.applyAxisAngle(Y,turn).multiplyScalar(1-approach*(climbing?.062:.14))
    offset.y-=approach*(climbing?.12:.44)
    offset.add(pivot)
    const prior=this.chaseOffset.copy(camera.quaternion)
    camera.lookAt(pivot)
    prior.premultiply(this.chaseTurn.copy(camera.quaternion).invert())
    this.chaseEye(offset,dt)
    camera.position.lerpVectors(eye,offset,surf?1:smooth(0,.12,intensity))
    camera.lookAt(pivot)
    // Pull the composition toward the centre on broadside passes.
    camera.quaternion.multiply(this.chaseTurn.identity().slerp(prior,1-approach*(climbing?.12:.56)))
    return approach*(climbing?1.9:4.5)
  }
  protected lookAside(){
    if(this.shooting)return
    const glance=(this.sport==='surf'?this.env.moment.orbit:this.env.moment.glance)*smooth(.02,.82,this.first)*(1-this.stats.ending)
    if(Math.abs(glance)<.00001)return
    this.camera.quaternion.premultiply(this.chaseTurn.setFromAxisAngle(Y,-glance*1.14))
    this.camera.updateMatrixWorld(true)
  }
  protected frame(eye:T.Vector3,target:T.Vector3,fov:number,bank:number,dt:number,follow=5.8,up?:T.Vector3) {
    if(this.shooting)return
    const camera=this.camera
    camera.position.copy(eye)
    if(up)camera.up.copy(up)
    else camera.up.set(0,1,0)
    camera.lookAt(target)
    fov-=this.track(eye,dt)
    if(this.stats.ending>0&&camera.aspect<1.2){
      camera.rotateX(-.17*this.stats.ending*clamp((1.2-camera.aspect)*2.5))
    }
    camera.rotateZ(this.settings.steady?0:bank)
    const adjusted=clamp(fov+clamp(1-camera.aspect)*28,24,90)
    camera.fov=this.snap?adjusted:damp(camera.fov,adjusted,follow,dt)
    this.snap=false
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
  }
  setPhoto(enabled:boolean) {
    this.shooting=enabled
    if(enabled) {
      this.savedCam.copy(this.camera)
      // Photo orbits use gravity even when the chase camera has just
      // passed over the subject. Preserve its roll in photoOffset.
      this.camera.up.set(0,1,0)
      this.photoSpherical.setFromVector3(this.reference.copy(this.camera.position).sub(this.pivot))
      this.photoYaw=this.photoSpherical.theta
      this.photoFov=this.camera.fov
      if(this.photoSpherical.radius<1.4||(this.first>.59&&this.sport!=='climb')){
        const euler=new T.Euler().setFromQuaternion(this.camera.quaternion,'YXZ')
        this.photoSpherical.set(4.1,1.29,euler.y)
        this.photoFov=Math.min(this.photoFov,65)
        this.photoOffset.identity()
        this.orbit(0,0,1)
      }else {
        // Preserve the athlete's location in the frame on the first drag,
        // including off-centre compositions such as the climbing camera.
        this.camera.lookAt(this.pivot)
        this.photoOffset.copy(this.camera.quaternion).invert().multiply(this.savedCam.quaternion)
        this.camera.quaternion.copy(this.savedCam.quaternion)
        this.camera.updateMatrixWorld(true)
      }
    } else {
      const aspect=this.camera.aspect
      this.camera.copy(this.savedCam)
      this.camera.aspect=aspect
      this.camera.updateProjectionMatrix()
    }
  }
  protected confinePhoto(s:T.Spherical) {
    s.radius=clamp(s.radius,2.15,12)
    s.phi=clamp(s.phi,.25,this.sport==='surf'?1.65:1.48)
  }
  protected safeEye(_v:T.Vector3){}
  protected chaseEye(v:T.Vector3,_dt:number){this.safeEye(v)}
  orbit(dx:number,dy:number,scale:number) {
    if(!this.shooting)return
    const sp=this.photoSpherical
    sp.theta-=dx*TAU
    sp.phi-=dy*PI
    sp.radius*=Math.pow(scale,.45)
    this.photoFov=clamp(this.photoFov*Math.pow(scale,.55),23,90)
    this.confinePhoto(sp)
    const cam=this.camera
    cam.position.setFromSpherical(sp).add(this.pivot)
    this.safeEye(cam.position)
    cam.lookAt(this.pivot)
    const k=Math.tan(this.photoFov*PI/360)/Math.tan(this.savedCam.fov*PI/360)
    const anchor=this.sport==='climb'?1-smooth(.09,.96,Math.abs(sp.theta-this.photoYaw)):1
    cam.quaternion.multiply(this.photoTurn.identity().slerp(this.photoOffset,Math.min(1,k)*anchor))
    cam.fov=this.photoFov
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
  }
  dispose(){
    this.light.shadow.dispose()
    dispose(this.scene)
    this.assets.dispose()
  }
}
