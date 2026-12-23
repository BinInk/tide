import { look,palettes } from '../hero/look'
import * as T from 'three'
import { solve } from '../athlete/shapes'
import type { Rig } from '../athlete/rig'
import { smooth } from '../core/math'
import { group, v3, Y } from '../world/graphics'
import type { SurfState } from '../levels/wave'
import type { TideSky } from './sky'
import { fasten } from './fasten'
import { suitFragment } from './suit'
import { Outride } from './outride'
import { Portrait } from '../hero/portrait'
import { palmRotation, hookDigits, relaxedDigits } from './grip'

const scale=1.083
const point=(x:number,h:number,z:number)=>v3(x,h-.85,z).multiplyScalar(scale)
const bind=[
  point(0,.85,0),point(0,.976,0),point(0,1.04,0),point(0,1.372,-.029),
  ...[-1,1].flatMap(s=>[point(.098*s,.843,-.007),point(.107*s,.454,.005),point(.127*s,.079,.041)]),
  ...[-1,1].flatMap(s=>[point(.171*s,1.291,.008),point(.241*s,1.058,.027),point(.347*s,.86,-.022)])
]
const south=v3(0,-1,0)
const geometry=(data:ArrayBuffer)=>{
  const bytes=new Uint8Array(data)
  const head=new Uint32Array(data,0,4)
  const n=head[1],indices=head[2]
  if(head[0]!==0x45444954||head[3]!==1||data.byteLength!==16+16*n+indices*2)throw Error('Invalid TIDE mesh')
  const points=new Int16Array(data)
  const pos=new Float32Array(n*3),bone=new Uint8Array(n*4),ratio=new Uint8Array(n*4),detail=new Uint8Array(n*2)
  for(let i=0;i<n;i++){
    const j=16+i*16
    for(let k=0;k<3;k++)pos[i*3+k]=points[(j>>1)+k]*scale/32000
    for(let k=0;k<4;k++){
      bone[4*i+k]=bytes[j+6+k];ratio[4*i+k]=bytes[j+10+k]
    }
    detail[2*i]=bytes[j+14];detail[2*i+1]=bytes[j+15]
  }
  // Preserve the bone pivots while reshaping the shoulder cap, neck and
  // sleeves. Fall off across the armhole to avoid a ridge at the seam.
  for(let i=0;i<n;i++){
    const j=i*3,h=pos[j+1]/scale+.85,x=pos[j],z=pos[j+2]
    const segment=bone[i*4]
    const sleeve=detail[i*2]/255
    // Interpolate both seam allowances about the anatomical centre line.
    // A vertex switching its dominant joint must not leave a cuff ridge.
    const mid=Math.max(0,h-1.058)
    const center=Math.sign(x)*scale*(.241-.301*mid+.53*Math.max(0,1.058-h))
    const taper=smooth(1.08,1.279,h)*(1-smooth(1.348,1.411,h))
    const upper=smooth(.88,1.162,h)*sleeve
    pos[j]-=.039*taper*x*(1-sleeve)+.053*upper*(x-center)
    pos[j+2]-=.045*upper*(z-.018)
    const seat=smooth(.656,.831,h)*(1-smooth(.879,1.13,h))*(1-sleeve)
    pos[j]-=seat*.044*x
    pos[j+2]-=seat*.069*(z+.021)
    // Model the neoprene over the kneecap and outside of the calf. Keep
    // the sole and toes exactly on their original deck contact points.
    if(h<.69&&sleeve<.14){
      const cushion=smooth(.327,.45,h)*(1-smooth(.47,.623,h))
      const shin=smooth(.108,.235,h)*(1-smooth(.29,.419,h))
      pos[j]+=(x-Math.sign(x)*scale*.107)*(.063*cushion-.037*shin)
      pos[j+2]-=.0048*cushion*smooth(.024,-.051,z)
    }
    if(segment<4){
      const neck=smooth(1.323,1.394,h)
      pos[j]*=1-.143*neck
      pos[j+2]+=neck*(-.025-z)*.109
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('boneNumber',new T.BufferAttribute(bone,4,false))
  geo.setAttribute('ratio',new T.BufferAttribute(ratio,4,true))
  geo.setAttribute('detail',new T.BufferAttribute(detail,2,true))
  const tri=new Uint16Array(data,16+16*n,indices)
  const suit:number[]=[]
  for(let i=0;i<indices;i+=3){
    let neck=false
    for(let j=0;j<3;j++){
      const k=3*tri[i+j],h=pos[k+1]/scale+.85
      if(h<1.409)neck=true
    }
    if(neck)suit.push(tri[i],tri[i+1],tri[i+2])
  }
  // Carry the neck into the new cranium, clear of the jaw in profile.
  for(let j=0;j<pos.length;j+=3){
    const h=pos[j+1]/scale+.85
    if(h<1.352||h>1.44||Math.abs(pos[j])>.115)continue
    const f=smooth(1.352,1.407,h)
    pos[j]*=1-.238*f
    pos[j+2]+=(-.032-pos[j+2])*.257*f
    pos[j+1]+=.083*smooth(1.389,1.416,h)
  }
  // Ease the trapezius into an elliptical neck. Sample the collar after
  // this correction, including the part underneath the folded edging.
  for(let i=0;i<n;i++){
    const j=3*i,h=pos[j+1]/scale+.85
    if(h<1.339||h>1.485||bone[4*i]>3)continue
    const x=pos[j]/scale,z=pos[j+2]/scale+.022
    const base=1-smooth(1.36,1.426,h)
    const r=Math.hypot(x/(.0478+.011*base),z/(.0439+.0116*base))
    const blend=smooth(1.34,1.396,h)*smooth(1.476,1.418,h)*smooth(1.9,1.31,r)
    const s=1+blend*.886*(1/Math.max(.6,r)-1)
    pos[j]*=s
    pos[j+2]=scale*(s*z-.022)
  }
  geo.setIndex(suit)
  geo.computeVertexNormals()
  // Raised seam allowances and a soft rolled edge on the wrist and
  // ankle gaskets. Offset along the shell, then rebuild normals once.
  for(let i=0;i<n;i++){
    const j=i*3,x=pos[j]/scale,h=pos[j+1]/scale+.85,z=pos[j+2]/scale,arm=detail[2*i]/255
    const bell=(d:number,w:number)=>Math.exp(-(d*d)/(w*w))
    const sleeve=h-.439*(Math.abs(x)-.337)*arm
    const yoke=h-(z<-.018?1.287:1.189)-.48*Math.abs(x)+(z<-.018?0:.051*Math.cos(21*x))
    const shoulders=smooth(1.089,1.154,h)*(1-smooth(1.335,1.404,h))
    const rise=(1-arm)*(.0028*bell(h-.966-.286*Math.abs(x)+.057*z,.009)+
        .0019*shoulders*bell(yoke,.009)+.0026*bell(h-.147+.229*z,.013))+
      .0048*arm*bell(sleeve-.893,.018)
    if(rise<1e-5)continue
    for(let k=0;k<3;k++)pos[j+k]+=geo.attributes.normal.array[j+k]*rise
  }
  geo.computeVertexNormals()
  const closed=new Float32Array(n*3),turn=new Float32Array(n*3)
  const curl=new Float32Array(n*3),twist=new Float32Array(n*3)
  const rest=v3(),joint=v3(),normal=v3()
  const palmInverse=palmRotation.clone().invert()
  for(let i=0;i<n;i++){
    const index=bone[4*i]
    if(detail[2*i]<200||(index!==12&&index!==15))continue
    const side=index===15?1:-1
    rest.fromArray(pos,i*3).sub(bind[index])
    joint.copy(rest);joint.x*=side;joint.applyQuaternion(palmRotation)
    normal.fromBufferAttribute(geo.attributes.normal,i)
    normal.x*=side;normal.applyQuaternion(palmRotation)
    relaxedDigits(joint,normal)
    joint.applyQuaternion(palmInverse);joint.x*=side
    normal.applyQuaternion(palmInverse);normal.x*=side
    joint.sub(rest).toArray(curl,3*i)
    normal.sub(rest.fromBufferAttribute(geo.attributes.normal,i)).toArray(twist,3*i)
    if(index!==15)continue
    rest.fromArray(pos,i*3).sub(bind[15])
    joint.copy(rest).applyQuaternion(palmRotation)
    normal.fromBufferAttribute(geo.attributes.normal,i).applyQuaternion(palmRotation)
    hookDigits(joint,normal)
    joint.applyQuaternion(palmInverse).sub(rest).toArray(closed,3*i)
    normal.applyQuaternion(palmInverse).sub(rest.fromBufferAttribute(geo.attributes.normal,i)).toArray(turn,3*i)
  }
  geo.setAttribute('relaxed',new T.BufferAttribute(curl,3))
  geo.setAttribute('uncurl',new T.BufferAttribute(twist,3))
  geo.setAttribute('hooked',new T.BufferAttribute(closed,3))
  geo.setAttribute('flex',new T.BufferAttribute(turn,3))
  return geo
}

// A rigid transform is represented by a unit dual quaternion. Blending its
// parts instead of matrix entries preserves volume at the elbows and knees.
const vertexShader=`
  attribute vec4 boneNumber,ratio;
  attribute vec2 detail;
  attribute vec3 hooked,flex,relaxed,uncurl;
  uniform float flexion;
  uniform vec3 palmL,palmR;
  uniform float grip;
  uniform vec4 rot[16],dual[16];
  varying vec3 rest,pWorld,nWorld;
  varying vec2 chart;
  vec3 rotateQ(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
  void main(){
    ivec4 joints=ivec4(boneNumber);
    vec4 ref=rot[joints.x],r=ref*ratio.x,t=dual[joints.x]*ratio.x;
    for(int k=1;k<4;k++){
      int i=joints[k];
      float w=dot(ref,rot[i])<0.?-ratio[k]:ratio[k];
      r+=rot[i]*w;
      t+=dual[i]*w;
    }
    float scale=1./max(.00001,length(r));
    r*=scale;t*=scale;
    vec3 delta=2.*(r.w*t.xyz-t.w*r.xyz+cross(r.xyz,t.xyz));
    vec3 p=rotateQ(r,position+grip*hooked+flexion*relaxed)+delta;
    // A relaxed hand is slightly smaller than the first-person grip mesh.
    // Keep the rail contact exact when the hand closes over the board.
    if(joints.x==12||joints.x==15){
      float blend=smoothstep(.012,.061,length(p-(joints.x==12?palmL:palmR)));
      p=mix(p,joints.x==12?palmL:palmR,.084*blend*(1.-grip));
    }
    vec3 n=rotateQ(r,normal+grip*flex+flexion*uncurl);
    pWorld=(modelMatrix*vec4(p,1.)).xyz;
    nWorld=mat3(modelMatrix)*n;
    rest=position/${scale}+vec3(0.,.85,0.);
    chart=detail;
    gl_Position=projectionMatrix*viewMatrix*vec4(pWorld,1.);
  }
`

export class Athlete {
  readonly hair
  readonly head
  private real=new Float32Array(64)
  private dual=new Float32Array(64)
  private q=new T.Quaternion()
  private local=new T.Quaternion()
  private wrist=new T.Quaternion()
  private t=v3()
  private a=v3()
  private b=v3()
  private ax=v3()
  private to=v3()
  private readonly palmL={value:v3()}
  private readonly palmR={value:v3()}
  private readonly bend=v3()
  private readonly pole=v3()
  // Retarget the shared gameplay skeleton to this model. Keep feet and
  // wrists locked to the board and retain each joint's bend direction.
  private fit(start:T.Vector3,mid:T.Vector3,end:T.Vector3,upper:number,lower:number){
    const stretch=Math.max(0,start.distanceTo(end)-upper-lower+.004)*.5
    return solve(this.bend,start,end,this.pole.subVectors(mid,start),upper+stretch,lower+stretch)
  }
  private dyes=palettes[0].map(()=>({value:v3()}))
  private fair={value:0}
  private shoulderCam={value:false}
  private first=new Outride()
  private grip={value:0}
  private flexion={value:0}
  private curl={value:0}
  private seat={value:v3()}
  private collar={value:v3()}
  constructor(private rig:Rig,sky:TideSky,data:ArrayBuffer){
    const [ink,tide,pearl,sunset,detailGold]=this.dyes
    const mat=new T.ShaderMaterial({
      vertexShader,fragmentShader:suitFragment,
      uniforms:{...sky.uniforms,ink,tide,pearl,sunset,detailGold,fair:this.fair,rot:{value:this.real},dual:{value:this.dual},barrel:this.curl,
        palmL:this.palmL,palmR:this.palmR,hipCenter:this.seat,collarPoint:this.collar,grip:this.grip,flexion:this.flexion,shoulderCam:this.shoulderCam}
    })
    const mesh=new T.Mesh(geometry(data),mat)
    const trim=new T.Mesh(fasten(mesh.geometry,scale),mat)
    trim.frustumCulled=mesh.frustumCulled=false
    rig.root.add(mesh,trim)
    this.head=group(rig.root)
    this.hair=new Portrait(this.head,sky)
  }
  private anchor(id:number,location:T.Vector3,q:T.Quaternion){
    const shift=this.t.copy(bind[id]).applyQuaternion(q).negate().add(location)
    q.toArray(this.real,id*4)
    const {x,y,z}=shift,b=id*4
    this.dual[b]=.5*(x*q.w+y*q.z-z*q.y)
    this.dual[b+1]=.5*(y*q.w+z*q.x-x*q.z)
    this.dual[b+2]=.5*(z*q.w+x*q.y-y*q.x)
    this.dual[b+3]=-.5*(x*q.x+y*q.y+z*q.z)
  }
  private link(index:number,start:T.Vector3,end:T.Vector3,base:T.Quaternion) {
    const axis=this.ax.subVectors(bind[index+1],bind[index]).normalize().applyQuaternion(base)
    const dir=this.to.subVectors(end,start).normalize()
    this.q.setFromUnitVectors(axis,dir).multiply(base)
    this.anchor(index,start,this.q)
  }
  pose(st:SurfState,view:number){
    this.fair.value=look.face
    for(let i=0;i<5;i++)this.dyes[i].value.fromArray(palettes[look.suit][i])
    const inside=this.shoulderCam.value=view>=.76
    this.head.visible=!inside
    const r=this.rig,hip=r.hip,body=r.torso
    this.curl.value=st.curl
    this.grip.value=inside&&!st.freestyle?0:smooth(.907,1,st.grab)
    this.flexion.value=(.222+.232*st.land+.437*st.pace+.081*st.drive+.115*st.gather+.08*st.curl)*(1-this.grip.value)
    this.seat.value.copy(hip.position)
    this.anchor(0,hip.position,hip.quaternion)
    this.local.copy(hip.quaternion).slerp(body.quaternion,.49)
    this.a.copy(bind[1]).applyQuaternion(this.local).add(hip.position)
    this.anchor(1,this.a,this.local)
    this.a.copy(bind[2]).applyQuaternion(body.quaternion).add(hip.position)
    this.anchor(2,this.a,body.quaternion)
    this.a.copy(bind[3]).applyQuaternion(body.quaternion).add(hip.position)
    this.a.add(this.b.set(0,.017,-.008).applyQuaternion(body.quaternion))
    this.collar.value.copy(this.a)
    this.anchor(3,this.a,r.head.quaternion)
    this.head.position.copy(this.a)
    this.head.quaternion.copy(r.head.quaternion)
    this.hair.pose(st,body.quaternion)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const foot=r.feet[i],leg=4+3*i
      const thigh=this.a.set(side*.097,-.011,0).applyQuaternion(hip.quaternion).add(hip.position)
      const joint=this.fit(thigh,r.joints[i],foot.position,.428,.422)
      this.link(leg,thigh,joint,hip.quaternion)
      this.local.copy(hip.quaternion).slerp(foot.quaternion,.59)
      this.link(leg+1,joint,foot.position,this.local)
      this.local.setFromAxisAngle(Y,side*.139).premultiply(foot.quaternion)
      this.anchor(leg+2,foot.position,this.local)
      const palm=i?this.palmR:this.palmL
      const shoulder=r.shoulders[i],wrist=r.hands[i].position
      const elbow=this.fit(shoulder,r.joints[i+2],wrist,.282,.263)
      const arm=10+3*i
      if(inside){
        const mounted=this.first
        mounted.place(st,r.root.quaternion,view,i)
        if(i&&st.freestyle&&st.grab){
          mounted.shoulder.lerp(shoulder,st.grab)
          mounted.elbow.lerp(elbow,st.grab)
          mounted.wrist.lerp(wrist,st.grab)
          mounted.q.slerp(r.hands[i].quaternion,st.grab)
        }
        this.link(arm,mounted.shoulder,mounted.elbow,mounted.q)
        this.link(arm+1,mounted.elbow,mounted.wrist,mounted.q)
        palm.value.copy(mounted.wrist)
        this.anchor(arm+2,mounted.wrist,mounted.q)
        continue
      }
      this.link(arm,shoulder,elbow,body.quaternion)
      this.local.copy(this.q)
      this.link(arm+1,elbow,wrist,this.local)
      // Let the fingers trail below the forearm as it banks toward the wall.
      this.b.copy(south).applyQuaternion(this.q)
      const turn=this.wrist.setFromUnitVectors(this.b,this.a.copy(this.b).lerp(south,.244-.117*st.land+.081*st.air).normalize())
      this.q.premultiply(turn)
      const pitch=(1-st.land)*(-.34+.19*st.lean*side-.157*st.air+.063*st.drive)
      this.q.multiply(this.wrist.setFromAxisAngle(Y,side*pitch))
      if(i&&st.grab>0)this.q.slerp(r.hands[i].quaternion,st.grab)
      palm.value.copy(wrist)
      this.anchor(arm+2,wrist,this.q)
    }
    this.seat.value.applyQuaternion(r.root.quaternion).applyQuaternion(r.root.parent!.quaternion).add(r.root.parent!.position)
    this.collar.value.applyQuaternion(r.root.quaternion).applyQuaternion(r.root.parent!.quaternion).add(r.root.parent!.position)
  }
}
