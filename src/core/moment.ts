import { clamp } from './math'

// A critically damped spring with an exact integral. Rendering, gamepad
// sampling and camera motion stay on real time while simulation time
// smoothly moves between full speed and one third speed.
class Response {
  value=0
  private velocity=0
  reset(){this.value=0;this.velocity=0}
  advance(goal:number,dt:number,omega:number) {
    const u=this.value-goal,v=this.velocity+omega*u
    const t=omega*dt
    const d=Math.exp(-t)
    this.value=goal+(u+v*dt)*d
    this.velocity=(this.velocity-v*t)*d
    return goal*dt+u*(1-d)/omega+v*(1-(1+t)*d)/(omega*omega)
  }
}

export class Moment {
  private slow=new Response()
  private turn=new Response()
  private boom=new Response()
  private pan=new Response()
  get sweep(){return this.boom.value}
  get orbit(){return this.pan.value}
  get amount(){return this.slow.value}
  get glance(){return this.turn.value}
  reset(){this.slow.reset();this.turn.reset();this.boom.reset();this.pan.reset()}
  step(dt:number,active:boolean,look:number) {
    const held=this.slow.advance(active?1:0,dt,12.6)
    const side=this.turn.advance(clamp(look,-1,1),dt,10.4)
    this.boom.advance(dt?held/dt:this.amount,dt,10.61)
    this.pan.advance(dt?side/dt:this.glance,dt,9.42)
    return clamp(dt-held*2/3,dt/3,dt)
  }
}
