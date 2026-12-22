// Three critical poles. Keeping velocity AND acceleration continuous
// lets the camera reverse mid-move without a cut, even on repeated C.
export class Dolly {
  private velocity=0
  private acceleration=0
  value=0
  step(target:number,dt:number,k:number){
    const u=this.value-target
    const b=this.velocity+k*u
    const c=this.acceleration+2*k*this.velocity+k*k*u
    const p=u+dt*(b+.5*dt*c)
    const q=b+c*dt
    const e=Math.exp(-dt*k)
    this.value=target+p*e
    this.velocity=(q-k*p)*e
    this.acceleration=(c-k*(2*q-k*p))*e
    return this.value
  }
}
