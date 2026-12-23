import test from 'node:test'
import assert from 'node:assert/strict'
import { TICK, TAU, Ticker } from '../src/core/math.ts'
import { idle } from '../src/core/game.ts'
import { SurfSim } from '../src/levels/wave.ts'
import { Navigator } from '../src/cove/navigation.ts'
import { canPop, lipAt } from '../src/rush/lip.ts'
import { Moment } from '../src/core/moment.ts'
import { chapters, carveControls, trimSeed, boostSeed } from '../tools/carve-line.mjs'

const pedal={...idle(),gas:1}
const arc=a=>a.waveSide*a.coil
function start(seed,drill){
  const events=[]
  const fx={trigger(){},motion(){},rush(k){events.push(k)}}
  const sim=new SurfSim(fx),nav=new Navigator(sim,fx)
  for(let i=0;i<86;i++)sim.advance(TICK,idle(),true)
  sim.launch()
  nav.flow.start(seed,true,drill)
  nav.release()
  const step=(input=pedal)=>nav.advance(TICK,input)
  return {a:sim.state,step,events}
}
function enter(seed){
  const r=start(seed,seed===3||seed===243)
  for(let i=0;i<1170&&!r.a.locked;i++)r.step()
  assert.equal(r.a.locked,1)
  assert.equal(r.a.rides,1)
  return r
}
function along(seed,commands){
  const {a,step,events}=enter(seed)
  const track=[]
  const entry={...a}
  for(let i=0;i<880&&a.locked;i++){
    const c=commands(a,i)
    step({...pedal,...c})
    track.push({...a})
  }
  assert.ok(!a.locked)
  return {a,step,entry,track,events}
}
const up=a=>({steer:a.waveSide})

test('coasting through either hand never earns a rotation, even at boost speed',()=>{
  const hands=new Set()
  for(const seed of [3,243,trimSeed,boostSeed]){
    const {a,events,track,entry}=along(seed,()=>pedal)
    hands.add(a.waveSide)
    assert.ok(entry.speed>(seed===trimSeed?20:39))
    assert.ok(track.length>120&&track.every(x=>!x.coil&&!x.railHeight&&!x.railSpeed&&!canPop(x)))
    assert.ok(a.waveAlong>=a.waveSpan&&!a.laps&&!a.pops&&!a.carves&&!a.highMark)
    assert.ok(!events.includes('dive')&&!events.includes('release'))
  }
  assert.deepEqual(hands,new Set([1,-1]))
})

test('practice gives a late starter the same first wall and a continuous launch window',()=>{
  // Mouse release, reading the hint and switching from the menu to a
  // controller all introduce different delays before the first throttle.
  const hands=new Set()
  for(let i=1;i<=120;i++){
    const seed=Math.imul(i,0x9e3779b9)>>>0
    let hand
    for(const delay of [0,40,140,260]){
      const {a,step}=start(seed,true)
      for(let tick=0;tick<1150&&!a.locked;tick++)step(tick<delay?idle():pedal)
      const msg='seed '+seed+', delayed '+delay+' ticks'
      assert.equal(a.rides,1,msg)
      assert.ok(a.picked&&a.locked&&!a.coil,msg)
      hand??=a.waveSide
      assert.equal(a.waveSide,hand,msg)
      hands.add(hand)
      const pressure={...pedal,steer:hand}
      let span=0
      for(let tick=0;tick<650&&a.locked;tick++){
        step(pressure)
        if(canPop(a))span++
        else if(span)break
      }
      assert.ok(span*TICK>=.55,msg+', first window '+span*TICK+'s')
      assert.equal(a.pops,0,msg)
    }
  }
  assert.deepEqual(hands,new Set([1,-1]))
})

test('the same wall admits a continuous range of heights by pressure and by hold time',()=>{
  for(const seed of [3,243,trimSeed,boostSeed]){
    const results=[.16,.32,.46,.58].map(pressure=>{
      const stop=seed===trimSeed?1.79:1.091
      const {a}=along(seed,a=>({steer:a.railTime<stop?a.waveSide*pressure:0}))
      assert.ok(!a.laps&&!a.pops&&a.highMark>0)
      return a.highMark
    })
    for(let i=1;i<results.length;i++)assert.ok(results[i]>results[i-1]*1.28,results)
    let previous=0
    for(const q of [.34,.59,.94,1.22]){
      let letGo=false
      const {a}=along(seed,a=>{
        if(arc(a)>=q)letGo=true
        return letGo?pedal:up(a)
      })
      assert.ok(a.highMark>previous+.32&&!a.laps&&!a.pops)
      previous=a.highMark
    }
  }
})

