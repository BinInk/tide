import * as T from 'three'
import { gridIndex, type Node, v3 } from '../world/graphics'
import { duskGLSL, type TideSky } from '../tide/sky'
import { directLight } from '../tide/shade'
import { rng, smooth } from '../core/math'
import { vicinity, type Section } from '../sea/sets'
import { lipGLSL } from './lip'
import { shoulderGLSL } from '../sea/shoulder'
import { surgeGLSL } from './field'
import type { SurfState } from '../levels/wave'

// The source and receiving lips meet over the axis, leaving an asymmetric
// opening to the sky. The free edge curls back into a rounded outer skin.
// spray and the two surfaces are sampled from the same crest profile.
const breakerProfile=`
  ${surgeGLSL}
  uniform float handed,clockTime,spilling,openSea;
  uniform vec3 currentSet;
  ${lipGLSL}
  ${shoulderGLSL}
  vec2 rangeAt(float d,float t){
    float rise=smoothstep(.22,.978,rollSize.w);
    float age=currentSet.z-(clockTime-t);
    float lift=rise*smoothstep(.08,.962,age-.597*clamp(d/rollSize.x,.0,1.));
    return vec2(-.073,mix(1.62,lipEdge(d,t),lift));
  }
  float foldAt(float d){
    float arrival=.67*clamp(d/rollSize.x,0.,1.);
    float lift=smoothstep(.0,1.21,currentSet.z-arrival);
    float loss=mix(-47.,rollSize.x+42.,spilling*(1.48-.48*spilling));
    float ragged=2.81*sin(.62*d-1.13*clockTime)+1.77*sin(1.178*d+clockTime);
    ragged=mix(ragged,2.29*sin(.391*d-1.13*clockTime)+.94*sin(.811*d+clockTime),openSea);
    float run=smoothstep(-24.,-6.,d)*(1.-smoothstep(5.,22.,d-rollSize.x));
    run=mix(run,smoothstep(-18.,3.,d)*(1.-smoothstep(-3.,18.,d-rollSize.x)),openSea);
    return rollSize.w*lift*smoothstep(loss-18.,loss+18.,d+ragged)*run;
  }
  vec3 wallPoint(float angle,float d,float shell,float edge,float t){
    float radius=rollRadius(d,t);
    vec2 dir=vec2(sin(angle),-cos(angle));
    float fold=foldAt(d);
    float crest=smoothstep(.0,1.,edge)*smoothstep(.026,.287,1.+dir.y);
    float drift=sin(d*.43+t*1.17+.46*angle+rollSize.z);
    float current=sin(.796*d+3.*angle-2.4*t)+.45*sin(1.57*d+7.1*angle+1.827*t);
    float scatter=sin(2.37*d+6.*angle+4.*t)+.5*sin(5.12*d-3.5*t);
    float lip=.224*drift+.127*current+.11*scatter;
    float roughness=(.024*drift+.017*current+.01*scatter)*smoothstep(.0,.24,1.-dir.y*dir.y);
    // Keep churning foam on the outside. Moving the load-bearing face by
    // the full spray amplitude can swallow the board on a long high line.
    float surge=(.323+.677*shell)*roughness+crest*lip*(.026+.974*shell);
    float depth=bendWave(d,angle,t)+shell*(.398+.146*drift+1.121*(1.-crest))+surge;
    vec2 face=dir*(radius+depth);
    face.y+=radius;
    // The outer shoulder falls down to the unbroken water.
    {
      float arc=min(3.14159265,rangeAt(d,t).y);
      float top=smoothstep(.052,1.,1.+dir.y);
      if(angle<=arc||arc<3.14158){
        vec2 outer=shoulderPoint(d,radius,min(angle,arc),t,arc);
        if(angle>arc){
          // Round over the free edge between the inner wall and the
          // sloping shoulder. Both half curves share their end points.
          float seal=angle-arc;
          outer+=radius*seal*vec2(-.24,.57);
        }
        face=mix(face,outer,shell);
      }else{
        // Curl forward and down. Keep the underside on the same rail
        // as the rider and join the two skins smoothly over the crown.
        float tip=smoothstep(3.14,3.814,angle);
        float h=.756+.121*sin(.27*d-1.61*t);
        face.y=mix(face.y,radius+dir.y*(radius+bendWave(d,angle,t)+shell*h),openSea*(1.-tip));
        float forward=(1.-fold)*crest*top*tip;
        face.x-=forward*(3.42+2.63*spilling+.474*current)*openSea;
        face.y-=spilling*top*(1.-fold)*1.54*tip*openSea;
        float over=max(.0,-face.x-.161*radius)/(1.85*radius+3.37);
        float cap=(radius*2.+bendWave(d,3.14159265,t)+h)*(1.-smoothstep(.0,1.,over));
        face.y=mix(face.y,min(face.y,cap),shell*openSea);
        // Where the swell tapers, let the falling curtain fan outward
        // before it hits. Keep the shallowing tunnel open at both ends.
        float flare=max(-d,d-rollSize.x);
        face.x+=openSea*smoothstep(2.,10.4,flare)*smoothstep(3.14,3.61,angle)*min(4.1,-face.x*.81);
      }
    }
    // Flare both shoulders away from the approach. The board is
    // merging across the floor and the follow lens is still farther
    // outside its line. Reach the true circle at zero slope.
    face.x+=shoulderOffset(d);
    vec2 bank=vec2(-rollBase.w,rollBase.z)*handed;
    // Emit spray from the historical position of the moving lip.
    vec2 xz=rollBase.xy+d*rollBase.zw+face.x*bank-(clockTime-t)*currentSet.xy;
    xz-=bank*crest*spilling*(1.-fold)*2.97*(1.-openSea);
    float level=tideFloor(xz,t);
    if(openSea>0.)level=mix(level,.043*sin(xz.x*.66-xz.y*.44-2.4*t)+.061*sin(.32*xz.y-.16*xz.x+1.57*t)+.019,openSea);
    float y=level+face.y*fold-.23*(1.-fold)-.016;
    return vec3(xz.x,y,xz.y);
  }
`
const waterVertex=`
  ${breakerProfile}
  varying vec3 pWorld;
  varying vec4 surface;
  varying vec4 data;
  void main(){
    float d=position.y*(rollSize.x+46.)-24.;
    float j=position.x;
    float shell=position.z;
    vec2 arc=rangeAt(d,clockTime);
    float theta=mix(arc.x,arc.y,clamp(j,0.,1.));
    float g=min(theta-arc.x,arc.y-theta);
    float roundness=.267/rollSize.y;
    if(j<0.)theta-=roundness*sin(-j*3.14159);
    if(j>1.)theta+=roundness*sin((j-1.)*3.14159);
    float edge=1.-smoothstep(.0,.541,g);
    pWorld=wallPoint(theta,d,shell,edge,clockTime);
    vec3 lateral=vec3(-rollBase.w,0.,rollBase.z)*handed;
    vec3 n=vec3(0.,cos(theta),0.)-lateral*sin(theta);
    vec3 tangent=vec3(0.,sin(theta),0.)+lateral*cos(theta);
    float roll=(j<0.?-j:(j>1.?1.-j:0.))*3.14159;
    vec3 normal=j<0.||j>1.?n*cos(roll)-tangent*sin(roll):mix(n,-n,shell);
    data=vec4(normal,foldAt(d));
    surface=vec4(theta,d,g,shell);
    gl_Position=projectionMatrix*viewMatrix*vec4(pWorld,1.);
  }
`

