import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { TICK, Ticker, TAU, interpolate } from '../src/core/math.ts'
import { idle } from '../src/core/game.ts'
import { Navigator } from '../src/cove/navigation.ts'
import { SurfSim, swell, curl, wave } from '../src/levels/wave.ts'
import { floorLevel, kicker, waveAlong, waveAcross } from '../src/rush/field.ts'
import { surfFrame } from '../src/rush/mount.ts'
import { approachError, centre, trimCue } from '../src/air/attitude.ts'
import { moveName } from '../src/air/flight.ts'
import { Surfer } from '../src/athlete/surfer.ts'
import { stance } from '../src/tide/board.ts'
import { wristPoint } from '../src/tide/grip.ts'
import { SeaView } from '../src/cove/view.ts'
import { line, airSeed, airSeconds } from '../tools/air-line.mjs'
import { Passage } from '../src/tide/passage.ts'
import { Moment } from '../src/core/moment.ts'
import { sampleSea } from '../src/cove/water.ts'

const close=(x,y,tolerance=1e-6)=>assert.ok(Math.abs(x-y)<tolerance,x+' vs '+y)
const racing={...idle(),gas:1}
function setup(seed=657){
  const audio=[]
  const fx={motion(){},trigger(k){audio.push(k)},rush(k){audio.push(k)}}
  const sim=new SurfSim(fx),nav=new Navigator(sim,fx),a=sim.state
  for(let i=0;i<86;i++)sim.advance(TICK,idle(),true)
  sim.launch()
  nav.flow.start(seed,true,true)
  nav.release()
  function step(keys={}){nav.advance(TICK,{...racing,...keys})}
  function ready(){
    for(let i=0;i<1100&&!a.freestyle;i++)step({steer:a.locked?a.waveSide:0,spin:0,jump:!!a.locked&&a.coil*a.waveSide>1.53&&!a.primed})
    assert.equal(a.pops,1)
    assert.equal(a.laps,0)
    assert.ok(a.freestyle&&a.timeLeft>1.58)
  }
  return {a,sim,nav,step,ready,audio}
}

function run(command,seed=657){
  const trial=setup(seed)
  trial.ready()
  const {a,step}=trial
  const samples=[]
  for(let i=0;i<280&&a.freestyle;i++){
    samples.push({...a})
    step(command(i*TICK,a))
  }
  assert.equal(a.freestyle,0)
  return {...trial,samples}
}
const trick=(key,hold=.67,style=1)=>run(t=>({[key]:t<hold?1:0,grab:t<1.37?style:0,tweak:style===2?1:0}))

test('the reef profile evolves at a fixed chart position and the advancing shoulder lifts the running board',()=>{
  const {a,step}=setup()
  const at=wave(10.7,31,0,0,0,1)
  const later=wave(10.7,31,2.1,0,0,1)
  assert.ok(Math.hypot(at.x-later.x,at.y-later.y)>1)
  assert.notEqual(curl(31,1,1),curl(31,5,1))
  assert.notEqual(swell(104,4,1),swell(104,7,1))
  let ride=0,raised=0,breakup=0,started=0,travel=0
  for(let i=0;i<1230;i++){
    const x=a.waveX,z=a.waveZ
    const up=a.swellUp
    step({steer:a.locked?a.waveSide:0})
    if(a.swellUp&&up){
      close((a.waveX-x)/TICK,a.waveVX)
      close((a.waveZ-z)/TICK,a.waveVZ)
      travel+=Math.hypot(a.waveX-x,a.waveZ-z)
    }
    if(a.locked){
      close(a.waveAlong,waveAlong(a,a.x,a.z))
      close(a.waveAcross,waveAcross(a,a.x,a.z))
      started=1;ride++
    }
    if(a.laps&&!a.locked&&a.swellUp){
      const rise=kicker(a,a.x,a.z,a.time)
      if(rise>.35&&waveAlong(a,a.x,a.z)-a.waveSpan<15){
        close(sampleSea(a.u,a.s,a).y,rise+floorLevel(a.x,a.z,a.time))
        raised++
      }
      breakup=Math.max(breakup,a.waveBreak)
    }
  }
  assert.ok(started&&ride>224&&raised>29&&travel>26&&breakup>.98)
})

