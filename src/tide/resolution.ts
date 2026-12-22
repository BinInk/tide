import { clamp } from '../core/math'

export const maxPhotoPixels=3840*2160

// Timing in short windows avoids letting one compile, resize or app switch
// soften an otherwise smooth presentation. Slow sustained periods reduce
// the pixel count quickly. Require longer stability before trying to grow.
export class DetailBudget {
  private duration=0
  private worst=0
  private samples=0
  private stable=0
  private probing=false
  private recovery=5
  clear(){
    this.duration=this.samples=this.worst=this.stable=0
  }
  step(dt:number,actual:number,target:number){
    if(!Number.isFinite(dt)||dt<=0||dt>.15)return target
    this.worst=Math.max(dt,this.worst)
    this.samples++
    this.duration+=dt
    if(this.duration<1.68)return target
    const cost=(this.duration-this.worst)/Math.max(1,this.samples-1)
    this.duration=this.samples=this.worst=0
    if(cost>.01824&&actual>751000){
      // A failed increase gets a longer cooldown. A temporary slowdown
      // never locks the next part of the ride to a permanent low ceiling.
      if(this.probing)this.recovery=Math.min(24,this.recovery*2)
      this.probing=false;this.stable=0
      const scale=clamp(.01545/cost,.53,.837)
      return Math.max(729000,Math.round(actual*scale))
    }
    if(cost>.01721){
      this.stable=0
      return target
    }
    this.stable++
    if(this.stable===3&&this.probing){
      this.recovery=5
      this.probing=false
    }
    if(this.stable>=this.recovery&&target<maxPhotoPixels){
      this.stable=0;this.probing=true
      return Math.min(maxPhotoPixels,Math.round(target*1.235))
    }
    return target
  }
}
