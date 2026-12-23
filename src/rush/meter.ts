import { canPop, lipAt } from './lip'
import { trimCue } from '../air/attitude'
import { moveName } from '../air/flight'
import { clamp, TAU } from '../core/math'
import type { Stats } from '../core/game'
import type { SurfState } from '../levels/wave'
import { $, label } from '../ui/menu'
import { bearing, turnGap } from '../cove/pursuit'
import { releaseBearing } from '../cove/navigation'
import type { Mark } from '../sea/forecast'
import { beach } from '../cove/shore'

type Pad='gamepad'|'touch'|'keyboard'

// Keep the wall and aerial controls visible below an active compass.
// Hiding both the odometer and tips still gives a clean frame.
export class Speedometer{
  private readonly fill=$('#fill')
  private readonly balance=$('#balance')
  private last=''
  private hide=false
  constructor(private readonly root:HTMLElement){}
  reset(){
    this.hide=false
    this.root.classList.remove('aloft','takeoff')
    this.state('')
  }
  toggle(on:boolean){this.hide=!on}
  private state(mode:string){
    if(mode===this.last)return
    this.last=mode
    if(mode)this.root.dataset.burst=mode
    else delete this.root.dataset.burst
  }
  draw(a:SurfState,u:Stats,always:boolean,hints:boolean){
    this.root.classList.toggle('aloft',!!a.freestyle&&a.land<.16)
    const ready=canPop(a)
    this.root.classList.toggle('takeoff',ready)
    let mode=''
    let text='',progress=0
    const transient=a.locked||a.freestyle||a.touchdown||a.whitewater||a.backwash||a.celebrate
    if(a.free&&a.land<.16&&(always||hints&&!this.hide&&(transient||!this.root.classList.contains('pursuing')))){
      if(a.backwash){
        mode='miss'
        progress=1-a.backwash
        text='逆浪　白水推开'
        label('#trim','绕到另一头再切入')
      }else if(a.whitewater){
        mode='miss'
        progress=1-a.whitewater
        text=a.loose?'失去支撑　落回浪底':'浪口合拢　冲出白水'
        label('#trim',a.loose?'下次早点切下，留住板速':'看看下一道浪')
      }else if(a.locked){
        mode='loop'
        const arc=a.coil*a.waveSide
        const height=Math.max(0,a.railHeight)
        const near=height<.17&&arc<.31
        const side=a.waveSide>0?'右壁 ↺':'左壁 ↻'
        const over=arc>2.38
        const action=a.stall?'失速回落':over?'顺浪过顶':a.railSpeed<-.61?'下切':near?side:ready&&arc>1.31?'浪唇':'爬壁'
        const extent=Math.min(Math.PI,lipAt(a))
        progress=clamp(height/Math.max(1,a.waveRadius*(1-Math.cos(extent))))
        text=action+'　'+(over?Math.floor(arc*360/TAU)+'°':height.toFixed(1)+' m')
      }else if(a.freestyle){
        mode='air'
        progress=1-a.airClock
        const attitude=[a.flip,a.cork,a.spin]
        const axis=attitude.reduce((b,x)=>Math.abs(x)>Math.abs(b)?x:b)
        const name=axis===a.flip?axis>0?'后翻':'前翻':axis===a.spin?'转体':axis>0?'左侧翻':'右侧翻'
        const grip=a.tweak>.66?'探身抓板':a.grab>.52?'抓板':''
        const degrees=Math.round(Math.abs(axis)*360/TAU)
        text=degrees>5?name+' '+degrees+'°'+(grip?' · '+grip:''):grip||'出浪腾跃'
        const closing=a.timeLeft<.325
        const cue=trimCue(a)
        const gap=clamp(a.approach/Math.PI)
        if(this.balance.dataset.cue!==cue)this.balance.dataset.cue=cue
        this.balance.style.setProperty('--span',(gap*26).toFixed(2)+'px')
        label('#trim',cue==='start'?'自由腾空':cue==='set'?'已对齐':cue==='open'?'松开收板':closing?'准备入水':'调整角度')
      }else if(a.touchdown&&a.quality){
        mode=a.quality<0?'miss':'land'
        const fast=a.quality===3
        text=(a.quality<0?'侧滑失速':fast?(a.tideSeed?'完美压浪':'完美落水'):a.quality===2&&a.tideSeed?'落水加速':'平稳落水')+
          (fast&&a.streak>1?'　连浪 × '+a.streak:'')
        progress=clamp(a.touchdown)
        label('#trim',a.quality<0?'提前松开方向，下次再试':moveName(a))
      }else if(a.celebrate){
        mode='exit'
        text=a.exitKind===4?'顺肩滑出':a.exitKind===3?'贴浪回旋　360°':a.exitKind===2?'下切　'+a.railPeak.toFixed(1)+' m':a.exitKind===1?'贴底滑出':'回到海面'
        progress=1
      }else if(a.links&&a.boostLeft>.05&&a.rush>.041){
        mode='flight'
        text=(a.links>1?'金羽连冲 × '+a.links:'金羽冲刺')+'　'+a.boostLeft.toFixed(1)+' s'
        progress=a.boostLeft/3.9
      }
    }
    this.state(mode)
    if(!mode&&!always)return
    if(!mode){
      text=u.shownUntil>u.time?u.move+'　'+u.detail:u.section+'　'+Math.floor(u.distance)+' m'
      progress=a.free?a.power:u.distance/1320
    }
    label('#speed',Math.round(u.speed).toString())
    label('#detail',text)
    this.fill.style.transform='scaleX('+clamp(progress)+')'
    if(ready)this.root.style.setProperty('--lip-mark',100*clamp(progress)+'%')
  }
}

