import * as T from 'three'
import { rng, TAU } from '../core/math'

// Evaluate a periodic spectrum once. R,G store the two surface gradients,
// B the elevation, A a caustic light field obtained by tracing the refracted
// rays onto a shallow plane. The animated shader samples several moving bands.
let pixels:Uint8Array|undefined
const size=512
function spectrum(){
  const n=size,m=n-1,count=n*n,random=rng(70192)
  const values=new Float32Array(count)
  const sine=Float32Array.from({length:n},(_,i)=>Math.sin(TAU*i/n))
  for (let j=0;j<108;j++){
    const a=TAU*random(),k=3.65*Math.pow(25,j/108)
    const x=Math.round(Math.cos(a)*k*.784),y=Math.round(Math.sin(a)*k)
    const phase=Math.floor(n*random())
    const gain=(.7+.45*random())/k
    for(let row=0;row<n;row++){
      let p=(phase+y*row)&m
      for(let i=row*n,end=i+n;i<end;i++,p+=x)values[i]+=sine[p&m]*gain
    }
  }
  const bytes=new Uint8Array(count*4),light=new Float32Array(count)
  const pack=(s:number)=>Math.round(127.5+127.5*Math.tanh(s))
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x
    const dx=(values[y*n+((x+1)&m)]-values[y*n+((x-1)&m)])*4.78
    const dy=(values[((y+1)&m)*n+x]-values[((y-1)&m)*n+x])*4.78
    bytes[4*i]=pack(dx)
    bytes[4*i+1]=pack(dy)
    bytes[4*i+2]=pack(values[i]*.91)
    const a=x+dx*4.4,b=y+dy*4.4
    const ia=Math.floor(a),ib=Math.floor(b),u=a-ia,v=b-ib
    light[(ib&m)*n+(ia&m)]+=(1-u)*(1-v)
    light[(ib&m)*n+((ia+1)&m)]+=u*(1-v)
    light[((ib+1)&m)*n+(ia&m)]+=(1-u)*v
    light[((ib+1)&m)*n+((ia+1)&m)]+=u*v
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x
    const power=(4*light[i]+light[y*n+((x+1)&m)]+light[y*n+((x-1)&m)]
      +light[((y+1)&m)*n+x]+light[((y-1)&m)*n+x])/8
    bytes[4*i+3]=Math.round(255*(1-Math.exp(-.241*power)))
  }
  return bytes
}
export function capillary(){
  const map=new T.DataTexture(pixels??=spectrum(),size,size,T.RGBAFormat,T.UnsignedByteType)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  return map
}
