import { clamp, smooth } from '../core/math'
import { idle, type Controls, type Stats } from '../core/game'
import type { Sport } from '../core/catalog'

// Cross the line at the actual speed. Save the clock immediately, then let
// the same simulation settle onto the snow / bank / calmer shoulder.
export class Finish {
  private when=-1
  private best=0
  private feature=0
  private extra=0
  private steering=idle()
  constructor(private sport:Sport){}
  coast(st:Stats,input:Controls,side:number):Controls {
    if(!st.complete)return input
    if(this.when<0) {
      this.when=st.time
      this.best=st.best
      this.feature=st.feature
      this.extra=st.extra
    }
    const t=st.time-this.when
    const surf=this.sport==='surf'
    const ski=this.sport==='ski'
    const command=this.steering
    command.brake=smooth(0,1.22,t)*(surf?.69:ski?.47:.34)
    command.steer=clamp((surf?.36-side:-side)*(surf?.18:ski?.055:.16),-.33,.33)*smooth(0,.56,t)
    return command
  }
  show(stats:Stats,source:Stats){
    Object.assign(stats,source)
    if(!source.complete){this.when=-1;return 0}
    const t=this.when<0?0:source.time-this.when
    stats.ending=smooth(.08,1.35,t)
    stats.complete=t>=4.05
    // Continue the live animation while keeping only what the player
    // earned before automatic braking and camera choreography took over.
    if(this.when>=0){
      stats.time=this.when
      stats.best=this.best
      stats.feature=this.feature
      stats.extra=this.extra
    }
    if(t>.55)stats.shownUntil=0
    return smooth(.12,3.82,t)
  }
}
