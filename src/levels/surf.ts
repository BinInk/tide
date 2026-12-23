import * as T from 'three'
import { spent } from '../sea/gold'
import { airFrame,centre } from '../air/attitude'
import { Guardian } from '../spirit/guardian'
import { Archipelago } from '../cove/landscape'
import { Navigator } from '../cove/navigation'
import { Spindrift } from '../rush/wind'
import { WindFeather } from '../rush/feather'
import { Breaker } from '../rush/breaker'
import { insideCrest,surfFrame } from '../rush/mount'
import { SeaView } from '../cove/view'
import { BaseWorld } from '../world/base'
import { Finish } from './finish'
import { RecentWaves, type Still } from '../tide/history'
import { SurfSim, swell, wave, curl, type SurfState } from './wave'
import { Lagoon } from '../world/lagoon'
import { Ocean } from '../world/ocean'
import { TideSky } from '../tide/sky'
import { raisedEye } from '../tide/outride'
import { Dolly } from '../tide/framing'
import { Pod } from '../tide/pod'
import { Film } from '../tide/film'
import { Surfer } from '../athlete/surfer'
import { v3 } from '../world/graphics'
import { clamp, mix, interpolate, smooth } from '../core/math'
import type { Controls, Env } from '../core/game'

const still={steer:0,gas:0,brake:0,jump:false}
function ceiling(a:number,b:number,k=.62){
  const h=Math.max(k-Math.abs(b-a),0)
  return Math.min(a,b)-h*h/(4*k)
}
export class SurfWorld extends BaseWorld {
  readonly sim
  readonly nav:Navigator
  readonly surfer
  readonly recent=new RecentWaves()
  private still?:Still
  private portrait=false
  private lensDistance=0
  private readonly sitter=v3()
  private readonly focusPoint=v3()
  private readonly orientation=new T.Quaternion()
  private readonly angle=new T.Spherical()
  private finish=new Finish('surf')
  private sky!:TideSky
  private film!:Film
  private sea!:Ocean
  private breaker!:Breaker
  private feather!:WindFeather
  private drift!:Spindrift
  private pod!:Pod
  private lagoon!:Lagoon
  private isles!:Archipelago
  private guardian!:Guardian
  private freeView=new SeaView()
  private shadeAngle=v3()
  private nearShot=new Dolly()
  private headShot=new Dolly()
  private eye=v3()
  private aim=v3()
  constructor(env:Env) {
    super('surf',env)
    this.sim=new SurfSim(this.fx)
    this.nav=new Navigator(this.sim,this.fx)
    this.surfer=new Surfer(this.scene)
  }
  async enter() {
    const [data]=await Promise.all([
      fetch(ASSETS['tide.bin']).then(r=>r.arrayBuffer()),
      this.assets.load('teahupoo','afterglow','moonrise','stardrift','foam','reef',
        'sand','sand_normal','basalt','basalt_normal','palm','palm_normal')
    ])
    this.sky=new TideSky(this.scene,this.assets)
    this.surfer.equip(this.sky,data)
    this.sky.shade.attach(this.surfer.root)
    this.film=new Film(this.env.renderer)
    this.sunDir.copy(this.sky.light)
    this.lightScene('#eed6f7','#80d3db',1.92,'#ffd69f',4.31,10)
    this.scene.fog=new T.FogExp2(0xd29ea4,.0104)
    this.light.castShadow=false
    this.guardian=new Guardian(this.scene,this.sky,this.assets.maps.foam)
    this.isles=new Archipelago(this.scene,this.sky,this.assets)
    this.lagoon=new Lagoon(this.scene,this.sky)
    this.sea=new Ocean(this.scene,this.assets,this.sky,this.lagoon)
    this.drift=new Spindrift(this.scene,this.sky)
    this.feather=new WindFeather(this.scene,this.sky)
    this.breaker=new Breaker(this.scene,this.sky,this.assets.maps.foam)
    this.pod=new Pod(this.scene,this.sky,this.assets.maps.foam)
    this.present(1,0)
  }
  // Draw the grove depth and reflection variants
  // under the loading curtain, before the first steer or chase command.
  prepareCoast(){
    const st=this.sim.value
    const restore={...st}
    try{
      st.free=st.scatter=1
      st.shore=-10
      st.swellUp=.01;st.waveZ=-78;st.waveSpan=68;st.waveRadius=6
      st.feather=.012;st.featherZ=-19;st.wind=.006
      this.poseScene(st,0)
      this.render()
    }finally{
      Object.assign(st,restore)
      this.poseScene(st,0)
    }
  }
  previewLight=-1
  get gates(){return this.sky.gates}
  reset(){
    this.sim.place(0)
    this.nav.flow.start(0,false)
    this.nav.rear=false
    this.orbitFreedom=0
    this.freeView=new SeaView()
    this.recent.clear()
    this.sea.spray.clearMarks()
    this.still=undefined
    this.gates.reset()
    this.film.glass.reset()
    this.pod.reset()
    this.view=this.tight=this.first=0
    this.shiftView(2)
  }
  float(dt:number){
    this.sim.advance(dt,still,true)
    this.sea.step(this.sim.state,dt)
  }
  render(photograph=false,reduced=false){
    this.film.reduced=reduced
    const quality=photograph?'ultra':this.settings.quality
    const sample=this.still?.wave??this.sim.value
    const impulse=(sample.kick*1.14+sample.wind*.352)*(1-.61*sample.camRide)
    this.breaker.portrait(this.portrait)
    this.drift.show(sample,this.shooting||this.settings.steady||photograph,this.env.moment.amount)
    const visibility=quality==='low'?0:this.shooting?1:1-smooth(.59,.762,this.first)
    this.isles.feet.draw(this.env.renderer,this.still?.wave??this.sim.value)
    this.sky.canopy.draw(this.env.renderer,this.scene,this.still?.wave??this.sim.value,this.sunDir,quality)
    this.shadeAngle.copy(this.sunDir)
    this.shadeAngle.y=mix(this.shadeAngle.y,.541,(this.still?.wave??this.sim.value).land)
    this.sky.shade.draw(this.env.renderer,this.surfer.root.position,this.shadeAngle.normalize(),visibility)
    this.sea.beforeRender(this.env.renderer,this.still?.wave??this.sim.value,photograph)
    this.lagoon.mirror(this.env.renderer,this.camera)
    this.film.draw(this.scene,this.camera,this.sunDir,(this.still?.wave??this.sim.value).curl,this.env.moment.amount,quality,this.sky.gates.light.w,this.shooting||this.settings.steady,photograph,this.portrait?this.lensDistance:0,impulse)
  }
  dispose(){
    this.isles?.dispose()
    this.sea?.dispose()
    this.lagoon?.dispose()
    this.sky?.shade.dispose()
    this.sky?.canopy.dispose()
    this.film?.dispose()
    super.dispose()
  }
  advance(dt:number,input:Controls){
    if(this.sim.stats.complete)this.view=0
    if(this.sim.state.free)this.nav.advance(dt,input)
    else this.sim.advance(dt,this.finish.coast(this.sim.stats,input,this.sim.state.u))
    this.guardian.breath.step(this.sim.state)
    this.isles.feet.step(this.sim.state)
    this.pod.step(this.sim.state)
    this.film.glass.step(this.sim.state)
    if(this.sky.gates.advance(this.sim.state))this.fx.cross?.()
    this.sea.step(this.sim.state,dt)
  }
  remember(dt:number,force=false){
    const frame=this.recent.remember(this.sim.value,dt,force)
    if(!frame)return
    frame.glow.copy(this.gates.light)
    frame.aperture.copy(this.gates.plane)
    frame.hinge.copy(this.gates.hinge)
    this.pod.remember(frame.pod)
    this.sea.remember(frame)
    this.guardian.breath.remember(frame)
    this.isles.feet.remember(frame)
  }
  setPhoto(on:boolean){
    this.portrait=false
    if(on)this.remember(0,true)
    if(!on&&this.still){
      // Restore the original particle streams before resuming emission.
      const live=this.recent.get(this.recent.count-1)
      this.still=undefined
      this.guardian.breath.restore(live)
      this.isles.feet.restore(live)
      this.sea.restore(live)
      this.poseScene(this.sim.value,0,live)
    }
    super.setPhoto(on)
    this.surfer.pose(this.sim.value,on?0:this.first,this.settings.steady)
  }
  // A portrait is measured in the character's head frame. The same
  // composition follows her through a turn or an airborne photo scrub.
  frameFace(){
    if(!this.shooting)return false
    this.portrait=!this.portrait
    this.angle.set(1.032,1.493,Math.PI-.343)
    this.orbit(0,0,1)
    return this.portrait
  }
  orbit(dx:number,dy:number,zoom:number){
    if(!this.portrait){
      this.camera.up.set(0,1,0)
      super.orbit(dx,dy,zoom)
      return
    }
    const face=this.surfer.face,camera=this.camera,sp=this.angle
    sp.theta-=dx*Math.PI*2
    sp.phi=clamp(sp.phi-dy*Math.PI,.59,2.07)
    sp.radius=clamp(sp.radius*zoom,.669,3.6)
    face.updateWorldMatrix(true,false)
    face.getWorldQuaternion(this.orientation)
    face.localToWorld(this.sitter.set(0,.138,-.051))
    face.localToWorld(this.focusPoint.set(0,.168,-.106))
    camera.position.setFromSpherical(sp).applyQuaternion(this.orientation).add(this.sitter)
    this.safeEye(camera.position)
    camera.up.set(0,1,0).applyQuaternion(this.orientation)
    if(!(this.still?.wave??this.sim.value).bankRide){
      camera.up.x*=.68;camera.up.z*=.68;camera.up.normalize()
    }
    camera.lookAt(this.sitter)
    // Leave room for the timeline on landscape phones.
    camera.fov=37+clamp(1-camera.aspect)*24+6.8*smooth(562,337,innerHeight)
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
    this.lensDistance=-this.focusPoint.applyMatrix4(camera.matrixWorldInverse).z
  }
  seekPhoto(i:number){
    if(!this.shooting)return
    const still=this.still=this.recent.get(i)
    this.guardian.breath.restore(still)
    this.isles.feet.restore(still)
    this.sea.restore(still)
    this.poseScene(still.wave,0,still)
    this.orbit(0,0,1)
  }
  protected shiftView(dt:number){
    this.tight=this.nearShot.step(this.view===1?1:0,dt,13.171)
    // A lens change during a somersault would cross the board or unwind
    // a full turn. Complete a pending handoff as soon as the deck settles.
    const a=this.sim.value
    const turning=a.freestyle&&Math.abs(a.flip)+Math.abs(a.cork)+Math.abs(a.spin)>.025&&a.timeLeft>.09
    this.first=this.headShot.step(turning?(this.first>.74?1:0):this.view===2?1:0,dt,6.62)
  }
  protected chaseEye(offset:T.Vector3){
    // The unrotated chase camera is already constrained. Ease in only
    // the extra correction caused by moving along the orbit.
    const x=offset.x,y=offset.y,z=offset.z
    this.safeEye(offset)
    const m=this.env.moment
    const w=smooth(0,.31,Math.max(Math.abs(m.orbit),m.sweep)*(1-smooth(.02,.82,this.first)))
    offset.x=mix(x,offset.x,w)
    offset.y=mix(y,offset.y,w)
    offset.z=mix(z,offset.z,w)
  }
  protected confinePhoto(sp:T.Spherical){
    // Keep the permitted orbit stable across the entire timeline. During
    // an inversion the camera can start below the rider. A surface frame
    // must constrain only the rendered eye (safeEye), not the saved angle.
    const limit=this.sim.value.free?Math.PI-.25:1.65
    sp.radius=clamp(sp.radius,2.15,12)
    sp.phi=clamp(sp.phi,.25,limit)
  }
  protected safeEye(eye:T.Vector3){
    const scene=this.still?.wave??this.sim.value
    if(!scene.free){this.tourLimits(eye,scene);return}
    const x=eye.x,y=eye.y
    this.freeView.constrain(scene,eye,this.shooting)
    if(!this.shooting&&scene.camRide)insideCrest(scene,eye)
    if(scene.handoff&&!this.shooting){
      const fx=eye.x,fy=eye.y
      eye.x=x;eye.y=y
      this.tourLimits(eye,scene)
      eye.x=mix(fx,eye.x,scene.handoff)
      eye.y=mix(fy,eye.y,scene.handoff)
    }
  }
  private tourLimits(eye:T.Vector3,scene:SurfState){
    const {time,tideOffset}=scene
    const waveLine=swell(-eye.z,time)
    const tube=smooth(.3,.96,curl(-eye.z,time-tideOffset))
    eye.x=ceiling(eye.x,waveLine+1.36-.19*tube,.71)
    const lip=mix(7.4,3.52,tube)
    eye.y=ceiling(eye.y,lip,.82)
    const u=Math.asin(clamp((eye.x-waveLine+1.13)/3.05,-.8,.925))*3.16
    eye.y=-ceiling(-eye.y,-wave(u,-eye.z,time,tideOffset).y-.381,.643)
  }
  previewRider(focus:number){
    this.portrait=focus>0
    this.lensDistance=focus
    if(focus>0)this.poseScene(this.sim.value,0)
  }
  private poseScene(st:SurfState,dt:number,still?:Still){
    const {surfer}=this
    this.orbitFreedom=st.free*(1-st.handoff)
    this.pod.present(st,still?.pod)
    this.guardian.show(st)
    this.isles.show(st)
    this.lagoon.animate(st)
    if(still)this.gates.recall(still.aperture,still.glow,still.hinge)
    else{
      this.gates.present(st)
      if(this.previewLight>=0)this.gates.light.set(this.previewLight,0,0,this.previewLight)
    }
    this.sky.set(st.s,st.time,st.tideOffset)
    this.sunDir.copy(this.sky.light).lerp(this.sky.moon,this.sky.gates.light.w).normalize()
    const night=this.sky.gates.light.w
    const ambience=this.scene.fog as T.FogExp2
    ambience.color.setRGB(mix(.644,.018,night),mix(.342,.051,night),mix(.371,.103,night))
    this.light.color.setRGB(mix(1,.251,night),mix(.68,.43,night),mix(.377,.73,night))
    this.light.intensity=mix(4.31,1.14,night)
    this.ambient.intensity=mix(1.92,.43,night)
    surfer.pose(st,this.shooting?0:this.first,this.settings.steady)
    this.sea.spray.skim(st,surfer.fingertips,surfer.contact,dt)
    this.sea.show(st)
    this.breaker.show(st)
    this.feather.show(st)
    this.pivot.set(0,.76,0).applyQuaternion(surfer.root.quaternion).add(surfer.root.position)
    this.lightAt(this.pivot,1)
  }
  private readonly airborneView=new T.Quaternion()
  present(alpha:number,dt:number){
    const {sim}=this
    const st=interpolate(sim.value,sim.prev,sim.state,alpha)
    if(st.free){
      // Positions interpolate, a change of chart or a collected token is
      // atomic. Never fabricate an intermediate island during a frame.
      const current=alpha<.5?sim.prev:sim.state
      st.island=current.island;st.collection=current.collection
      st.baseX=current.baseX;st.baseZ=current.baseZ
      st.destinationX=current.destinationX;st.destinationZ=current.destinationZ
      st.hunt=current.hunt;st.outcome=current.outcome
      st.laps=current.laps;st.picked=current.picked
      st.ocean=current.ocean;st.front=current.front;st.opposed=current.opposed;st.hollow=current.hollow
      if(st.ocean&&sim.prev.front!==sim.state.front){
        for(const key of ['waveX','waveZ','waveYaw','waveSide','waveSpan','waveRadius','wavePhase','waveAge','waveAlong','waveAcross','waveBreak','swellUp','waveDoor'] as const)st[key]=current[key]
      }
      if(sim.state.touchdown>sim.prev.touchdown)st.touchdown=current.touchdown
      if(sim.state.foamAge<sim.prev.foamAge)st.foamAge=alpha>.99?sim.state.foamAge:9
      st.quality=current.quality;st.streak=current.streak;st.gripped=current.gripped
      if(st.ocean){
        for(const key of spent)st[key]=current[key]
        st.giftId=current.giftId
        if(sim.prev.giftId!==sim.state.giftId){
          for(const key of ['feather','featherX','featherY','featherZ','featherU','featherS','featherYaw','featherHit'] as const)st[key]=current[key]
        }
      }
      if(sim.state.featherHit>sim.prev.featherHit)st.featherHit=current.featherHit
    }
    const end=this.finish.show(this.stats,sim.stats)
    this.shiftView(dt)
    this.poseScene(st,dt)
    const close=this.tight,inside=this.first
    const view=this.freeView,freedom=this.orbitFreedom
    if(st.free)view.follow(st,close,inside,this.camera.aspect,this.settings.steady,dt)
    let fov=view.fov,roll=view.roll
    if(freedom<1){
      this.tourLens(st,close,inside,end)
      this.eye.lerp(view.eye,freedom)
      this.aim.lerp(view.aim,freedom)
      fov=mix(52.6+st.power*5.21+inside*12.14+close*3.87+st.thrust*4.1+st.curl*.89,view.fov,freedom)
      roll=mix(-st.camLean*.132+st.curl*.008,view.roll,freedom)
    }
    // During a long drop the ground and the lagged boom can be many
    // metres apart. Keep the slow-motion orbit centred on the rider.
    const waist=mix(st.camHead+st.elevate,st.y,Math.max(.865*smooth(.01,.93,st.glideWeight),st.lipAir))
    this.pivot.y=mix(waist+mix(.76,.82,freedom),this.pivot.y,st.camRide)
    this.frame(freedom===1?view.eye:this.eye,freedom===1?view.aim:this.aim,fov,roll,dt,5.8+(this.settings.steady?0:4.5*st.kick),st.free?view.horizon.up:undefined)
    this.pivot.set(0,mix(.76,.79,freedom),0).applyQuaternion(this.surfer.root.quaternion).add(this.surfer.root.position)
    this.lookAside()
    if(!this.shooting&&st.freestyle&&inside>.74&&!this.settings.steady){
      const pivot=this.focusPoint.set(0,centre(st),0).applyQuaternion(surfFrame(st,this.airborneView))
      pivot.x+=st.x;pivot.y+=st.y;pivot.z+=st.z
      // CrestMount has already banked the eye on the departing lip.
      const rotation=airFrame(st,this.airborneView)
      const camera=this.camera
      camera.position.sub(pivot).applyQuaternion(rotation).add(pivot)
      camera.quaternion.premultiply(rotation)
      camera.rotateX(-.226*st.grab)
      camera.updateMatrixWorld(true)
    }
    if(st.free)this.fx.motion(st.power*(1-.79*st.land),Math.abs(st.lean)*(1-st.land),st.air,st.curl,st.land)
    else this.fx.motion(st.power,Math.abs(st.lean),st.air,st.curl)
  }
  // During a takeover keep both mounts moving. Blending their world
  // positions preserves forward motion and the player's active orbit.
  private tourLens(st:SurfState,close:number,inside:number,end:number){
    const wa=st.camTurn,cu=st.curl
    const steady=this.settings.steady
    const swing=steady?0:.136*Math.sin(st.time*.708)+.09*Math.sin(st.time*1.21)
    const width=smooth(.68,1.53,this.camera.aspect)
    const portrait=1-smooth(.61,.95,this.camera.aspect)
    const dx=-1.137-.462*wa-.17*close-.134*cu+swing-.415*st.current*width
    const dz=3.83-.76*close-.187*cu+.106*st.thrust-.193*st.power+(.32+.08*close)*st.elevate+(.19+.69*portrait)*st.current
    const height=1.175-.164*close-.112*cu-.063*st.power-.086*st.thrust
    const eye=this.eye.set(st.camX+dx,st.camY+height+.592*st.elevate,st.z+dz)
    this.tourLimits(eye,st)
    const guide=mix(st.camX,st.x,.311)
    const lead=1.26*wa+.246*st.camLean
    const center=guide+lead-.481*width+.589*(1-width)+.474*close-st.current*(.905*width+.164-.13*portrait)
    const targetY=.965-.118*close-.164*cu+st.camY*.288+st.camHead*.712+1.112*st.elevate-(.24+1.44*portrait)*st.current
    this.aim.set(center,targetY,st.z-3.49)
    if(inside>.001){
      const head=raisedEye(st)
      // Lift past the crown before entering first person. Shaping the arc
      // toward the end keeps the athlete below frame during the hand-off.
      const arc=Math.sin(Math.pow(inside,1.152)*Math.PI)*1.654
      eye.x=mix(eye.x,st.x-.19-.25*wa,inside)
      eye.y=ceiling(mix(eye.y,head,inside)+arc,mix(7.4,3.688,cu),.48)
      eye.z=mix(eye.z,st.z+.23,inside)
      this.aim.x=mix(this.aim.x,st.x+wa*2.2,inside)
      this.aim.y=mix(this.aim.y,head-.29,inside)+arc*1.179
    }
    if(end>0){
      const side=clamp((this.camera.aspect-.91)*1.73,0,1.58)
      eye.x=mix(eye.x,st.x-1.57,end)
      eye.y=mix(eye.y,st.y+2.07,end)
      eye.z=mix(eye.z,st.z+4.33,end)
      this.aim.set(mix(this.aim.x,st.x-side,end),mix(this.aim.y,st.y+.84,end),mix(this.aim.z,st.z-.13,end))
    }
  }
}
