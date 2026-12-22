import * as T from 'three'
import { clamp, smooth, TAU } from '../core/math'
import type { SurfState } from '../levels/wave'
import type { TideSky } from '../tide/sky'
import { group } from '../world/graphics'
import { canopyShade } from '../cove/canopy'
import { directLight } from '../tide/shade'
import { Tresses } from './tresses'

// Dimensions are millimetres, in coordinates of the moving neck joint.
// Horizontal sections specify height, half width, brow side and occiput.
const outline=[
  [43, .1,-90,-89],
  [45,13,-101,-68],
  [52,29,-109,-43],
  [61,42,-112,-18],
  [73,57,-111,12],
  [85,69,-109,38],
  [98,79,-108,61],
  [115,87,-108,77],
  [137,95,-110,88],
  [154,99,-113,94],
  [169,100,-114,99],
  [187,99,-116,104],
  [207,100,-119,107],
  [228,101,-120,107],
  [249,98,-117,104],
  [269,89,-108,97],
  [287,76,-92,82],
  [302,56,-72,62],
  [314,34,-48,39],
  [320, .1,-6,-5]
]
function section(slice:number,i:number){
  const j=Math.floor(slice),f=slice-j
  const get=(k:number)=>outline[clamp(k,0,outline.length-1)][i]
  const a=get(j-1),b=get(j),c=get(j+1),d=get(j+2)
  return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(-a+3*b-3*c+d)))
}
const sq=(x:number)=>x*x
function relief(x:number,h:number){
  const f=(width:number,height:number,u:number,v:number)=>Math.exp(-sq((x-u)/width)-sq((h-v)/height))
  const brow=-5*f(47,11,46,201)+5.3*f(34,20,49,179)
  const socket=3.71*f(30,16,49,173)-10.36*f(19.7,13.8,48,173)
  const cheek=-7.55*f(25,24,61,139)
  const bridge=-10*f(10.45,32,0,145)-4.7*f(8.1,35,0,143)
  const nose=-16.6*f(11.84,10.33,0,124)-7.56*f(7.58,7.24,12.74,122)
    +3.04*f(3.64,2.8,8,117.6)-1.74*f(3.63,4.33,0,116)
  const lips=-5.84*f(32,6.7,0,99.3)-4.52*f(25,6.84,0,89.4)
    +1.96*f(18,2.63,0,94.7)-3.72*f(34,19,0,97.6)
  const dimple=3.24*f(6.46,6.47,43,107)
  return brow+socket+cheek+bridge+nose+lips+dimple
}
function mask(){
  const data:number[]=[],indices:number[]=[]
  const chords=224,rows=152
  for(let i=0;i<=rows;i++){
    const row=(outline.length-1)*i/rows
    const h=section(row,0),rx=section(row,1),a=section(row,2),b=section(row,3)
    for(let j=0;j<chords;j++){
      const ang=(j/chords-.5)*TAU,c=Math.cos(ang),x=Math.sin(ang)*rx
      const m=(a+b)*.5
      const round=.78+.22*smooth(207,295,h)
      let z=m-(b-m)*Math.sign(c)*Math.abs(c)**(c>0?round:1.)
      if(c>0)z+=smooth(.015,.582,c)*relief(Math.abs(x),h)
      data.push(x,h,z)
      if(i<rows){
        const p=i*chords+j,q=i*chords+(j+1)%chords
        indices.push(p,p+chords,q,q,p+chords,q+chords)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(data,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

const vertexShader=`
  varying vec3 rest,wp,wn;
  uniform vec4 mood;
  float sq(float x){return x*x;}
  void main(){
    vec3 p=position;
    float x=abs(position.x);
    float smile=mood.y;
    float m=smoothstep(57.,105.,-p.z);
    float cheek=exp(-sq((x-48.)/33.)-sq((p.y-132.)/23.));
    float corner=exp(-sq((x-40.)/18.)-sq((p.y-105.)/14.));
    float jaw=1.-smoothstep(48.,101.,p.y);
    p.y+=m*(smile-.68)*(corner*6.+cheek*4.);
    p.y-=m*mood.z*jaw*9.;
    p.x+=m*smile*corner*sign(p.x)*2.;
    p.z-=m*smile*cheek*1.43;
    wp=(modelMatrix*vec4(p,1.)).xyz;
    wn=normalize(mat3(modelMatrix)*normal);
    rest=position;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`

const fragmentShader=`
  ${directLight}
  ${canopyShade}
  varying vec3 rest,wp,wn;
  uniform vec4 mood;
  uniform vec2 gaze;
  uniform vec3 sun,moon;
  uniform vec4 realms;
  uniform float barrel;
  float sq(float x){return x*x;}
  float sat(float x){return clamp(x,0.,1.);}
  float softness(float d){return max(.077,.552*fwidth(d));}
  float edge(float d){float w=softness(d);return smoothstep(-w,w,d);}
  float cloud(vec2 p,vec2 r){vec2 d=p/r;return exp(-dot(d,d));}
  float disc(vec2 p,float r){return edge(r-length(p));}
  const vec3 dark=vec3(.025,.0073,.005);
  // One continuous coordinate chart over the rounded sockets. The iris
  // moves behind both lids, the lash line follows the closing eyelid.
  vec3 eyes(vec3 skin,vec2 pt,float side,out float sheen){
    float x=pt.x,h=pt.y;
    float eye=mood.x,smile=mood.y;
    float q=sat((x-23.)/54.);
    float span=max(.0,4.*q*(1.-q));
    float line=163.2+6.93*q+2.1*pow(span,.81);
    float high=line+17.76*(1.103-.21*q)*pow(span,.652);
    float low=line-9.23*pow(span,.638)+1.92*smile*span;
    float upper=mix(high,low+1.18*span,eye);
    float lid=upper-h,waterline=h-low;
    float width=min(x-23.,77.-x);
    float sclera=min(lid,waterline);
    float orbit=cloud(pt-vec2(49.,178.),vec2(34.,25.));
    skin*=1.-vec3(.289,.479,.605)*orbit;
    skin*=1.-.157*exp(-sq((h-high-5.12)*.612))*span*span;
    skin*=1.-.16*exp(-sq((h-low+2.11)*.39))*span;
    skin+=vec3(.137,.078,.029)*exp(-sq((h-upper-3.)*.61))*span*eye;
    vec2 center=vec2(48.05+side*gaze.x,172.35+gaze.y);
    vec2 u=pt-center;
    u.x*=1.014;
    float radius=length(u);
    float angle=atan(u.y,u.x*side);
    float fiber=.73+.13*sin(38.*angle+radius*1.2)+.14*sin(69.*angle+radius*.46);
    float amber=sat(.47-.032*u.y)*(.466+.77*fiber);
    vec3 iris=mix(vec3(.028,.007,.003),vec3(.436,.154,.023),amber);
    iris=mix(iris,vec3(.023,.009,.004),smoothstep(12.33,14.31,radius));
    iris=mix(iris,vec3(.005,.002,.009),edge(8.41-radius));
    vec3 white=mix(vec3(.955,.757,.634),vec3(.736,.698,.706),smoothstep(0.,10.,width));
    vec3 globe=mix(white,iris,edge(14.33-radius));
    globe*=.51+.49*smoothstep(.23,6.83,lid);
    globe*=.66+.34*smoothstep(.0,4.2,min(width,waterline));
    globe+=vec3(.026,.043,.062)*cloud(u-vec2(-1.,7.),vec2(9.,5.));
    float shine=disc(u-vec2(4.56*side,5.42),2.12)+.86*disc(u-vec2(.79*side,3.51),.89);
    shine+=.39*disc(u+vec2(5.81*side,5.6),.966);
    float whiteMask=edge(min(width-.024,sclera))*(1.-smoothstep(.73,.939,eye));
    skin=mix(skin,globe,whiteMask);
    sheen=shine*whiteMask;
    float liner=1.26+2.99*q+2.98*q*q;
    float thick=edge(min(width+.013,min(upper+liner-h,h-upper+1.)));
    float bottom=edge(min(width+.015,.64+.46*q-abs(h-low)))*.51;
    skin=mix(skin,dark,.96*max(thick,bottom));
    // Softly taper the outer lash tips.
    float fan=0.;
    for(int i=0;i<4;i++){
      float j=float(i);
      float t=sat((x-67.-2.*j)/(7.6+j));
      float y=mix(181.5-1.286*j,164.68-.291*j,eye)+t*t*(5.82+.69*j)-t*(3.31-.36*j);
      fan=max(fan,edge((1.-t)*1.57-abs(h-y))*smoothstep(.0,.21,t)*(1.-t*.49));
    }
    skin=mix(skin,dark,fan);
    float f=sat((x-18.)/65.);
    float browY=199.37+11.39*sin(f*2.543)-5.31*pow(f,7.)+mood.w*(2.-4.3*f)+side*1.81*smile*(1.-f);
    float breadth=pow(max(.0,4.*f*(1.-f)),.673)*(8.-6.8*f);
    float brow=edge(breadth-abs(h-browY))*smoothstep(.001,.056,f)*(1.-smoothstep(.94,.999,f));
    float grain=.84+.16*sin(3.24*x-1.12*h);
    return mix(skin,vec3(.033,.009,.006)*grain,brow);
  }
  vec3 smile(vec3 skin,vec2 p){
    float x=p.x,y=p.y;
    float reach=39.7+4.8*mood.y;
    float t=sat(x/reach),k=mood.y;
    float corner=pow(t,2.46);
    float seam=94.3+(2.9+10.5*k)*corner;
    float bow=1.-pow(t,1.51);
    float top=seam+bow*(9.1-1.26*exp(-sq(x/6.1)));
    float opening=mood.z*bow*11.3;
    float low=seam-13.74*(1.-t*t)-.693*opening;
    vec3 color=mix(vec3(.481,.071,.041),vec3(.294,.034,.018),smoothstep(seam-2.,seam+2.,y));
    color*=.86+.14*smoothstep(0.,7.3,abs(y-seam));
    color+=vec3(.192,.093,.056)*cloud(p-vec2(5.,seam-6.94-opening),vec2(12.,1.67));
    float outline=min(y-low,top-y);
    skin=mix(skin,color,smoothstep(-.67,.69,outline)*(1.-smoothstep(reach-1.9,reach+.12,x)));
    vec3 parted=vec3(.067,.009,.008);
    float teeth=opening*.593*(1.-smoothstep(19.,38.,x));
    parted=mix(parted,vec3(.991,.786,.621),edge(y-seam+teeth-.42)*smoothstep(.25,1.89,teeth));
    skin=mix(skin,parted,edge(min(seam+.51-y,y-seam+opening+.49))*(1.-smoothstep(reach-2.16,reach+.82,x)));
    skin*=1.-.443*cloud(p-vec2(reach,97.2+10.5*k),vec2(3.7,3.));
    return skin;
  }

  void main(){
    vec3 n=normalize(wn),v=normalize(cameraPosition-wp);
    float night=realms.w;
    float side=sign(rest.x),x=abs(rest.x),h=rest.y;
    vec2 p=vec2(x,h);
    vec3 skin=vec3(.516,.158,.073);
    float front=smoothstep(44.,86.,-rest.z);
    skin*=1.-.32*smoothstep(226.,271.,h);
    float cheek=cloud(p-vec2(62.,143.),vec2(34.,19.));
    float blush=front*(1.17*cheek+.35*cloud(p-vec2(6.,129.),vec2(25.,20.)));
    skin*=1.+blush*vec3(.118,-.361,-.148);
    float sparkle=0.;
    if(rest.z<-42.){
      vec3 face=skin;
      float nose=cloud(p-vec2(0.,121.),vec2(22.,12.));
      face*=1.-vec3(.111,.265,.189)*nose;
      face*=1.-.458*cloud(p-vec2(1.,115.),vec2(15.,2.9));
      face*=1.-.752*cloud(p-vec2(9.2,117.),vec2(4.37,2.02));
      face+=vec3(.157,.069,.042)*cloud(p-vec2(0.,127.5),vec2(6.,2.49));
      face*=1.-.122*cloud(p-vec2(0.,79.),vec2(19.,2.38));
      vec2 dotP=rest.xy;
      float freckles=disc(dotP-vec2(-8.,144.),1.27)+disc(dotP-vec2(12.,151.),1.14)+
        disc(dotP-vec2(4.,143.),1.01)+disc(dotP-vec2(15.,143.),.83)+
        disc(dotP-vec2(-1.,152.),1.13)+disc(dotP-vec2(-14.,147.),.77);
      freckles+=.64*(disc(p-vec2(57.+2.*side,149.),.81)+disc(p-vec2(63.,146.+side),.64));
      face*=1.-vec3(.352,.461,.312)*freckles;
      if(h>64.&&h<117.)face=smile(face,p);
      if(h>142.&&h<234.)face=eyes(face,p,side,sparkle);
      skin=mix(skin,face,front);
    }
    float shadow=max(shadeAt(wp,n,1.33),shadeTree(wp,n));
    vec3 dir=normalize(mix(sun,moon,night)),halfway=normalize(v+dir);
    float key=sat(dot(n,dir)*.5+.5),up=sat(n.y*.5+.5);
    float rim=pow(1.-sat(dot(n,v)),2.64);
    float light=(1.-barrel*.54)*(1.-.7*shadow);
    vec3 bounce=mix(vec3(.416,.436,.523),vec3(.863,.759,.735),up);
    vec3 hue=mix(vec3(.862,1.,1.13),vec3(1.),front);
    vec3 sunlit=vec3(1.08,.714,.439)*key*key*light;
    vec3 lit=skin*hue*(bounce*(1.-.33*barrel)+sunlit);
    lit*=1.-.1*shadow;
    lit+=light*pow(sat(dot(n,halfway)),59.)*.071*vec3(1.,.676,.492);
    lit+=rim*(vec3(1.19,.539,.144)*key*key*light+vec3(.063,.032,.018));
    vec3 lunar=skin*vec3(.159,.282,.51)*(.64+.68*up);
    lunar+=rim*vec3(.093,.289,.49)*(.44+.56*key)+.016*vec3(.17,.44,.9)*up;
    lit=mix(lit,lunar,night)+vec3(1.81,1.97,2.31)*sparkle*(1.-night*.39);
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`

export class Portrait {
  private readonly mood=new T.Vector4()
  private readonly gaze=new T.Vector2()
  private readonly barrel={value:0}
  private readonly hair:Tresses
  constructor(parent:T.Group,sky:TideSky){
    const g=group(parent)
    g.scale.setScalar(.001)
    const material=new T.ShaderMaterial({
      vertexShader,fragmentShader,uniforms:{...sky.uniforms,mood:{value:this.mood},gaze:{value:this.gaze},barrel:this.barrel}
    })
    const head=new T.Mesh(mask(),material)
    g.add(head)
    this.hair=new Tresses(g,sky)
  }
  pose(a:SurfState){
    const f=(a.time+.319*Math.sin(.818*a.time)+2.31)%4.79-1.61
    const shut=smooth(-.098,-.006,f)*smooth(.134,.018,f)
    const squint=.034+.16*a.curl+.156*a.impact+.075*Math.abs(a.lean)
    const worry=(a.outcome?.05:a.threat)*.81
    const smile=.556+.283*a.air+.072*Math.sin(a.time*2.61)-.131*a.curl-.491*worry+.251*Math.max(a.outcome,0)+.112*a.lookBack
    const breath=.356*worry+.187*a.pace+.732*smooth(.18,.919,a.air)+.248*smooth(.57,.9,a.power)*(.5+.48*Math.cos(a.time*2.38))+.41*Math.max(a.outcome,0)+.17*a.lookBack
    this.mood.set(squint+(1-squint)*shut,smile,breath,.28*Math.sin(a.time*1.936)+.71*a.air+.512*worry)
    this.gaze.set(2.511*a.steer+.675*Math.sin(a.time*2.1)-1.16*a.trick,-.137-.72*a.curl-1.45*a.air+1.2*a.trick)
    this.barrel.value=a.curl
    this.hair.pose(a)
  }
}
