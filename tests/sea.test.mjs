import test from 'node:test'
import assert from 'node:assert/strict'
import { TICK, Ticker, clamp } from '../src/core/math.ts'
import { idle } from '../src/core/game.ts'
import { Moment } from '../src/core/moment.ts'
import { SurfSim } from '../src/levels/wave.ts'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { SeaView } from '../src/cove/view.ts'
import { bearing, turnGap } from '../src/cove/pursuit.ts'
import { Navigator, releaseBearing } from '../src/cove/navigation.ts'
import { beach, chartWidth, chartDepth } from '../src/cove/shore.ts'
import { sampleSea } from '../src/cove/water.ts'
import { Passage } from '../src/tide/passage.ts'
import { chartU, floorLevel } from '../src/rush/field.ts'
import { field, mouth, nearestFrame, timeToClose, vicinity } from '../src/sea/sets.ts'
import { exposure, oceanHeight, seaState, undulation } from '../src/sea/water.ts'
import { shoulder } from '../src/sea/shoulder.ts'
import { canCatch, bindSection } from '../src/sea/approach.ts'
import { gifts } from '../src/sea/gold.ts'
import { flowSeed, flowRide, flowSeconds } from '../tools/flow-line.mjs'
import { WaveSearch, hitCrest, optionsFor, pointTo, refreshMark, steerTo } from '../src/sea/forecast.ts'
import { support } from '../src/sea/spill.ts'
import { SeaTour } from '../src/sea/tour.ts'
import { offshore, downTheLine, upTheLine, pairedFront, pairedSeed, pairedSeconds, swingBack, returnSeed, returnFront, returnSeconds } from '../tools/direction-line.mjs'
import { crestSeed, openRide, seaSeconds, seaSeed, tooLate } from '../tools/sea-line.mjs'

const close=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)
const gas={...idle(),gas:1}
const weather=(seed,t)=>field(seed,t).map(w=>[w.id,w.x,w.z,w.vx,w.vz,w.age,w.amplitude,w.radius,w.breakage])
function scene(seed=seaSeed,enabled=true){
  const events=[]
  const fx={trigger(){},motion(){},rush(key){events.push(key)}}
  const sim=new SurfSim(fx),nav=new Navigator(sim,fx),a=sim.state
  for(let i=0;i<86;i++)sim.advance(TICK,idle(),true)
  sim.launch()
  nav.flow.start(seed,enabled)
  nav.release()
  const step=(input=gas)=>nav.advance(TICK,input)
  return {a,nav,sim,step,events}
}
function sail(input,duration,observe,seed=seaSeed,hz=60){
  const r=scene(seed)
  const {a,step,sim}=r
  const clock=new Ticker(),moment=new Moment(),gates=new Passage()
  let queued=false
  for(let i=0;i<duration*hz;i++){
    const p=input(i/hz,a)
    queued||=p.jump
    clock.advance(moment.step(1/hz,p.slow,p.look),()=>{
      p.jump=queued;queued=false
      step(p);gates.advance(a)
      observe?.(a,sim.prev,i)
    })
  }
  return r
}


test('an ordinary start reaches a travelling wave with room to react, braking still lets it close',()=>{
  const headings=new Set(),sides=new Set(),times=[]
  for(let seed=1;seed<=40;seed++){
    const {step,a}=scene(seed)
    const seek=new WaveSearch()
    seek.active=true
    for(let i=0;i<120;i++)step()
    seek.step(a)
    const m=seek.mark
    assert.ok(m?.front,'missing opening for '+seed)
    const range=Math.hypot(m.x-a.x,m.z-a.z)
    assert.ok(range>43&&range<89,'one second range '+range)
    assert.ok(Math.abs(turnGap(bearing(m.x-a.x,m.z-a.z)-a.keel))<.12)
    const w=field(a.ocean,a.seaTime).find(w=>w.id===m.front)
    const from={x:w.x,z:w.z}
    while(!a.locked&&a.seaTime<5.15)step()
    assert.equal(a.front,m.front)
    assert.equal(a.locked,1)
    assert.ok(a.seaTime>2&&a.window>1)
    assert.ok(Math.hypot(a.waveX-from.x,a.waveZ-from.z)>2)
    assert.equal(a.laps+a.pops,0)
    times.push(a.seaTime)
    headings.add(a.waveYaw.toFixed(2))
    sides.add(a.waveSide)
  }
  assert.equal(sides.size,2)
  assert.ok(headings.size>13&&Math.max(...times)-Math.min(...times)>1)
  const {a,step}=scene(flowSeed)
  const seek=new WaveSearch()
  seek.active=true
  seek.step(a)
  const first=seek.mark.front,closes=seek.mark.left
  let waiting=false
  for(let i=0;i<120*(closes+1);i++){
    step(i<108?{...idle(),brake:1}:idle())
    if(i%12===0)seek.step(a)
    if(!seek.mark)waiting=true
  }
  assert.equal(a.rides,0)
  assert.notEqual(seek.mark?.front,first)
  assert.ok(waiting&&seek.active)
  seek.clear()
  assert.ok(!seek.active&&!seek.mark)
})

test('the launch cove stays clear of older cross swells even when hopping before the opening',()=>{
  for(const seed of [887559774,2084311414,151,287,1991,247]){
    const {step,a}=scene(seed)
    for(let i=0;i<380;i++){
      step({...gas,jump:i===252})
      if(i%20===0&&a.seaTime<2.55){
        const walls=vicinity(a.ocean,a.seaTime,a.x,a.z,11).filter(p=>p.w.amplitude>.31)
        assert.equal(walls.length,0,'unexpected wall in front of '+seed)
      }
      if(i===252)assert.ok(a.y<3.7)
      assert.equal(a.backwash,0)
    }
  }
})

