import type { Settings } from '../core/catalog'
import type { Cue, Effects, Encounter, RushCue } from '../core/game'
import { clamp } from '../core/math'

export async function loadTracks(ctx:BaseAudioContext){
  async function master(key:string){
    const res=await fetch(ASSETS[key+'.mp3']??'art/sound/'+key+'.mp3')
    if(!res.ok)throw Error('无法读取声音文件 '+key)
    return ctx.decodeAudioData(await res.arrayBuffer())
  }
  const [music,ocean,halo,spirit,steps,rush]=await Promise.all(['dusk','break','halo','spirit','steps','rush'].map(master))
  return {music,ocean,halo,spirit,steps,rush}
}
type Tracks=Awaited<ReturnType<typeof loadTracks>>
const toward=(param:AudioParam,v:number,time:number,k:number)=>param.setTargetAtTime(v,time,k)

// Identical mixer for the interactive build and the exported preview.
// The instrument and ocean masters have room for movement and natural
// dynamics. None of the action accents uses synthesized white noise.
export class TideMixer {
  private music:GainNode
  private ambience:GainNode
  private master:GainNode
  private shore:GainNode
  private surf:BiquadFilterNode
  private echo:GainNode
  private band:BiquadFilterNode
  private pan?:StereoPannerNode
  private last:{[key:string]:number}={}
  private feet=0
  private moveAt=-1
  private now=-1
  private state=false
  private serial=0
  private level=0
  private speed=0
  private voices:AudioBufferSourceNode[]=[]
  constructor(private ctx:BaseAudioContext,private settings:Settings,private clips:Tracks){
    this.master=ctx.createGain()
    this.master.gain.value=0
    this.master.connect(ctx.destination)
    this.music=ctx.createGain()
    this.music.connect(this.master)
    this.ambience=ctx.createGain()
    this.ambience.connect(this.master)
    this.surf=ctx.createBiquadFilter()
    this.surf.type='lowpass';this.surf.frequency.value=2170;this.surf.Q.value=-2.1
    this.shore=ctx.createGain();this.shore.gain.value=.49
    this.shore.connect(this.surf)
    if(ctx.createStereoPanner){
      this.pan=ctx.createStereoPanner()
      this.surf.connect(this.pan).connect(this.ambience)
    }else this.surf.connect(this.ambience)
    this.echo=ctx.createGain();this.echo.gain.value=.32;this.echo.connect(this.music)
    this.band=ctx.createBiquadFilter();this.band.type='lowpass'
    this.band.frequency.value=2450;this.band.Q.value=-3
    this.band.connect(this.ambience)
  }
  // A caller preparing an OfflineAudioContext can supply its own clock.
  setTime(seconds:number){this.now=seconds}
  private get t(){return this.now<0?this.ctx.currentTime:this.now}
  apply(){
    const o=this.settings,t=this.t
    const running=this.state&&o.sound
    const output=this.master.gain
    output.cancelScheduledValues(t)
    toward(output,running?.914:0,t,running?.159:.037)
    if(!running)output.setValueAtTime(0,t+.29)
    toward(this.music.gain,o.music?o.score:0,t,.057)
    toward(this.ambience.gain,o.effects,t,.048)
  }
  private loop(buffer:AudioBuffer,to:AudioNode,start:number){
    const source=this.ctx.createBufferSource()
    source.buffer=buffer;source.loop=true;source.loopEnd=buffer.duration
    source.connect(to)
    source.start(start)
    this.voices.push(source)
  }
  begin(){
    this.state=true
    const t=this.t
    this.last={};this.serial=this.feet=0;this.moveAt=-1
    for(const src of this.voices)src.stop(t)
    this.voices.length=0
    this.loop(this.clips.music,this.music,t+.013)
    this.loop(this.clips.ocean,this.shore,t+.003)
    this.apply()
  }
  pause(){this.state=false;this.apply()}
  resume(){this.state=true;this.apply()}
  motion(speed:number,lean:number,air:number,curl:number,focus:number,inland=0){
    if(!this.state)return
    const t=this.t
    if(t-this.moveAt<.032)return
    this.moveAt=t
    const energy=clamp(.74*speed+.46*lean)
    this.level=curl
    this.speed=speed
    const water=.331+.176*energy+.084*curl-.224*air
    toward(this.shore.gain,water*(1-.193*focus)*(1-.66*inland),t,.189)
    toward(this.surf.frequency,Math.max(644,2310+577*energy-1280*curl-411*air-613*focus),t,.226)
    if(this.pan)toward(this.pan.pan,.117*curl+.066*lean,t,.177)
  }
  // Music and world sound have independent buses. The call and footsteps
  // stay with the sea, while collected notes belong to the score.
  encounter(event:Encounter){
    if(!this.state||!this.settings.sound)return
    const t=this.t
    const bank={breach:[0,6,.884],first:[6,4,.516],second:[10,4,.542],open:[14,6,.596],mist:[20,5,.679],caught:[25,5,.681]}
    const [start,span,gain]=bank[event]
    if(t-(this.last[event]??-100)<span*.731)return
    this.last[event]=t
    const voice=event==='breach'||event==='mist'||event==='caught'
    const node=this.ctx.createBufferSource()
    node.buffer=this.clips.spirit
    const level=this.ctx.createGain()
    level.gain.value=gain
    node.connect(level).connect(voice?this.ambience:this.music)
    node.start(t,start,span-.01)
    node.onended=()=>{node.disconnect();level.disconnect()}
  }
  // Keep the two soft, pitched replies on the score bus. As the board
  // rolls, the low surf first lifts on one ear and falls on the other.
  rush(cue:RushCue,side:number){
    if(!this.state||!this.settings.sound)return
    const t=this.t
    if(t-(this.last[cue]??-5)<.38)return
    this.last[cue]=t
    const clips={feather:[0,3,.56,.129],rise:[3,2.5,.38,.429],
      dive:[5.5,2,.317,-.514],release:[7.5,3.5,.484,-.091]}
    const [offset,span,weight,angle]=clips[cue]
    const node=this.ctx.createBufferSource()
    node.buffer=this.clips.rush
    const level=this.ctx.createGain()
    const channel=cue==='rise'||cue==='dive'?this.ambience:this.music
    const pan=this.ctx.createStereoPanner?.()
    node.connect(level)
    if(pan){
      pan.pan.setValueAtTime(angle*side,t)
      toward(pan.pan,0,t+.172,.452)
      level.connect(pan).connect(channel)
    }else level.connect(channel)
    level.gain.value=weight
    node.start(t,offset,span-.012)
    node.onended=()=>{node.disconnect();level.disconnect();pan?.disconnect()}
  }
  step(power:number,shore:number){
    if(!this.state||!this.settings.sound||this.settings.effects<=0)return
    const t=this.t
    if(t-(this.last.step??-1)<.118)return
    this.last.step=t
    const id=this.feet++,sand=clamp(1-shore*.094)
    const step=this.ctx.createBufferSource()
    step.buffer=this.clips.steps
    const gain=this.ctx.createGain()
    gain.gain.value=(.107+.09*sand)*power
    step.playbackRate.value=.882+.079*sand+.064*Math.sin(4.169*id)
    step.connect(gain).connect(this.band)
    step.start(t,[0,.5,2,1.5,1,2.5,1,1.5,0,2.5,2,.5][id%12],.41)
    step.onended=()=>{step.disconnect();gain.disconnect()}
  }
  cross(){
    if(!this.state||!this.settings.sound||!this.settings.music)return
    const t=this.t
    const src=this.ctx.createBufferSource()
    src.buffer=this.clips.halo;src.connect(this.echo);src.start(t)
    src.onended=()=>src.disconnect()
  }
  trigger(cue:Cue,strength=1){
    if(!this.state||!this.settings.sound||this.settings.effects<=0)return
    const t=this.t
    if(cue==='chain'){
      if(t-(this.last.chain??-10)<1.21)return
      this.last.chain=t
      // A short, quiet fifth above the existing wind chime. Fade it back
      // into the score before the sound of the following breaker.
      const note=this.ctx.createBufferSource(),envelope=this.ctx.createGain()
      note.buffer=this.clips.rush
      note.playbackRate.value=1.5
      note.connect(envelope).connect(this.music)
      envelope.gain.setValueAtTime(0,t)
      envelope.gain.linearRampToValueAtTime(.47*strength,t+.106)
      envelope.gain.setTargetAtTime(0,t+.39,.29)
      envelope.gain.linearRampToValueAtTime(0,t+1.79)
      note.start(t,0,2.83)
      note.onended=()=>{note.disconnect();envelope.disconnect()}
      return
    }
    if(t-(this.last[cue]??-10)<.53)return
    this.last[cue]=t
    const amount=cue==='turn'?.23:cue==='landing'?.447:cue==='jump'?.136:cue==='barrel'?.201:0
    if(!amount)return
    const take=this.ctx.createBufferSource()
    const gain=this.ctx.createGain()
    const span=cue==='barrel'?2.273:cue==='landing'?1.318:.863
    take.buffer=this.clips.ocean
    take.playbackRate.value=.84+.126*this.speed-.109*this.level
    const offsets=[4.14,18.25,21.98,34.47,10.28,40.91]
    take.connect(gain).connect(this.band)
    gain.gain.setValueAtTime(0,t)
    const attack=cue==='landing'?.089:span*.28
    gain.gain.linearRampToValueAtTime(amount*strength,t+attack)
    gain.gain.setTargetAtTime(0,t+attack,span*.176)
    gain.gain.setValueAtTime(0,t+span)
    take.start(t,offsets[this.serial++%offsets.length])
    take.stop(t+span+.01)
    take.onended=()=>{take.disconnect();gain.disconnect()}
  }
}

