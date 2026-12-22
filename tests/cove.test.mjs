import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Scene, Texture, PerspectiveCamera, Vector3 } from 'three'
import { TICK, Ticker, TAU, clamp, rng } from '../src/core/math.ts'
import { idle } from '../src/core/game.ts'
import { Moment } from '../src/core/moment.ts'
import { SurfSim } from '../src/levels/wave.ts'
import { bearing, turnGap } from '../src/cove/pursuit.ts'
import { SeaView } from '../src/cove/view.ts'
import { ankle } from '../src/hero/stride.ts'
import { controls } from '../src/tide/line.ts'
import { Navigator } from '../src/cove/navigation.ts'
import { Oasis } from '../src/cove/oasis.ts'
import { sampleSea, fromOffshore } from '../src/cove/water.ts'
import { beach, ground, closest, obstacles, pearl, portal, islands,
  localPoint, collide, chartDepth, chartWidth, centerX, centerZ } from '../src/cove/shore.ts'
import { fleet, mooring, glanceBoat } from '../src/cove/boats.ts'
import { Passage, nearestPassage } from '../src/tide/passage.ts'
import { Pod, dolphinClock } from '../src/tide/pod.ts'
import { adventure } from '../tools/spirit-line.mjs'

const {hypot,abs,sin,cos}=Math
const near=(x,y,d=1e-6)=>assert.ok(abs(y-x)<d,`${x} ≉ ${y}`)
const grove=new Oasis({})
const groves=islands.map(c=>{
  const node=new Group()
  grove.plant(node,c)
  return node
})

function open(){
  const events=[]
  const sound={trigger(){},step(){events.push('step')},encounter(x){events.push(x)}}
  const sim=new SurfSim(sound),nav=new Navigator(sim,sound)
  const a=sim.state
  for(let i=0;i<86;i++)sim.advance(TICK,idle(),true)
  sim.launch()
  nav.release()
  const run=(duration,input={})=>{
    const pad={...idle(),...input}
    for(let i=0;i<Math.round(duration*120);i++)nav.advance(TICK,pad)
  }
  return {a,sim,nav,events,run}
}

