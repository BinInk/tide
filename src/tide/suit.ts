import { canopyShade } from '../cove/canopy'
import { directLight } from './shade'
import { waterBounce } from './bounce'
import { duskGLSL } from './sky'

export const suitFragment=`
  ${duskGLSL}
  ${waterBounce}
  ${directLight}
  ${canopyShade}
  varying vec3 rest,pWorld,nWorld;
  varying vec2 chart;
  uniform vec3 hipCenter,collarPoint;
  uniform float barrel;
  uniform bool shoulderCam;
  const vec3 ink=vec3(.006,.021,.033);
  const vec3 tide=vec3(.012,.108,.147);
  const vec3 pearl=vec3(.843,.714,.524);
  const vec3 sunset=vec3(.864,.071,.042);
  const vec3 detailGold=vec3(1.,.531,.134);
  float aa(float f){return max(.00012,fwidth(f)*.73);}
  float band(float q,float w){return 1.-smoothstep(w-aa(q),w+aa(q),abs(q));}
  float stepAA(float q){float d=aa(q);return smoothstep(-d,d,q);}
  // Individual panels are mapped in bind space so the piping stays attached
  // as the athlete stretches, pumps up the wave or tucks in the air.
  vec3 neoprene(vec3 p,float limb,float sleeve,out float roughness){
    float x=abs(p.x),h=p.y;
    float back=stepAA(p.z+.024);
    float nape=smoothstep(-.064,.005,p.z);
    float height=smoothstep(1.114,1.42,h);
    vec3 cloth=mix(ink,tide,.14+.513*height);
    float side=x-.09-.28*abs(h-.986)+p.z*.077;
    cloth=mix(cloth,tide,stepAA(side)*smoothstep(.68,1.,h)*.53);
    cloth=mix(cloth,ink*.31,band(side,.0017)*smoothstep(.78,.97,h));
    float waist=h-.916-.26*x;
    cloth=mix(cloth,ink*.27,band(waist,.0021));
    cloth=mix(cloth,sunset,band(waist-.007,.0011));
    // Asymmetric raglan panels with a narrow warm foil border.
    float seamLength=h-.441*(x-.337);
    vec3 sleeveMat=mix(sunset,pearl,stepAA(p.x));
    float armLine=seamLength-1.021-.21*p.z;
    sleeveMat=mix(ink,sleeveMat,stepAA(armLine));
    sleeveMat=mix(sleeveMat,pearl,band(armLine-.014,.0021));
    sleeveMat=mix(sleeveMat,detailGold,band(armLine+.016,.0019));
    sleeveMat=mix(sleeveMat,tide*.34,stepAA(.912-sleeve));
    float yoke=x-.146+.104*smoothstep(1.226,1.427,h);
    float join=max(limb-.631, yoke*5.);
    float sleeveMask=max(stepAA(limb-.23),smoothstep(1.126,1.216,h));
    cloth=mix(cloth,sleeveMat,stepAA(join)*sleeveMask);
    cloth=mix(cloth,detailGold,band(yoke+.002,.0022)*sleeveMask);
    // Echo the curl of the wave over the chest, with a tapering crest.
    vec2 m=vec2(-p.x,h-1.186);
    float arc=m.y+.058-cos(p.x*9.37)*.047;
    float crest=m.y-.008-pow(sat((m.x+.088)*4.4),.77)*.067+.014*exp(-sq((m.x-.083)*87.));
    float splash=band(crest,.002+.0028*sat(8.3*m.x))*stepAA(.076-m.x);
    vec2 eye=m-vec2(.069,.042);
    float curl=band(length(eye)-.014,.0025)*stepAA(eye.y+eye.x-.0007);
    float wake=band(m.y-.034+.013*sin(m.x*32.+2.),.0019)*stepAA(m.x-.066);
    float sigil=max(max(splash,curl),max(wake,band(arc,.0017)));
    cloth=mix(cloth,detailGold,sigil*stepAA(.114-x)*(1.-back)*(1.-stepAA(limb-.1)));
    // A rolled collar follows the neck radius. Use a continuous front
    // to back gradient so the trim stays level in side profile.
    float collar=h-1.389+.013*(1.-nape)+.006*cos(41.*x);
    float welt=h-1.431+.006*(1.-nape);
    cloth=mix(cloth,tide*.413,stepAA(collar));
    cloth=mix(cloth,ink*.38,band(collar,.0021));
    cloth=mix(cloth,detailGold,band(collar-.0037,.00068)*.74);
    float edge=x-.024-.004*cos(collar*67.)-.081*smoothstep(.013,.146,-collar);
    cloth=mix(cloth,detailGold,band(edge,.00137)*(1.-nape)*smoothstep(1.232,1.321,h)*stepAA(.142-x)*(1.-stepAA(collar)));
    cloth=mix(cloth,detailGold,band(welt,.00177));
    cloth=mix(cloth,detailGold,band(welt+.005,.00063)*.69);
    // Storm flap, welded seams, reinforcements and foil markings.
    float zip=stepAA(h-.984)*stepAA(1.358-h)*back;
    cloth=mix(cloth,ink*.48,band(p.x,.0096)*zip);
    cloth=mix(cloth,vec3(.141,.162,.21),band(p.x,.00177)*zip);
    cloth=mix(cloth,detailGold,band(p.x,.0056)*band(h-1.308,.012)*back);
    float leg=stepAA(.814-h)*(1.-stepAA(limb-.33));
    float knee=h-.375-.146*p.z+.04*sin(x*14.);
    cloth=mix(cloth,ink*.39,stepAA(-knee)*leg);
    cloth=mix(cloth,ink*.17,band(knee,.0028)*leg);
    cloth=mix(cloth,tide*.59,band(knee+.013,.007)*leg);
    float ankle=h-.136+.252*p.z;
    cloth=mix(cloth,sunset,band(ankle,.014)*leg*stepAA(p.x));
    cloth=mix(cloth,pearl,band(ankle+.021,.002)*leg);
    cloth=mix(cloth,ink*.2,stepAA(.111-h));
    vec2 mark=vec2((x-.154)*.87,h-.653);
    float sunspot=1.-smoothstep(.013,.015,length(mark));
    cloth=mix(cloth,detailGold,sunspot*stepAA(-p.x)*stepAA(-p.z));
    // Tiny knit variation. Suppress patterns below the pixel footprint.
    vec2 threads=vec2(p.x+p.z*.55,p.y)*2700.;
    vec2 freq=fwidth(threads);
    cloth*=1.+.073*sin(threads.x+threads.y)*sin(threads.y)*(1.-smoothstep(1.,4.,length(freq)));
    roughness=.304+.074*stepAA(.842-h);
    return cloth;
  }
  // Tiny drops stay on the fabric as the rig flexes. Convolve the
  // glint with the pixel footprint before the final bloom pass.
  vec2 droplets(vec3 p,float facing,float gloss){
    vec3 q=p*vec3(48.,45.,48.);
    vec3 cell=floor(q);
    vec3 d=fract(q)-.5;
    vec3 rnd=fract(cell*vec3(.371,.929,.671));
    rnd+=dot(rnd,rnd.zxy+31.174);
    rnd=fract((rnd.xxy+rnd.yzx)*rnd.zyx);
    d-=.487*(rnd-.5);
    d.y*=.976-.19*rnd.z;
    float fw=max(.013,.324*length(fwidth(q)));
    float radius=.069+.102*rnd.y;
    float mask=1.-smoothstep(radius-fw,radius+fw,length(d));
    float shadow=mask*(.26+.74*rnd.x)*(1.-smoothstep(.051,.142,fw));
    vec3 light=d+radius*vec3(-.274,-.306,.067);
    float shine=exp(-dot(light,light)/(.317*radius*radius+fw*fw));
    return vec2(shadow,shine*shadow*(.07+.266*(1.-facing)+.432*gloss));
  }
  vec3 complexion(vec3 p){
    float chin=smoothstep(1.41,1.49,p.y);
    return vec3(.534,.183,.089)*(1.-.166*chin);
  }
  void main(){
    if(shoulderCam&&(chart.x<.965||rest.y>1.106||abs(rest.x)<.173))discard;
    vec3 p=rest;
    float sleeve=p.y-.439*(abs(p.x)-.337)*chart.x;
    float bare=max(stepAA(p.y-1.438+.006*(1.-smoothstep(-.064,.005,p.z))),max(stepAA(.081-p.y),stepAA(.869-sleeve)*stepAA(chart.x-.65)));
    float smoothness;
    vec3 color=neoprene(p,chart.x,sleeve,smoothness);
    color=mix(color,complexion(p),bare);
    float wet=mix(.437-.135*(smoothness-.304),.115,bare);
    vec3 n=normalize(nWorld),v=normalize(cameraPosition-pWorld);
    float facing=sat(dot(n,v));
    float rim=pow(1.-facing,3.25);
    float D=dot(n,sun);
    vec3 h=normalize(sun+v);
    float spec=max(0.,dot(n,h));
    float hood=1.-barrel*.742;
    float bodyShade=1.-.22*(1.-smoothstep(.039,.239,distance(collarPoint,pWorld)))*stepAA(1.451-p.y);
    bodyShade*=.85+.15*smoothstep(.09,.34,distance(hipCenter,pWorld));
    float up=sat(.5+.5*n.y);
    vec3 ambient=mix(vec3(.145,.395,.497),vec3(.491,.451,.564),up);
    ambient+=vec3(.118,.135,.151)*sat(-n.z);
    ambient*=mix(vec3(1.),vec3(.54,.818,.91),barrel);
    float silhouette=max(shadeAt(pWorld,n,1.),shadeTree(pWorld,n));
    hood*=1.-.858*silhouette;
    ambient*=1.-.113*silhouette;
    vec3 sunlit=vec3(1.92,1.015,.546)*pow(sat((D+.11)*.9),1.23)*hood;
    vec3 lit=color*(ambient+sunlit)*chart.y*bodyShade;
    vec3 skin=color*(mix(vec3(.39,.408,.496),vec3(.777,.69,.631),up)+vec3(1.04,.687,.426)*sq(sat(.5+.5*D))*hood);
    lit=mix(lit,skin*chart.y,bare);
    vec3 shine=twilight(reflect(-v,n));
    vec3 diffuseWet=mix(vec3(.071,.12,.185),vec3(.415,.43,.58),up);
    lit+=mix(shine,diffuseWet,.65)*(.028+rim*.47)*wet*chart.y;
    lit+=vec3(1.,.611,.383)*(.047*pow(spec,25.)+wet*.44*pow(spec,119.))*hood*(1.-.53*bare);
    float edge=sat(.5+.5*dot(n,normalize(vec3(sun.x,.33,-sun.z))));
    lit+=vec3(1.64,.803,.34)*rim*(.017+.57*edge)*hood*sat((D+.68)*.92);
    lit+=vec3(.013,.044,.065)*pow(1.-facing,1.73)*(1.-bare)*(.49+.51*up);
    lit+=vec3(.137,.037,.012)*bare*pow(sat(-D),3.)*rim;
    float night=nightAt(pWorld);
    vec3 lunar=lit*vec3(.069,.167,.341)+color*vec3(.051,.063,.09);
    lunar+=vec3(.008,.109,.146)*wet*(.12+.8*rim)*sat(.46-.54*n.y);
    lunar+=vec3(.087,.273,.44)*rim*sat(.41+.59*dot(n,moon));
    lit=mix(lit,lunar*(1.-.24*silhouette),night);
    float albedo=sat(.166+dot(color,vec3(.32,.53,.11)));
    lit+=bounceLight(pWorld,n,night,barrel)*(.16+.84*albedo+.31*rim)*(.94-.287*bare);
    vec2 wetDrops=droplets(p,facing,spec)*(1.-.91*bare);
    lit*=1.-.429*wetDrops.x;
    lit+=mix(vec3(.831,.789,.762)*(.242+.74*hood),vec3(.092,.244,.322),night)*wetDrops.y;
    lit*=.49+.51*smoothstep(.009,.133,p.y);
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`
