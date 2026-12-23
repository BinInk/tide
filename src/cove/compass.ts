import { $, label } from '../ui/menu'
import { bearing, turnGap, goalName } from './pursuit'
import { steerTo } from '../sea/forecast'
import { islands } from './shore'
import type { Atlas } from './atlas'
import type { SurfWorld } from '../levels/surf'

const {abs,hypot,round}=Math
type Device='gamepad'|'touch'|'keyboard'
const units=(m:number)=>Math.max(1,round(m))+' m'

export class Compass {
  private hud=$('#pursuit')
  private needle=$('#needle')
  private tracker=$('#tracker')
  private arc=$('#courseArc')
  private call=$('#top [data-action="summon"]')
  private rear=$('#top [data-action="rear"]')
  private coast=false
  private airborne=false
  private inland=0
  private wasHunting=false
  private title=''
  constructor(private root:HTMLElement){}
  reset(){
    this.root.classList.remove('pursuing')
    this.inland=0
    this.wasHunting=false
  }
  view(w:SurfWorld){
    this.rear.setAttribute('aria-pressed',String(w.nav.rear))
    this.rear.title=w.nav.rear?'看向前方　B':'回望　B'
    this.rear.setAttribute('aria-label',w.nav.rear?'看向前方':'回望')
  }
  draw(w:SurfWorld,device:Device,refresh:boolean,route:Atlas['route'],explainArc:boolean){
    const a=w.sim.state
    const live=!!a.hunt
    const coast=a.land>.5
    const flying=!!a.freestyle&&!coast
    if(this.airborne!==flying){
      this.airborne=flying
      label('[data-input="jump"]',coast?'跳跃':flying?'抓板':'腾跃')
    }
    if(this.coast!==coast){
      this.coast=coast
      this.inland=coast?a.time:0
      label('[data-input="gas"]',coast?'奔跑':'加速')
      label('[data-input="brake"]',coast?'后退':'刹车')
      label('[data-input="jump"]',coast?'跳跃':'腾跃')
    }
    const active=live||!!route
    if(active!==this.wasHunting){
      this.wasHunting=active
      this.root.classList.toggle('pursuing',active)
    }
    const title=live&&!a.outcome?'结束追逐':a.outcome?'再次追逐':'召唤灵兽'
    if(title!==this.title){
      this.title=title
      this.call.setAttribute('aria-label',title)
      this.call.setAttribute('aria-pressed',String(live&&!a.outcome))
      this.call.title=title+'　G'
    }
    if(!active)return
    // Read the optical axis so that the bearing remains correct in rear
    // view, over either shoulder, mid-orbit and in first person.
    const axis=w.camera.matrixWorld.elements
    const heading=bearing(-axis[8],-axis[10])
    const goal=route&&steerTo(route)
    const x=(live?a.destinationX:goal!.x)-a.x,z=(live?a.destinationZ:goal!.z)-a.z
    this.arc.style.transform='rotate('+turnGap(w.nav.releaseCourse()-heading).toFixed(4)+'rad)'
    this.needle.style.transform='rotate('+turnGap(bearing(x,z)-heading).toFixed(4)+'rad)'
    if(live)this.tracker.style.transform='rotate('+turnGap(bearing(a.beastX-a.x,a.beastZ-a.z)-heading).toFixed(4)+'rad)'
    if(!refresh)return
    this.hud.classList.toggle('sailing',!live)
    if(!live){
      label('#task',route!.title);label('#range',units(hypot(x,z)))
      const left=route!.left
      const closing=left!=null&&left<2.6
      const time=route!.bypass?'绕向入口　'+(left??0).toFixed(1)+' 秒':(route!.forming??0)>.21?'成浪还需　'+route!.forming!.toFixed(1)+' 秒':
        (closing?'即将合拢':'合拢前')+'　'+(left??0).toFixed(1)+' 秒'
      label('#pursuer',left!=null?time:
        explainArc?'箭头对准白弧时松开转向':device==='touch'?'轻点海图更改方向':device==='gamepad'?'按下左摇杆打开海图':'按 N 打开海图')
      this.hud.classList.remove('escaped','caught')
      this.hud.classList.toggle('close',closing)
      this.hud.dataset.count='0'
      return
    }
    const won=a.outcome>0,lost=a.outcome<0
    const status=won?'穿过月门':lost?'被灵兽追上':a.hunt===1?'前往'+islands[a.island].title:goalName(a)
    const distance=a.outcome?won?a.duration.toFixed(1)+' 秒':'':units(hypot(x,z))
    const retry=device==='touch'?'轻点灵兽图标再来':device==='gamepad'?'按 View 再来':'按 G 再来'
    const tone=a.charge>.65&&a.beastDistance<(coast?10:22)?'灵兽冲刺':a.mist>.5?'雾中灵兽':'深海灵兽'
    const detail=won?'成功脱身　·　'+retry:lost?retry:tone+'　'+units(a.beastDistance)
    label('#task',status);label('#range',distance);label('#pursuer',detail)
    this.hud.dataset.count=String(a.collection)
    this.hud.classList.toggle('caught',lost)
    this.hud.classList.toggle('escaped',won)
    this.hud.classList.toggle('close',!a.outcome&&a.threat>.54)
  }
  hint(w:SurfWorld,device:Device){
    const a=w.sim.state
    const pad=device==='gamepad',phone=device==='touch'
    const run=pad?'按住 RT 奔跑':phone?'按住奔跑':'按住 W 奔跑'
    const jump=pad?'按 A 跳开':phone?'轻点跳跃':'按空格跳开'
    if(a.hunt){
      if(a.outcome)return ''
      if(a.escape>.29)return '闪身躲过　·　'+a.evaded+' 次'
      if(a.threat>.69&&a.air<.12)return '急转或'+jump
      if(this.coast&&abs(a.speed)<.62&&a.time-this.inland>.52)return run+'，沿流光穿过海岛'
      if(a.hunt>1&&a.pulse>.46&&a.collection===3)return '潮光已集齐　·　跑进月门'
      if(a.hunt>1&&a.pulse>.46&&a.collection)return '拾起潮光　·　还剩一枚'
      if(this.coast&&this.inland&&a.time-this.inland<3.05&&!a.collection)return run+'，收集两枚潮光'
      if(a.duration<3.32&&!this.coast){
        return pad?'RT 加速　左摇杆朝箭头转向　RB 回望':
          phone?'按住加速，朝箭头方向转向上岸':'按住 W 加速　 A / D 朝箭头转向　 B 回望'
      }
      if(a.duration<6.8&&!this.coast)return '箭头对准白弧时，松开转向'
      return ''
    }
    if(this.coast&&this.inland&&a.time-this.inland<4.1)return run+'，冲进海里就能重新上板'
    return ''
  }
}
