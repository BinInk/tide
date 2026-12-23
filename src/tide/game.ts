import { Dressing } from '../hero/dressing'
import { Speedometer, ridingHint } from '../rush/meter'
import { Atlas } from '../cove/atlas'
import { Compass } from '../cove/compass'
import { SurfWorld } from '../levels/surf'
import { Input, type Receiver } from '../core/input'
import { SeaTour } from '../sea/tour'
import { Screen } from '../core/screen'
import { Ticker, TICK, clamp, damp } from '../core/math'
import type { Quality } from '../core/catalog'
import { Moment } from '../core/moment'
import { TideSound, TideMixer, loadTracks } from './music'
import { read, remember, lights, themes, options, guide, pause, summary, type Modal } from './menus'
import { $, all, label } from '../ui/menu'
import { icon, applyIcons } from '../ui/icons'

type Mode='closet'|'loading'|'menu'|'playing'|'photo'|Modal
const modal=['pause','guide','settings','finish','chart']
const canvas=$<HTMLCanvasElement>('#world')
const root=$('#game')
const panel=$('#panel')
const backdrop=$('#modal')
const mobile=matchMedia('(pointer:coarse)').matches
const hint=$('#hint')
const rewind=$<HTMLInputElement>('#rewind')
const replay=$<HTMLButtonElement>('#replay')
const fullscreen=()=>document.fullscreenElement
// A shared free-surf link can revisit the weather from a recording.
// No controls, view settings or progress are read from the URL.
const seaParam=new URLSearchParams(location.search).get('sea')
const sharedSea=seaParam&&/^\d{1,10}$/.test(seaParam)&&Number(seaParam)<4294967296?Number(seaParam):undefined
const prevFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))