test('a partial rail releases onto the flared shoulder with no whitewater penalty or unearned cut',()=>{
  for(const seed of [3,243,trimSeed,boostSeed]){
    let last=0
    for(const pressure of [.26,.34,.43,.47]){
      const {a,track}=along(seed,a=>({steer:a.waveSide*pressure}))
      assert.equal(a.exitKind,4)
      assert.ok(a.railPeak>last+.12&&!a.loose&&!a.whitewater&&!a.quality)
      assert.ok(!a.laps&&!a.carves&&!a.pops&&!a.freestyle&&a.railHeight===0)
      const tail=track.filter(x=>x.waveAlong>x.waveSpan)
      assert.ok(tail.length>7&&tail[0].railHeight>0&&tail.every(x=>!canPop(x)))
      assert.ok(a.waveAlong-a.waveSpan>2.3&&a.waveAlong-a.waveSpan<11)
      for(let i=1;i<tail.length;i++){
        const p=tail[i-1],q=tail[i]
        const distance=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)
        assert.ok(Math.abs(distance/TICK-q.speed)<.021)
        assert.ok(Math.abs(q.coil-p.coil)<.084&&q.waveAlong>p.waveAlong)
      }
      last=a.railPeak
    }
  }
})

test('letting go preserves momentum, changing rails cuts down sooner without reversing the peel',()=>{
  for(const seed of [3,243,trimSeed,boostSeed]){
    const turn=pressure=>{
      let release=-1
      const {a,track}=along(seed,(a,i)=>{
        if(release<0&&arc(a)>.63)release=i
        return release<0?up(a):{steer:pressure*a.waveSide}
      })
      const fall=track.findIndex(x=>x.railSpeed<-.35)
      const bottom=track.findIndex(x=>x.carves>0)
      assert.ok(release>0&&fall>release+7&&bottom>fall+16)
      assert.ok(track[fall].railHeight>track[release].railHeight+.61)
      assert.ok(track[fall].speed<track[bottom].speed)
      for(let i=1;i<track.length;i++){
        assert.ok(arc(track[i])>=0)
        assert.ok(track[i].waveAlong>track[i-1].waveAlong)
      }
      assert.ok(!a.laps&&!a.pops&&!a.whitewater&&a.carves===1)
      return {release,fall,bottom,peak:a.highMark,along:a.waveAlong}
    }
    const easy=turn(0),hard=turn(-1)
    assert.equal(hard.release,easy.release)
    assert.ok(hard.fall<easy.fall&&hard.bottom+18<easy.bottom)
    assert.ok(hard.along<easy.along-1&&hard.peak+.25<easy.peak)
  }
})

test('each cut has to earn its own height while the record keeps the larger peak',()=>{
  for(const ticks of [0,6,14,23,30,42,55]){
    let release=false,second=0
    const {a,track}=along(trimSeed,a=>{
      if(a.railHeight>1.15)release=true
      return !release||a.carves&&++second<=ticks?up(a):pedal
    })
    const previous=track.findIndex(x=>x.carves===1)
    const small=Math.max(...track.slice(previous).map(x=>x.railHeight))
    assert.ok(previous>0&&a.exitKind===2&&!a.laps&&!a.pops)
    assert.ok(a.highMark>2.4&&a.highMark===a.railPeak&&small<a.railPeak)
    if(ticks<=30)assert.ok(small<.5&&a.carves===1)
    else assert.ok(small>.78&&a.carves===2)
  }
})

test('a second pump can launch on the very same moving shoulder',()=>{
  let released=false,tapped=false
  const {a,track,entry}=along(trimSeed,a=>{
    if(!a.carves&&arc(a)>.63)released=true
    if(released&&!a.carves)return pedal
    const jump=!!a.carves&&arc(a)>.47&&!tapped
    if(jump){assert.ok(canPop(a));tapped=true}
    return {...up(a),jump}
  })
  assert.ok(released&&tapped&&a.freestyle&&a.pops===1&&a.rides===1&&a.carves===1)
  assert.ok(track.every(x=>x.front===entry.front))
  assert.ok(Math.hypot(a.waveX-entry.waveX,a.waveZ-entry.waveZ)>3)
  assert.ok(a.railPeak>2&&a.railHeight<a.railPeak-.46)
})