test('a short hop through the open end lands on the floor, without snapping to the roof or awarding a ride',()=>{
  const {step,a,sim}=scene(3141379978)
  let inside=0,landed=false
  for(let i=0;i<510;i++){
    step({...gas,jump:i===252})
    if(a.hollow)inside++
    if(sim.prev.freestyle&&!a.freestyle)landed=true
    if(landed)assert.ok(a.y<2&&Math.abs(a.y-sim.prev.y)<.28)
  }
  assert.ok(inside>120&&landed)
  assert.equal(a.rides+a.laps+a.pops,0)
})

test('search yields to manual control in the tube and marks the next real inlet before landing',()=>{
  const seek=new WaveSearch(),glance=new WaveSearch(),marked=[],entries=[]
  seek.active=true
  let early=0
  const {a}=sail(flowRide,flowSeconds,(a,b,i)=>{
    if(i%3)return
    const position=[a.keel,a.x,a.z,a.speed,a.front]
    seek.step(a)
    glance.step(a)
    assert.deepEqual([a.keel,a.x,a.z,a.speed,a.front],position)
    if(a.locked){
      if(entries.at(-1)!==a.front)entries.push(a.front)
      assert.ok(seek.active&&!seek.mark&&!glance.mark)
    }
    if(!a.rides)assert.ok(!glance.mark)
    if(seek.mark&&marked.at(-1)!==seek.mark.front)marked.push(seek.mark.front)
    if(a.lipAir&&a.freestyle&&glance.mark){
      assert.ok(a.airClock>.64&&a.timeLeft<.61)
      assert.equal(glance.mark.front,seek.mark.front)
      assert.notEqual(glance.mark.front,a.hollow)
      early++
    }
  },flowSeed)
  assert.ok(early>3)
  assert.equal(entries.length,3)
  assert.deepEqual(marked.slice(0,3),entries)
  seek.step({...a,hunt:1})
  assert.ok(!seek.active&&!seek.mark)
})

test('normal-speed keyboard input links two grabbed jumps around a manual loop across refresh rates',()=>{
  for(const rate of [30,60,90,120,144]){
    const stunts=[],walls=[]
    const {a}=sail(flowRide,flowSeconds,(a,b)=>{
      if(a.locked&&!b.locked)walls.push(a.waveSide)
      if(!a.freestyle&&b.freestyle)stunts.push([a.somersaults,a.rolls,a.turns,a.gripped,a.quality,a.streak])
    },flowSeed,rate)
    assert.deepEqual(walls,[1,-1,1])
    assert.deepEqual(stunts,[[1,0,0,2,3,1],[0,1,1,1,3,2]])
    assert.equal(a.laps,1)
    assert.ok(a.picked>=2&&a.pops===2&&!a.whitewater)
  }
})

test('the default boom stays behind a spinning rider on either wall, through touchdown on phone and desktop',()=>{
  const c=new PerspectiveCamera(55,1,.017,670),ray=new Vector3(),prev=new Quaternion()
  const sides=new Set()
  for(const seed of [2,287,1004,3872769570,191])for(const ratio of [16/9,390/844]){
    const view=new SeaView(),{step,a,sim}=scene(seed)
    c.aspect=ratio
    let push=0,landing=0,frames=0
    for(let i=0;i<660;i++){
      const jump=!!a.locked&&!a.primed&&a.coil*a.waveSide>1.51
      const spin=a.freestyle&&a.airClock>.08&&a.airClock<.41?1:0
      const pad={...gas,jump,steer:a.locked?a.waveSide:0,spin,grab:Number(!!a.freestyle)}
      for(let j=0;j<2;j++){
        step(pad)
        pad.jump=false
        if(a.freestyle&&!sim.prev.freestyle){push=a.seaTime;sides.add(a.lipSide)}
        if(!a.freestyle&&sim.prev.freestyle)landing=a.seaTime
      }
      view.follow(a,0,0,ratio,false,1/60)
      c.position.copy(view.eye)
      c.up.copy(view.horizon.up)
      c.lookAt(view.aim)
      c.rotateZ(view.roll)
      c.fov=view.fov+Math.max(0,1-ratio)*28
      c.updateProjectionMatrix()
      c.updateMatrixWorld(true)
      const angle=prev.angleTo(c.quaternion)
      prev.copy(c.quaternion)
      if(!push)continue
      assert.ok(angle<.052,'abrupt turn on seed '+seed)
      if(a.seaTime-push>.61&&(a.airClock>.38||landing)){
        c.getWorldDirection(ray)
        const aim=turnGap(bearing(ray.x,ray.z)-a.keel)
        const boom=turnGap(bearing(a.x-view.eye.x,a.z-view.eye.z)-a.keel)
        assert.ok(Math.abs(aim)<.34&&Math.abs(boom)<.39,'side view '+[seed,aim,boom])
        for(const h of [0,1.52]){
          ray.set(a.x,a.y+h,a.z).project(c)
          assert.ok(Math.abs(ray.x)<.87&&Math.abs(ray.y)<.91,'framing '+[seed,a.seaTime,ratio,a.airClock,h,ray.x,ray.y])
        }
        frames++
      }
      if(landing&&a.seaTime-landing>.28)break
    }
    assert.ok(landing&&frames>40,'no airtime '+seed)
  }
  assert.equal(sides.size,2)
})