class Tide implements Receiver{
  readonly settings=read()
  readonly audio=new TideSound(this.settings)
  readonly input=new Input(this)
  readonly timer=new Ticker()
  readonly moment=new Moment()
  readonly screen=new Screen(canvas,this.settings,true)
  readonly world=new SurfWorld({moment:this.moment,renderer:this.screen.renderer,settings:this.settings,fx:this.audio})
  mode:Mode='loading'
  isTouch=mobile
  private last=0
  private time=0
  private readonly atlas=new Atlas()
  private readonly compass=new Compass(root)
  private readonly meter=new Speedometer(root)
  private practice=false
  private practiceSeed=0
  private touring=false
  private pilot=new SeaTour()
  private jump=false
  private idle=0
  private readAt=0
  private dressing?:Dressing
  private saving=false
  private playback=-1
  private changed=false
  private notice=0
  private routeHintUntil=0
  private source:Mode='menu'
  private previous:Mode='playing'
  private padActive=false
  private readonly fader=matchMedia('(prefers-reduced-motion:reduce)')
  private readonly frame=(time:number)=>{
    const dt=this.last?clamp(.001*(time-this.last),0,.1):0
    this.last=time
    this.input.controller(dt)
    if(document.hidden){
      this.last=0
    }else if(this.mode==='playing'||this.mode==='menu'){
      const {world:w,moment:m,screen,input,settings:s}=this
      const riding=this.mode==='playing'
      if(w.previewLight>=0){
        const target=Number(s.light==='moonlight')
        const next=damp(w.previewLight,target,4.1,dt)
        w.previewLight=Math.abs(next-target)<.0004?(riding?-1:target):next
      }
      const live=riding&&!w.stats.ending
      if(live&&this.touring&&input.commanded)this.takeControl()
      const line=live&&this.touring?this.pilot.sample(w.sim.state):null
      if(line){
        this.jump||=line.jump
        w.view=line.view
      }
      const elapsed=riding?m.step(dt,live&&(line?.slow??input.slow),live?(line?.look??input.glance):0):dt*(this.fader.matches?.075:.318)
      this.audio.focus=m.amount
      const alpha=this.timer.advance(elapsed,()=>{
        if(line){
          line.jump=this.jump
          w.advance(TICK,line)
          this.jump=false
        }else if(riding)w.advance(TICK,input.sample())
        else w.float(TICK)
      })
      w.present(alpha,dt)
      if(riding)w.remember(dt)
      screen.adjust(dt,w)
      screen.draw(w)
      if(riding){
        this.time+=dt
        this.hud(dt)
        if(w.stats.complete)this.open('finish')
      }
    }else if(this.mode==='closet'){
      this.dressing!.draw(dt)
      this.screen.draw(this.world)
    }else if(!this.saving){
      if(this.mode==='photo'&&this.playback>=0)this.review(dt)
      if(this.changed){
        this.screen.draw(this.world)
        this.changed=false
      }
    }
    requestAnimationFrame(this.frame)
  }
  async load(){
    applyIcons()
    this.changeTouch(mobile)
    this.reflect()
    this.theme()
    this.bind()
    await prevFrame()
    await this.world.enter()
    this.setShore()
    await this.screen.prime(this.world)
    this.world.prepareCoast()
    this.screen.draw(this.world)
    await document.fonts.ready
    this.switch('menu')
    requestAnimationFrame(this.frame)
  }
  private setShore(){
    const w=this.world
    this.timer.reset()
    this.moment.reset()
    w.reset()
    w.gates.reset(this.settings.light)
    w.previewLight=Number(this.settings.light==='moonlight')
    for(let i=0;i<86;i++)w.float(TICK)
    w.present(1,2)
    this.changed=true
  }
  private takeControl(){
    this.world.nav.release()
    this.touring=false;this.jump=false
    this.idle=this.readAt=0
    root.classList.remove('touring','quiet')
    hint.classList.remove('show')
  }
  private setOff(fromShore:boolean,tour=false,chase=false,practice=false,repeat=false){
    this.practice=practice&&this.settings.surges
    const shared=!this.practice&&!tour&&!chase?sharedSea:undefined
    const seed=this.practice&&repeat?this.practiceSeed:shared??Math.floor(Math.random()*4294967296)
    if(this.practice)this.practiceSeed=seed
    this.touring=tour;this.pilot=new SeaTour();this.jump=false
    root.classList.toggle('touring',tour)
    if(!fromShore)this.setShore()
    this.time=this.readAt=this.idle=this.routeHintUntil=0
    this.audio.focus=0
    this.atlas.reset()
    this.compass.reset()
    this.meter.reset()
    this.compass.view(this.world)
    this.world.sim.launch()
    this.world.nav.flow.start(seed,this.settings.surges,this.practice)
    this.world.nav.release()
    this.world.gates.reset(this.settings.light)
    this.timer.reset()
    this.screen.begin()
    this.switch('playing')
    this.audio.begin()
    if(chase)this.world.nav.toggle(true)
  }
  private hud(dt:number){
    this.idle+=dt
    if((!this.isTouch||this.touring)&&this.idle>2.22)root.classList.add('quiet')
    const device=this.padActive?'gamepad':this.isTouch?'touch':'keyboard'
    if(this.time>=this.readAt||this.world.sim.state.outcome>0){
      const a=this.world.sim.state
      const visit=this.atlas.tick(a)
      if(visit&&!a.hunt&&this.settings.hints)this.say(visit,2120)
    }
    this.compass.draw(this.world,device,this.time>=this.readAt,this.atlas.route,this.settings.hints&&this.time<this.routeHintUntil)
    if(this.time<this.readAt)return
    this.readAt=this.time+(this.world.sim.state.freestyle?.023:this.world.sim.state.locked||this.world.sim.state.touchdown?.047:.094)
    const {stats:u,sim:{state:a}}=this.world
    this.meter.draw(a,u,this.settings.stats,this.settings.hints)
    const seek=$('#seekWave')
    seek.hidden=!(this.isTouch&&a.ocean>0&&!a.hunt&&!a.locked&&!a.whitewater&&!a.freestyle)
    const seeking=this.atlas.following
    seek.setAttribute('aria-pressed',String(seeking))
    label('#seekWave .verb',this.atlas.waiting?'等浪中':seeking?'取消':'寻浪')
    const moving=!!(a.locked||a.freestyle)
    const next=this.world.nav.rear?undefined:this.atlas.next
    const instruction=moving?ridingHint(a,device,next):this.atlas.waiting?(this.isTouch?'正在寻找能赶上的浪口':'正在寻找下一道浪　再按 J 取消'):
      this.atlas.route?.bypass?'跟箭头绕开浪尾，再顺着卷向切入':
      this.world.nav.rear||this.atlas.route&&!a.opposed?null:ridingHint(a,device,next)
    let text=''
    if(this.settings.hints){
      if(this.touring){
        if(this.time>.74&&this.time<4.3)text=this.isTouch?'轻触海面，接手冲浪':this.padActive?'拨动左摇杆，接手冲浪':'按方向键或拖动海面，随时接手'
      }else if(a.hunt&&(!moving||a.outcome)||a.land>.5){
        text=this.compass.hint(this.world,device)
      }else if(instruction!==null){
        text=instruction
      }else if(this.time>.88&&this.time<6.54&&!this.atlas.route&&!a.picked){
        text=this.padActive?'左摇杆转向　RT 加速　A 腾跃　View 追逐':this.isTouch?'按住左右转向，可绕岛、掉头或冲上沙滩':'A / D 持续转向　 W / S 加减速　 空格腾跃　 G 召唤灵兽'
      }else if(this.time>7.31&&this.time<11.45&&!this.atlas.route&&!a.air){
        text=this.padActive?'按下左摇杆打开海图':this.isTouch?'打开海图，点海面或岛屿标出方向':'N 查看海图　 B 回望　 C 切换视角　 Shift 慢动作'
      }else if(!a.ocean&&this.settings.light==='passage'&&a.s>176&&a.s<220&&Math.abs(a.u)<9&&Math.cos(a.keel)>.7){
        text='贴着浪壁穿过光圈，或向左绕开'
      }
    }
    if(text&&hint.textContent!==text){
      const breakAt=text.endsWith(' 飞出')?text.indexOf('　'):-1
      if(breakAt<0)hint.textContent=text
      else{
        const action=document.createElement('strong')
        action.textContent=text.slice(breakAt+1)
        hint.replaceChildren(text.slice(0,breakAt+1),action)
      }
    }
    hint.classList.toggle('show',!!text)
  }
  private switch(mode:Mode){
    this.input.clear(this.practice&&mode==='playing'&&this.mode==='playing')
    this.mode=mode
    this.last=this.idle=0
    root.dataset.mode=mode
    root.classList.remove('quiet')
    hint.classList.remove('show')
    $('#notice').classList.remove('show')
    backdrop.hidden=!modal.includes(mode)
    $('#home').inert=mode!=='menu'
    $('#ride').inert=mode!=='playing'
    $('#studio').inert=mode!=='photo'
    $('#top').inert=mode!=='menu'&&mode!=='playing'
    if(backdrop.hidden)(document.activeElement as HTMLElement|null)?.blur()
    this.changed=true
  }
  private open(which:Modal){
    if(this.mode==='playing')this.audio.pause()
    if(which==='guide'||which==='settings'||which==='chart')this.source=this.mode
    this.switch(which)
    if(which==='chart'){
      this.atlas.open(panel,this.world.sim.state,this.settings.light==='passage')
      panel.scrollTop=0;panel.focus({preventScroll:true})
      return
    }
    const content=which==='guide'?guide(this.settings,this.padActive?'gamepad':this.isTouch?'touch':'keyboard',this.source==='menu'):
      which==='settings'?options(this.settings):which==='pause'?pause(!!this.world.sim.state.hunt&&!this.world.sim.state.outcome,this.world.sim.state.land>.5,!this.world.stats.ending,
        this.world.sim.state.picked,this.world.sim.state.laps,this.world.stats.best,
        this.world.sim.state.bestStreak,this.world.sim.state.airTotal,this.world.sim.state,this.practice&&this.settings.surges):
      summary(this.world.stats,this.world.gates.crosses,this.settings.light==='passage')
    panel.innerHTML=content
    this.sizeLabel()
    panel.scrollTop=0
    panel.focus({preventScroll:true})
  }
  private back(){
    if(this.mode==='closet'){
      this.dressing!.close()
      this.switch('menu')
      return
    }
    if(this.mode==='finish'){this.command('home');return}
    if(this.mode==='playing'){this.open('pause');return}
    if(this.mode==='menu'||this.mode==='loading'||this.saving)return
    let target:Mode='playing'
    if(this.mode==='photo'){
      this.playBack(false)
      this.world.setPhoto(false)
      target=this.previous
    }else if(this.mode!=='pause')target=this.source
    if(target==='pause'||target==='finish')this.open(target)
    else{
      this.switch(target)
      if(target==='playing')this.audio.resume()
    }
  }
  private theme(step=0){
    const s=this.settings
    s.light=lights[(lights.indexOf(s.light)+step+lights.length)%lights.length]
    const [a,b]=themes[s.light]
    root.dataset.light=s.light
    label('#theme',a);label('#themeTip',b)
    if(step){
      this.world.gates.reset(s.light)
      remember(s)
    }
  }
  private reflect(){
    const {settings:s}=this
    root.classList.toggle('stats',s.stats)
    $('#lesson').hidden=!s.surges
    const button=$('[data-action="mute"]')
    button.innerHTML=icon(s.sound?'sound':'mute')
    const title=s.sound?'静音':'开启声音'
    button.setAttribute('aria-label',title)
    button.title=title+'  M'
    const full=$('[data-action="fullscreen"]')
    full.hidden=!document.fullscreenEnabled
    full.innerHTML=icon(fullscreen()?'exit':'full')
    full.title=fullscreen()?'退出全屏  F':'全屏  F'
    full.setAttribute('aria-label',fullscreen()?'退出全屏':'全屏')
    const toggle=$<HTMLInputElement>('input[name="sound"]')
    if(toggle)toggle.checked=s.sound
  }
  private sizeLabel(){
    if(this.mode!=='settings')return
    label('#resolution',canvas.width+' × '+canvas.height)
    for(const b of all('[data-quality]'))b.setAttribute('aria-pressed',String(b.dataset.quality===this.settings.quality))
  }
  private resize(){
    this.screen.begin()
    this.screen.resize(this.mode==='loading'?undefined:this.world)
    this.changed=true;this.sizeLabel()
    if(this.mode==='photo')this.orbit(0,0,1)
    if(this.mode==='chart')this.atlas.draw(panel,this.world.sim.state,this.settings.light==='passage')
  }
  private say(text:string,t=1690){
    const el=$('#notice')
    el.textContent=text
    el.classList.add('show')
    clearTimeout(this.notice)
    this.notice=window.setTimeout(()=>el.classList.remove('show'),t)
  }
  private async save(){
    if(this.saving)return
    this.playBack(false)
    this.saving=true
    const shutter=$<HTMLButtonElement>('[data-action="save"]')
    shutter.disabled=true
    try{
      await this.screen.save(this.world)
      this.say('高清照片已导出')
    }catch{
      this.say('照片保存失败，请稍后再试')
    }finally{
      this.saving=false;shutter.disabled=false
    }
  }
  private async fullscreen(){
    try{
      if(fullscreen())await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{this.say('浏览器未能切换全屏')}
  }
  private playBack(play:boolean){
    const recent=this.world.recent
    if((this.playback>=0)===play||play&&recent.count<3)return
    if(play){
      const start=rewind.valueAsNumber>=recent.count-1?0:rewind.valueAsNumber
      this.playback=recent.get(start).at
      this.seek(start,true)
    }else this.playback=-1
    replay.setAttribute('aria-pressed',String(play))
    replay.setAttribute('aria-label',play?'暂停回看':'播放回看')
    $('span',replay).innerHTML=icon(play?'pause':'play')
  }
  private review(dt:number){
    const recent=this.world.recent
    const i=recent.nearest(this.playback+=dt)
    if(i!==rewind.valueAsNumber)this.seek(i,true)
    if(i===recent.count-1)this.playBack(false)
  }
  private seek(index:number,playing=false){
    if(this.mode!=='photo'||this.saving)return
    if(!playing)this.playBack(false)
    const {recent}=this.world
    const end=recent.count-1
    if(end<0)return
    const i=clamp(index,0,end)
    this.world.seekPhoto(i)
    rewind.value=String(i)
    this.showTime(i)
    this.changed=true
  }
  private showTime(index:number){
    const {recent}=this.world
    const end=recent.count-1
    const ago=recent.get(end).at-recent.get(index).at
    label('#now',index===end?'此刻':'−'+ago.toFixed(2)+' 秒')
    rewind.setAttribute('aria-valuetext',index===end?'此刻':ago.toFixed(2)+' 秒前')
  }
  private bind(){
    rewind.addEventListener('input',()=>this.seek(rewind.valueAsNumber))
    // A short tap can begin and end between two rendered frames.
    canvas.addEventListener('pointerdown',()=>{
      if(this.mode==='playing'&&this.touring)this.takeControl()
    })
    document.addEventListener('click',e=>{
      const node=e.target as Element
      if(node===backdrop&&this.mode!=='finish'){this.back();return}
      const b=node.closest<HTMLButtonElement>('button')
      if(!b)return
      if(b.dataset.action)this.command(b.dataset.action)
      if(b.dataset.quality){
        this.settings.quality=b.dataset.quality as Quality
        remember(this.settings)
        this.resize()
      }
    })
    panel.addEventListener('input',e=>{
      const input=e.target as HTMLInputElement
      const s=this.settings
      const k=input.name
      if(k==='effects'||k==='score'){
        s[k]=input.valueAsNumber/100
        input.nextElementSibling!.textContent=input.value+'%'
      }else if(k==='stats'){
        s.stats=input.checked
        this.meter.toggle(s.stats)
      }else if(k==='steady'||k==='hints'||k==='sound'||k==='surges')s[k]=input.checked
      remember(s)
      this.reflect()
      this.audio.apply()
    })
    document.addEventListener('pointermove',()=>{
      if(this.mode==='playing'){
        this.idle=0
        root.classList.remove('quiet')
      }
    })
    document.addEventListener('fullscreenchange',()=>{this.reflect();this.resize()})
    const loseFocus=()=>{
      this.playBack(false)
      if(this.mode==='playing')this.open('pause')
      this.input.clear()
      this.last=0
    }
    window.addEventListener('blur',loseFocus)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus()})
    window.addEventListener('resize',()=>this.resize())
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();loseFocus()
      this.say('正在恢复画面，请稍候',10000)
    })
    canvas.addEventListener('webglcontextrestored',()=>{this.resize();this.say('画面已恢复')})
  }
  awaken(){
    if(this.mode==='playing'&&this.settings.sound)this.audio.wake()
  }
  changeTouch(on:boolean){
    this.isTouch=on
    root.classList.toggle('touch',on)
  }
  orbit(dx:number,dy:number,zoom:number){
    if(this.mode!=='photo'||this.saving)return
    this.world.orbit(dx,dy,zoom)
    this.changed=true
  }
  command(act:string){
    const mode=this.mode
    if(mode==='loading'||this.saving)return
    if(act==='closet'&&mode==='menu'){
      this.dressing??=new Dressing(this.world)
      this.switch('closet')
      this.dressing.open()
      return
    }
    if(act==='wear'&&mode==='closet'){
      const saved=this.dressing!.close(true)
      this.switch('menu')
      this.say(saved?'已换好，出发吧':'已换好，仅本次生效',1600)
      return
    }
    if(act==='mute'){
      this.settings.sound=!this.settings.sound
      remember(this.settings);this.reflect()
      this.audio.apply()
      return
    }
    if(act==='fullscreen'){void this.fullscreen();return}
    if(act==='back'||act==='pause'){this.back();return}
    if((act==='practice'||act==='lesson')&&this.settings.surges&&
       (mode==='menu'||mode==='guide'&&this.source==='menu'||mode==='pause'&&this.practice)){
      // Warm up at the same time on every attempt, independently of
      // how long the opening shot was on screen.
      this.setOff(false,false,false,true)
      this.say(this.isTouch||this.padActive?'直行迎浪　入浪后向浪壁侧转向':'W 直行迎浪　Shift 慢放　R 重试',2040)
      return
    }
    if((act==='start'||act==='tour'||act==='chase')&&mode==='menu'){
      this.setOff(true,act==='tour',act==='chase');return
    }
    if((act==='chase'||act==='summon')&&(mode==='playing'||mode==='pause')&&!this.world.stats.ending){
      if(mode==='pause')this.back()
      if(this.touring)this.takeControl()
      this.world.nav.toggle()
      this.readAt=0
      if(!this.world.sim.state.hunt)this.say('回到自由冲浪',1200)
      return
    }
    if(act==='restart'&&(mode==='finish'||mode==='pause'||mode==='playing'&&this.practice&&!this.world.sim.state.hunt)){
      this.setOff(false,this.touring,!!this.world.sim.state.hunt,this.practice,true)
      if(this.practice)this.say('再试同一道浪',1120)
      return
    }
    if(act==='home'&&(mode==='finish'||mode==='pause')){
      this.takeControl()
      this.setShore()
      this.switch('menu')
      return
    }
    if((act==='next'||act==='previous')&&mode==='menu'){this.theme(act==='next'?1:-1);return}
    if((act==='settings'||act==='guide')&&['menu','playing','pause'].includes(mode)){this.open(act);return}
    if((act==='find'||act==='seek')&&mode==='playing'){
      const a=this.world.sim.state
      if(!a.hunt&&a.ocean>0&&(this.atlas.following||!a.locked&&!a.whitewater)){
        if(this.touring)this.takeControl()
        const message=this.atlas.seek(a)
        this.readAt=0;this.routeHintUntil=0
        if(message)this.say(message,1420)
      }
      return
    }
    if(act==='chart'&&(mode==='playing'||mode==='pause')&&!this.world.stats.ending){
      this.open('chart');return
    }
    if(mode==='chart'){
      if(act==='chart')this.back()
      if(act==='find')this.atlas.nextWave(this.world.sim.state)
      if(act.startsWith('mark-'))this.atlas.choose(Number(act.slice(5)),this.world.sim.state)
      if(act==='sail'||act==='unmark'){
        if(this.touring)this.takeControl()
        if(act==='sail')this.atlas.sail()
        else this.atlas.reset()
        this.source='playing'
        this.back()
        this.readAt=0
        this.routeHintUntil=act==='sail'?this.time+4.15:0
        // Commit a replacement label and bearing on the same frame as
        // the chart closes, even when the previous course is still active.
        this.hud(0)
      }
      return
    }
    if(mode==='photo'){
      if(act==='portrait'){
        const face=this.world.frameFace()
        $('[data-action="portrait"]').setAttribute('aria-pressed',String(face))
        this.changed=true
      }
      if(act==='replay')this.playBack(this.playback<0)
      if(act==='now')this.seek(this.world.recent.count-1)
      if(act==='previous'||act==='next')this.seek(rewind.valueAsNumber+(act==='next'?1:-1))
      if(act==='photo')this.back()
      if(act==='save')void this.save()
      if(act==='in'||act==='out')this.orbit(0,0,act==='out'?1.22:1/1.22)
      return
    }
    if(act==='photo'&&(mode==='playing'||mode==='finish'||mode==='pause')){
      this.previous=mode
      if(mode==='playing')this.audio.pause()
      this.world.setPhoto(true)
      $('[data-action="portrait"]').setAttribute('aria-pressed','false')
      const end=this.world.recent.count-1
      $('#history').hidden=end<2
      rewind.max=String(end)
      rewind.value=String(end)
      this.showTime(end)
      this.switch('photo')
      return
    }
    if(mode!=='playing')return
    if(act==='rear'&&!this.world.stats.ending){
      if(this.touring)this.takeControl()
      this.world.nav.rear=!this.world.nav.rear
      this.compass.view(this.world)
    }
    if(act==='view'&&!this.world.stats.ending){
      if(this.touring)this.takeControl()
      this.world.view=(this.world.view+1)%this.world.views.length
      this.say(this.world.views[this.world.view],990)
    }
    if(act==='hud'){
      this.settings.stats=!this.settings.stats
      this.meter.toggle(this.settings.stats)
      this.reflect()
      remember(this.settings)
    }
  }
  private focus(step:number){
    const list=all<HTMLButtonElement|HTMLInputElement>('button:not([disabled]), input',panel)
    const i=list.indexOf(document.activeElement as HTMLButtonElement)
    list[i<0?(step>0?0:list.length-1):(i+step+list.length)%list.length]?.focus()
  }
  padPress(action:string){
    this.padActive=true
    if(action==='ok'){
      if(this.mode==='menu')this.command('start')
      else if(this.mode==='photo')this.command('save')
      else if(panel.contains(document.activeElement)&&document.activeElement!==panel)(document.activeElement as HTMLElement).click()
      else if(this.mode==='finish')this.command('restart')
      else this.back()
    }else if((action==='up'||action==='down'||action==='next'||action==='previous')&&modal.includes(this.mode)){
      const field=document.activeElement
      const delta=action==='up'||action==='previous'?-1:1
      if(field instanceof HTMLInputElement&&field.type==='range'&&(action==='previous'||action==='next')){
        field.valueAsNumber+=delta*5
        field.dispatchEvent(new Event('input',{bubbles:true}))
      }else this.focus(delta)
    }else if(action==='chase'&&this.mode==='photo')this.command('replay')
    else if(action==='camera'&&this.mode==='photo')this.command('portrait')
    else if(action==='camera'&&this.mode==='menu')this.command('tour')
    else this.command(action==='camera'?'view':action)
  }
  keyboard(code:string,e:KeyboardEvent){
    this.padActive=false
    const mode=this.mode
    if(mode==='loading')return false
    if(code==='Tab'&&modal.includes(mode)){this.focus(e.shiftKey?-1:1);return true}
    if(code==='Escape'){this.back();return true}
    if(mode==='photo'&&code==='Space'){this.command('save');return true}
    if((code==='Space'||code==='Enter')&&e.target instanceof HTMLButtonElement)return false
    if(mode==='photo'){
      if(code==='KeyK'){this.command('replay');return true}
      if(code==='KeyV'){this.command('portrait');return true}
      if(code==='ArrowLeft'||code==='ArrowRight'){
        this.seek(rewind.valueAsNumber+(code==='ArrowRight'?1:-1)*(e.shiftKey?10:1))
        return true
      }
      if(code==='Home'||code==='End'){
        this.seek(code==='Home'?0:this.world.recent.count-1)
        return true
      }
    }
    if(e.target instanceof HTMLInputElement&&e.target!==rewind&&code!=='KeyM')return false
    if(mode==='menu'&&code==='KeyL'){this.command('practice');return true}
    if(mode==='menu'&&code==='KeyT'){this.command('tour');return true}
    if(mode==='menu'&&(code==='Space'||code==='Enter')){this.command('start');return true}
    if(mode==='menu'&&(code==='ArrowRight'||code==='ArrowLeft')){this.theme(code==='ArrowRight'?1:-1);return true}
    if((mode==='finish'||mode==='pause')&&code==='Enter'){
      this.command(mode==='finish'?'restart':'back')
      return true
    }
    if(mode==='photo'&&code==='Enter'){this.command('save');return true}
    const action=({KeyJ:'find',KeyN:'chart',KeyG:'chase',KeyB:'rear',KeyC:'view',KeyP:'photo',KeyF:'fullscreen',KeyM:'mute',KeyH:'hud',KeyI:'guide',KeyR:'restart'} as Record<string,string>)[code]
    if(action){this.command(action);return true}
    return false
  }
}

function fail(error:unknown){
  console.error(error)
  const loader=$('#loader')
  root.dataset.mode='loading'
  loader.classList.add('error')
  loader.innerHTML='<span>暂时无法绘制海面。请启用硬件加速，再用支持 WebGL 2 的浏览器打开。</span><button class="mainButton">重新载入</button>'
  $('button',loader).onclick=()=>location.reload()
}
try{
  const game=new Tide()
  if(__DEV__)Object.assign(window,{tide:game,studio:{TideMixer,loadTracks}})
  void game.load().catch(fail)
}catch(error){fail(error)}
