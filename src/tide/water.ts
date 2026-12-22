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
  uniform vec3 deck,forwardOnWave;
  varying vec3 world;
  varying vec3 normalW;
  varying vec3 uvw;
  varying float tube;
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
    float under=tube*smoothstep(-4.92,-.32,u)*(1.-bank);
    float local=1.-smoothstep(13.,101.,dist);
    vec3 N=normalize(normalW);
    if(dot(N,V)<0.)N=-N;
    vec3 across=normalize(cross(N,vec3(0.,0.,-1.)));
    vec3 along=cross(across,N);
    // Advect long gravity ripples up the face and fine capillaries across
    // it. The lip stretches the same moving surface into striations.
    float flow=u-.26*max(u-.3,0.)*smoothstep(.1,2.2,u);
    vec2 baseUV=vec2(flow-.69*t,s+.071*t);
    vec4 r0=texture2D(ripples,baseUV*vec2(.039,.038)+vec2(.018,.005)*t);
    vec4 r1=texture2D(ripples,spin*(baseUV*vec2(.139,.143)+vec2(.057,-.023)*t)+(r0.bg-.5)*.018);
    vec4 r2=texture2D(ripples,baseUV*vec2(.51,.718)+vec2(-.067,.057)*t+(r1.rg-.5)*.009);
    vec4 r3=texture2D(ripples,baseUV*vec2(1.59,1.36)+vec2(-.17,.142)*t+(r2.rb-.5)*.006);
    vec2 r=(r0.rg-.5)+.62*((r1.rg-.5)*spin)+local*(.306*(r2.rg-.5)+.187*(r3.rg-.5));
    vec3 perturb=across*r.x+along*r.y;
    float tear=smoothstep(8.9,10.89,u)*(1.-bank);
    vec3 n=normalize(N+perturb*(.237-.097*wall+.173*tear));
    float view=sat(dot(n,V));
    vec3 R=reflect(-V,n);
    float night=nightAt(world);
    vec3 lightDir=normalize(mix(sun,moon,night));
    vec3 env=reflectSky(R,wall,under,night);
    float shoreFoam=0.,shoreShade=0.;
    if(u<.85||bank>.5){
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
    if((u<1.35||bank>.5)&&dist<70.){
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
    float face=smoothstep(-.5,1.31,u)*(1.-bank);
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
    float crest=smoothstep(9.19,10.84,u+(r0.b-.53)*.841+r.y*.28+fizz*.36)*(1.-bank);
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
    foam+=smoothstep(.68,1.03,roller+flecks*.27)*(.14+.86*foamMask+.43*fizz)*.52;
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
