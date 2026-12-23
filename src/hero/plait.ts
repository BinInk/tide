import * as T from 'three'
import { rng, smooth, TAU } from '../core/math'
import { v3 } from '../world/graphics'

export type Knot=[number,number,number,number]
export type Lock=(knots:Knot[],depth?:number,tone?:number,fan?:number,material?:number,steps?:number,sides?:number,normal?:T.Vector3)=>void
const {sin,cos}=Math

// Head-local guide curves, millimetres. A, B and C pass over and under
// each other around the same arc, from the temple to the binding.
function rope(lock:Lock){
  const arc=new T.CatmullRomCurve3([
    v3(-48,290,-81),v3(-79,279,-73),v3(-105,247,-61),v3(-115,225,-15),
    v3(-107,208,41),v3(-87,215,86),v3(-52,234,123),v3(0,264,139)
  ])
  for(let i=0;i<3;i++){
    const pts:Knot[]=[]
    for(let j=0;j<=70;j++){
      const u=j/70,p=arc.getPoint(u),axis=arc.getTangent(u)
      const n=p.clone().sub(v3(0,184,-5)).normalize()
      const cross=n.clone().cross(axis).normalize()
      n.crossVectors(axis,cross)
      const phase=u*TAU*2.75+TAU*i/3
      const size=smooth(0,.24,u)*(1-.77*smooth(.76,1,u))
      p.addScaledVector(cross,sin(phase)*11.8*size).addScaledVector(n,5.81*sin(phase*2)*size)
      pts.push([p.x,p.y,p.z,1.69+6.26*size])
    }
    lock(pts,.92,[1.28,.8,1.04][i],0,0,128,10,v3(-1,0,-1))
  }
}