test('free surfing is the default and all weather is independent of the route, park brake and score',()=>{
  const still=scene(),cut=scene(),turn=scene()
  assert.equal(still.a.ocean,seaSeed+1)
  const coast={...idle(),brake:1}
  for(let i=0;i<17*120;i++){
    still.step(i<62?coast:idle())
    cut.step()
    turn.step({...gas,steer:i<197?.84:i<618?-.65:.39})
    if(i%101===0){
      const a=still.a,b=cut.a,c=turn.a
      const at=weather(a.ocean,a.seaTime)
      assert.deepEqual(at,weather(b.ocean,b.seaTime))
      assert.deepEqual(at,weather(c.ocean,c.seaTime))
      close(oceanHeight(140,-61,-95,a,a.time),oceanHeight(140,-61,-95,c,c.time))
    }
  }
  assert.equal(still.a.speed,0)
  assert.ok(Math.hypot(still.a.x,still.a.z)<10)
  assert.ok(Math.hypot(turn.a.x-cut.a.x,turn.a.z-cut.a.z)>140)
  assert.notDeepEqual(weather(1,4),weather(2,4))
})

test('a wave rises, travels, breathes and collapses on its clock even with no navigator',()=>{
  const seed=28,id=101
  const w=field(seed,2).find(s=>s.id===id)
  const t=w.start,breakAt=t+w.breaks,end=w.end
  const at=time=>field(seed,time).find(s=>s.id===id)
  assert.equal(at(t-.02),undefined)
  close(at(t).amplitude,0)
  close(at(t+.5*w.opens).amplitude,.5)
  const early={...at(t+w.opens)}
  const late={...at(breakAt-.025)}
  close(early.amplitude,1);close(late.amplitude,1)
  assert.ok(Math.hypot(late.x-early.x,late.z-early.z)>22)
  assert.ok(Math.hypot(late.vx,late.vz)<Math.hypot(early.vx,early.vz))
  assert.ok(Math.abs(early.radius-at(t+w.opens+1.9).radius)>.13)
  const peak=at(breakAt)
  close(peak.breakage,0)
  const mid=at(breakAt+.49*w.falls)
  const leading=shoulder(mid,2,0,mid.age),trailing=shoulder(mid,mid.span-2,0,mid.age)
  assert.ok(leading<.3&&trailing>5)
  close(at(end+.001).amplitude,0)
  assert.ok(at(end+1).foam>0)
  assert.equal(at(end+4.76),undefined)
})

test('active faces are spread throughout the chart and have different bearings, sizes and lifetimes',()=>{
  const cells=new Set(),angles=new Set(),hand=new Set(),heights=[],length=[],phases=new Set()
  for(let seed=1;seed<=8;seed++){
    const rows=field(seed,9).filter(w=>w.amplitude>.45)
    assert.ok(rows.length>=23)
    for(const w of rows){
      const x=Math.floor(4*(.5+w.cx/chartWidth)),z=Math.floor(6*(.5+w.cz/chartDepth))
      cells.add(x+4*z)
      angles.add(Math.floor(w.yaw*4/Math.PI));hand.add(w.side)
      heights.push(w.size);length.push(w.breaks-w.opens)
      phases.add(w.age<w.opens?'rising':w.breakage?'falling':'surfable')
      for(let d=0;d<=w.span;d+=8)assert.ok(beach(w.x+w.dx*d,w.z+w.dz*d)<-6)
    }
  }
  assert.equal(cells.size,24);assert.equal(angles.size,8);assert.equal(hand.size,2);assert.equal(phases.size,3)
  assert.ok(Math.max(...heights)-Math.min(...heights)>3.37)
  assert.ok(Math.max(...length)-Math.min(...length)>5)
})

test('rewind, long random seeks, streaming across the chart boundary and forecast reads preserve the swell',()=>{
  const expected=weather(321,16.72)
  field(321,24.1,true);field(321,17.18);field(321,16.8)
  assert.deepEqual(weather(321,16.72),expected)
  const later=weather(321,172.87)
  assert.deepEqual(weather(321,16.72),expected)
  assert.deepEqual(weather(321,172.87),later)
  for(let i=0;i<7;i++)field(101+i,3)
  assert.deepEqual(weather(321,16.72),expected)
  const a=vicinity(321,16.72,324,833),b=vicinity(321,16.72,324-chartWidth,833-chartDepth)
  assert.ok(a.length>0)
  assert.deepEqual(a.map(s=>s.w.id),b.map(s=>s.w.id))
  for(let j=0;j<a.length;j++){
    close(a[j].x-b[j].x,chartWidth);close(a[j].z-b[j].z,chartDepth);close(a[j].distance,b[j].distance)
  }
})

test('wind and depth vary locally, the water under both rails advances even without a giant set',()=>{
  const rough=[],lee=[],k=2.13
  for(let x=-312;x<321;x+=34)for(let z=-778;z<791;z+=44){
    const edge=beach(x,z)
    if(edge>=-58)continue
    const e=exposure(x,z,edge,k)
    if(e>.18&&e<.88)continue
    const y=Array.from({length:80},(_,i)=>undulation(x,z,i*.34,edge,k))
    const rms=Math.sqrt(y.reduce((total,v)=>total+v*v,0)/y.length)
    if(e<.18)lee.push(rms)
    else rough.push(rms)
    assert.equal(seaState(x,z,edge,k),e<.18?'背风水域':'迎风外海')
    assert.ok(Math.max(...y)-Math.min(...y)>.39)
  }
  assert.ok(rough.length>55&&lee.length>55)
  assert.ok(Math.min(...rough)>1.65*Math.max(...lee))
  assert.equal(seaState(0,0,-2,k),'浅礁')
  const {a,step}=scene(27,false)
  for(let i=0;i<1300;i++)step({...gas,steer:.48})
  assert.equal(a.ocean,-1);assert.equal(a.laps,0);assert.equal(a.picked,0)
  assert.equal(field(a.ocean,a.seaTime).length,0)
  close(a.y,undulation(a.x,a.z,a.time,a.shore,a.tideSeed))
})

