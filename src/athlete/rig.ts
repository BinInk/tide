import * as T from 'three'
import { type Sport } from '../core/catalog'
import { PI, rng, TAU } from '../core/math'
import { box, ellipse, group, hose, ring, rod, solid, span, tube, v3, weld, type Node } from '../world/graphics'
import { cloth, shell, solve, type Slice } from './shapes'

const sides=[-1,1]
const palette={
  ski:{shirt:0xfd3d0a,pants:0x162845,trim:0xff5820,shoe:0x141e2c},
  surf:{shirt:0xffa000,pants:0x00616d,trim:0xf9d867,shoe:0xa7603c},
  bike:{shirt:0xfa4b0b,pants:0x142034,trim:0x2976a1,shoe:0x16191e},
  climb:{shirt:0xe83c22,pants:0x183257,trim:0xff8628,shoe:0xeba31b}
}

export class Rig {
  readonly root:T.Group
  readonly torso:T.Group
  readonly head:T.Group
  readonly hip:T.Group
  readonly legs:T.Group[]=[]
  readonly calves:T.Group[]=[]
  readonly feet:T.Group[]=[]
  readonly upperArms:T.Group[]=[]
  readonly arms:T.Group[]=[]
  readonly hands:T.Group[]=[]
  readonly shoulders=[v3(),v3()]
  readonly joints=[v3(),v3(),v3(),v3()]
  private readonly a=v3()
  readonly dark=solid(0x0c1522,16)
  readonly rubber=solid(0x111722,6,0x08090b)
  readonly metal=solid(0x929ead,47,0x687489)
  readonly edge=solid(0x364860,20)
  readonly pale=solid(0xf3f5f6,9,0x080808)
  readonly skin=solid(0xb86841,19,0x211a18)
  readonly hair=solid(0x271921,9)
  readonly shirt
  readonly pants
  readonly trim
  readonly accent
  readonly shoe
  readonly colors
  constructor(readonly sport:Sport,parent:Node,skeletonOnly=false) {
    this.root=group(parent)
    this.torso=group(this.root)
    this.hip=group(this.root)
    this.head=group(this.root)
    const colors=this.colors=palette[sport]
    this.shirt=cloth(colors.shirt,sport==='ski')
    this.pants=cloth(colors.pants)
    this.trim=solid(colors.trim)
    this.accent=solid(colors.shirt,14)
    this.shoe=solid(colors.shoe)
    if(skeletonOnly){
      for(const parts of [this.legs,this.calves,this.feet,this.upperArms,this.arms,this.hands])
        parts.push(group(this.root),group(this.root))
      return
    }
    this.body()
    this.face()
    sides.forEach((side,i)=>this.limbs(i,side))
    for(const part of this.root.children)weld(part,true)
  }
  private body() {
    const {sport,torso:g,hip,dark,rubber,shirt,accent,trim,edge,pale}=this
    const coat=sport==='ski'
    const vest=sport==='surf'||sport==='climb'
    const bulk=coat?1.12:vest?.96:1
    // Tailoring narrows at the waist and widens across the shoulder blades.
    const shape:Slice[]=[
      [-.034,.189,.135,.012],[-.016,.192,.135,.01],[.006,.195,.129,.01],[.024,.18,.123,.005],
      [.051,.19,.128,.008],[.083,.181,.125,.007],[.12,.172,.118,.004],[.164,.164,.11],
      [.20,.162,.112],[.241,.17,.119],[.278,.182,.123],[.313,.192,.131],[.356,.201,.133],
      [.392,.212,.134,-.005],[.437,.218,.129],[.47,.224,.116],[.496,.209,.103],[.52,.135,.094],[.553,.076,.071]
    ]
    shell(g,shirt,shape.map(([y,x,z,k])=>[y,x*bulk,z*bulk,k]),coat?.043:.024,32)
    tube(g,vest?this.skin:dark,0,.572,0,.073,.072,.125)
    ellipse(hip,this.pants,0,-.021,.018,.179*bulk,.122,.123*bulk)
    if(vest) {
      const hem=ring(g,this.accent,0,-.013,.015,.169,.024,28)
      hem.scale.set(1,.695,1);hem.rotation.x=PI/2
    }
    if(coat) {
      // Hood, hem, storm flap and padded alpine daypack.
      const hood=ring(g,accent,0,.515,.04,.139,.046,28)
      hood.scale.set(1.06,.86,1);hood.rotation.x=1.06
      ellipse(g,accent,0,.454,.143,.183,.118,.070)
      box(g,dark,0,-.011,-.002,.38,.044,.245,.021)
      box(g,dark,0,.25,-.139,.013,.52,.011,.005)
      box(g,dark,0,.272,.19,.321,.43,.148,.071)
      box(g,edge,0,.264,.263,.253,.375,.06,.03)
      box(g,rubber,0,.257,.283,.215,.315,.067,.032)
      box(g,edge,0,.323,.315,.166,.131,.014,.007)
      box(g,accent,.079,.23,.32,.008,.159,.007)
      box(g,dark,0,.196,.322,.142,.024,.011)
      for(const side of sides) {
        hose(g,dark,[[side*.122,.04,.196],[side*.161,.4,.163],[side*.16,.519,.041],[side*.154,.484,-.103],[side*.157,.264,-.102],[side*.198,.13,.04],[side*.132,.06,.17]],.028,24)
        for(const y of [.16,.36]){
          box(g,edge,side*.153,y,.197,.043,.028,.154,.012)
          box(g,dark,side*.176,y,.203,.021,.045,.046,.008)
        }
        box(g,trim,side*.121,.214,.29,.012,.245,.011)
      }
      // Three sewn reflective bars on the pack.
      for(let i=-1;i<=1;i++) {
        const stripe=box(g,pale,i*.022,.323,.325,.012,i===0?.045:.029,.004)
        stripe.rotation.z=-.38
      }
    } else {
      const neck=ring(g,dark,0,.534,0,.079,.011);neck.rotation.x=PI/2
      if(sport!=='climb') {
        // White shoulder detail follows the folds of the jersey.
        for(let i=-1;i<=1;i++){
          const stripe=box(g,pale,i*.023,.37,.131,.014,i===0?.061:.042,.005)
          stripe.rotation.z=-.35
        }
        for (const s of sides) {
          hose(g,sport==='bike'?dark:pale,[[s*.12,.047,.102],[s*.141,.17,.063],[s*.173,.36,.067],[s*.189,.474,.055]],.008,10)
        }
      }
    }
    if(sport==='climb') {
      const belt=ring(hip,dark,0,.033,0,.182,.032);belt.rotation.x=PI/2;belt.scale.y=.77
      const webbing=ring(hip,trim,0,.034,0,.193,.013);webbing.rotation.x=PI/2;webbing.scale.y=.79
      for(let i=0;i<6;i++){
        const side=i<3?-1:1, x=side*(.144+.027*(i%3)),z=.145-.04*(i%3)
        const hook=ring(hip,i%2?this.metal:trim,x,-.05,z,.029,.006,14)
        hook.scale.y=1.68;hook.rotation.set(-.3,side*.3,side*.18)
        rod(hip,edge,[x,.04,z-.04],[x,-.014,z],.009)
      }
      hose(hip,trim,[[.19,.014,0],[.128,-.015,.155],[0,-.02,.176],[-.164,.006,.107]],.012)
      tube(hip,edge,-.025,-.053,.194,.069,.06,.143)
      ellipse(hip,rubber,-.025,-.116,.194,.061,.021,.058)
      const pouch=ring(hip,pale,-.025,.013,.194,.071,.011)
      pouch.rotation.x=PI/2
    }
  }
  private face() {
    const {sport,head:g,skin,dark,rubber,edge,hair,pale}=this
    const goggles=sport==='ski'||sport==='bike'
    shell(g,goggles?rubber:skin,[[-.11,.048,.05,-.037],[-.088,.071,.084,-.019],[-.039,.09,.105,-.009],[.01,.097,.114],[.06,.096,.11,.004],[.11,.069,.078,.016],[.134,.019,.041,.021]])
    for(const s of sides) {
      ellipse(g,skin,s*.096,-.014,.012,.017,.03,.017,12)
      if(!goggles){
        ellipse(g,hair,s*.036,.006,-.107,.013,.005,.006,8)
        rod(g,hair,[s*.019,.024,-.113],[s*.057,.029,-.099],.006,.004)
      }
    }
    if(!goggles) {
      ellipse(g,skin,0,-.022,-.106,.016,.029,.024,10)
      ellipse(g,hair,0,-.063,-.105,.028,.004,.006,8)
      ellipse(g,hair,0,.058,.019,.106,.099,.111)
      const random=rng(795)
      for(let i=0;i<(sport==='surf'?56:20);i++){
        const a=random()*TAU,d=random()
        const lock=ellipse(g,hair,.087*Math.cos(a)*d,.061+.067*(1-d)+.03*random(),.109*Math.sin(a)*d+.016,.036,.038+random()*.022,.045,9)
        lock.rotation.set(random()*1.8,random()-.5,random()-.7)
      }
      for(let i=0;i<16;i++) {
        const a=PI*i/15
        ellipse(g,hair,.085*Math.cos(a),.006-.016*random(),.022+.09*Math.sin(a),.025,.05,.024,9)
      }
    }
    if(sport!=='surf'){
      const shellM=solid(sport==='ski'?0x132035:sport==='bike'?0x123456:0xff7015,36,0x363b45)
      ellipse(g,shellM,0,.065,.007,.123,.119,.148,28)
      const rim=ring(g,rubber,0,.026,.016,.127,.008,32)
      rim.rotation.x=PI/2-.11;rim.scale.y=1.14
      for(const side of sides){
        for(let i=0;i<3;i++){
          const vent=ellipse(g,dark,side*(.038+i*.021),.176-i*.011,-.015+i*.012,.008,.005,.034,10)
          vent.rotation.z=-side*.51
        }
        const vent=ellipse(g,rubber,side*.063,.122,.116,.014,.015,.01,12)
        vent.scale.x*=1.3
        if(!goggles)hose(g,dark,[[side*.105,.045,.02],[side*.098,-.059,.028],[side*.058,-.103,-.03]],.008,10)
      }
      box(g,pale,0,.089,.154,.038,.009,.004)
      if(goggles) {
        const strap=tube(g,dark,0,.029,.013,.134,.131,.043,32)
        strap.scale.set(.972,1,1.132)
        const color=solid(0xfc610a,36,0xffffc7)
        for(const side of sides){
          ellipse(g,dark,side*.1,-.013,.028,.032,.068,.044)
          box(g,edge,side*.131,.027,-.018,.014,.045,.039,.006)
        }
        box(g,rubber,0,.002,-.091,.232,.105,.105,.05)
        ellipse(g,color,0,.007,-.124,.108,.042,.035,28)
        box(g,edge,0,.025,.167,.059,.046,.012,.006)
        box(g,pale,0,.025,.174,.038,.007,.003)
      }
      if(sport==='bike') {
        for(const s of sides) {
          rod(g,dark,[s*.119,.003,.024],[s*.091,-.089,-.113],.042,.03)
          rod(g,this.trim,[s*.1,.10,.07],[s*.086,.089,-.207],.021,.013)
        }
        box(g,dark,0,-.095,-.117,.209,.067,.09,.032)
        const shield=box(g,shellM,0,.103,-.13,.242,.024,.187,.011)
        shield.rotation.x=-.14
      }
    }
  }
  private limbs(i:number,side:number) {
    const {sport,root,pants,shirt,dark,rubber,skin,trim,pale,edge}=this
    const bare=sport==='surf', glove=sport==='bike'||sport==='ski',ski=sport==='ski',climbing=sport==='climb'
    const leg=this.legs[i]=group(root),calf=this.calves[i]=group(root),foot=this.feet[i]=group(root)
    const sleeve=this.upperArms[i]=group(root),arm=this.arms[i]=group(root),hand=this.hands[i]=group(root)
    const bulk=ski?1.13:bare?1.03:1
    const profile:Slice[]=[[-.61,.072,.09],[-.47,.09,.103],[-.35,.091,.104],[-.24,.094,.103],[-.13,.093,.102],[.02,.088,.096],[.17,.085,.091],[.28,.078,.087],[.4,.073,.078],[.53,.072,.068],[.61,.058,.059]]
    if(bare){
      shell(leg,pants,[[-.56,.084,.091],[-.43,.098,.11],[-.1,.10,.108],[.09,.092,.105],[.24,.101,.098],[.31,.102,.103]])
      tube(leg,pale,0,.235,0,.102,.1,.031,18)
      ellipse(leg,skin,0,.359,0,.075,.278,.079)
      ellipse(calf,skin,0,-.482,0,.07,.172,.068)
    } else {
      shell(leg,pants,profile.map(([y,x,z])=>[y,x*bulk,z*bulk]),.057)
      ellipse(leg,pants,0,.483,0,.07*bulk,.17,.072*bulk)
      if(climbing){
        tube(leg,dark,0,-.21,0,.102,.105,.099,20)
        tube(leg,trim,0,-.20,0,.103,.106,.045,20)
        box(leg,edge,side*.09,-.265,.004,.018,.17,.049,.008)
      }
    }
    if(bare){
      shell(calf,skin,[[-.57,.052,.05],[-.42,.067,.068],[-.25,.074,.081],[.02,.063,.067],[.3,.046,.047],[.59,.039,.045]])
      if(side===1) tube(calf,rubber,0,.38,0,.052,.056,.125)
    } else {
      shell(calf,pants,[[-.60,.062,.064],[-.5,.075,.075],[-.4,.081,.084],[-.27,.082,.086],[-.15,.076,.083],[0,.074,.078],[.1,.066,.066],[.26,.068,.074],[.36,.068,.072],[.52,.064,.071]],.061)
      if(sport==='bike'){
        tube(calf,rubber,0,-.37,0,.079,.083,.28,16)
        tube(calf,edge,0,-.29,0,.082,.082,.06,18)
      }
    }
    if(ski) {
      box(foot,this.shoe,0,-.033,-.036,.135,.14,.302,.052)
      tube(foot,dark,0,.067,0,.086,.067,.211)
      tube(foot,trim,0,.137,0,.087,.084,.036)
      for(const h of [.006,.08]){
        tube(foot,edge,0,h,0,.079,.077,.024)
        box(foot,this.metal,side*.078,h,.002,.012,.032,.048,.005)
      }
      box(foot,rubber,0,-.093,-.04,.138,.044,.319,.014)
    } else {
      box(foot,bare?skin:this.shoe,0,-.044,-.052,.112,.098,.258,.042)
      ellipse(foot,bare?skin:dark,0,-.024,.001,.054,.076,.074,16)
      if(bare){
        for(let j=0;j<5;j++)ellipse(foot,skin,side*(j-2)*.018,-.072,-.18+j*.005,.012,.014,.021,9)
      }else{
        box(foot,rubber,0,-.081,-.055,.12,.034,.263,.016)
        for(let j=0;j<3;j++)box(foot,dark,0,-.002,-.085-j*.027,.104,.012,.014,.005)
        box(foot,trim,0,-.052,.065,.084,.014,.023,.004)
      }
    }
    if(glove) {
      const b=ski?1.17:1
      const sleeveProfile:Slice[]=[[-.69,.048,.05],[-.55,.074,.073],[-.33,.081,.084],[-.21,.078,.077],[-.03,.071,.073],[.1,.068,.07],[.32,.066,.068],[.46,.068,.067],[.61,.053,.06]]
      shell(sleeve,shirt,sleeveProfile.map(([y,x,z])=>[y,x*b,z*b]),.061)
      tube(sleeve,dark,0,-.013,0,.076*b,.077*b,.128,18)
      tube(sleeve,pale,0,.07,0,.074*b,.074*b,.029,18)
      ellipse(arm,this.accent,0,-.489,0,.069,.22,.068)
      shell(arm,shirt,[[-.54,.063,.065],[-.4,.07,.068],[-.23,.069,.069],[-.1,.069,.069],[.06,.065,.064],[.21,.062,.066],[.35,.06,.058],[.49,.053,.052]],.058)
      tube(arm,rubber,0,.43,0,.06,.063,.15)
      tube(arm,edge,0,.40,0,.063,.063,.04)
      box(hand,dark,0,0,0,.095,.122,.118,.039)
      ellipse(hand,rubber,-side*.031,.024,-.034,.035,.026,.059)
      box(hand,edge,side*.039,.007,.006,.013,.081,.066,.006)
    } else {
      shell(sleeve,skin,[[-.4,.054,.059],[-.1,.061,.068],[.16,.058,.062],[.42,.048,.05],[.62,.041,.039]])
      shell(sleeve,shirt,[[-.69,.05,.056],[-.54,.081,.079],[-.33,.083,.079],[-.2,.085,.083],[-.11,.081,.082],[.014,.078,.077],[.084,.079,.077]],.032)
      tube(sleeve,this.accent,0,.051,0,.081,.079,.03,20)
      shell(arm,skin,[[-.56,.043,.043],[-.3,.055,.056],[-.12,.051,.052],[.13,.04,.042],[.5,.032,.036]])
      ellipse(arm,skin,0,-.496,0,.048,.158,.05,16)
      if(climbing) tube(arm,pale,0,.424,0,.039,.04,.085)
      box(hand,skin,0,0,0,.077,.105,.044,.021)
      for(let j=-1;j<3;j++){
        const length=j===0?.087:.075
        const finger=ellipse(hand,skin,(j-.5)*.018,.038+length*.44,-.004,.010,length*.54,.012,9)
        finger.rotation.x=climbing?-.52:-.17
        finger.rotation.z=(.5-j)*.095
      }
      ellipse(hand,skin,-side*.042,.011,-.015,.016,.041,.016,10).rotation.z=side*.46
    }
  }
  posture(hips:T.Vector3,pitch:number,yaw:number,bank:number,lookPitch:number,lookYaw:number,lookBank=0) {
    this.hip.position.copy(hips)
    this.hip.rotation.set(pitch*.24,yaw*.53,bank*.6,'YXZ')
    this.torso.position.copy(hips)
    this.torso.rotation.set(pitch,yaw,bank,'YXZ')
    this.head.position.set(0,.667,-.019).applyQuaternion(this.torso.quaternion).add(hips)
    this.head.rotation.set(lookPitch,lookYaw,lookBank,'YXZ')
    for(let i=0;i<2;i++){
      this.shoulders[i].set(sides[i]*.193,.449,0).applyQuaternion(this.torso.quaternion).add(hips)
    }
  }
  leg(i:number,target:T.Vector3,pole:T.Vector3,tilt=0,turn=0,bank=0){
    const start=this.a.set(sides[i]*.097,-.011,0).applyQuaternion(this.hip.quaternion).add(this.hip.position)
    const k=solve(this.joints[i],start,target,pole,.438,.443)
    span(this.legs[i],start,k)
    span(this.calves[i],k,target)
    this.feet[i].position.copy(target);this.feet[i].rotation.set(tilt,turn,bank,'YXZ')
  }
  // Move the shoulder blade a little on a long reach. Ease into full
  // extension to avoid a knee or elbow snapping into a straight line.
  reach(i:number,target:T.Vector3,fixedGrip:boolean|number=false){
    const shoulder=this.shoulders[i]
    const dir=this.a.subVectors(target,shoulder)
    const length=dir.length()
    const limit=this.sport==='surf'?.509+.089*Number(fixedGrip):.598
    if(length>limit){
      const reach=limit+.033*Math.tanh((length-limit)/.033)
      shoulder.addScaledVector(dir,Math.min(.048,(length-reach)*(.68+.32*Number(fixedGrip)))/length)
      target.copy(shoulder).addScaledVector(dir,reach/length)
    }
  }
  arm(i:number,target:T.Vector3,pole:T.Vector3,pitch=0,yaw=0,roll=0) {
    const start=this.shoulders[i],joint=this.joints[2+i]
    solve(joint,start,target,pole,.305,.327)
    span(this.upperArms[i],start,joint)
    span(this.arms[i],joint,target)
    this.hands[i].position.copy(target);this.hands[i].rotation.set(pitch,yaw,roll,'YXZ')
  }
}