test('manual travel keeps its heading, passes the old finish, and never summons the spirit by itself',()=>{
  const {a,sim,nav,run,events}=open()
  run(106,{gas:1})
  assert.ok(a.s>1780 && a.hunt===0 && sim.stats.distance>1780)
  assert.ok(!sim.stats.complete && !sim.stats.ending)
  run(4.7,{steer:1,gas:1})
  assert.ok(a.keel>TAU)
  run(1)
  const yaw=a.keel
  const start=a.s,across=a.u
  run(1)
  near(yaw,a.keel,.001)
  near(Math.atan2(a.u-across,a.s-start),Math.atan2(sin(yaw),cos(yaw)),.002)
  nav.rear=true
  run(1.75)
  near(a.lookBack,1)
  near(a.keel,yaw,.001)
  nav.rear=false
  run(1.75)
  near(a.lookBack,0)
  assert.ok(!events.includes('breach'))
  assert.ok(Object.values(a).every(Number.isFinite))
})
test('a short brake parks the board, a long hold goes astern and drive releases it',()=>{
  const {a,run}=open()
  run(2,{gas:1})
  run(.37,{brake:1})
  run(4.1)
  const s=a.s
  near(a.speed,0)
  run(1.2);near(a.s,s)
  run(2.4,{brake:1})
  assert.ok(a.speed<-4 && a.s<s-4)
  run(3)
  near(a.speed,0)
  run(1.5,{gas:1})
  assert.ok(a.speed>15 && a.s>s)
})
test('crossing the reef in either direction opens the section and retains the live water height',()=>{
  const {a,nav}=open()
  const pad={...idle(),gas:1}
  for(const sign of [1,-1]){
    const start=sign>0?-10:41
    a.u=start;a.s=245;a.keel=sign*Math.PI/2
    let gap=0,delta=0
    for(let i=0;i<460;i++){
      const last=a.y
      nav.advance(TICK,pad)
      if(a.u>3&&a.u<8)gap=Math.max(a.pass,gap)
      if(i>0)delta=Math.max(delta,abs(a.y-last))
      near(a.y,sampleSea(a.u,a.s,a).y)
    }
    assert.ok(sign*(a.u-start)>49 && gap>.96 && delta<.4,`crossed ${a.u-start}, opening ${gap}, vertical step ${delta}`)
  }
})
test('every charted island has reachable lights, an open arch and matching paths on the far side of the chart',()=>{
  assert.equal(islands.length,13)
  for(const c of islands){
    const props=obstacles[c.id]
    assert.ok(props.some(o=>o.kind==='trunk')&&props.some(o=>o.kind==='rock'))
    assert.equal(props.filter(o=>o.kind==='arch').length,2)
    for(const sign of [-1,1]){
      const cx=c.x+sign*chartWidth,cz=c.z-sign*chartDepth
      const p=pearl(c,sign,cx,cz)
      for(const end of [pearl(c,-sign,cx,cz),portal(c,cx,cz)]){
        for(let i=0;i<=90;i++){
          const x=p.x+(end.x-p.x)*i/90,z=p.z+(end.z-p.z)*i/90
          assert.equal(closest(x,z),c)
          assert.ok(beach(x,z)>1.1,c.title)
          const q=collide(c,x,z,0)
          near(x,q.x);near(z,q.z)
          near(ground(x,z),ground(x-sign*chartWidth,z+sign*chartDepth))
        }
      }
    }
  }
})
test('a palm stays planted across foliage levels, camera reversals, reflections and chart repeats',()=>{
  const camera=new PerspectiveCamera(54,1.6,.05,300)
  const c=islands[0],g=groves[0]
  const palms=g.children.filter(m=>m.material.defines.PALM)
  const source=palms.find(m=>m.material.defines.PALM===1)
  const [tx,,tz]=source.instanceMatrix.array.slice(12,15)
  function draw(d,reverse=false,layer=0,repeat=0){
    const x=c.x+repeat*chartWidth,z=c.z-repeat*chartDepth
    g.position.set(x,0,z)
    g.updateMatrixWorld()
    camera.position.set(x+tx,4,z+tz+d)
    camera.lookAt(x+tx,5,z+tz+(reverse?2*d:0))
    camera.layers.set(layer)
    camera.updateMatrixWorld()
    grove.show(c,tx,tz+d,0,g,camera)
    const tiers=[]
    for(const m of palms)if(m.visible)for(let i=0;i<m.count;i++){
      const a=m.instanceMatrix.array
      if(a[16*i+12]===tx&&a[16*i+14]===tz)tiers.push(m.material.defines.PALM)
    }
    return tiers.sort()
  }
  for(const layer of [0,1,2]){
    assert.deepEqual(draw(75,false,layer),[2])
    assert.deepEqual(draw(55,false,layer),[1,2])
    assert.deepEqual(draw(24,false,layer),[1])
    assert.deepEqual(draw(24,true,layer),[])
    assert.deepEqual(draw(24,false,layer,1),[1])
    assert.deepEqual(draw(55,false,layer,-1),[1,2])
  }
})
test('moored boats have the same moving hulls on both sides of the chart',()=>{
  for(const b of fleet)for(const t of [0,37,184]){
    const a=mooring(b,t,b.x,b.s)
    const p=mooring(b,t,b.x-chartWidth,b.s+chartDepth)
    near(a.x,p.x+chartWidth);near(a.z,p.z+chartDepth)
    const v=glanceBoat(p.x,p.z,t)
    near(hypot(v.x-p.x,v.z-p.z),1.821-.427)
    const q=glanceBoat(v.x,v.z,t)
    near(q.x,v.x);near(q.z,v.z)
  }
})
test('day/night openings can be missed, crossed backwards and crossed again far beyond the three tour gates',()=>{
  for(const s of [-5234,-390,4182]){
    const {a}=open()
    const g=new Passage(),gate=nearestPassage(s,a.time-a.tideOffset)
    const pass=(ds,u)=>{
      a.s=gate+ds;a.u=u
      const changed=g.advance(a)
      g.present(a)
      return changed
    }
    assert.ok(!pass(-4,6)&&!pass(4,6))
    assert.equal(g.crosses,0)
    assert.ok(!pass(3,1)&&pass(-3,1))
    near(g.light.w,1)
    assert.ok(!pass(-2,1)&&pass(5,1))
    near(g.light.w,0)
    assert.equal(g.crosses,2)
    for(const mode of ['sunset','moonlight']){
      g.reset(mode)
      assert.ok(!pass(-3,1)&&!pass(3,1))
      near(g.light.w,mode==='sunset'?0:1)
    }
  }
})