test('the same moving lip can be skimmed from above and entered underneath, without changing its height',()=>{
  const {a}=scene()
  a.reefBand=1;a.seaTime=7.12;a.time+=a.seaTime
  const w=field(a.ocean,a.seaTime).find(w=>w.id===98)
  // The open part no longer has a phantom roof over its centre.
  close(shoulder(w,w.span*.19,0,a.time),0)
  const d=w.span*.69,x=w.x+w.dx*d,z=w.z+w.dz*d
  const y=sampleSea(chartU(x),-z,a).y
  assert.ok(y>11)
  close(y,shoulder(w,d,0,a.time)+floorLevel(x,z,a.time),.001)
  a.hollow=w.id
  close(sampleSea(chartU(x),-z,a).y,floorLevel(x,z,a.time),.001)
  a.hollow=0
  close(sampleSea(chartU(x),-z,a).y,y)
})


test('an intercept tracks a real moving end, including a tap on the offshore tip, then expires',()=>{
  const {a,step}=scene()
  for(let i=0;i<210;i++)step()
  const choices=optionsFor(a)
  assert.ok(choices.length>=1)
  const mark={...choices[0].mark},before={...mark}
  const p=choices[0].p
  const dt=.28,head=mouth(p,dt)
  const w=field(a.ocean,a.seaTime+dt,true).find(w=>w.id===mark.front)
  const actual=mouth(nearestFrame(w,a.x,a.z))
  close(head.x,actual.x);close(head.z,actual.z)
  assert.equal(hitCrest([{at:{x:0,y:0},end:{x:36,y:23},tip:{x:58,y:26},mark}],58,28),mark)
  assert.ok(!hitCrest([{at:{x:0,y:0},end:{x:36,y:23},mark}],84,89))
  a.seaTime+=dt
  assert.ok(refreshMark(mark,a))
  assert.equal(before.front,mark.front)
  close(before.left-mark.left,dt)
  a.seaTime+=mark.left+.1
  assert.equal(refreshMark(mark,a),false)
})

function lineUp(back,margin,speed=29,seed=1){
  const session=scene(seed)
  const {a}=session
  const sample=field(a.ocean,12).find(w=>w.start>1)
  const t=sample.start+sample.age+timeToClose(sample)-margin
  return joinWave(session,sample,t,back,speed)
}

function joinWave(session,sample,t,back,speed){
  const {a}=session
  const w=field(a.ocean,t).find(w=>w.id===sample.id)
  const d=back?w.span+18:-18
  a.x=w.x+d*w.dx;a.z=w.z+d*w.dz
  a.keel=a.heading=a.yaw=a.camYaw=w.yaw+(back?Math.PI:0)
  a.current=a.handoff=0
  a.u=chartU(a.x);a.s=-a.z;a.speed=speed;a.time+=t;a.seaTime=t;a.reefBand=1
  a.y=a.ground=sampleSea(a.u,a.s,a).y
  bindSection(a,nearestFrame(w,a.x,a.z))
  return session
}

test('the moving lip, crest and falling curtain have a single downstream direction, even with opposite steering',()=>{
  const hands=new Set()
  for(let seed=1;seed<=22;seed++){
    const early=lineUp(false,2.3,43,seed)
    const {a,sim,step}=early
    hands.add(a.waveSide)
    const id=a.front,side=a.waveSide
    assert.ok(canCatch(a))
    step()
    assert.equal(a.locked,1)
    for(let f=0;f<680&&a.locked;f++){
      step({...gas,steer:side})
      const last=sim.prev
      assert.equal(a.waveSide,side)
      assert.equal(a.front,id)
      const w=field(a.ocean,a.seaTime).find(w=>w.id===a.front)
      assert.ok(w.vx*w.dx+w.vz*w.dz>0)
      assert.ok((w.vz*w.dx-w.vx*w.dz)*side<0)
      assert.ok((a.x-last.x)*w.dx+(a.z-last.z)*w.dz>0)
      assert.ok(a.waveAlong>last.waveAlong)
      // The edge itself can subside slightly. The board stays on the
      // peeling side, even if that makes it lose a few cm of height.
      assert.ok(a.coil*side>=0&&a.coil*side<=Math.PI*2)
      assert.ok((a.coil-last.coil)*side>=-.006)
      if(a.locked&&a.orbit<.89)assert.ok(support(a)>.94)
    }
    assert.equal(a.laps,1)
    close(a.coil,Math.PI*2*side)
    const outward=lineUp(false,2.3,43,seed)
    outward.step()
    assert.ok(outward.a.locked)
    for(let f=0;f<160&&outward.a.locked;f++){
      outward.step({...gas,steer:-side})
      const {a,sim}=outward
      assert.ok(a.waveAlong>sim.prev.waveAlong)
      assert.ok(a.coil*side>=0)
      assert.equal(a.waveSide,side)
    }
    assert.equal(outward.a.locked,0)
    assert.equal(outward.a.laps,0)
    assert.equal(outward.a.highMark,0)
  }
  assert.deepEqual(hands,new Set([1,-1]))
})