// In the wave drill a big aerial can send the board towards an island.
// Read the coast along the projected landing course. This is a hint only,
// so the player can run straight onto the beach instead of making the turn.
export function channelHint(a:SurfState,pad:Pad){
  const flying=!!a.lipAir&&a.airClock>.62
  if(a.ocean||a.hunt||a.land||!a.pops||!flying&&(!a.touchdown||a.quality<2))return ''
  const dx=Math.sin(a.keel),dz=-Math.cos(a.keel)
  const glide=flying?a.timeLeft*a.speed:0
  const x=a.x+dx*glide,z=a.z+dz*glide
  const risk=(yaw:number)=>{
    const mx=Math.sin(yaw),mz=-Math.cos(yaw)
    let margin=-Infinity
    for(let d=22;d<=195;d+=15)margin=Math.max(margin,beach(x+mx*d,z+mz*d))
    return margin
  }
  if(risk(a.keel)<-18)return ''
  const left=risk(a.keel-1.04),right=risk(a.keel+1.04)
  if(Math.min(left,right)>-12)return ''
  // If both alternatives are open, favour resuming the line of the
  // incoming swell. Tiny changes in clearance must not flip the hint.
  const port=right>-12||left<=-12&&a.lipSide<0
  const dir=pad==='keyboard'?(port?'A':'D'):port?'向左':'向右'
  return '前方有岸　'+(flying?'落水后':'')+dir+' 切回外海'
}

