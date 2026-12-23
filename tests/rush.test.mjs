import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,PerspectiveCamera,Quaternion,Vector3} from 'three'
import {idle} from '../src/core/game.ts'
import {TAU,TICK,Ticker,clamp,rng} from '../src/core/math.ts'
import {Moment} from '../src/core/moment.ts'
import {SurfSim} from '../src/levels/wave.ts'
import {Navigator} from '../src/cove/navigation.ts'
import {Passage} from '../src/tide/passage.ts'
import {beach} from '../src/cove/shore.ts'
import {sampleSea,fromOffshore} from '../src/cove/water.ts'
import {SeaView} from '../src/cove/view.ts'
import {lipEdge,canPop} from '../src/rush/lip.ts'
import {bend,chartX,chartU,floorLevel,radius,waveAlong,waveAcross} from '../src/rush/field.ts'
import {surfFrame} from '../src/rush/mount.ts'
import {ride,rushSeed,rushSeconds,firstPerson,headSeed,headSeconds} from '../tools/rush-line.mjs'

const {abs,cos,sin,hypot}=Math
const near=(x,y,d=1e-6)=>assert.ok(abs(x-y)<=d,`${x} differs from ${y} by more than ${d}`)
const fast={...idle(),gas:1}
function scene(seed=657,hold=86,active=true,release=true){
  const events=[]
  const sound={trigger(){},motion(){},rush(kind,side){events.push({kind,side,x:a.x,z:a.z,time:a.time})}}
  const sim=new SurfSim(sound),a=sim.state,nav=new Navigator(sim,sound),gate=new Passage()
  const coast=idle()
  for(let i=0;i<hold;i++)sim.advance(TICK,coast,true)
  sim.launch()
  if(active!==null)nav.flow.start(seed,active,true)
  if(release)nav.release()
  function step(pad=fast){nav.advance(TICK,pad);gate.advance(a)}
  function run(time,pad=fast){for(let f=0;f<Math.round(time*120);f++)step(pad)}
  return {sim,a,nav,step,run,gate,events}
}

function trackWall(a,gas=1){
  return {...fast,gas,steer:a.locked?a.waveSide:0}
}

test('the two sea charts agree, while the free edge varies smoothly and independently of the board',()=>{
  for(let i=-2200;i<2600;i++)near(chartU(chartX(i/79)),i/79,1e-7)
  for(let p=0;p<6;p++){
    let edge=1.63
    for(let i=-160;i<=860;i++){
      const next=lipEdge(71,p,i*.1,1.7)
      assert.ok(next>1.49&&next<TAU&&Math.abs(next-edge)<.071)
      edge=next
    }
    near(edge,1.63)
    assert.ok(lipEdge(71,p,12,2)<2.2)
    assert.ok(lipEdge(71,p,66,2)>6.)
    assert.notEqual(lipEdge(71,p,12,2),lipEdge(71,p,12,3))
  }
})

test('a disabled ride leaves the calm sea intact and the seed waits for manual control',()=>{
  const old=scene(77,86,null),calm=scene(77,86,false)
  old.run(19);calm.run(19)
  assert.deepEqual(old.a,calm.a)
  assert.equal(calm.events.length,0)
  const normal=scene(111,86,true,false)
  for(let f=0;f<510;f++)normal.sim.advance(TICK,fast)
  assert.equal(normal.a.tideSeed,0)
  assert.equal(normal.a.swellUp,0)
  normal.nav.release()
  assert.ok(normal.a.tideSeed>0)
  normal.run(2.9)
  assert.ok(normal.a.swellUp>0||normal.a.feather>0||normal.a.picked)
})

test('the same course is independent of display refresh, from 30 to 144 Hz',()=>{
  const trial=rate=>{
    const {step,sim,events,gate,a}=scene()
    const timer=new Ticker()
    for(let f=0;f<rate*22;f++)timer.advance(1/rate,()=>step(trackWall(a)))
    return [sim.state,sim.stats,events,gate.crosses]
  }
  const expected=trial(60)
  for(const rate of [30,50,90,120,144])assert.deepEqual(trial(rate),expected)
})