test('pre-existing foam cannot hit the board before it has materialised at launch',()=>{
  for(const seed of [57,194,56,34]){
    const {a,step}=scene(seed)
    do{
      step()
      assert.equal(a.opposed,0)
      assert.equal(a.backwash,0)
      assert.equal(a.washed,0)
    }while(a.reefBand<.77)
  }
})

test('running straight into the outlet meets the wash and never mirrors the curl or gives launch credit',()=>{
  for(let seed=1;seed<=16;seed++){
    const forward=lineUp(false,2.2,32,seed)
    const reverse=lineUp(true,2.2,32,seed)
    const {a,step,events}=reverse
    for(const k of ['front','waveX','waveZ','waveYaw','waveSide','window','waveAge','waveVX','waveVZ']){
      close(a[k],forward.a[k])
    }
    assert.ok(canCatch(forward.a))
    assert.equal(canCatch(a),false)
    let hit=false,low=32
    const id=a.front
    for(let f=0;f<267;f++){
      step({...gas,jump:f===64})
      if(a.backwash){
        hit=true
        assert.equal(a.washed,id)
        assert.ok(!a.primed&&!a.boostLeft&&!a.streak)
        low=Math.min(low,a.speed)
      }
      assert.ok(!a.locked&&!a.catchAir&&!a.laps&&!a.bankRide)
    }
    assert.ok(hit&&low<14,'counter-current '+seed+' '+hit+' '+low)
    assert.ok(!a.backwash&&!events.includes('rise')&&!events.includes('release'))
  }
})

test('holding full throttle or hopping into the outlet never lets the rails travel back up the tube',()=>{
  for(let seed=1;seed<=12;seed++){
    for(const hop of [false,true]){
      const {a,step,events}=lineUp(true,3.61,seed%2?43.8:21,seed)
      const heading=a.keel,id=a.front
      let passed=false,washed=false
      for(let i=0;i<455;i++){
        step({...gas,jump:hop&&i===6,grab:Number(hop&&a.freestyle&&a.airClock<.73)})
        const w=field(a.ocean,a.seaTime).find(w=>w.id===id)
        assert.ok(w)
        const q=nearestFrame(w,a.x,a.z)
        const dx=a.x-q.x,dz=a.z-q.z
        const v=(dz*w.dx-dx*w.dz)*w.side
        const u=dx*w.dx+dz*w.dz-w.span
        if(u<0&&w.breakage<.21){
          assert.ok(v< -12,'The crest must clear the rail, '+seed+' / '+u+' / '+v)
          passed=true
        }
        if(a.backwash)washed=true
        assert.ok(!a.laps&&!a.locked&&!a.primed&&!a.streak&&!a.boostLeft)
        close(a.keel,heading)
      }
      assert.ok(passed&&washed&&!events.includes('rise')&&!events.includes('release'))
      assert.ok(a.speed>10)
    }
  }
})

test('a lower-sheet exit is not a back door, even under immediate reverse or a hard turn back to the outlet',()=>{
  const hands=new Set()
  for(const reverse of [true,false])for(let seed=1;seed<=12;seed++){
    const session=scene(seed)
    const {a,step}=session
    const chosen=field(a.ocean,12).find(w=>w.start>1&&w.breaks-w.opens>7.18)
    const id=chosen.id
    joinWave(session,chosen,chosen.start+chosen.opens+.096,false,26)
    for(let i=0;i<610&&(!a.rides||a.locked);i++)step()
    assert.equal(a.rides,1)
    assert.ok(!a.locked&&!a.laps&&!a.highMark)
    assert.equal(a.hollow,id)
    hands.add(a.waveSide)
    let opposed=0,hit=false
    for(let i=0;i<1200;i++){
      const w=field(a.ocean,a.seaTime).find(w=>w.id===id)
      if(!w||w.breakage>.32)break
      const q=nearestFrame(w,a.x,a.z)
      const x=a.x-q.x,z=a.z-q.z
      const u=x*w.dx+z*w.dz-w.span
      const v=z*w.dx-x*w.dz
      if(a.speed*Math.cos(a.keel-w.yaw)<-1){
        opposed++
        assert.ok(u>-.31||Math.abs(v)>9,'travelled back inside the crest '+seed+' / '+u+' / '+v)
      }
      if(a.washed===id)hit=true
      if(reverse)step({...idle(),brake:1})
      else{
        const course=bearing(w.dx*w.span-x,w.dz*w.span-z)
        const turn=turnGap(course-releaseBearing(a))
        step({...gas,steer:clamp(turn*4,-1,1),gas:Math.abs(turn)>1?.05:1,brake:Math.abs(turn)>2?.37:0})
      }
      assert.ok(!a.locked&&!a.laps&&a.rides===1)
    }
    assert.ok(opposed>70)
    if(reverse)assert.ok(hit)
  }
  assert.equal(hands.size,2)
})