test('a clean takeoff has no scripted spin or grip and accepts a late direction change',()=>{
  const natural=run(()=>({})),reverse=run(t=>({flip:t<.33?1:t<.66?-1:0}))
  assert.ok(natural.samples.every(a=>!a.flip&&!a.spin&&!a.cork&&!a.grab))
  assert.ok(reverse.samples[39].flip< -1.5&&reverse.samples[63].flipRate>4)
  assert.equal(reverse.a.somersaults,0)
  close(natural.a.keel,reverse.a.keel)
  close(natural.a.s,reverse.a.s)
  assert.equal(natural.a.streak,0)
})

test('the first release cue points to a full turn and allows for a human reaction',()=>{
  for(const key of ['flip','spin','cork']){
    for(const direction of [-1,1]){
      for(const delay of [0,.133,.2]){
        let wait=Infinity,angle=0
        const {a,samples}=run((time,state)=>{
          if(!angle&&trimCue(state)==='open'){
            angle=Math.abs(state[key]);wait=time+delay
          }
          return {[key]:time<wait?direction:0,grab:1}
        })
        assert.ok(angle>4&&angle<5.3,'misleading release at '+angle)
        assert.equal(trimCue(samples[0]),'start')
        assert.ok(samples.some(s=>s.airClock>.63&&trimCue(s)==='set'))
        assert.equal(a.quality,3)
      }
    }
  }
})

test('the three axes turn both ways, can combine, and leave the heading and rail continuous',()=>{
  for(const [key,count] of [['flip','somersaults'],['cork','rolls'],['spin','turns']]){
    for(const dir of [-1,1]){
      const {a,samples,sim}=run(t=>({[key]:t<.673?dir:0,grab:1}))
      assert.equal(a[count],-dir)
      assert.equal(a.quality,3)
      assert.equal(a.streak,1)
      close(samples[0].keel,a.keel,.002)
      assert.ok(Math.abs(samples.at(-1)[key]+dir*TAU)<.001)
      assert.ok(Math.abs(sim.prev[key]-a[key])<.001)
      assert.ok(samples.every((s,i)=>!i||Math.abs(s[key]-samples[i-1][key])<.115))
    }
  }
  const {a}=run(t=>({spin:t<.678?1:0,flip:t<.678?-1:0,grab:1}))
  assert.equal(a.somersaults,1)
  assert.equal(a.turns,-1)
  assert.match(moveName(a),/后翻 · 转体 360° · 抓板/)
  assert.equal(a.airBest,2)
})

test('grabbing brings the rail into a faster tuck and both planted feet and the wrist stay there through a double flip',()=>{
  const actor=new Surfer(new Group())
  const toBoard=new Quaternion(),v=new Vector3(),world=new Vector3()
  for(const style of [1,2]){
    const {a,samples}=trick('flip',1.316,style)
    const loose=trick('flip',1.316,0)
    assert.equal(a.somersaults,-2)
    assert.equal(a.quality,3)
    assert.equal(a.gripped,style)
    assert.ok(Math.abs(samples[63].flip)>Math.abs(loose.samples[63].flip)+.42)
    let held=0
    for(const s of samples){
      actor.pose(s)
      const {root,board,rig}=actor
      const mid=centre(s)
      v.set(0,mid,0).applyQuaternion(root.quaternion).add(root.position)
      world.set(0,mid,0).applyQuaternion(surfFrame(s,toBoard))
      world.x+=s.x;world.y+=s.y;world.z+=s.z
      assert.ok(v.distanceTo(world)<1e-6)
      toBoard.copy(board.quaternion).invert().multiply(rig.root.quaternion)
      for(const i of [0,1]){
        v.copy(rig.feet[i].position).applyQuaternion(toBoard)
        assert.ok(v.distanceTo(world.set(...stance[i]))<.001)
      }
      if(s.grab>.99999){
        held++
        v.copy(rig.hands[1].position).applyQuaternion(toBoard)
        v.y-=s.tweak*.006;v.z+=s.tweak*.238
        assert.ok(v.distanceTo(wristPoint)<.0003)
      }
    }
    assert.ok(held>104)
  }
})