export function ridingHint(a:SurfState,pad:Pad,next?:Mark){
  const channel=channelHint(a,pad)
  if(channel)return channel
  // A short cue during descent gives the player time to plan the next
  // carve. Do not instruct them to turn while a trick is still active.
  if(next&&!next.bypass&&!a.land&&!a.backwash&&!a.hunt){
    const dx=next.x-a.x,dz=next.z-a.z
    const angle=turnGap(bearing(dx,dz)-(a.freestyle?a.keel:releaseBearing(a)))
    const range=Math.hypot(dx,dz)
    if(range>9&&range<150&&Math.abs(angle)<1.41){
      // The bearing to a nearby point swings rapidly even when a board
      // will pass through the opening. Do not ask for a last-second swerve.
      if(Math.abs(angle)<.11||Math.abs(angle)<.62&&Math.abs(Math.sin(angle)*range)<6.7)
        return '下一道浪在正前方'
      const left=angle<0
      const direction=left?'左前方':'右前方'
      const steer=pad==='keyboard'?(left?'按 A':'按 D'):(left?'向左':'向右')
      return '浪口在'+direction+'　'+(a.freestyle?'落水后':'')+steer+' 转向'
    }
  }
  const controls=pad==='gamepad'?'左摇杆转体、前后翻　按住 A 抓板':pad==='touch'?'方向杆上下翻转　左右转体':'↑ ↓ 前后翻　← → 侧翻　A / D 转体　按住空格抓板'
  if(a.freestyle)return a.timeLeft>.51&&a.airTotal<2?controls:''
  if(a.touchdown||a.catchAir||a.whitewater||a.backwash)return ''
  if(a.locked){
    if(a.stall)return '速度不够，顺着坡面滑回浪底'
    if(a.orbit>.91||a.coil*a.waveSide>2.51)return ''
    const rise=pad==='keyboard'?(a.waveSide>0?'D':'A'):(a.waveSide>0?'向右':'向左')
    const cut=pad==='keyboard'?(a.waveSide>0?'A':'D'):(a.waveSide>0?'向左':'向右')
    const leap=pad==='gamepad'?'A':pad==='touch'?'腾跃':'空格'
    if(canPop(a))return cut+' 下切　'+(a.missedPop&&!a.primed?'再按一次 '+leap:leap)+' 飞出'
    if(a.missedPop&&lipAt(a)>2.7)return '浪唇已卷下　顺浪滑出'
    if(a.railSpeed<-.6)return '下切回速　'+rise+' 再爬壁'
    if(lipAt(a)>2.7)return a.railHeight>.3?'卷浪过顶需要足够板速':'前方浪管　可贴底穿过'
    if(a.missedPop)return '高度条变金后再起跳'
    return rise+' 爬壁　松开回落　'+cut+' 下切'
  }
  if(a.celebrate)return ''
  if(a.ocean>0){
    const hunt=pad==='keyboard'?'J 寻浪　N 海图选浪':pad==='touch'?'轻点寻浪，也可在海图选浪':'按下左摇杆，海图选浪'
    if(a.opposed&&Math.abs(a.speed)>2.19)return '这是出浪口　绕到金羽一侧顺浪切入'
    if(a.approaching&&a.window>0&&Math.abs(a.waveAcross)<23){
      const first=!a.rides&&a.window>2.35&&a.waveAlong<0
      if(first&&(a.waveDoor>.38||a.seaTime<2.47&&a.waveAlong> -103)){
        const rail=a.waveSide>0?(pad==='keyboard'?'按 D':'向右'):(pad==='keyboard'?'按 A':'向左')
        const go=pad==='keyboard'?'W 加速':pad==='touch'?'按住加速':'RT 加速'
        return go+'　进浪后'+rail+' 爬壁'
      }
      if(a.waveDoor>.38){
        if(a.rides&&a.waveAlong> -20-.45*a.speed)return ''
        return (a.waveSide>0?'右壁 ↺':'左壁 ↻')+'　顺浪切入　'+a.window.toFixed(1)+' 秒'
      }
    }
    if(a.seaTime>.86&&a.seaTime<6.49&&!a.rides){
      return pad==='keyboard'?'A / D 转向　W 加速　'+hunt:hunt
    }
    if(a.streak&&a.touchdown<=0&&a.chainTime>14.1)return '连浪 × '+a.streak+'　'+hunt
    if(a.feather>.38&&a.picked===0){
      const dx=a.featherX-a.x,dz=a.featherZ-a.z
      if(dx*Math.sin(a.keel)-dz*Math.cos(a.keel)>.88*Math.hypot(dx,dz))return '碰到金羽，借力冲向浪口'
    }
    return null
  }
  const forward=(a.featherX-a.x)*Math.sin(a.keel)-(a.featherZ-a.z)*Math.cos(a.keel)
  if(a.feather>.084&&forward>1.34&&!a.featherHit&&!a.picked){
    return pad==='touch'?'滑动转向　碰金羽冲刺':pad==='gamepad'?'左摇杆转向　触碰金羽冲刺':'A / D 转向　W 加速　碰金羽冲刺'
  }
  if(a.streak&&a.waveDoor>.18&&!a.waveBreak&&a.waveAlong> -84&&Math.abs(turnGap(a.keel-a.waveYaw))<1.16){
    return '连浪 × '+a.streak+'　跟上下一道浪'
  }
  if(a.waveDoor>.24&&!a.waveBreak&&a.waveAlong> -74&&Math.abs(turnGap(a.keel-a.waveYaw))<1.16){
    const side=a.waveSide<0?'左':'右'
    return side+'壁　进浪后'+(pad==='keyboard'?'按 '+(a.waveSide<0?'A':'D'):'向'+side)+' 爬壁'
  }
  return null
}