test('the chart routes around an outlet while keeping one and the same inlet',()=>{
  for(let seed=1;seed<=20;seed++){
    const {a}=lineUp(true,3.74,20,seed)
    const w=field(a.ocean,a.seaTime).find(w=>w.id===a.front)
    const p=nearestFrame(w,a.x,a.z)
    const mark=pointTo(p,a)
    const steer=steerTo(mark)
    assert.equal(mark.front,w.id)
    assert.equal(mark.bypass?.length,2)
    assert.ok((steer.x-p.x)*w.dx+(steer.z-p.z)*w.dz>w.span)
    assert.ok(((steer.z-p.z)*w.dx-(steer.x-p.x)*w.dz)*w.side< -20)
    const before=mouth(p)
    a.x=before.x-w.dx*32;a.z=before.z-w.dz*32;a.keel=w.yaw
    assert.ok(refreshMark(mark,a))
    assert.equal(mark.bypass,undefined)
    assert.equal(mark.front,w.id)
    assert.equal(steerTo(mark),mark)
  }
})

test('a keyboard following the moving chart can return to the inlet, but the chart does not hold the wave open',()=>{
  for(const seed of [46,returnSeed,1019,334]){
    const {a,step}=scene(seed)
    for(let i=0;i<1080&&!a.backwash;i++)step({...gas,steer:offshore(Math.floor(i/2)/60)})
    const id=a.washed
    assert.ok(id)
    const mark=optionsFor(a,1024).find(p=>p.mark.front===id)?.mark
    assert.ok(mark?.bypass?.length)
    const start=mark.left
    let steer=0,closed=false,rounded=false,entered=false
    for(let i=0;i<1610&&!entered;i++){
      // 125 ms reaction, then one update every 100 ms with ordinary A / D.
      if(!a.locked&&i>=15&&(i-15)%12===0){
        if(!refreshMark(mark,a)){closed=true;break}
        const g=steerTo(mark)
        if(!mark.bypass)rounded=true
        const turn=turnGap(bearing(g.x-a.x,g.z-a.z)-releaseBearing(a))
        steer=Math.abs(turn)>.073?Math.sign(turn):0
      }
      step({...gas,steer})
      if(a.locked){
        assert.equal(a.front,id)
        assert.equal(a.waveSide,mark.side)
        entered=true
      }
    }
    if(seed===334){
      assert.ok(start<1&&closed&&!entered&&!a.laps)
    }else{
      assert.ok(start>7&&rounded&&entered&&!closed&&a.rides===1&&!a.laps,'failed to return on '+seed)
    }
  }
})

test('a steep climb and a wash leave room for the rider on a phone and a wide camera',()=>{
  const lens=new PerspectiveCamera(56,1,.017,662),target=new Vector3(),prior=new Quaternion()
  for(const [aspect,close] of [[16/9,0],[16/9,1],[390/844,0],[390/844,1]]){
    for(const [seed,from,until] of [[returnSeed,7.49,8.92],[545,4.51,6.56],[826,8.97,10.27]]){
      const {step,a}=scene(seed)
      const view=new SeaView()
      let frames=0
      for(let i=0;i<until*60;i++){
        const input={...gas,steer:offshore(i/60)}
        step(input);step(input)
        view.follow(a,close,0,aspect,false,1/60)
        lens.position.copy(view.eye)
        lens.up.copy(view.horizon.up)
        lens.lookAt(view.aim)
        lens.rotateZ(view.roll)
        lens.fov=view.fov;lens.aspect=aspect
        lens.updateProjectionMatrix()
        lens.updateMatrixWorld(true)
        const turn=prior.angleTo(lens.quaternion)
        prior.copy(lens.quaternion)
        if(i/60<from)continue
        const key=[seed,i/60,aspect,close].join(' / ')
        assert.ok(turn<.068,'camera step '+turn+' at '+key)
        for(const height of [0,1.52]){
          target.set(a.x,a.y+height,a.z).project(lens)
          assert.ok(Math.abs(target.y)<.94,'vertical framing '+target.y+' at '+key)
          assert.ok(Math.abs(target.x)<.72,'side framing '+target.x+' at '+key)
        }
        frames++
      }
      assert.ok(frames>53)
      if(seed===returnSeed)assert.ok(a.washed&&!a.laps)
    }
  }
})

test('a fast crossing of a low lip clears a retreating trough before making contact',()=>{
  let dip=0,peak=0,low=0,keep=0
  sail(t=>({...gas,steer:offshore(t)}),10.15,(a,previous)=>{
    if(a.seaTime<9.27||a.seaTime>9.864)return
    const fall=(previous.ground-a.ground)/TICK
    if(fall>18&&previous.ground<1.92){
      assert.ok(a.glideLift>.01)
      assert.ok((previous.y-a.y)/TICK<10)
      dip++
    }
    if(a.glideLift>0)keep++
    peak=Math.max(peak,a.glideLift)
    low=Math.min(low,a.ground)
  },826)
  assert.ok(dip>6&&peak>3&&low< -1.6&&keep>45,JSON.stringify({dip,peak,low,keep}))
  const valley=scene(914)
  for(let i=0;i<352;i++)valley.step({...gas,steer:offshore(Math.floor(i/2)/60)})
  assert.ok(valley.a.glideLift>.2&&valley.a.ground<.6)
  assert.ok(!valley.a.freestyle&&!valley.a.streak)
})