test('a timed release boosts real speed while an over-rotation clears the chain and loses speed',()=>{
  const good=trick('flip'),skid=trick('flip',.4),held=trick('cork',5)
  const speed=good.a.speed
  close(speed,skid.a.speed)
  assert.ok(good.a.quality===3&&skid.a.quality<0&&held.a.quality<0)
  assert.ok(good.a.approach<.18&&skid.a.approach>.96)
  assert.equal(good.audio.filter(k=>k==='chain').length,1)
  assert.ok(!skid.audio.includes('chain'))
  for(let i=0;i<54;i++){good.step();skid.step()}
  assert.ok(good.a.speed>speed+7&&skid.a.speed<speed-9)
  assert.ok(good.a.kick>.21&&skid.a.kick===0)
  assert.equal(skid.a.chainTime,0)
  assert.equal(skid.a.streak,0)
  const plane={...good.a,waterPitch:good.a.pitch,waterBank:good.a.roll,lean:0,air:0}
  assert.ok(approachError(plane,0,0,0)<.012)
  assert.ok(approachError({...plane,waterBank:plane.waterBank+.74},0,0,0)>.699)
  assert.ok(approachError(plane,Math.PI/2,0,0)>1.5)
})

test('three linked launches steer into fresh moving water independently of refresh rate, then expire on braking',()=>{
  function take(rate){
    const {a,step,sim}=setup(28)
    const clock=new Ticker()
    for(let frame=0;frame<rate*25;frame++)clock.advance(1/rate,()=>{
      const go=a.freestyle&&a.airClock<.36
      step({steer:a.locked?a.waveSide:0,jump:!!a.locked&&a.coil*a.waveSide>1.53&&!a.primed,grab:1,flip:go?1:0})
    })
    assert.ok(a.bestStreak>=3&&a.streak>=3&&a.pops>=3)
    for(let i=0;i<360;i++)step({gas:0,brake:1})
    assert.equal(a.streak,0)
    assert.ok(a.bestStreak>=3)
    return [a,sim.stats]
  }
  assert.deepEqual(take(30),take(144))
})

test('the uncut aerial line links a backflip, a cork with a spin and a double front flip without a fractional camera cut',()=>{
  const {a,sim,nav}=setup(airSeed)
  const clock=new Ticker(),moment=new Moment(),passage=new Passage()
  const view=new SeaView(),camera=new PerspectiveCamera(57,16/9,.025,590)
  const orientation=new Quaternion(),landings=[]
  let queued=false,peak=0
  for(let i=0;i<Math.round(airSeconds*60);i++){
    const p=line(i/60,a)
    queued||=p.jump
    const alpha=clock.advance(moment.step(1/60,p.slow,p.look),()=>{
      p.jump=queued;queued=false
      nav.advance(TICK,p)
      passage.advance(a)
      if(!a.freestyle&&sim.prev.freestyle){
        landings.push([a.somersaults,a.rolls,a.turns,a.gripped])
        assert.equal(a.quality,3)
        const between=interpolate({},sim.prev,a,.5)
        assert.ok(between.airClock<.01||between.airClock>.99)
      }
    })
    const value=interpolate(sim.value,sim.prev,a,alpha)
    view.follow(value,0,0,camera.aspect,false,1/60)
    camera.position.copy(view.eye)
    camera.up.copy(view.horizon.up)
    camera.lookAt(view.aim)
    camera.rotateZ(view.roll)
    if(i>1)peak=Math.max(peak,orientation.angleTo(camera.quaternion))
    orientation.copy(camera.quaternion)
  }
  assert.deepEqual(landings,[[1,0,0,2],[0,1,1,1],[-2,0,0,1]])
  // The launch goes out across the face. This run stays offshore, away
  // from both light gates on the old longitudinal line.
  assert.equal(passage.crosses,0)
  assert.ok(a.pops===3&&a.laps===0&&a.rides===3&&a.highMark>6)
  assert.equal(a.bestStreak,3)
  assert.ok(peak<.081,'unexplained camera roll of '+peak)
})