test('insufficient speed stalls under a held uphill input, losing the crest cannot award tricks',()=>{
  const slow=along(trimSeed,a=>({steer:a.waveSide,gas:0}))
  const fast=along(trimSeed,up)
  assert.ok(slow.a.highMark>1&&slow.a.highMark<fast.a.highMark*.42)
  assert.ok(slow.track.some(a=>a.stall&&a.railSpeed<-1.3&&a.railHeight>.32&&!canPop(a)))
  assert.ok(!slow.a.laps&&!slow.a.pops&&!slow.a.freestyle&&!slow.a.streak)
  assert.ok(fast.a.highMark>7&&fast.a.whitewater&&!fast.a.laps&&!fast.a.pops)
  const boost=along(boostSeed,up)
  assert.ok(boost.a.laps===1&&!boost.a.pops&&arc(boost.a)===TAU)
  assert.equal(boost.events.filter(x=>x==='dive').length,1)
})

test('the takeoff is an edge at a reachable lip, never a queued grant on a closed roof',()=>{
  for(const threshold of [.22,2.68]){
    let touched=false
    const {a,track}=along(243,a=>{
      const jump=!touched&&arc(a)>=threshold
      if(jump){
        assert.ok(!canPop(a))
        assert.ok(threshold<1||lipAt(a)>2.7)
        touched=true
      }
      return {...up(a),jump}
    })
    assert.ok(touched&&track.some(x=>x.missedPop>0))
    assert.ok(!a.pops&&!a.freestyle&&a.laps===1)
  }
})

test('release height changes flight time and apex, the launch key cannot silently become an air trick',()=>{
  for(const seed of [3,243,trimSeed,boostSeed]){
    const launch=q=>{
      let pressed=-1
      const {a,step,track}=along(seed,(a,i)=>{
        const jump=pressed<0&&arc(a)>q
        if(jump){assert.ok(canPop(a));pressed=i}
        return {...up(a),spin:a.waveSide,cork:a.waveSide,flip:1,jump}
      })
      assert.ok(a.pops===1&&!a.laps&&a.freestyle&&a.timeLeft>.86)
      assert.ok(track.length-pressed>=8&&track.length-pressed<=12)
      const duration=a.timeLeft,release=a.y
      let apex=a.y
      for(let k=0;k<21;k++){
        step({...pedal,...up(a),spin:a.waveSide,cork:a.waveSide,flip:1})
        assert.ok(!a.spin&&!a.cork&&!a.flip)
        apex=Math.max(apex,a.y)
      }
      step(pedal)
      for(let k=0;k<8;k++)step({...pedal,spin:a.waveSide})
      assert.ok(Math.abs(a.spin)>.05)
      for(let i=0;i<300&&a.freestyle;i++){step();apex=Math.max(apex,a.y)}
      assert.ok(!a.freestyle&&Math.abs(a.ground-a.y)<.001)
      return {duration,release,apex}
    }
    const low=launch(.56),high=launch(1.51)
    assert.ok(high.duration>low.duration+.19)
    assert.ok(high.release>low.release+3.1&&high.apex>low.apex+2.6)
  }
})

test('the on-screen input comparison uses unmodified controls and reproduces all six outcomes',()=>{
  const played=chapters.slice(0,-1).map(c=>{
    const {a,step}=start(c.seed,!!c.practice)
    const input=carveControls(c.id),clock=new Ticker(),moment=new Moment()
    let stalled=false,jump=false
    for(let i=0;i<Math.round(c.from*60)+Math.round(c.seconds*60);i++){
      const pad=input(i/60,a)
      jump||=pad.jump
      clock.advance(moment.step(1/60,pad.slow,pad.look),()=>{
        step({...pad,jump});jump=false;stalled||=!!a.stall
      })
    }
    assert.ok(!a.laps&&a.rides===1)
    return {...a,stalled}
  })
  const [straight,coast,cut,weak,low,high]=played
  assert.ok(straight.highMark===0&&coast.carves===1&&cut.carves===1&&weak.stalled)
  assert.ok(coast.highMark>cut.highMark+.45&&weak.highMark<3)
  assert.ok(low.pops===1&&high.pops===1&&low.highMark+4<high.highMark)
  assert.ok(!low.somersaults&&high.somersaults===-1&&high.gripped&&high.quality===3)
})
