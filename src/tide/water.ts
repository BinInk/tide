import { directLight } from './shade'
import { duskGLSL } from './sky'
import { swashGLSL } from '../cove/water'

export const waterFragment=`
  ${duskGLSL}
  ${directLight}
  uniform float uTime;
  uniform sampler2D ribbon;
  uniform vec2 ribbonCenter;
  varying float wetEdge;
  ${swashGLSL}
  uniform sampler2D ripples;
  uniform vec4 nose,beastWake;
  uniform vec4 dropLight,impactLine,impactPoint;
  uniform float splashLight;
  uniform vec4 rollBase,rollSize,foamFrame,foamShape;
  uniform vec3 bore;
  uniform vec3 deck,forwardOnWave;
  varying vec3 world;
  varying vec3 normalW;
  varying vec3 uvw;
  varying float tube,reefCover;
  varying vec2 seaWeather;
  uniform float openSea;
  const mat2 spin=mat2(.822,.569,-.569,.822);
  uniform sampler2D reef,horizonMirror;
  uniform mat4 mirrorClip;
  uniform vec4 outriggers[3];
  // Estimate both the sky and the opposing side of the wave. At grazing
  // angles, we see the opening as a bright arc reflected in the face.
  vec3 reflectSky(vec3 r,float wall,float barrel,float night) {
    float h=r.y;
    vec3 env=twilightAt(normalize(vec3(r.x,max(.003,h),r.z)),night);
    float blocked=smoothstep(-.28,.53,r.x)*wall;
    float sea=1.-smoothstep(-.17,.035,h);
    float mouth=1.-smoothstep(.06,.65,abs(r.x+.154)+.28*abs(r.y));
    vec3 bounce=mix(vec3(.002,.034,.057),vec3(.017,.22,.247),sat(.52+.47*h-.27*r.x));
    bounce+=pow(mouth,2.)*vec3(.14,.148,.095);
    bounce*=mix(vec3(1.),vec3(.076,.154,.282),night);
    vec3 face=mix(env,bounce,max(sea,blocked));
    return mix(face,mix(bounce,face,mouth),barrel*.79);
  }
  vec3 shallow(vec3 ray,vec2 flow,vec4 swell,vec4 bubbles0,float view){
    float depth=2.23+.86*sin(.124*world.z+.193*world.x)+1.1*sin(.19*world.x-.092*world.z);
    depth=mix(depth,max(.053,-wetEdge*.118),smoothstep(-12.7,-1.7,wetEdge));
    vec2 floorUV=world.xz+ray.xz*(depth/max(.38,-ray.y));
    // A second projection breaks up reef repetition along the route.
    vec3 bed=texture2D(reef,floorUV*.039+(swell.rb-.5)*.012).rgb;
    vec3 mineral=texture2D(reef,spin*floorUV*.018).rgb;
    float bedLight=.21+.79*dot(bed*.65+mineral*.35,vec3(.36,.54,.1));
    float t=uTime;
    vec2 ca=(floorUV+flow*.18)*.054;
    float a=texture2D(ripples,ca+vec2(-.017,.009)*t).a;
    float b=texture2D(ripples,spin*ca*1.3+vec2(.006,-.015)*t+.021*bubbles0.rg).a;
    float net=min(.956,2.18*sq(max(0.,a+b-.266)));
    vec3 sand=vec3(.088,.558,.409)*bedLight*(.8+1.73*net);
    vec3 deep=vec3(.002,.019,.036);
    vec3 absorption=exp(-vec3(.69,.197,.142)*depth/max(.32,.89*view));
    return deep+(sand+vec3(.008,.124,.092))*absorption;
  }
  float capsule(vec3 p,vec3 a,vec3 b){
    vec3 ab=b-a,ap=p-a;
    return length(ap-ab*sat(dot(ab,ap)/max(.0001,dot(ab,ab))));
  }
  void main(){
    float u=uvw.x,s=uvw.y,dist=uvw.z,t=uTime;
    vec3 V=normalize(cameraPosition-world);
    float wall=smoothstep(-.24,3.41,u)*(1.-smoothstep(12.,22.,u));
    float lip=smoothstep(5.38,10.68,u)*(1.-smoothstep(12.,16.,u));
    float bank=smoothstep(11.,24.,u);
    wall*=reefCover;lip*=reefCover;
    float under=tube*smoothstep(-4.92,-.32,u)*(1.-bank);
    float local=1.-smoothstep(13.,101.,dist);
    vec3 N=normalize(normalW);
    if(dot(N,V)<0.)N=-N;
    vec3 across=normalize(cross(N,vec3(0.,0.,-1.)));
    vec3 along=cross(across,N);
    // Advect long gravity ripples up the face and fine capillaries across
    // it. The lip stretches the same moving surface into striations.
    float flow=mix(u-.26*max(u-.3,0.)*smoothstep(.1,2.2,u),world.x,openSea);
    vec2 baseUV=vec2(flow-.69*t,s+.071*t);
    vec4 r0=texture2D(ripples,baseUV*vec2(.039,.038)+vec2(.018,.005)*t);
    vec4 r1=texture2D(ripples,spin*(baseUV*vec2(.139,.143)+vec2(.057,-.023)*t)+(r0.bg-.5)*.018);
    vec4 r2=texture2D(ripples,baseUV*vec2(.51,.718)+vec2(-.067,.057)*t+(r1.rg-.5)*.009);
    vec4 r3=texture2D(ripples,baseUV*vec2(1.59,1.36)+vec2(-.17,.142)*t+(r2.rb-.5)*.006);
    vec2 r=(r0.rg-.5)+.62*((r1.rg-.5)*spin)+local*(.306*(r2.rg-.5)+.187*(r3.rg-.5));
    vec3 perturb=across*r.x+along*r.y;
    float tear=reefCover*smoothstep(8.9,10.89,u)*(1.-bank);
    float fetch=mix(1.,.54+.75*seaWeather.x,openSea);
    vec3 n=normalize(N+perturb*(.237-.097*wall+.173*tear)*fetch);
    float view=sat(dot(n,V));
    vec3 R=reflect(-V,n);
    float night=nightAt(world);
    vec3 lightDir=normalize(mix(sun,moon,night));
    vec3 env=reflectSky(R,wall,under,night);
    float shoreFoam=0.,shoreShade=0.;
    if(u<.85||bank>.5||reefCover<.65){
      vec4 projected=mirrorClip*vec4(world.x,0.,world.z,1.);
      vec2 uv=projected.xy/projected.w*.5+.5;
      uv+=vec2(.024,.061)*(r.yx+N.zx*.62)*(.18+.82*local);
      if(min(uv.x,uv.y)>.001&&max(uv.x,uv.y)<.999){
        vec4 mirror=texture2D(horizonMirror,uv);
        env=mix(env,mirror.rgb/max(.001,mirror.a),.956*mirror.a);
      }
      if(u< -5.||u>15.){
        for(int j=0;j<3;j++){
          vec4 boat=outriggers[j];
          vec2 q=world.xz-boat.xy;
          if(dot(q,q)>106.)continue;
          float longitudinal=dot(q,boat.zw);
          float across=abs(dot(q,vec2(boat.w,-boat.z)));
          float hull=length(vec2(across,longitudinal*.216));
          shoreShade+=.7*(1.-smoothstep(.22,1.18,hull));
          float aft=smoothstep(-3.,-1.5,longitudinal)*(1.-smoothstep(.46,7.95,longitudinal));
          shoreFoam+=aft*(1.-smoothstep(.063,.736,abs(across-.739-longitudinal*.12)));
        }
      }
    }
    float fresnel=.021+.95*pow(1.-view,5.);
    vec3 refracted=refract(-V,n,.749);
    vec3 base=vec3(.001,.031,.061);
    if((u<1.35||bank>.5||reefCover<.75)&&dist<70.){
      base=mix(base,shallow(refracted,r,r0,r1,view),.918*(1.-smoothstep(27.,68.,dist)));
    }
    // Dense water absorbs the warm end of the spectrum. Near the thin
    // overhang light travels a much shorter distance through the water.
    float incidence=dot(n,lightDir);
    float height=smoothstep(.32,5.28,world.y+r0.b*.37);
    float vortex=pow(sat(dot(-V,lightDir)),12.);
    float thickness=sat(1.07-.92*height-.34*lip+.108*under-.14*incidence
      +.151*(r0.b-.5)+.084*(r1.b-.5)+.094*n.z);
    float silk=texture2D(ripples,vec2(u*.026-.038*t,s*.108)+r*.013+vec2(.041,.023)*r0.b).b;
    vec4 caustic=texture2D(ripples,vec2(u*.064-t*.084,s*.196)+vec2(.015,.002)*r0.rb);
    float face=reefCover*smoothstep(-.5,1.31,u)*(1.-bank);
    float veil=exp(-4.74*thickness);
    vec3 water=base;
    if(face>0.){
      float grazing=sq(sat(1.-abs(incidence)));
      float beams=.58+.41*silk+.59*caustic.a+.53*r1.a;
      float shafts=sq(sat((silk+.5*caustic.b+.14*r2.a-.452)*1.075));
      vec3 clear=vec3(.001,.82,.692)*exp(-vec3(6.1,4.9,3.38)*thickness);
      vec3 inner=vec3(.001,.018,.034)+clear*beams;
      inner+=vec3(.007,.127,.126)*shafts*(.29+.71*height);
      inner+=vec3(.34,.42,.216)*pow(veil,1.67)*(.26+.85*grazing+.45*vortex);
      inner+=vec3(.009,.195,.173)*height*max(0.,1.-r0.b)*(.45+.49*incidence);
      // Transmitted light through the rolling lip casts an uneven strip of
      // emerald rim light on the inner face, with a deep band beneath it.
      float canopy=under*smoothstep(.29,.79,wall);
      inner*=1.-canopy*.43*(1.-lip);
      inner+=vec3(.021,.356,.23)*canopy*lip*shafts;
      water=mix(base,inner,face);
    }
    float beach=smoothstep(-8.81,-.33,wetEdge);
    float depth=world.y-wetEdge*.116;
    vec3 sand=vec3(.699,.405,.192)*(.847+.22*r2.b+.09*caustic.a);
    water=mix(water,mix(sand,vec3(.033,.487,.412),smoothstep(-.01,.743,depth)),beach);
    float roller=smoothstep(.62,1.31,world.y)*(1.-wall)*(1.-beach);
    water+=vec3(.007,.094,.132)*roller;
    if(openSea>.001){
      float windy=seaWeather.x;
      float shelf=1.-smoothstep(-29.,-7.,wetEdge);
      float through=smoothstep(.23,3.9,world.y+.42*r0.b)*(1.-beach);
      float luminous=pow(sat(1.-view),1.4);
      vec3 lagoon=vec3(.003,.103,.075)*(1.-windy)*(1.-.73*shelf);
      vec3 wind=vec3(-.002,-.04,.008)*windy*shelf;
      vec3 lace=vec3(.003,.193,.113)*through*(.24+.62*luminous+.53*caustic.b+.24*silk);
      water=max(vec3(.001),water+openSea*(1.-beach)*(wind+lagoon+lace));
    }
    fresnel*=1.-beach*.36;
    water*=mix(vec3(1.),vec3(.242,.501,.68),under*(1.-veil*.77));
    water+=vec3(.152,.109,.057)*vortex*(.079+.56*lip);
    float current=0.;
    if(night>0.){
      vec3 midnight=water*vec3(.022,.074,.175);
      midnight+=vec3(.002,.024,.063)*(.08+.82*veil);
      current=smoothstep(.249,.877,.46*silk+.31*caustic.b+.32*r0.b);
      midnight+=vec3(.003,.051,.058)*current*lip;
      midnight+=vec3(.004,.038,.068)*smoothstep(.013,.73,height)*(1.-thickness)*(.3+current);
      midnight+=vec3(.003,.033,.098)*vortex*(.249+veil);
      water=mix(water,midnight,night);
    }
    vec3 color=mix(water,env,fresnel*(.987-.19*wall));
    float spark=sat(dot(R,lightDir));
    float spread=sat(dot(reflect(-V,N),lightDir));
    float glint=pow(spark,4610.)*8.74+pow(spark,430.)*.571+pow(spread,68.)*.041;
    float beam=pow(sat(dot(normalize(n+N*.43),normalize(V+lightDir))),319.)*.36;
    color+=mix(evening,vec3(.115,.23,.38),night)*(glint+beam)*(.33+.67*(1.-wall))*(1.-.75*under);
    // Foam is advected with the water, finer filaments ride on top.
    vec2 wash=vec2(flow-.911*t,s+.13*t);
    float mottled=texture2D(bubbles,wash*vec2(.156,.214)+r*.009).r;
    float fizz=texture2D(bubbles,wash*vec2(.322,.442)+.013*(r1.rg-.5)).r;
    float flecks=texture2D(bubbles,spin*(wash*.911)+(r0.gr-.5)*.012).r;
    float spray=texture2D(bubbles,spin*(wash*1.858)+r2.rg*.009).r;
    float foamMask=smoothstep(.07,.92,mottled*.93+fizz*.39+flecks*.17);
    float crest=reefCover*smoothstep(9.19,10.84,u+(r0.b-.53)*.841+r.y*.28+fizz*.36)*(1.-bank);
    float web=smoothstep(.29,.68,r0.b+.18*(r1.b-.5));
    float foam=crest*(1.-smoothstep(11.,14.,u))*(.46+foamMask*.73+spray*.43)+foamMask*(.039+.139*height+.11*lip)*(.19+.81*web);
    float washed=1.-smoothstep(.16,2.86,abs(u+3.82)+r.y*.71+.46*(r1.b-.5));
    foam+=under*washed*(.044+.91*foamMask)*tube;
    vec2 wakeUV=.5+(vec2(u,s)-ribbonCenter+vec2(r.y,r.x)*.061+(r2.xy-.5)*.094)/52.;
    vec3 currentWake=texture2D(ribbon,wakeUV).rgb;
    float track=1.-smoothstep(.452,.499,max(abs(wakeUV.x-.5),abs(wakeUV.y-.5)));
    float washLine=currentWake.r,inside=currentWake.g;
    float surf=depth+.044*r.y+.033*(r0.b-.5);
    float fringe=1.-smoothstep(.019,.262,abs(surf-.11));
    float drift=1.-smoothstep(.015,.169,abs(surf-.452-.083*r1.x));
    shoreFoam+=beach*(fringe*1.39+drift*.784+fizz*.419);
    float foamLine=smoothstep(.68,1.03,roller+flecks*.27)*(.14+.86*foamMask+.43*fizz);
    float shred=smoothstep(.27,.87,foamMask+.26*silk+.33*fizz-.049);
    foam+=foamLine*mix(.52,.046+.207*shred,openSea);
    // Light catches the upwind edge of offshore swells. Foam dissolves
    // down the back as the taller of two crossing waves passes.
    float ridge=(reefCover*smoothstep(.381,.878,bank+smoothstep(6.,27.,-u))+openSea)*(1.-beach);
    float impact=seaWeather.y*sat(1.29*foamMask+.41*web+.52*spray+.19*r0.b-.16);
    foam+=impact*openSea;
    color+=mix(vec3(.0,.113,.098),vec3(.013,.28,.511),night)*impact*openSea;
    float comb=ridge*smoothstep(1.29,3.51,world.y+.439*fizz+1.23*r.y);
    comb*=mix(1.,(.231+.718*shred)*(.33+.71*sat(3.64*(1.-abs(N.y)))),openSea);
    foam+=comb*(.129+.87*foamMask+.373*web);
    color+=mix(vec3(.0,.162,.113),vec3(.016,.043,.13),night)*comb*(.35+.65*web);
    if(nose.w>.001&&dot(world.xz-nose.xz,world.xz-nose.xz)<680.){
      vec2 offset=world.xz-nose.xz;
      vec2 d=beastWake.xy;
      float z=-dot(offset,d);
      float x=abs(dot(offset,vec2(d.y,-d.x)));
      float near=1.-smoothstep(15.9,23.,z);
      float along=near*smoothstep(-1.16,.47,z);
      float depth=sat(1.116-.36*nose.y+.038*z);
      float pressure=nose.w*along*depth;
      float line=x-1.47-.123*z+.536*r.y+.314*(r1.g-.5);
      float wash=1.-smoothstep(.281,1.34+.044*z,abs(line));
      float bright=wash*pressure*(.516+.714*foamMask+.87*fizz);
      foam+=bright*(.681+beastWake.w*.357);
      float beam=length(vec2(x,(z-5.)*.416));
      float ground=nose.w*(1.-smoothstep(1.11,4.3,beam));
      color*=1.-.541*ground;
      color+=vec3(.013,.257,.433)*(bright*.61+pressure*wash*.394+ground*.64)*(.52+.79*night);
      float circle=length(vec2(x,z*.71));
      float peak=max(.0,circle-.648);
      float front=.5+.5*cos(peak*6.42-t*5.9+2.59*r.x);
      foam+=nose.w*depth*smoothstep(.81,.992,front)*(1.-smoothstep(.94,6.19,circle))*foamMask*.517;
    }
    float scum=washLine*(.38+.83*foamMask+.76*spray)+inside*(.135+.74*fizz+.47*flecks);
    foam+=track*scum+shoreFoam*(.029+.64*foamMask+.35*fizz);
    vec3 froth=mix(vec3(.472,.714,.946),vec3(1.57,1.251,.928),.15+.43*lip+.27*vortex+.19*r1.b);
    froth*=.638+.22*r2.b+.34*spray+.22*r3.b-.39*under*(1.-.75*lip);
    vec3 moonFoam=froth*vec3(.073,.312,.584);
    color=mix(color,mix(froth,moonFoam,night),sat(foam));
    if(night>0.){
      // Disturbed plankton luminesces along the pressure wake. Most of
      // the lagoon stays dark, so tiny luminous eddies remain visible.
      float lively=pow(sat(.56*r2.b+.61*r3.b+.73*spray-.282),3.);
      float agitated=track*(washLine+.747*inside);
      float life=lively*(.108*foamMask+.43*crest+agitated);
      float dew=pow(sat(flecks+.44*caustic.a-.104),8.);
      vec3 plankton=vec3(.006,.726,1.057)*(life+dew*(.022+.062*current+1.84*agitated));
      plankton+=vec3(.011,.024,.103)*lively*(1.-smoothstep(.54,.97,thickness))*(.056+.93*current);
      plankton+=vec3(.005,.127,.232)*agitated*(.23+.77*web);
      color+=night*(plankton+beach*vec3(.0,.217,.363)*shoreFoam*lively);
    }
    if(beach>.004&&depth<.28){
      vec3 swash=washAt(world.xz,-depth,t,wetEdge);
      float sheet=beach*(1.-smoothstep(.045,.217,depth));
      vec3 film=mix(color,color*vec3(.71,.78,.841),sheet*.782);
      color=mix(wetSand(film,swash,night,-depth),frothAt(night,swash.y),min(.94,swash.y*sheet));
    }
    if(reefCover<.999&&rollSize.w>.0){
      // A moving patch of shade sits under the roof. Threads of broken
      // light wind towards the mouth on the incoming side of the curl.
      vec2 rel=world.xz-rollBase.xy;
      float d=dot(rel,rollBase.zw);
      float v=dot(rel,vec2(-rollBase.w,rollBase.z))*bore.x;
      float cover=(1.-reefCover)*mix(1.,rollSize.w*(1.-smoothstep(11.,33.,abs(v)))*
        smoothstep(-57.,-18.,d)*(1.-smoothstep(15.,42.,d-rollSize.x)),openSea);
      float waterline=rollSize.y;
      float under=smoothstep(-22.,4.,d)*(1.-smoothstep(-13.,13.,d-rollSize.x));
      float opening=1.-smoothstep(.21,1.76,abs(v)/waterline);
      float roof=opening*under*cover*(1.-smoothstep(.0,.54,bore.z));
      float net=sq(sat(.37*r1.b+.41*r0.b+.6*web+.471*r2.b-.386));
      color=mix(color,color*vec3(.42,.61,.75)+vec3(.004,.074,.096)*(.37+.653*net),roof);
      color+=vec3(.003,.051,.096)*night*net*roof;
      float saddle=abs(d-rollSize.x-9.1+3.41*(mottled-.54)+1.12*sin(.821*v+t));
      float fringe=(1.-smoothstep(5.,18.,abs(v)))*(1.-smoothstep(.08,3.16,saddle));
      color+=vec3(.016,.172,.156)*fringe*cover;
      color=mix(color,mix(froth,moonFoam,night),cover*fringe*sat(.12+foamMask+.43*web));
      if(bore.z>.001){
        float fall=mix(-47.,rollSize.x+42.,bore.z*(1.48-.48*bore.z));
        float crestLine=d-fall+4.16*(mottled-.42)+1.77*sin(1.178*d+t)+1.37*v;
        float fan=1.-smoothstep(waterline*.4,waterline*1.66+1.5*web,abs(v));
        float crash=smoothstep(-33.,-6.,crestLine)*(1.-smoothstep(-6.,5.,crestLine));
        vec3 spindrift=mix(froth,moonFoam+vec3(.0,.183,.311),night);
        color=mix(color,spindrift,cover*under*fan*crash*sat(.15+.83*foamMask+.13*spray));
      }
      if(bore.y>.001&&d<.0){
        float path=smoothstep(-43.,-32.,d)*(1.-smoothstep(-14.,-3.,d));
        float scale=1.64-.041*d;
        float s=abs(v+.386*r.x+.181*sin(.67*d-t))-.136*scale;
        float dist=abs(s-scale-.473*sin(.214*d-2.67*t)+.237*(r0.b-.52));
        float pulse=sat(.42+.59*sin(.436*d-t*5.73));
        float trail=1.-smoothstep(.003,.693+.284*web,dist);
        float glint=pow(sat(.751*r0.b+.883*r1.a+.83*r1.b+.511*r2.b-.78),6.);
        color+=mix(vec3(.936,.726,.394),vec3(.5,1.26,1.821),night)*
          trail*path*bore.y*(.105+1.73*glint*web)*(.162+.73*pulse);
      }
    }
    // A newly broken section entrains air. Let the leading front run
    // shorewards while streaks of bubbles widen, shear apart and fade.
    if(foamShape.z<7.&&foamShape.z>.027&&dist<158.){
      vec2 q=world.xz-foamFrame.xy;
      float d=dot(q,foamFrame.zw),side=sign(foamShape.y);
      float k=clamp((d+47.)/(foamShape.x+89.),0.,1.);
      float arrival=(1.48-sqrt(2.1904-1.92*k))/.96;
      float age=foamShape.z-foamShape.w*arrival;
      float along=smoothstep(-26.,2.,d)*(1.-smoothstep(-6.,23.,d-foamShape.x));
      if(along>.0&&age>-.04&&age<4.69){
        float crossSea=dot(q,vec2(-foamFrame.w,foamFrame.z))*side;
        float broad=mix(1.,-1.,smoothstep(.31,.73,d/foamShape.x));
        float front=abs(foamShape.y)*broad*.58-age*(3.84-.36*age);
        float u=crossSea-front+1.72*sin(d*.31-t*1.41)+.51*sin(d*1.14+t)+3.74*(mottled-.51);
        float crest=smoothstep(-5.8,-.43,u)*(1.-smoothstep(1.71,11.+1.26*age,u));
        float lace=texture2D(bubbles,vec2(d*.134-.039*t,u*.227+age*.26)+r.xy*.057).r;
        float bubblesOnTop=sat(1.36*foamMask+.38*web+1.12*lace+.24*spray-.54+.21*crest);
        float strength=along*crest*smoothstep(-.04,.361,age)*(1.-smoothstep(.713,4.69,age));
        strength*=1.-smoothstep(92.,158.,dist);
        vec3 pearl=mix(froth,moonFoam+vec3(.006,.237,.463),night);
        color=mix(color,pearl,sat(strength*(.071+.86*bubblesOnTop))*(1.-beach));
      }
    }
    // Ripples reflect the warm gem as a broken line of glints. The
    // impact ring stays at the collection point as the rider leaves.
    if(dropLight.w+splashLight>.002){
      vec3 lamp=dropLight.xyz-world;
      float span=dot(lamp,lamp);
      if(span<196.){
        float r=length(lamp-vec3(0.,1.128,0.));
        float spec=sat(dot(reflect(-V,N),normalize(lamp)));
        float shine=pow(spec,148.)*2.81+pow(spec,15.)*.36;
        float h=abs(r-.924-.127*sin(t*4.15)-perturb.y*.39);
        float hit=1.-splashLight;
        float ring=abs(r-.73-hit*7.34+perturb.x*.28);
        float k=dropLight.w*(shine/(1.+.134*span)+.53/(1.+span*1.48)+
          .34*(1.-smoothstep(.02,.122,h))*(.2+web));
        k+=splashLight*splashLight*(.525+.86*web)*(1.-smoothstep(.022,.173,ring));
        k*=1.-smoothstep(.37,1.45,abs(lamp.y-1.128));
        color+=vec3(1.22,.514,.052)*k;
      }
    }
    // The fins cut two diverging streaks into the water after impact.
    // The mark stays at the actual landing while the rider accelerates.
    if(impactLine.x<1.63&&impactLine.z!=0.&&dist<76.){
      float age=impactLine.x;
      vec2 delta=world.xz-impactPoint.xy;
      float f=dot(delta,impactPoint.zw);
      float span=age*impactLine.y;
      float v=dot(delta,vec2(-impactPoint.w,impactPoint.z));
      float ripple=abs(length(vec2(f*.67,v))-.397-5.37*age+.37*r.x);
      float circle=(1.-smoothstep(.0,.255+.59*age,ripple))*(1.-smoothstep(.032,.814,age));
      float nose=smoothstep(-2.,.51,f)*(1.-smoothstep(span-.52,span+.58,f));
      float edge=abs(abs(v+impactLine.w*.76)-(.27+.286*(span-f))-.43*r.y);
      float wake=nose*(1.-smoothstep(.011,.473,edge))*(1.-smoothstep(.042,.584,age));
      float facets=sat(.34+web+.219*spray+.42*r2.b);
      float shine=step(2.9,impactLine.z);
      vec3 lum=mix(mix(froth,vec3(1.38,.932,.484),shine),vec3(.075,1.069,1.516),night);
      color+=lum*(.194+.52*shine)*facets*(circle+.92*wake)*smoothstep(.0,.054,age);
    }
    // Contact darkening remains attached to both rails when the board yaws.
    vec3 p=world-deck;
    float shadow=0.;
    if(dot(p,p)<64.){
      float board=capsule(p,-forwardOnWave*.769,forwardOnWave*.69);
      shadow=(1.-smoothstep(.055,.49,board))*.64;
      vec3 shade=p+sun*clamp(-dot(p,sun),0.,5.);
      float body=capsule(shade,vec3(0.,.16,0.),vec3(-.086,1.36,-.08));
      shadow+=.29*(1.-smoothstep(.05,.56+.066*length(p),body))*smoothstep(-.18,.19,-dot(p,sun));
      if(dot(p,p)<31.){
        // Rough facets scatter the cast shadow, particularly along the wall.
        float mask=shadeAt(world+.053*perturb,N,1.52+1.44*wall);
        shadow=max(shadow,mask*(.389-.224*under)*(.825-.215*wall)*(1.-fresnel*.79));
      }
    }
    color*=1.-clamp(shadow+shoreShade,0.,.75);
    // The far water takes on the color and luminance of the horizon.
    if(dist>39.){
      vec3 haze=twilightAt(-V,night);
      color=mix(color,haze,.9*smoothstep(39.,184.,dist));
    }
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