test('different tides offer both hands and varying sizes, with a fair first pickup and doorway',()=>{
  const sides=new Set(),radii=new Set(),lengths=new Set()
  for(let i=1;i<=32;i++){
    const {run,a,gate,events}=scene(i,86+i*31)
    run(10,fast)
    assert.equal(a.laps,0)
    assert.equal(a.highMark,0)
    assert.ok(a.picked>0&&a.rides>0)
    assert.deepEqual(events.slice(0,2).map(e=>e.kind),['feather','rise'])
    assert.ok(events.every(e=>e.kind!=='dive'&&e.kind!=='release'))
    assert.ok(gate.crosses>0)
    sides.add(events[1].side)
    radii.add(a.waveRadius);lengths.add(a.waveSpan)
  }
  assert.equal(sides.size,2)
  assert.ok(radii.size>28&&lengths.size>28)
})

test('the crest advances independently of the rider and the player can miss both objects',()=>{
  const {run,a,step}=scene()
  run(1.15)
  const straight=scene()
  straight.run(1.15)
  const fixed=()=>[a.waveYaw,a.featherU,a.featherZ]
  const placed=fixed(),x=a.waveX,z=a.waveZ
  assert.ok(a.feather&&a.swellUp)
  for(let i=0;i<61;i++){
    step({...fast,steer:-1})
    straight.step()
    assert.deepEqual(fixed(),placed)
    near(a.waveX,straight.a.waveX)
    near(a.waveZ,straight.a.waveZ)
    assert.ok(hypot(a.waveVX,a.waveVZ)>3.7)
  }
  assert.ok(hypot(a.waveX-x,a.waveZ-z)>2)
  assert.ok(abs(a.x-straight.a.x)>1)
  run(2)
  assert.equal(a.picked,0)
  assert.equal(a.locked,0)
  assert.equal(a.boostLeft,0)
  assert.equal(a.kick,0)
  assert.ok(abs(a.keel)>.43)
})

test('pickup is a single contact followed by a short acceleration, and braking cancels it',()=>{
  const {a,step,events,run}=scene()
  for(let f=0;f<4*120&&!a.picked;f++)step()
  const entry=a.speed
  assert.equal(a.picked,1);assert.ok(a.featherHit>.98)
  assert.ok(entry>16&&entry<22)
  run(.16)
  assert.ok(a.kick>.75&&a.speed>entry+6&&a.speed<37)
  run(.6)
  assert.ok(a.speed>37&&a.wind>.78)
  run(.92,{...idle(),brake:1})
  assert.equal(a.picked,1)
  assert.equal(events.length,1)
  assert.ok(a.boostLeft===0&&a.speed<1&&a.locked===0)
})

test('with both hands the rail follows the moving wall and the rider actually goes upside down',()=>{
  const up=new Vector3(),dir=new Vector3(),forward=new Vector3(),q=new Quaternion()
  const order=new Euler(),board=new Quaternion()
  for(const seed of [657,1]){
    const {step,sim,a,run}=scene(seed)
    run(3.4)
    let tip=0,highest=0,toward=0,wall=0,low=1e3,inlet=0,returning=0
    for(let f=0;f<470;f++){
      step(trackWall(a))
      const b=sim.prev
      if(!a.locked)continue
      near(a.waveAlong,waveAlong(a,a.x,a.z))
      if(!a.orbit){inlet=a.speed;continue}
      const phi=a.coil*a.waveSide
      assert.ok(phi>=tip&&phi<=TAU)
      tip=phi
      const r=radius(a,a.waveAlong),rho=r+bend(a,a.waveAlong,phi)
      near(waveAcross(a,a.x,a.z),rho*sin(a.coil))
      near(a.y,floorLevel(a.x,a.z,a.time)+r-rho*cos(a.coil))
      highest=Math.max(highest,a.y)
      assert.equal(a.air,0)
      assert.ok(a.shore< -8)
      dir.set(a.x-b.x,a.y-b.y,a.z-b.z)
      near(dir.length()/TICK,a.speed,.081)
      surfFrame(a,q)
      up.set(0,1,0).applyQuaternion(q)
      board.setFromEuler(order.set(a.pitch+.028,-a.yaw,a.roll-a.lean*.122,'YXZ')).premultiply(q)
      forward.set(0,0,-1).applyQuaternion(board)
      toward=Math.max(toward,forward.angleTo(dir))
      if(abs(up.y)<.1)wall++
      if(up.y<-.92)low=Math.min(low,a.speed)
      if(phi>5.76)returning=Math.max(returning,a.speed)
    }
    assert.ok(tip>6.28&&highest>9.5&&wall>7)
    assert.ok(toward<.185)
    assert.ok(inlet-low>4&&returning>low+2)
    assert.equal(a.laps,1)
    assert.ok(a.celebrate>0&&a.boostLeft>0)
  }
})