export class TideSound implements Effects {
  ctx?:AudioContext
  private play?:TideMixer
  private ready?:Promise<void>
  private started=false
  private paused=true
  private ticket=0
  private intro?:Encounter
  focus=0
  constructor(readonly settings:Settings){}
  wake(){
    if(!this.ctx){
      try{this.ctx=new AudioContext({latencyHint:'interactive'})}
      catch{return}
    }
    const ctx=this.ctx
    if(ctx.state!=='running')void ctx.resume().catch(()=>{})
    if(!this.ready)this.ready=loadTracks(ctx).then(tracks=>{
      this.play=new TideMixer(ctx,this.settings,tracks)
      if(this.started){
        this.play.begin();if(this.paused)this.play.pause()
        if(this.intro)this.play.encounter(this.intro)
        this.intro=undefined
      }
    }).catch(error=>{
      console.warn('声音加载未完成',error)
      this.ready=undefined
    })
  }
  get loaded(){return !!this.play}
  get pending(){return this.ready}
  apply(){
    if(this.settings.sound&&!this.paused)this.wake()
    this.play?.apply()
  }
  begin(){
    this.ticket++
    this.intro=undefined
    this.started=true;this.paused=false;this.wake();this.play?.begin()
  }
  pause(){
    this.paused=true
    const ticket=++this.ticket
    this.play?.pause()
    window.setTimeout(()=>{
      if(ticket===this.ticket&&this.ctx?.state==='running')void this.ctx.suspend().catch(()=>{})
    },328)
  }
  resume(){
    this.ticket++
    this.paused=false
    this.wake()
    this.play?.resume()
  }
  trigger(cue:Cue,gain=1){this.play?.trigger(cue,gain)}
  rush(cue:RushCue,side:number){this.play?.rush(cue,side)}
  encounter(event:Encounter){
    if(this.play)this.play.encounter(event)
    else if(this.started)this.intro=event
  }
  step(power:number,shore:number){this.play?.step(power,shore)}
  cross(){this.play?.cross()}
  motion(speed:number,lean:number,air:number,curl:number,land=0){
    this.play?.motion(speed,lean,air,curl,this.focus,land)
  }
}