const waterFragment=`
  ${duskGLSL}
  ${directLight}
  ${surgeGLSL}
  uniform sampler2D bubbles,ripples;
  uniform vec3 shoe;
  uniform float handed,openSea;
  uniform vec4 wakeOnLip;
  uniform float trailBend;
  varying vec3 pWorld;
  varying vec4 surface;
  varying vec4 data;
  const mat2 turn=mat2(.843,.538,-.538,.843);
  void main(){
    float a=surface.x,d=surface.y,t=clockTime,night=nightAt(pWorld);
    float lip=smoothstep(.291,1.87,pWorld.y);
    float dist=distance(cameraPosition,pWorld);
    float height=smoothstep(.01,2.*rollSize.y,pWorld.y);
    float off=breakLocal(pWorld.xz).x*handed;
    float back=smoothstep(.317,.889,surface.w)*smoothstep(.7,.99,abs(off)/rollSize.y);
    vec2 coord=mix(vec2(a*rollSize.y,d),vec2(off+.347*d,.843*d-.529*pWorld.y),mix(back,surface.w,openSea));
    vec2 flow=coord-vec2(1.77*t+.291*sin(.418*d-t*1.482),.34*t+.96*sin(a*.814-t*.43));
    // The water runs up the steep side, over the lip and down the
    // open face. Arc length increases with the wave's handedness, and
    // the outer skin runs from the shoal towards the curling crown.
    float outsideSkin=smoothstep(.28,.81,surface.w);
    float wallRun=1.-outsideSkin;
    flow.x+=openSea*(outsideSkin*4.18-2.23*wallRun)*t;
    flow.y-=openSea*(.91+.89*wallRun)*t;
    vec2 stream=flow*vec2(.043,.167);
    vec4 silk=texture2D(ripples,stream);
    vec4 wave=texture2D(ripples,flow*.063+vec2(.006,-.029)*t);
    vec4 roll=texture2D(ripples,turn*(flow*.208)+(wave.rg-.5)*.027);
    vec4 tiny=texture2D(ripples,flow*vec2(.601,.747)+vec2(-.074,.034)*t+(roll.gr-.5)*.034);
    vec2 cap=(wave.rg-.5)+.63*((roll.rg-.5)*turn)+.323*(tiny.rg-.5)+.113*(silk.rg-.5);
    float web=texture2D(bubbles,flow*vec2(.116,.166)+cap*.017).r;
    float lace=texture2D(bubbles,turn*(flow*.379)+cap*.019).r;
    float pearl=texture2D(bubbles,flow*vec2(1.21,.86)-t*.082+cap*.032).r;
    float crest=lip*(1.-smoothstep(.012,.386,surface.z+.18*(wave.b-.5)+.089*(lace-.32)));
    float film=1.-smoothstep(.081,1.573,surface.z+.5*(wave.b-.5));
    vec3 V=normalize(cameraPosition-pWorld);
    vec3 forward=vec3(rollBase.z,0.,rollBase.w);
    vec3 tangent=vec3(-rollBase.w,0.,rollBase.z)*(handed*cos(a))+vec3(0.,sin(a),0.);
    vec3 baseN=normalize(data.xyz);
    vec3 panel=cross(dFdx(pWorld),dFdy(pWorld));
    panel*=inversesqrt(max(.0000000000001,dot(panel,panel)));
    if(dot(panel,baseN)<0.)panel=-panel;
    vec3 N=normalize(mix(baseN,panel,mix(.412+.39*crest,.946,openSea*back))+(tangent*cap.x+forward*cap.y)*(.164+.122*crest));
    if(dot(V,N)<0.)N=-N;
    vec3 R=reflect(-V,N);
    vec3 sunDir=normalize(mix(sun,moon,night));
    float view=sat(dot(V,N));
    float incidence=dot(sunDir,N);
    float gateway=smoothstep(.53,1.02,abs(dot(R,forward)));
    float facing=smoothstep(-.15,.35,R.y);
    vec3 sky=twilightAt(normalize(vec3(R.x,max(.001,R.y),R.z)),night);
    vec3 wall=mix(vec3(.003,.076,.11),vec3(.007,.281,.296),sat(.5+.49*R.y+.19*silk.b));
    wall*=mix(vec3(1.),vec3(.043,.154,.354),night);
    float outside=outsideSkin;
    float leak=mix(.057,.852,gateway)+.48*outside+.127*crest;
    vec3 env=mix(wall,sky,sat(leak)*(.217+.783*facing));
    float fr=.029+.88*pow(1.-view,5.);
    float net=wave.b*.41+roll.b*.21+.6*silk.b+.327*silk.a+.483*wave.a-.635;
    float rays=sq(sat(net+.24*dot(-V,sunDir)));
    float density=sat(.936-.77*height-.444*film+.117*incidence+.14*(roll.b-.5)+.119*(silk.b-.5)-.065*rays);
    float trans=exp(-3.571*density);
    float halo=pow(sat(dot(-V,sunDir)),8.);
    vec3 color=vec3(.001,.034,.071)+vec3(.004,.653,.582)*exp(-density*vec3(7.1,4.6,3.33))*(.71+.51*silk.b+.49*rays);
    color+=vec3(.008,.169,.184)*rays*(.226+.62*height+.28*film);
    color+=vec3(.249,.439,.268)*sq(trans)*(.89+.82*halo);
    color+=vec3(.471,.184,.041)*halo*(.213+.92*film)*trans;
    float base=smoothstep(.02,1.34,pWorld.y+cap.x*.12);
    color=mix(vec3(.004,.13,.149)*(.648+.453*wave.b),color,base);
    if(night>0.){
      vec3 bio=vec3(.001,.004,.031)+color*vec3(.009,.088,.238);
      bio+=vec3(.003,.174,.265)*(rays*.46+trans*.517);
      bio+=vec3(.088,.035,.157)*sq(sat(.33+.59*silk.a-.22*cap.y))*height;
      color=mix(color,bio,night);
    }
    color=mix(color,env,fr);
    vec3 tint=mix(vec3(1.,.597,.294),vec3(.158,.431,.694),night);
    float shine=sat(dot(R,sunDir));
    color+=tint*(5.7*pow(shine,2401.)+.736*pow(shine,217.)+.072*pow(shine,31.));
    float flecks=sat(.88*web+.53*lace+.291*pearl);
    float shoulder=smoothstep(.31,.69,wave.b+.17*(roll.b-.5));
    float white=crest*(.301+flecks*.83+.331*pearl)+
      lip*flecks*(.089+.104*height+.211*film)*(.17+.83*shoulder);
    white+=back*(.052+.167*shoulder+.113*silk.b)*flecks;
    float windward=smoothstep(2.23,3.14,a)*(1.-smoothstep(3.14,3.49,a));
    float comb=windward*sat(.87*web+.69*lace+.27*pearl+.264*silk.b-.412);
    float streamers=smoothstep(.21,.92,.41*sin(.486*d-3.72*t+wave.r*1.82+.4*a)
      +.66*sin(.189*d-1.47*t+rollSize.z)+.27*(lace+web));
    white+=openSea*(comb*(.63+.331*streamers)+lip*film*flecks*(.19+.34*streamers));
    white+=smoothstep(.0,.21,1.-data.w)*lip*flecks*(.12+.45*film);
    float rim=lip*(1.-smoothstep(.02,.096+web*.114,surface.z));
    white+=rim*.294;
    // A pressurised line stays behind the rails on the rotating surface.
    float trail=0.;
    if(wakeOnLip.w>.001){
      float behind=wakeOnLip.x-d;
      float lag=clamp(behind,.0,7.);
      float ideal=max(0.,wakeOnLip.y-wakeOnLip.z*lag+.5*lag*lag*trailBend);
      float error=(a-ideal)*rollSize.y;
      float along=(1.-smoothstep(2.9,7.,behind))*smoothstep(-.26,1.,behind);
      float width=.193+.14*max(0.,behind);
      float delta=abs(error+cap.x*.294+.121*lace);
      float track=abs(delta-width);
      trail=(1.-smoothstep(.1,.2+.28*width,track))+.41*(1.-smoothstep(.0,1.26*width,delta));
      trail*=along*wakeOnLip.w*smoothstep(1.,10.,d)*(1.-smoothstep(-9.,-1.,d-rollSize.x));
      white+=trail*(.47+.69*flecks);
    }
    vec3 foamColor=mix(vec3(.553,.716,.964),vec3(1.47,1.277,1.103),.31+.25*film+.24*halo+.193*silk.b);
    foamColor*=.581+.17*roll.b+.242*pearl+.29*lace;
    vec3 glow=foamColor*vec3(.076,.364,.671)+vec3(.0,.47,.67)*sq(flecks);
    color=mix(color,mix(foamColor,glow,night),sat(white));
    // Fine veins trace the bore, with a quiet indigo core at night.
    float light=pow(sat(.73*pearl+.51*lace+.39*silk.a+.43*roll.b-.35),3.);
    color+=vec3(.015,.683,1.21)*light*(.241*lip+.391*crest+.83*trail)*night;
    color+=mix(vec3(.181,.113,.092),vec3(.043,.219,.581),night)*rim*(.36+.41*web);
    float near=distance(shoe,pWorld);
    if(near<3.4){
      float contact=1.-smoothstep(.01,.663,near);
      float shadow=shadeAt(pWorld+.011*baseN,N,1.47);
      color*=1.-max(.69*contact,.48*shadow);
    }
    if(back*openSea>.0){
      float flank=smoothstep(1.17,3.42,abs(off)/rollSize.y)*back*openSea;
      float fresnel=.04+.92*pow(1.-view,4.);
      vec3 sea=mix(vec3(.002,.111,.142),vec3(.005,.39,.337),sat(height+silk.b*.28));
      sea*=mix(vec3(1.),vec3(.037,.166,.397),night);
      vec3 sheen=mix(sea,sky,fresnel);
      sheen+=evening*pow(sat(dot(R,sunDir)),471.)*(1.-night)*.832;
      color=mix(color,sheen,flank*.881);
    }
    color=mix(color,twilightAt(-V,night),.876*smoothstep(33.,171.,dist));
    float baseY=.043*sin(pWorld.x*.66-pWorld.z*.44-2.4*t)+.061*sin(.32*pWorld.z-.16*pWorld.x+1.57*t)+.019;
    float seam=pWorld.y-mix(tideFloor(pWorld.xz,t),baseY,openSea);
    float blend=smoothstep(.016,.47+.15*web,seam)*smoothstep(.0,.42,data.w);
    blend*=mix(1.,smoothstep(-.31,1.41+wave.b,seam),openSea*back);
    // A real water lens is wet rather than a hard plane. Feather the
    // meniscus when a trailing lip crosses the virtual camera housing.
    if(openSea>.0&&dist<11.){
      float drop=smoothstep(.183,2.78,dist+.179*(web-.48));
      // A curtain can fold between the deck and the chase lens even
      // while the lens is still dry. Transmit the rider's silhouette
      // through that water. Leave the far wall and the rail opaque.
      vec3 axis=shoe+vec3(.0,.85,.0)-cameraPosition;
      float span=length(axis);
      float depth=dot(pWorld-cameraPosition,axis)/max(.001,span*span);
      float radial=distance(cameraPosition+depth*axis,pWorld);
      float mist=(1.-smoothstep(.71,1.83,radial+.134*(web-.58)))*
        (1.-smoothstep(.82,1.07,depth))*smoothstep(1.8,3.,span)*(1.-smoothstep(7.,10.,span));
      blend*=mix(1.,drop*(1.-.872*mist),openSea);
    }
    if(blend<.002)discard;
    gl_FragColor=vec4(color,blend);
    #include <colorspace_fragment>
  }
`
// Close the two lips with semicircles. The denser inner face keeps the
// fins in contact all the way through an inverted carve.
function sheet(n=306,fine=132,back=58){
  const loop:number[][]=[]
  for(let i=0;i<=fine;i++)loop.push([i/fine,0])
  for(let i=1;i<8;i++)loop.push([1+i/8,.5-.5*Math.cos(Math.PI*i/8)])
  for(let i=back;i>=0;i--)loop.push([i/back,1])
  for(let i=1;i<8;i++)loop.push([-(1-i/8),.5+.5*Math.cos(Math.PI*i/8)])
  loop.push([0,0])
  const b=new Float32Array((n+1)*loop.length*3)
  let j=0
  for(let y=0;y<=n;y++)for(const [u,shell] of loop){
    b[j++]=u;b[j++]=y/n;b[j++]=shell
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(b,3))
  geometry.setIndex(gridIndex(loop.length-1,n))
  return geometry
}