test('a summons on any island respects both collection orders and requires the actual opening',()=>{
  for(const c of islands)for(const side of [1,-1]){
    const {nav,a,events}=open()
    const place=({x,z})=>{
      Object.assign(a,{x,z,u:fromOffshore(x),s:-z,land:1,shore:beach(x,z),ground:ground(x,z)})
      nav.pursuit.step(a,TICK)
    }
    place(portal(c))
    nav.toggle()
    assert.equal(a.island,c.id)
    assert.equal(a.outcome,0)
    place(pearl(c,side))
    assert.equal(a.collection,side===1?2:1)
    place(portal(c))
    assert.ok(!a.outcome)
    place(pearl(c,-side))
    assert.equal(a.collection,3)
    place(localPoint(c,4,-.493*c.scale))
    assert.ok(!a.outcome)
    place(portal(c))
    assert.equal(a.outcome,1)
    assert.deepEqual(events,['mist','first','second','open'])
  }
})
test('a stopped rider is caught, returns to free play, can summon again and can disengage',()=>{
  const {a,nav,run,events}=open()
  nav.toggle(true)
  run(.4,{brake:1})
  for(let i=0;i<240&&!a.outcome;i++)run(.1)
  assert.equal(a.outcome,-1)
  assert.deepEqual(events,['breach','caught'])
  run(5.5)
  assert.ok(!a.hunt&&!a.outcome&&!a.spirit)
  nav.toggle()
  run(1.1)
  assert.ok(a.spirit>.9)
  nav.toggle()
  run(1.3)
  assert.ok(!a.hunt&&!a.spirit)
})
test('the uncut input trace breaches, lands, evades mist, escapes through the arch and sails into night',()=>{
  const {a,nav,sim,events}=open()
  const gates=new Passage(),moment=new Moment(),timer=new Ticker()
  nav.toggle(true)
  let jump=false,overland=false,spin=false,passed=false,escaped=false,wetAgain=false,steps=0
  for(let f=0;f<3226;f++){
    const pad=adventure(f/60,a)
    nav.rear=pad.rear
    jump||=pad.jump
    timer.advance(moment.step(1/60,pad.slow,pad.look),()=>{
      pad.jump=jump;nav.advance(TICK,pad);jump=false
      if(gates.advance(a))passed=true
      if(a.land>.9&&a.mist>.97)overland=true
      if(a.outcome>0&&a.evaded>=1)escaped=true
      if(a.land<.01&&escaped)wetAgain=true
      if(wetAgain&&a.grab>.8)spin=true
      steps++
    })
  }
  gates.present(a)
  assert.ok(steps>5500&&overland&&escaped&&wetAgain&&spin&&passed)
  assert.ok(!a.hunt&&!sim.stats.complete)
  assert.equal(gates.crosses,1)
  near(gates.light.w,1)
  assert.deepEqual(events.filter(x=>x!=='step'),['breach','mist','first','second','open'])
  assert.ok(events.filter(x=>x==='step').length>29)
  assert.ok(Object.values(a).every(Number.isFinite))
})

