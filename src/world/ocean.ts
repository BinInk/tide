import * as T from 'three'
import type { TideSky } from '../tide/sky'
import { waterFragment } from '../tide/water'
import { localCount, vicinity } from '../sea/sets'
import { mix, smooth } from '../core/math'
import { waveField, type SurfState } from '../levels/wave'
import { Assets, cloudy, gridIndex, type Node, v3 } from './graphics'
import { Spray } from '../tide/spray'
import type { Lagoon } from './lagoon'
import { Wake } from '../cove/wake'
import { openField } from '../cove/water'
import { nearestCharts } from '../cove/shore'
import type { Still } from '../tide/history'

const vert=`
  uniform float uTime,uShift;
  uniform sampler2D uAxis;
  varying float wetEdge;
  uniform sampler2D grain;
  varying vec3 world;
  varying vec3 normalW;
  varying vec3 uvw;
  varying float tube,reefCover;
  varying vec2 seaWeather;
  ${waveField}
  ${openField}
  vec3 oceanPoint(float u,float s,float t,float k) {
    if(openSea>=1.)return vec3(u,0.,-s);
    vec3 p=water(u,s,t,k);
    float crest=smoothstep(3.14,10.7,u)*(1.-smoothstep(12.,17.,u));
    vec2 noise=texture2D(grain,vec2(u-t*2.,s)*.024).rg-.5;
    p.xy+=crest*(.031+.138*smoothstep(9.6,10.7,u))*noise;
    return p;
  }
  void main(){
    float s=position.y+uShift;
    float u=texelFetch(uAxis,ivec2(int(position.x),0),0).x;
    float k=barrel(s,uTime);
    float edge;
    world=shoalFull(oceanPoint(u,s,uTime,k),u,uTime,wetEdge,seaWeather);
    vec3 across=shoal(oceanPoint(u+.064,s,uTime,k),u+.064,uTime,edge)-world;
    vec3 along=shoal(oceanPoint(u,s+.088,uTime,barrel(s+.088,uTime)),u,uTime,edge)-world;
    world.y*=1.-mix(smoothstep(69.,151.,abs(s-uShift)),smoothstep(106.,236.,distance(cameraPosition.xz,world.xz)),openSea);
    normalW=normalize(cross(across,along));
    float away=rollSize.w>0.?pocketAt(vec2(chartX(u),-s)):0.;
    tube=k*(1.-away)*(1.-openSea);
    uvw=vec3(u,s,distance(cameraPosition,world));
    reefCover=(1.-away)*(1.-openSea);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
export class Ocean {
  private readonly uniforms
  readonly spray:Spray
  private readonly trace=new Float32Array(512*4)
  private readonly trail=new Wake()
  private readonly chart=new Float32Array(384)
  private readonly axis=new T.DataTexture(this.chart,384,1,T.RedFormat,T.FloatType)
  private readonly sheet:T.Mesh
  private readonly movingWater:T.DataTexture
  private readonly stillWater:T.DataTexture
  private spread=false
  private shift=NaN
  private last=-1
  constructor(parent:Node,assets:Assets,sky:TideSky,lagoon:Lagoon) {
    const bubbles=assets.tile('foam',4)
    bubbles.colorSpace=T.NoColorSpace
    this.uniforms={impactPoint:{value:new T.Vector4()},impactLine:{value:new T.Vector4()},
      foamFrame:{value:new T.Vector4()},foamShape:{value:new T.Vector4()},bore:{value:new T.Vector3()},dropLight:{value:new T.Vector4()},splashLight:{value:0},uAxis:{value:this.axis},...this.trail.uniforms,uTime:{value:0},uShift:{value:0},grain:{value:cloudy(256,5537)},...sky.uniforms,...lagoon.uniforms,
      reef:{value:assets.tile('reef')},bubbles:{value:bubbles},deck:{value:v3()},forwardOnWave:{value:v3()}}
    // A narrower footprint suppresses shimmering detail near the horizon
    // in motion. The still shutter can integrate the finer bands instead.
    this.stillWater=this.uniforms.ripples.value
    this.movingWater=this.stillWater.clone()
    this.movingWater.anisotropy=2
    this.spray=new Spray(parent,sky,bubbles,this.movingWater)
    const mat=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vert,fragmentShader:waterFragment,side:T.DoubleSide})
    // A single sheet and trail for every ride. The dense patch follows the
    // surfer while an additional band resolves the breaking lip.
    const rows:number[]=[]
    const far=(i:number)=>28.16+i*.257+.042*i*i+429.3*(i/45)**12
    for(let i=-45;i<0;i++)rows.push(-far(-i))
    for(let i=-128;i<=128;i++)rows.push(i*.22)
    for(let i=1;i<=45;i++)rows.push(far(i))
    const free=new T.BufferGeometry(),positions=new Float32Array(3*this.chart.length*rows.length)
    let n=0
    for(const s of rows)for(let i=0;i<this.chart.length;i++){
      positions[n++]=i;positions[n++]=s;positions[n++]=0
    }
    free.setAttribute('position',new T.BufferAttribute(positions,3))
    free.setIndex(gridIndex(this.chart.length-1,rows.length-1))
    this.sheet=new T.Mesh(free,mat)
    this.sheet.frustumCulled=false
    parent.add(this.sheet)
    this.axis.needsUpdate=true
  }
  private moveAcross(u:number,spread:boolean){
    const chart=this.chart,origin=Math.round(u/.18)*.18
    if(this.shift===origin&&this.spread===spread)return
    this.spread=spread
    this.shift=origin
    if(spread){
      // Once clear of the tour reef use the same radial resolution in
      // every part of the chart, including over the old central meridian.
      for(let i=0;i<chart.length;i++){
        const k=i-191.5,j=Math.max(0,Math.abs(k)-115)
        chart[i]=origin+k*.18+Math.sign(k)*(.017*j*j+418*(j/76.5)**11)
      }
      this.axis.needsUpdate=true
      return
    }
    let n=0
    for(let i=-65;i<=65;i++)chart[n++]=origin+i*.18
    for(let i=1;i<=42;i++){
      const dx=11.7+i*.21+.0073*i**3
      chart[n++]=origin-dx;chart[n++]=origin+dx
    }
    if(Math.abs(origin)<240){
      for(let i=0;i<=134;i++)chart[n++]=mix(-3.28,13.37,i/134)
      for(let i=0;i<=33;i++)chart[n++]=13.58+i*.211+.032*i*i
    }else{
      for(let i=0;i<169;i++)chart[n++]=origin+(i-84.5)*.18
    }
    chart.sort()
    this.axis.needsUpdate=true
  }
  beforeRender(r:T.WebGLRenderer,a:SurfState,still=false){
    this.uniforms.ripples.value=still?this.stillWater:this.movingWater
    this.trail.draw(r,a,this.trace)
  }
  dispose(){
    this.trail.dispose()
    this.sheet.geometry.dispose();this.axis.dispose()
    this.movingWater.dispose();this.stillWater.dispose()
  }
  step(a:SurfState,dt:number){
    if(a.time<this.last)this.trace.fill(0)
    this.last=a.time
    this.trail.stamp(a,this.trace)
    this.spray.step(a,dt)
  }
  remember(still:Still){
    still.spray=this.spray.mark()
    still.trail.set(this.trace)
  }
  restore(still:Still){
    this.trace.set(still.trail)
    this.spray.seek(still.spray)
  }
  show(a:SurfState) {
    const u=this.uniforms
    u.rollBase.value.set(a.waveX,a.waveZ,Math.sin(a.waveYaw),-Math.cos(a.waveYaw))
    u.rollSize.value.set(a.waveSpan,a.waveRadius,a.wavePhase,a.swellUp)
    u.tideSeed.value=a.tideSeed
    u.openSea.value=a.ocean?a.reefBand:0
    let n=0
    if(a.ocean>0){
      for(const p of vicinity(a.ocean,a.seaTime,a.x,a.z,205)){
        if(n===localCount)break
        const w=p.w
        // Fade the farthest local profiles into the deep-water grid.
        const gain=1-smooth(105,196,p.distance)
        u.sets.value[n].set(p.x,p.z,w.dx,w.dz)
        u.slopes.value[n].set(w.span,w.radius,w.phase,w.amplitude*gain)
        u.sizes.value[n].set(w.side,w.breakage,w.foam,w.falls)
        n++
      }
    }
    u.sweepCount.value=n
    const dx=Math.sin(a.foamYaw),dz=-Math.cos(a.foamYaw)
    const advance=a.foamSpeed*(Math.min(a.foamAge,a.foamFall)+.34*Math.max(0,a.foamAge-a.foamFall))
    u.foamFrame.value.set(a.foamX+dx*advance,a.foamZ+dz*advance,dx,dz)
    u.foamShape.value.set(a.foamSpan,a.foamWidth,a.foamAge,a.foamFall)
    u.reefBand.value=a.reefBand
    u.impactPoint.value.set(a.waterX,a.waterZ,Math.sin(a.waterHeading),-Math.cos(a.waterHeading))
    u.impactLine.value.set((1-a.touchdown)/.553,a.waterSpeed,a.quality,a.skid)
    const side=-Math.sin(a.coil)
    u.rideLight.value.set(side*Math.cos(a.waveYaw),Math.cos(a.coil),side*Math.sin(a.waveYaw),a.camRide)
    const gap=(a.x-a.featherX)**2+(a.z-a.featherZ)**2
    u.ember.value=a.feather/(1+.21*gap)+a.featherHit*a.kick*.71
    u.bore.value.set(a.waveSide,a.waveDoor,a.waveBreak)
    u.dropLight.value.set(a.featherX,a.featherY+1.128,a.featherZ,a.feather)
    u.splashLight.value=a.featherHit
    u.channel.value.set(a.s,a.pass)
    u.shoulder.value=a.shoulder
    this.moveAcross(a.u,u.openSea.value>=1)
    const coast=nearestCharts(a.x,a.z)
    for(let i=0;i<u.coasts.value.length;i++){
      const {x,z,c}=coast[i]
      u.coasts.value[i].set(x,z,c.rx,c.rz)
    }
    u.uTime.value=a.time;u.uShift.value=Math.floor(a.s/.22)*.22
    u.deck.value.set(a.x,a.y,a.z)
    u.contact.value.set(a.x,a.y,a.z,a.height)
    u.surge.value=Math.min(1,.568*a.power+.63*Math.abs(a.lean)+.42*a.impact)
    u.forwardOnWave.value.set(Math.sin(a.yaw),Math.sin(a.pitch),-Math.cos(a.yaw)).normalize()
    this.spray.show(a)
  }
}