const mistVertex=`
  ${breakerProfile}
  uniform vec3 shoe;
  attribute vec4 scatter;
  attribute vec4 seed;
  varying vec4 cloud;
  varying vec3 source;
  varying float haze;
  void main(){
    float t=clockTime;
    float life=.293+.816*seed.x;
    float f=fract(t/life+seed.y);
    float dt=f*life;
    float d=mix(-21.,rollSize.x+19.,scatter.x);
    vec2 ends=rangeAt(d,t-dt);
    float side=step(.5,scatter.w);
    float a=mix(ends.x,ends.y,side);
    float fold=foldAt(d);
    float crown=(1.-side)*openSea;
    a=mix(a,min(3.14159265,ends.y)+.076*(scatter.z-.5),crown);
    float boil=spilling>.001?openSea*4.*fold*(1.-fold)*smoothstep(.0,.093,spilling):0.;
    vec3 p=wallPoint(a,d,mix(scatter.y,1.,crown),.934,t-dt);
    float energy=smoothstep(.26,2.02,p.y)*fold;
    if(energy<.015){gl_Position=vec4(2.);gl_Position.w=.5;return;}
    vec3 across=vec3(-rollBase.w,0.,rollBase.z)*handed;
    float signX=2.*side-1.;
    float v=1.+1.84*scatter.y+2.4*seed.w;
    vec3 speed=across*(cos(a)*v*signX+2.*(scatter.z-.5))+
      vec3(-.83,1.02+signX*v*sin(a)+seed.z*seed.z*3.6,.114);
    vec3 dir=vec3(rollBase.z,0.,rollBase.w);
    speed+=dir*(seed.z*3.42-.7);
    float size=seed.w;
    bool fog=size>.72;
    speed.xz+=currentSet.xy*(.493+.302*scatter.y);
    speed.y+=1.36*spilling*seed.z;
    speed+=across*crown*(.73+scatter.y);
    speed.y-=crown*(1.29-.31*scatter.y);
    speed+=boil*(vec3(.0,2.89+3.62*seed.w,0.)-across*(2.14+4.21*scatter.z));
    p+=speed*dt*(1.-.22*f);
    p.y-=(fog?2.81:4.91)*dt*dt;
    float dist=distance(p,cameraPosition);
    float alpha=smoothstep(.0,.142,f)*(1.-smoothstep(.22,.99,f));
    alpha*=smoothstep(.42,2.17,dist)*(1.-smoothstep(64.,159.,dist))*energy;
    float radius=fog?.201+.57*scatter.z:.012+.15*pow(scatter.z,3.);
    radius*=fog?.41+1.22*f:.68+.88*f;
    radius*=1.+boil*1.24;
    alpha*=fog?.377:.723;
    alpha*=1.-crown*.738+boil*.83;
    // Spindrift can cross the lens. Thin the nearest spray inside
    // the chase boom, leaving the plume behind the board intact.
    vec3 axis=shoe+vec3(.0,.74,.0)-cameraPosition;
    float k=clamp(dot(p-cameraPosition,axis)/max(.001,dot(axis,axis)),0.,1.);
    float radial=distance(cameraPosition+k*axis,p);
    alpha*=1.-openSea*(1.-smoothstep(6.,11.,length(axis)))*(1.-smoothstep(1.22,2.89,radial))*.978;
    vec4 eye=viewMatrix*vec4(p,1.);
    eye.xy+=position.xy*radius;
    cloud=vec4(position.xy,scatter.x,alpha);
    source=p;
    haze=fog?1.:0.;
    gl_Position=projectionMatrix*eye;
  }
`
const mistFragment=`
  ${duskGLSL}
  uniform sampler2D bubbles;
  varying vec4 cloud;
  varying vec3 source;
  varying float haze;
  void main(){
    float q=dot(cloud.xy,cloud.xy);
    if(q>=1.)discard;
    float k=texture2D(bubbles,cloud.xy*.23+cloud.z*4.31).r;
    float n=nightAt(source);
    float facing=max(0.,dot(normalize(source-cameraPosition),mix(sun,moon,n)));
    vec3 foam=mix(vec3(.91,1.162,1.61),vec3(1.942,1.59,1.24),.52+.374*facing);
    vec3 col=mix(foam,vec3(.109,.737,1.314),n)*(.77+.657*k);
    float alpha=(1.-smoothstep(.04,1.,q))*cloud.w*mix(.84,.437+.91*k,haze);
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
  }
`
function spray(n=13630){
  const r=rng(64271)
  const geo=new T.InstancedBufferGeometry()
  geo.instanceCount=n
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  for(const name of ['seed','scatter']){
    geo.setAttribute(name,new T.InstancedBufferAttribute(Float32Array.from({length:n*4},r),4))
  }
  geo.setIndex([0,1,2,0,2,3])
  return geo
}
class Peel{
  private readonly local=new T.Vector4()
  private readonly size=new T.Vector4(1,1,0,0)
  private readonly sheet
  private readonly mask
  private readonly cloud
  private readonly wake=new T.Vector4()
  private readonly turn={value:0}
  private readonly side={value:1}
  private readonly spill={value:0}
  private readonly ocean={value:0}
  private readonly shoe=v3()
  private readonly current=v3()
  constructor(parent:Node,sky:TideSky,foam:T.Texture,skin:T.BufferGeometry,mist:T.InstancedBufferGeometry){
    const uniforms={...sky.uniforms,openSea:this.ocean,rollBase:{value:this.local},rollSize:{value:this.size},currentSet:{value:this.current},shoe:{value:this.shoe},handed:this.side,spilling:this.spill,trailBend:this.turn,wakeOnLip:{value:this.wake},bubbles:{value:foam}}
    this.sheet=new T.Mesh(skin,new T.ShaderMaterial({
      uniforms,vertexShader:waterVertex,fragmentShader:waterFragment,side:T.DoubleSide,transparent:true,forceSinglePass:true
    }))
    // At portrait focal lengths both skins can project onto the same
    // subpixel. Resolve the nearest wet surface before blending it into
    // the depth-of-field pass. Use exactly the colour shader's silhouette,
    // including the translucent seam and fine holes in the moving lip.
    this.mask=new T.Mesh(skin,new T.ShaderMaterial({
      uniforms,vertexShader:waterVertex,fragmentShader:waterFragment,side:T.DoubleSide,
      transparent:true,forceSinglePass:true,blending:T.NoBlending,colorWrite:false
    }))
    this.mask.renderOrder=.97
    this.mask.visible=false
    this.cloud=new T.Mesh(mist,new T.ShaderMaterial({
      uniforms,vertexShader:mistVertex,fragmentShader:mistFragment,transparent:true,depthWrite:false
    }))
    this.sheet.renderOrder=1
    this.cloud.renderOrder=7
    // Vertices are evaluated in chart coordinates. The object centre is
    // the moving culling bound, not a second transform of the water.
    skin.boundingSphere=mist.boundingSphere=new T.Sphere(v3(),78)
    parent.add(this.mask,this.sheet,this.cloud)
  }
  portrait(on:boolean){
    this.mask.visible=on&&this.sheet.visible
    this.sheet.material.depthWrite=!on
  }
  hide(){
    this.cloud.visible=this.sheet.visible=this.mask.visible=false
  }
  private bounds(){
    const c=this.sheet.position
    c.set(this.local.x+this.local.z*this.size.x*.5,5,this.local.y+this.local.w*this.size.x*.5)
    this.cloud.position.copy(c)
    this.mask.position.copy(c)
  }
  display(a:SurfState,p:Section){
    const w=p.w
    this.ocean.value=1
    this.sheet.visible=true
    this.cloud.visible=p.distance<155
    this.local.set(p.x,p.z,w.dx,w.dz)
    this.size.set(w.span,w.radius,w.phase,w.amplitude*a.reefBand*(1-smooth(136,236,p.distance)))
    this.shoe.set(a.x,a.y,a.z)
    this.current.set(w.vx,w.vz,w.age)
    this.side.value=w.side;this.spill.value=w.breakage
    const trail=w.id===a.front?Math.max(a.camRide,a.locked):0
    this.turn.value=a.wakeBend
    this.wake.set(a.waveAlong,a.wakeArc,a.wakeDrift,trail*(1-a.lipAir))
    this.bounds()
  }
  show(a:SurfState){
    this.ocean.value=0
    this.cloud.visible=this.sheet.visible=a.swellUp>.0001
    if(!this.sheet.visible)return
    this.local.set(a.waveX,a.waveZ,Math.sin(a.waveYaw),-Math.cos(a.waveYaw))
    this.size.set(a.waveSpan,a.waveRadius,a.wavePhase,a.swellUp)
    this.bounds()
    this.shoe.set(a.x,a.y,a.z)
    this.current.set(a.waveVX,a.waveVZ,a.waveAge)
    this.side.value=a.waveSide
    this.spill.value=a.waveBreak
    this.turn.value=a.wakeBend
    this.wake.set(a.waveAlong,a.wakeArc,a.wakeDrift,Math.max(a.locked,a.camRide)*(1-a.lipAir))
  }
}

// A shared pool resolves the closest face at full density. The same
// crest equation drives every distance, including the unoccupied waves.
export class Breaker{
  private readonly pool:Peel[]=[]
  constructor(parent:Node,sky:TideSky,foam:T.Texture){
    const add=(n:number,s:T.BufferGeometry,p:T.InstancedBufferGeometry)=>{
      for(let i=0;i<n;i++)this.pool.push(new Peel(parent,sky,foam,s,p))
    }
    add(1,sheet(),spray())
    add(2,sheet(117,66,31),spray(3136))
    add(11,sheet(58,32,15),spray(693))
  }
  portrait(on:boolean){for(const p of this.pool)p.portrait(on)}
  show(a:SurfState){
    let i=0
    if(a.ocean>0){
      for(const row of vicinity(a.ocean,a.seaTime,a.x,a.z)){
        if(row.w.amplitude*a.reefBand<.001||row.distance>236)continue
        this.pool[i++].display(a,row)
        if(i===this.pool.length)break
      }
    }else if(!a.ocean)this.pool[i++].show(a)
    for(;i<this.pool.length;i++)this.pool[i].hide()
  }
}