test('a free dolphin leap stays fixed in the world through a U-turn and a photo seek',()=>{
  const {a}=open()
  const scene=new Scene(),pod=new Pod(scene,{uniforms:{}},new Texture())
  Object.assign(a,{x:220,s:180,z:-180,keel:Math.PI,yaw:Math.PI,speed:16,turn:0,land:0,curl:0,distance:162})
  pod.step(a)
  const then=dolphinClock()
  pod.remember(then)
  assert.ok(then.start>=a.time)
  a.time=then.start+.32
  pod.present(a)
  const animal=scene.children[0],at=animal.position.clone(),photo={...a}
  assert.ok(animal.visible&&at.z>a.z&&Math.abs(at.x-a.x)>4)
  a.s-=5;a.time+=.32;a.keel=0
  pod.step(a);pod.present(a)
  assert.ok(animal.visible)
  near(a.time,then.start+.64)
  pod.reset();pod.present(a)
  assert.equal(animal.visible,false)
  pod.present(photo,then)
  assert.ok(animal.visible);near(at.distanceTo(animal.position),0)
})

test('taking the controls on takeoff, in the air or during a grab preserves the original jump',()=>{
  for(const at of [7.78,8.21,8.78,9.04,32.61,57.91]){
    const fx={trigger(){}},sim=new SurfSim(fx),nav=new Navigator(sim,fx)
    const timer=new Ticker(),moment=new Moment()
    for(let i=0;i<86;i++)sim.advance(TICK,idle(),true)
    sim.launch()
    let jump=false
    for(let f=0;f<Math.round(60*at);f++){
      const pad=controls(f/60)
      jump||=pad.jump
      timer.advance(moment.step(1/60,pad.slow,pad.look),()=>{
        pad.jump=jump;sim.advance(TICK,pad);jump=false
      })
    }
    const a=sim.state
    assert.ok(a.air>0||a.gather>0,at+' is an airborne cue')
    const before={...a},flight=sim.departure()
    nav.release()
    near(a.x,before.x);near(a.y,before.y);near(a.spin,before.spin)
    assert.ok(a.handoff>.99)
    let wentUp=false
    for(let i=1;i<=165;i++){
      const prev={...a}
      nav.advance(TICK,{...idle(),gas:1,steer:-.28})
      if(a.air>.03)wentUp=true
      assert.ok(hypot(a.x-prev.x,a.z-prev.z)<.243&&abs(a.y-prev.y)<.227,'no discontinuity at '+at+'s')
      if(flight.duration>0&&flight.jumpTime+i*TICK<flight.duration){
        const f=(flight.jumpTime+i*TICK)/flight.duration
        near(a.height,4*f*(1-f)*flight.maxLift)
        near(a.air,sin(f*Math.PI))
      }
    }
    assert.ok(wentUp&&a.height===0&&a.handoff===0)
  }
})

test('a cutback, a reverse by the lip and a run at the outrigger all stay in frame',()=>{
  const aspect=16/9,cam=new PerspectiveCamera(55,aspect,.065,1024)
  const last=new Vector3(),prev=new Vector3(),vel=new Vector3(),focus=new Vector3()
  for(const [seed,seconds] of [[0,46],[24,9],[67,8]]){
    const {nav,a}=open(),view=new SeaView(),pad=idle(),random=rng(813+seed*1021)
    let target=0,next=0
    for(let f=0;f<seconds*60;f++){
      const t=f/60
      if(seed===0){
        target=t<21?1.557:t<34?-1.55:-1.91
        pad.gas=1
      }else{
        if(t>=next){
          next=t+.26+random()*2.807
          target=Math.PI*(2*random()-1)
          pad.gas=random()>.27?1:0
          pad.brake=!pad.gas&&random()<.33?1:0
        }
        pad.jump=random()>.991
      }
      const gap=target-a.keel-.128*a.turn-.13*a.steer
      pad.steer=clamp(Math.atan2(sin(gap),cos(gap))*2.75,-1,1)
      nav.advance(TICK,pad);pad.jump=false;nav.advance(TICK,pad)
      view.follow(a,0,0,aspect,false,1/60)
      cam.position.copy(view.eye);cam.lookAt(view.aim);cam.rotateZ(view.roll)
      cam.fov=view.fov;cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
      focus.set(a.x,a.y+(a.land>.5?.91:.77),a.z).project(cam)
      vel.subVectors(view.eye,last).multiplyScalar(60)
      if(f>5){
        assert.ok(abs(focus.x)<.85&&abs(focus.y)<.78&&focus.z<1,'framing '+seed+' at '+t)
        assert.ok(view.eye.y>ground(view.eye.x,view.eye.z)+.35)
        if(seed===67&&t>5.2&&t<6.8)assert.ok(vel.distanceTo(prev)*60<111,'soft hull approach')
      }
      last.copy(view.eye);prev.copy(vel)
    }
  }
})

