import * as T from 'three'
import type { Rig } from '../athlete/rig'
import { smooth } from '../core/math'
import { group, v3, Y } from '../world/graphics'
import type { SurfState } from '../levels/wave'
import type { TideSky } from './sky'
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
  geo.setIndex(suit)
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
  private shoulderCam={value:false}
  private first=new Outride()
  private grip={value:0}
  private flexion={value:0}
  private curl={value:0}
  private seat={value:v3()}
  private collar={value:v3()}
  constructor(private rig:Rig,sky:TideSky,data:ArrayBuffer){
    const mat=new T.ShaderMaterial({
      vertexShader,fragmentShader:suitFragment,
      uniforms:{...sky.uniforms,rot:{value:this.real},dual:{value:this.dual},barrel:this.curl,
        hipCenter:this.seat,collarPoint:this.collar,grip:this.grip,flexion:this.flexion,shoulderCam:this.shoulderCam}
    })
    const mesh=new T.Mesh(geometry(data),mat)
    mesh.frustumCulled=false
    rig.root.add(mesh)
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
    const inside=this.shoulderCam.value=view>=.76
    this.head.visible=!inside
    const r=this.rig,hip=r.hip,body=r.torso
    this.curl.value=st.curl
    this.grip.value=inside?0:smooth(.907,1,st.grab)
    this.flexion.value=(.114+.438*st.land+.374*st.pace)*(1-this.grip.value)
    this.seat.value.copy(hip.position)
    this.anchor(0,hip.position,hip.quaternion)
    this.local.copy(hip.quaternion).slerp(body.quaternion,.49)
    this.a.copy(bind[1]).applyQuaternion(this.local).add(hip.position)
    this.anchor(1,this.a,this.local)
    this.a.copy(bind[2]).applyQuaternion(body.quaternion).add(hip.position)
    this.anchor(2,this.a,body.quaternion)
    this.a.copy(bind[3]).applyQuaternion(body.quaternion).add(hip.position)
    this.collar.value.copy(this.a)
    this.anchor(3,this.a,r.head.quaternion)
    this.head.position.copy(this.a)
    this.head.quaternion.copy(r.head.quaternion)
    this.hair.pose(st)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const joint=r.joints[i],foot=r.feet[i],leg=4+3*i
      const thigh=this.a.set(side*.097,-.011,0).applyQuaternion(hip.quaternion).add(hip.position)
      this.link(leg,thigh,joint,hip.quaternion)
      this.local.copy(hip.quaternion).slerp(foot.quaternion,.59)
      this.link(leg+1,joint,foot.position,this.local)
      this.local.setFromAxisAngle(Y,side*.139).premultiply(foot.quaternion)
      this.anchor(leg+2,foot.position,this.local)
      const shoulder=r.shoulders[i],elbow=r.joints[i+2],wrist=r.hands[i].position
      const arm=10+3*i
      if(inside){
        const mounted=this.first
        mounted.place(st,r.root.quaternion,view,i)
        this.link(arm,mounted.shoulder,mounted.elbow,mounted.q)
        this.link(arm+1,mounted.elbow,mounted.wrist,mounted.q)
        this.anchor(arm+2,mounted.wrist,mounted.q)
        continue
      }
      this.link(arm,shoulder,elbow,body.quaternion)
      this.local.copy(this.q)
      this.link(arm+1,elbow,wrist,this.local)
      // Let the fingers trail below the forearm as it banks toward the wall.
      this.b.copy(south).applyQuaternion(this.q)
      const turn=this.wrist.setFromUnitVectors(this.b,this.a.copy(this.b).lerp(south,.32-.179*st.land).normalize())
      this.q.premultiply(turn)
      if(i&&st.grab>0)this.q.slerp(r.hands[i].quaternion,st.grab)
      this.anchor(arm+2,wrist,this.q)
    }
    this.seat.value.applyQuaternion(r.root.quaternion).add(r.root.parent!.position)
    this.collar.value.applyQuaternion(r.root.quaternion).add(r.root.parent!.position)
  }
}