test('a falling shoulder carries the rider into a controllable flight with no early boost',()=>{
  const drop=turn=>{
    let detached=0,high=0,contact=0
    const {a}=sail((t,a)=>({...gas,steer:offshore(t),spin:Number(turn&&a.freestyle&&a.airClock>.024&&a.airClock<.596),
      grab:Number(turn&&a.freestyle&&a.airClock<.78)}),7.49,(a,p)=>{
      if(a.glideLift>.03){
        detached++
        high=Math.max(high,a.glideLift)
        assert.equal(a.touchdown,0)
        assert.equal(a.boostLeft,0)
        close(a.y,a.ground+a.height)
        assert.ok((p.y-a.y)/TICK<30)
      }
      if(p.freestyle&&!a.freestyle){
        assert.equal(a.glideLift,0)
        close(a.y,a.ground)
        contact++
      }
    },crestSeed)
    assert.ok(detached>96&&high>9)
    assert.equal(contact,1)
    assert.equal(a.laps,0)
    return a
  }
  const coast=drop(false),spin=drop(true)
  assert.ok(!coast.boostLeft&&!coast.streak&&!coast.airTotal)
  assert.ok(spin.gripped&&spin.streak===1&&spin.quality===3&&spin.boostLeft>2.5)
  assert.equal(spin.turns,-1)
  const wrong=sail(t=>({...gas,steer:offshore(t)}),11,undefined,102)
  assert.ok(!wrong.events.includes('rise')&&wrong.a.laps===0&&!wrong.a.touchdown)
})

test('no tow by riding across the current, backing into the inlet or getting there after it closes',()=>{
  for(const end of [false,true]){
    const late=lineUp(end,-.06)
    assert.equal(canCatch(late.a),false)
    for(let f=0;f<80;f++)late.step()
    assert.ok(!late.a.locked&&!late.a.laps)
  }
  for(const delta of [Math.PI*.5,Math.PI,-Math.PI*.5,Math.PI*1.6]){
    const side=lineUp(false,1.3)
    side.a.keel+=delta
    assert.equal(canCatch(side.a),false)
    side.step()
    assert.equal(side.a.locked,0)
  }
  const reverse=lineUp(false,1.3,-4)
  assert.equal(canCatch(reverse.a),false)
})

test('seeking, map and every gold pickup indicate the same upstream opening regardless of board heading',()=>{
  for(let seed=1;seed<=34;seed++){
    const {a}=scene(seed)
    a.seaTime=6.74;a.reefBand=1
    const list=field(a.ocean,a.seaTime)
    for(const g of gifts(a,248)){
      const w=list.find(w=>w.id===Math.floor(g.id/2))
      const s=nearestFrame(w,g.x,g.z)
      close(w.yaw,g.yaw)
      assert.ok((g.x-s.x)*w.dx+(g.z-s.z)*w.dz< -26)
    }
    for(const yaw of [-Math.PI,0,Math.PI/3]){
      a.keel=yaw
      for(const {p,mark} of optionsFor(a)){
        const {w}=p
        assert.equal(mark.side,w.side)
        const d=(mark.x-p.x)*w.dx+(mark.z-p.z)*w.dz
        assert.ok(d< -15.9+w.along*mark.left)
      }
    }
  }
})

test('a stalled rider loses the wall, recovers once on the whitewater and gets no phantom launch',()=>{
  {
    let failures=0
    for(let seed=1;seed<=9;seed++){
      const {a,step,sim,events}=lineUp(false,.13,11,seed)
      step()
      assert.ok(a.locked)
      let spilled=false
      for(let f=0;f<780&&(a.locked||a.whitewater);f++){
        step({...idle(),brake:1,jump:a.locked&&!a.primed})
        assert.ok(Math.abs(a.y-sim.prev.y)<.465)
        if(a.whitewater){
          spilled=true
          assert.ok(!a.locked&&!a.primed&&!a.catchAir&&!a.boostLeft&&!a.laps)
        }
      }
      if(!spilled)continue
      failures++
      step()
      assert.ok(!a.locked&&!a.whitewater&&!a.laps&&!a.freestyle)
      assert.ok(!events.includes('release'))
      assert.ok(Math.abs(a.y-sim.prev.y)<.33)
      assert.ok(Number.isFinite(a.yaw))
    }
    assert.ok(failures>=6)
  }
})

test('the same event continues past a slower rider while fast input finds a moving pickup and a barrel',()=>{
  const common=[],missed=[]
  const track=points=>(a,old,i)=>{
    // A rider can leave a section between two physics ticks in a frame.
    if(i<614&&a.front===98)points[Math.round(a.seaTime*120)]=[a.seaTime,a.waveX,a.waveZ,a.waveRadius,a.waveBreak]
  }
  const fast=sail((t,a)=>({...openRide(t,a),slow:false}),16.8,track(common))
  const late=sail(tooLate,16.8,track(missed))
  const frames=common.filter((q,i)=>q&&missed[i])
  assert.ok(frames.length>177)
  for(let i=0;i<common.length;i++)if(common[i]&&missed[i])assert.deepEqual(common[i],missed[i])
  assert.deepEqual(fast.events.slice(0,3),['feather','rise','release'])
  assert.ok(fast.a.pops===1&&fast.a.rides===1&&!fast.a.laps)
  assert.ok(!late.a.rides&&!late.a.pops&&!late.a.laps)
  assert.equal(late.a.picked,0)
  assert.ok(late.a.x>182)
  assert.ok(!gifts(fast.a).some(g=>g.id===fast.a.spent0))
})