test('mid-face release uses the live contact height, with no automatic takeoff after an early tap',()=>{
  function run(at){
    const {step,a}=scene()
    let tried=false,launch=null,missed=false,entry=-1
    for(let i=0;i<1240;i++){
      const jump=a.locked&&!tried&&a.coil*a.waveSide>=at
      if(jump){
        tried=true
        assert.equal(canPop(a),at>0)
      }
      if(a.locked&&entry<0)entry=a.waveSide
      step({...trackWall(a),jump})
      if(a.missedPop)missed=true
      if(a.freestyle&&!launch)launch={...a}
    }
    assert.ok(tried&&!a.primed&&!a.freestyle)
    return {a,missed,launch,entry}
  }
  const early=run(0),shallow=run(.47),high=run(1.57)
  assert.ok(early.missed&&!early.launch&&early.a.laps===1&&!early.a.pops)
  for(const result of [shallow,high]){
    assert.equal(result.entry,early.entry)
    assert.equal(result.a.pops,1)
    assert.equal(result.a.laps,0)
    assert.ok(result.launch.lipAir&&result.launch.orbit<.41&&result.launch.railSpeed>0)
  }
  assert.ok(high.launch.y-shallow.launch.y>3)
  assert.ok(high.launch.timeLeft-shallow.launch.timeLeft>.26)
})

test('the swept deck misses high above the gem and catches a diagonal crossing only once',()=>{
  const {a,sim,nav,run,events}=scene()
  run(1.2)
  const sweep=height=>{
    const y=a.featherY+height
    Object.assign(sim.prev,{x:a.featherX-3,y,z:a.featherZ+2})
    Object.assign(a,{x:a.featherX+3,y,z:a.featherZ-2})
    nav.flow.enter(a,false)
  }
  sweep(3.2)
  assert.equal(a.picked,0)
  sweep(.12);sweep(.17)
  assert.equal(a.picked,1)
  assert.deepEqual(events.map(e=>e.kind),['feather'])
})

test('a takeoff at the lip does not capture an airborne board when the rider lands inside the set',()=>{
  const {a,step,events}=scene()
  let jump=false
  for(let i=0;i<866;i++){
    const press=!jump&&a.waveAlong> -26
    if(press)jump=true
    step({...fast,jump:press})
    assert.equal(a.locked,0)
    assert.ok(Number.isFinite(a.x+a.y+a.z))
  }
  assert.ok(jump&&a.picked)
  assert.deepEqual(events.map(e=>e.kind),['feather'])
})

test('an attempted late entry while braking or pointing away does not move the rider onto the crest',()=>{
  const {run,a,step,events}=scene()
  run(3.51)
  for(let i=0;i<3*120;i++)step({...idle(),brake:1,steer:1})
  assert.equal(a.locked,0)
  assert.equal(a.laps,0)
  assert.deepEqual(events.map(e=>e.kind),['feather'])
  assert.ok(a.speed<0)
})

