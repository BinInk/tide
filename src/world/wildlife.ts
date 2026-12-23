import * as T from 'three'
import { rng, smooth, TAU } from '../core/math'
import { ellipse, geometry, group, make, matte, rod, type Node } from './graphics'

const {sin,cos}=Math
export class Birds {
  private birds:{root:T.Group,left:Node,right:Node,phase:number}[]=[]
  private center:T.Group
  constructor(parent:Node,count:number,white=false,seed=48) {
    const rand=rng(seed)
    this.center=group(parent)
    const body=matte(white?0xeeece1:0x252124)
    const wing=body.clone();wing.side=T.DoubleSide
    const tip=matte(0x201b1c);tip.side=T.DoubleSide
    const bill=matte(white?0xff9b22:0x392526)
    function spread(root:Node,side:number) {
      const g=group(root)
      g.scale.x=side
      const p=[0,.025,-.084,0,.012,.115,.236,.075,-.115,.238,.06,.052,.47,.038,-.072,.465,.042,.038,.546,.012,-.031,.512,.018,.036]
      const back=[.546,.012,-.031,.512,.018,.036,.764,-.064,.149]
      make(g,geometry(p,[0,1,2,1,3,2,2,3,4,3,5,4,4,5,6,5,7,6]),wing)
      make(g,geometry(back,[0,1,2]),tip)
      return g
    }
    for(let j=0;j<count;j++) {
      const root=group(this.center)
      ellipse(root,body,0,0,0,.075,.067,.231,9)
      ellipse(root,body,0,.042,-.179,.059,.061,.073,9)
      rod(root,bill,[0,.032,-.208],[0,.026,-.321],.028,.001,6)
      make(root,geometry([0,0,.105,.098,.022,.288,-.098,.022,.288],[0,2,1]),wing)
      this.birds.push({root,left:spread(root,-1),right:spread(root,1),phase:rand()*TAU})
    }
  }
  fly(time:number,x:number,y:number,z:number,yaw:number,scale=1) {
    this.center.position.set(x,y,z)
    this.center.rotation.y=-yaw
    this.center.scale.setScalar(scale)
    for(let j=0;j<this.birds.length;j++) {
      const {phase,root,left,right}=this.birds[j]
      const a=time*1.23+phase
      const flap=.13+.57*sin(time*6.2+phase)*smooth(-.12,.62,sin(a*.72))
      root.position.set((j%2?1:-1)*j*1.33+sin(a*.65)*1.52,sin(a)*.36+.56*j,j*1.46)
      root.rotation.set(.055*cos(a),.18*sin(a*.51),.261*cos(a*.83))
      left.rotation.z=-flap;right.rotation.z=flap
    }
  }
}