test('taking opposite routes from one spawn reaches the same wave at the same time with two different outcomes',()=>{
  const record=input=>{
    const frames=new Map()
    let contact=0,opposed=0,min=Infinity
    const {a,events}=sail(input,pairedSeconds,(a,old,i)=>{
      if(a.front===pairedFront)frames.set(Math.round(a.seaTime*120),[a.waveX,a.waveZ,a.waveSide,a.waveYaw,a.waveBreak,a.waveAge])
      if(!contact&&a.locked){contact=a.seaTime;assert.equal(a.front,pairedFront)}
      if(a.backwash){
        assert.equal(a.washed,pairedFront)
        opposed||=a.seaTime
        min=Math.min(min,a.speed)
      }
    },pairedSeed)
    return {frames,contact,opposed,min,a,events}
  }
  const inlet=record(downTheLine),end=record(upTheLine)
  assert.equal(inlet.a.laps,1)
  assert.ok(inlet.contact>11&&inlet.contact<12)
  assert.ok(inlet.a.picked>=1&&!inlet.opposed)
  assert.ok(!end.a.laps&&!end.contact&&!end.events.includes('rise'))
  assert.ok(Math.abs(inlet.contact-end.opposed)<.15)
  assert.ok(end.min<10)
  let matches=0
  for(const [i,v] of inlet.frames){
    const other=end.frames.get(i)
    if(!other)continue
    matches++
    for(let j=0;j<v.length;j++)close(v[j],other[j])
  }
  assert.ok(matches>112)
})

test('after hitting the foaming end the same moving front can be caught by going around before it closes',()=>{
  const hits=[],entries=[],landings=[]
  let minimum=Infinity
  const {a}=sail(swingBack,returnSeconds,(a,prev)=>{
    if(a.backwash&&!prev.backwash){
      hits.push([a.washed,a.seaTime])
      const wave=field(a.ocean,a.seaTime).find(w=>w.id===a.washed)
      const mark=pointTo(nearestFrame(wave,a.x,a.z),a)
      assert.ok(mark.bypass?.length)
      assert.equal(steerTo(mark),mark.bypass[0])
    }
    if(a.backwash){
      assert.equal(a.laps,0)
      assert.ok(!a.locked&&!a.catchAir&&!a.freestyle)
      minimum=Math.min(minimum,a.speed)
    }
    if(a.locked&&!prev.locked){
      entries.push([a.front,a.seaTime,a.window])
      assert.ok(Math.cos(a.keel-a.waveYaw)>.75)
    }
    if(a.locked){
      assert.equal(a.waveSide,-1)
      assert.equal(a.front,returnFront)
      if(prev.locked)assert.ok(a.coil<=prev.coil+1e-6)
    }
    if(!a.freestyle&&prev.freestyle)landings.push([a.gripped,a.quality,a.streak])
  },returnSeed)
  assert.deepEqual(hits.map(h=>h[0]),[returnFront])
  assert.ok(hits[0][1]>7.6&&hits[0][1]<7.8&&minimum<12)
  assert.deepEqual(entries.map(h=>h[0]),[returnFront])
  assert.ok(entries[0][1]>14.6&&entries[0][1]<14.8)
  assert.ok(entries[0][2]>.45&&entries[0][2]<.66)
  assert.ok(a.rides===1&&a.pops===1&&!a.laps)
  assert.deepEqual(landings,[[2,3,1]])
})

test('the uncut open-sea route makes a U-turn and links four one-way barrels of both hands with controlled landings',()=>{
  const hits=[],landings=[],turns=[]
  let bestSpeed=0,beachRun=false,backInWater=false,high=0,departure=0,reverse=0
  const {a}=sail(openRide,seaSeconds,(a,prev)=>{
    if(a.locked&&!prev.locked){
      hits.push([a.front,a.waveSide])
      assert.ok(Math.cos(a.keel-a.waveYaw)>.95)
      turns.push(a.keel)
      assert.ok(Math.abs(a.y-prev.y)<.3)
      assert.ok(a.window>0)
    }
    if(!a.freestyle&&prev.freestyle){
      landings.push([a.somersaults,a.rolls,a.turns,a.gripped,a.quality,a.streak])
      assert.ok(a.boostLeft>3.7)
    }
    if(a.pops===2&&a.rides===2&&!a.freestyle){
      if(prev.freestyle)departure=a.keel
      reverse=Math.max(reverse,Math.abs(a.keel-departure))
    }
    if(a.land>.94)beachRun=true
    if(beachRun&&a.land<.03)backInWater=true
    if(a.locked||a.freestyle)high=Math.max(high,a.y)
    bestSpeed=Math.max(bestSpeed,a.speed)
  })
  assert.deepEqual(hits,[[98,-1],[165,-1],[225,1],[267,1]])
  assert.equal(a.pops,4)
  assert.equal(a.laps,0)
  assert.ok(Math.abs(turns[0]-turns[1])>1.0&&Math.abs(turns[1]-turns[2])>1.0&&reverse>Math.PI)
  assert.deepEqual(landings,[[1,0,0,2,3,1],[0,1,1,1,3,2],[-2,0,0,1,3,3],[0,0,-1,2,3,4]])
  assert.ok(a.bestStreak===4&&a.picked>=5&&bestSpeed>43.9&&high>14&&a.highMark>8)
  assert.ok(beachRun&&backInWater)
})

test('hands-free mode follows a forecast at different frame rates and yields directly to manual steering',()=>{
  const found=new Set()
  for(const [hz,seed] of [[30,11],[60,5],[120,7]]){
    const auto=new SeaTour()
    let took=false
    const {a,nav,step}=sail((t,a)=>auto.sample(a),28,(a,prev)=>{
      if(!took&&a.locked&&!prev.locked){found.add(a.front);took=true}
    },seed,hz)
    assert.ok(took)
    const before={...a}
    nav.release()
    assert.deepEqual(a,before)
    for(let i=0;i<780;i++)step({...gas,steer:1})
    assert.ok(a.seaTime>before.seaTime+6)
    assert.ok(a.turn>1||a.locked)
  }
  assert.ok(found.size>1)
})