test('offshore swells and loops work in either direction even after full rotations',()=>{
  for(const yaw of [Math.PI/2,-Math.PI/2,TAU,Math.PI,TAU*3+.51]){
    const {a,nav,sim,step}=scene(222)
    // Centre each 180 m test run in the channel between islands.
    const x=-200-sin(yaw)*94,z=-394+cos(yaw)*94
    Object.assign(a,{x,z,u:fromOffshore(x),s:-z,current:0,keel:yaw,heading:yaw,yaw,camYaw:yaw,camX:x,camZ:z,shore:beach(x,z)})
    a.y=a.ground=sampleSea(a.u,a.s,a).y
    let entry=false
    for(let i=0;i<1356;i++){
      step(trackWall(a))
      if(a.locked){
        entry=true
        assert.ok(Math.abs(a.keel-yaw)<.3)
        assert.ok(a.shore< -7)
        near(waveAlong(a,a.x,a.z),a.waveAlong)
      }
      if(a.laps)break
      assert.ok(hypot(a.x-sim.prev.x,a.z-sim.prev.z,a.y-sim.prev.y)<.58)
    }
    assert.ok(entry&&a.laps===1,JSON.stringify({yaw,x,z,heading:a.keel,shore:a.shore,along:a.waveAlong,entry}))
    assert.ok(nav.flow.enabled)
  }
})

test('a launch can survive the spirit being summoned and dismissed under the crest',()=>{
  const {a,nav,step,run}=scene()
  run(4.36)
  assert.equal(a.locked,1)
  nav.toggle()
  assert.equal(a.hunt,1)
  for(let i=0;i<110;i++){
    step({...trackWall(a),jump:canPop(a)&&a.coil*a.waveSide>1.08&&!a.primed})
    assert.ok(Object.values(a).every(Number.isFinite))
    assert.equal(a.outcome,0)
  }
  nav.toggle()
  run(.32)
  assert.equal(a.hunt,0)
  assert.equal(a.laps,0)
  assert.ok(a.pops===1&&a.freestyle&&a.height>1)
})

test('the landing heading remains steerable and the boat and beach charts resume after a loop',()=>{
  const {a,step,sim}=scene(5)
  for(let i=0;i<912;i++)step(trackWall(a))
  assert.equal(a.laps,1)
  const heading=a.keel
  for(let i=0;i<245;i++){
    const delta=a.keel-heading
    step({...fast,steer:delta<.98?1:0})
    if(a.swellUp===0&&a.shore< -1){
      const p=sampleSea(a.u,a.s,a)
      near(a.x,p.x,.001);near(a.y,p.y,.001)
    }
    assert.ok(abs(sim.prev.y-a.y)<.521)
  }
  assert.ok(a.keel-heading>1.02)
  assert.equal(a.camRide,0)
})

test('following both turns keeps the subject in frame, with no skipped full roll in the head camera',()=>{
  const testCam=new PerspectiveCamera(61,1.778,.017,661)
  const last=new Quaternion(),mark=new Vector3(),q=new Quaternion()
  for(const seed of [1,657])for(const head of [0,1]){
    const {a,step}=scene(seed)
    const v=new SeaView()
    let peak=0,rotation=0
    for(let i=0;i<540;i++){
      step(trackWall(a));step(trackWall(a))
      v.follow(a,0,head,testCam.aspect,false,1/60)
      testCam.position.copy(v.eye)
      testCam.lookAt(v.aim);testCam.rotateZ(v.roll);testCam.updateMatrixWorld(true)
      const angle=testCam.quaternion.angleTo(last)
      last.copy(testCam.quaternion)
      if(!a.locked)continue
      assert.ok(angle<.106)
      rotation+=angle
      if(!head){
        surfFrame(a,q)
        mark.set(0,.736,0).applyQuaternion(q)
        mark.x+=a.x;mark.y+=a.y;mark.z+=a.z
        mark.project(testCam)
        assert.ok(Math.max(abs(mark.x),abs(mark.y))<.48)
      }
      peak=Math.max(peak,abs(v.roll))
    }
    assert.ok(head?peak>3&&rotation>TAU:peak<.37)
  }
})