test('a vault gathers the trailing leg without inverting the front knee',()=>{
  const {a}=open(),target=new Vector3()
  a.pace=1;a.land=1;a.speed=6.37
  for(let j=0;j<31;j++){
    a.stride=j/31*TAU
    for(let f=0;f<=60;f++){
      a.air=sin(Math.PI*f/60);a.trick=a.air*cos(Math.PI*f/60)
      for(const side of [-1,1]){
        assert.ok(Number.isFinite(ankle(a,side,target)))
        assert.ok(target.y>.03&&target.y<.76)
        if(a.air>.95)assert.ok(side*target.z<-.24)
      }
    }
  }
})

test('each island can be reached from the reef and cleared on foot using continuous player inputs',()=>{
  for(const isle of islands)for(const side of [0,-1,1]){
    const {nav,a,events}=open(),pad=idle()
    const x=centerX(isle,a.x),z=centerZ(isle,a.z)
    const first=pearl(isle,side,x,z)
    let mark=0,leap=0,started=false
    // Exercise both approaches and the default chart bearing. The helm
    // uses the same speed, angular velocity and controls as a free ride.
    for(let i=0;i<90*60&&!a.outcome;i++){
      if(!started&&closest(a.x,a.z)===isle&&beach(a.x,a.z,isle)>-24){
        nav.toggle()
        started=true
      }
      if(!mark&&a.collection)mark=a.collection
      const guided=a.hunt>0&&(!side||!!a.collection)
      const dx=(guided?a.destinationX:side?first.x:x)-a.x
      const dz=(guided?a.destinationZ:side?first.z:z)-a.z
      const gap=turnGap(bearing(dx,dz)-a.keel)
      pad.steer=clamp(turnGap(gap-.128*a.turn-.13*a.steer)*2.7,-1,1)
      pad.gas=started&&abs(gap)>1.1&&hypot(dx,dz)<5.6&&a.land>.1?.25:1
      pad.jump=a.threat>.58&&!a.escape&&i/60-leap>.94&&a.charge>.16
      if(pad.jump)leap=i/60
      nav.advance(TICK,pad);pad.jump=false;nav.advance(TICK,pad)
    }
    assert.equal(a.island,isle.id,isle.title)
    assert.equal(a.collection,3,isle.title)
    if(side)assert.equal(mark,side===1?2:1,isle.title)
    assert.ok(a.land>.96&&a.outcome===1&&events.includes('mist')&&events.includes('open'),isle.title)
  }
})

test('the course arc points where a released turn settles at sea and on sand',()=>{
  for(const gas of [0,.37,1])for(const steer of [-1,.44,1]){
    for(const coast of [false,true]){
      const {nav,run,a}=open()
      nav.toggle(true)
      const start=nav.releaseCourse()
      run(1.1,{gas:coast?1:gas})
      near(turnGap(a.keel-start),0,.001)
      if(coast){
        for(let i=132;i<912;i++)nav.advance(TICK,adventure(i/120,a))
        run(.4,{gas})
      }
      run(.23,{gas,steer})
      const predicted=nav.releaseCourse()
      assert.equal(a.land>.9,coast)
      run(.88,{gas})
      near(turnGap(a.keel-predicted),0,.012)
    }
  }
})