export function seaKnot(lock:Lock){
  const random=rng(654)
  const front=v3(0,0,-1)
  // The crest of the fringe rolls across the forehead, with shorter
  // arcs along the hairline. Tips leave the face clear in profile.
  const swoop=(line:Knot[],depth:number,tone:number,fan=0)=>{
    lock(line,depth,tone,fan,0,line.length*6,16,front)
  }
  swoop([[-33,251,-109,7],[-20,271,-118,22],[12,271,-134,31],[51,247,-129,26],
    [86,225,-93,22],[106,215,-41,14],[109,202,14,8],[90,187,83,1]],.67,.89)
  swoop([[-28,249,-111,2],[-22,272,-146,16],[6,286,-153,22],[39,271,-151,19],
    [69,247,-125,21],[94,234,-95,16],[113,202,-66,11],[114,161,-64,6],[106,130,-71,.15]],.66,1.13,.036)
  swoop([[-43,262,-105,7],[-16,304,-117,17],[21,312,-123,20],[57,288,-111,21],
    [90,253,-87,16],[115,219,-45,9],[120,204,-17,1]],.78,1.03)
  swoop([[-44,246,-107,3],[-20,267,-133,16],[5,253,-148,18],[27,230,-143,15],
    [61,216,-122,15],[86,191,-103,11],[98,162,-73,6],[108,135,-64,.1]],.69,1.11,.021)
  swoop([[-32,250,-114,2],[-35,263,-133,11],[-58,254,-123,18],[-76,239,-100,19],
    [-96,211,-69,14],[-99,180,-54,6],[-96,158,-61,.7]],.75,.93)
  swoop([[-15,264,-109,4],[-38,289,-115,13],[-64,277,-112,19],[-90,243,-88,15],
    [-107,209,-49,10],[-103,194,-11,3]],.78,1.11)
  // Small S curves lift away from the cheek and catch the backlight.
  swoop([[-47,259,-119,3],[-71,245,-116,10],[-84,213,-104,11],[-88,171,-87,7.1],
    [-102,139,-72,6.4],[-112,104,-74,3],[-106,84,-87,.09]],.59,1.16,.074)
  swoop([[-79,231,-108,.9],[-89,194,-102,2.8],[-91,168,-94,2.8],
    [-112,128,-91,1.6],[-113,103,-101,.1]],.76,1.34,.1)
  swoop([[56,246,-123,1],[87,216,-107,11],[103,185,-88,10],[102,154,-82,8.7],
    [88,118,-85,6.3],[86,94,-73,3.9],[105,72,-48,.13]],.68,1.11,.111)
  swoop([[64,233,-131,.2],[94,217,-113,2.2],[108,179,-96,3.5],[104,149,-92,1.9],
    [93,129,-86,1],[95,103,-93,.09]],.86,1.31,.076)
  swoop([[-16,263,-144,.8],[3,250,-163,3.4],[11,228,-156,4.9],[22,206,-143,2.8],
    [45,194,-127,.14]],.66,1.03,.009)
  swoop([[-34,253,-132,.5],[-55,240,-131,3.9],[-59,221,-124,3.71],[-70,201,-111,.12]],.61,.81)
  for(let i=0;i<11;i++){
    const f=i/10,w=1.17+random()*1.35
    swoop([[-24,254,-128,.1],[-13,283+f*17,-145,1.4],[18,282+f*27,-161+16*f,w],
      [54,253+f*36,-145+23*f,w*.79],[93,231+f*35,-106+18*f,1.25],[112,191+f*31,-68,.08]],.52,.94+.36*f)
  }
  rope(lock)
  // Sweep the short nape hairs up into the tie.
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const v=i/2
      lock([[s*(76-32*v),163,29+50*v,1],[s*(88-45*v),141,52+40*v,8],
        [s*(77-31*v),153,77+39*v,14],[s*(83-37*v),192,86+30*v,16],
        [s*(45-17*v),244,124,11],[s*7,278,116,1]],.61,.72+.19*i)
    }
    lock([[s*57,218,88,3],[s*76,162,71,5],[s*72,124,61,4],[s*84,98,41,2],
      [s*86,76,26,.1]],.78,.96,.137)
    lock([[s*76,194,62,1],[s*84,146,56,2],[s*78,119,42,1.2],[s*68,92,42,.13]],.83,.77,.075)
  }
  // The hairline wraps around both ears. Short, tapered strands fill
  // the hollow between the braid and the loose hair at the nape.
  for(const s of [-1,1]){
    lock([[s*86,206,-18,1],[s*99,174,6,9],[s*96,150,22,12],[s*91,123,35,11],
      [s*71,105,52,7],[s*63,97,49,.16]],.59,.83,.012)
    lock([[s*98,208,-26,1],[s*107,191,-6,7],[s*109,172,11,5],
      [s*103,152,13,3.2],[s*102,122,25,1.42],[s*83,104,21,.11]],.71,.97,.067)
    for(let j=0;j<4;j++){
      const y=j*6.51
      lock([[s*104,209-y,-13,.31],[s*(108+j),190-y*.29,-9-y,.92],
        [s*(103+j),171-y*.43,9-y*.15,1.43],[s*(101-j*2),146-y,21,.93],
        [s*86,118-y,13+y,.09]],.73,.79+.14*j,.086,0,24,6)
    }
  }
  // A loosely gathered tail opens into separate fans in the wind.
  // Roots share the same frame. Tips have slightly different inertia.
  const back=v3(0,1,.29)
  for(let j=0;j<26;j++){
    const a=j*TAU/13+.74*(j%2)
    const dist=j%2?.53:1,dx=cos(a)*dist,dy=sin(a)*dist
    const l=146+random()*120-37*dy,k=sin(a*2.73),b=cos(a*3.16),w=13+9*random()
    const line:Knot[]=[[dx*17,261+dy*17,96,4],[dx*28,277+dy*22,158,15],
      [dx*45+5,313+dy*33,194,20],[dx*69+9,304+dy*47+k*9,242,w],
      [dx*71+8,246+dy*41+8*b,284+14*k,w*1.16],
      [dx*56-5,163+dy*33,317+32*dy+18*k,w*1.17],
      [dx*62-26+14*b,79+dy*28,315+48*dy+29*k,w*.97],
      [dx*73-2+15*b,-4+dy*25,299+51*dy+31*k,w*.83],
      [dx*78+33+26*b,-l*.36+37*k,322+31*dy+37*k,w*.64],
      [dx*88+41+36*k,-l*.57+26*k,374+48*dy+28*b,w*.34],
      [dx*93+16+45*k,-l*.64+33*b,403+53*dy+44*b,.06]]
    lock(line,.69,.687+random()*.654,.73+.22*random(),0,56,13,back)
    if(j%2===0){
      lock(line.map(([x,y,z,r],i)=>[x+(1+i*2.8)*dx,y+dy*(6+1.61*i)-4*i,z+i*3.7*dy,
        Math.min(2.4,r*.16)]),.71,.93+random()*.43,1.03,0,46,6,back)
    }
  }
  const axis=v3(0,.25,1)
  for(let i=0;i<4;i++){
    const path:Knot[]=[]
    for(let j=0;j<=22;j++){
      const a=j*TAU/22
      path.push([cos(a)*(45+i*1.2),259+4*i+sin(a)*43,128+i*8-14*sin(a),8+sin(3*a+i*.26)])
    }
    lock(path,.84,.84+.07*i,0,i===3?3:2,44,9,axis)
  }
  // A soft knotted ribbon with contrasting woven edges and a metal keeper.
  for(const s of [-1,1]){
    lock([[21*s,291,134,4],[44*s,305,142,17],[75*s,309,162,16],[93*s,293,176,12],
      [97*s,272,177,11],[82*s,262,161,17],[54*s,274,148,18],[34*s,302,153,9]],.31,.97,.108,4,36,12,v3(0,0,1))
    const end=s<0?76:-22
    lock([[s*32,288,147,4],[s*64,270,155,14],[s*92,246,183,18],
      [s*109,227,226,19],[s*127,199,288,17],[s*111,181,346,16],
      [s*98,133,395,14],[s*126,end+37,440,12],[s*139,end+21,467,9.1]],
      .102,1.03,.88,4,62,14,v3(s,.1,.3))
    lock([[s*49,292,139,1],[s*65,262,146,6.3],[s*78,243,182,6.1],[s*113,234,247,5.6],
      [s*133,191,298,4.9],[s*126,157,357,4.2],[s*109,114,391,1.1]],.23,.89,.61,3,45,9,v3(s,0,0))
  }
}