test('a long randomized ride including jumps, release, reversing, and multiple courses remains finite',()=>{
  const {a,step,sim}=scene(165)
  const random=rng(367926)
  let pad=fast
  for(let j=0;j<120*120;j++){
    if(j>2500&&j%137===0)pad={gas:random(),steer:random()>.56?0:random()*2-1,brake:random()>.92?1:0}
    step(j<=2500?trackWall(a):{...pad,jump:j%529===0})
    if(!(j%41))assert.ok(Object.values(a).every(Number.isFinite))
    assert.ok(abs(a.speed)<44.2)
    assert.ok(hypot(a.x-sim.prev.x,a.z-sim.prev.z,a.y-sim.prev.y)<1.31)
  }
  assert.ok(a.picked>0&&a.laps>0)
})

test('the preview is a playable route with two opposite loops, a chained dash and a launch through twilight',()=>{
  const {a,step,events,sim,gate}=scene(rushSeed)
  const time=new Ticker(),moment=new Moment()
  let queued=false,jump=0,chain=0
  for(let i=0;i<Math.round(rushSeconds*60);i++){
    const p=ride(i/60,a)
    assert.equal(clamp(p.steer,-1,1),p.steer)
    queued||=p.jump
    time.advance(moment.step(1/60,p.slow,p.look),()=>{
      p.jump=queued;queued=false;step(p)
      jump=Math.max(jump,a.height);chain=Math.max(chain,a.links)
    })
  }
  assert.deepEqual(events.filter(e=>e.kind==='rise').map(e=>e.side),[1,-1])
  assert.ok(a.picked>=3&&chain>=2&&jump>3.7)
  assert.ok(sim.stats.best>=150)
  assert.equal(gate.crosses,1)
  assert.equal(a.laps,2)
})

test('turning to look back while crossing the roof never flips the follow or head camera at the pole',()=>{
  const lens=new PerspectiveCamera(64,1.778,.017,661)
  const q=new Quaternion()
  for(const [seed,t] of [[2,4.015],[5,4.25],[9,4.015],[3,4.96]])for(const first of [0,1])for(const steady of [false,true]){
    const {a,nav,step}=scene(seed)
    const v=new SeaView()
    let peak=0
    for(let i=0;i<645;i++){
      nav.rear=i/60>t&&i/60<t+1.46
      step(trackWall(a));step(trackWall(a))
      v.follow(a,0,first,lens.aspect,steady,1/60)
      lens.position.copy(v.eye)
      lens.up.copy(v.horizon.up)
      lens.lookAt(v.aim)
      if(!steady)lens.rotateZ(v.roll)
      if(i>3)peak=Math.max(peak,lens.quaternion.angleTo(q))
      q.copy(lens.quaternion)
      assert.ok(v.eye.distanceTo(v.aim)>2.15)
    }
    assert.ok(peak<.17,'Abrupt rear turn of '+peak+' radians')
    near(v.horizon.up.y,1)
    assert.ok(a.laps>0)
  }
})

test('the first-person ride clears the nose and eases into the leap without snapping the lens upwards',()=>{
  const {a,gate,step}=scene(headSeed)
  const v=new SeaView(),lens=new PerspectiveCamera(75,16/9,.017,660)
  let y,dy=0,change=0,high=0,gap=10,angle=0
  for(let f=0;f<headSeconds*60;f++){
    const pad=firstPerson(f/60,a)
    step(pad);step({...pad,jump:false})
    v.follow(a,0,1,lens.aspect,false,1/60)
    if(a.air&&a.laps){
      high=Math.max(high,a.height)
      gap=Math.min(gap,v.eye.y-a.y)
      change=Math.max(change,Math.abs(v.eye.y-y-dy))
    }
    if(a.locked)angle=Math.max(angle,abs(v.roll))
    dy=f?v.eye.y-y:0
    y=v.eye.y
  }
  assert.ok(gap>.52&&high>3.9)
  assert.ok(change<.08,'Abrupt change in camera movement '+change)
  assert.ok(angle>3&&a.laps===1&&a.picked>0)
  assert.equal(gate.crosses,1)
})
