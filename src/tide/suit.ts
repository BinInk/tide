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
  uniform vec3 ink,tide,pearl,sunset,detailGold;
  uniform float fair;
  float aa(float f){return max(.00012,fwidth(f)*.73);}
  float band(float q,float w){return 1.-smoothstep(w-aa(q),w+aa(q),abs(q));}
  float stepAA(float q){float d=aa(q);return smoothstep(-d,d,q);}
  // Individual panels are mapped in bind space so the piping stays attached
  // as the athlete stretches, pumps up the wave or tucks in the air.
  vec3 neoprene(vec3 p,float limb,float sleeve,out float roughness){
    float x=abs(p.x),h=p.y;
    float back=stepAA(p.z+.018);
    float nape=smoothstep(-.074,.005,p.z);
    float torso=1.-stepAA(limb-.362);
    float arm=1.-torso;
    float chest=smoothstep(1.115,1.305,h);
    vec3 sea=mix(ink,tide,.533);
    vec3 gold=detailGold*.78;
    vec3 flare=mix(vec3(.934,.067,.036),sunset,.123);
    // The dark lower half keeps the silhouette readable against foam.
    // Overlapping side panels continue the line of the board's rails.
    vec3 cloth=mix(ink*.61,sea,.11+.229*smoothstep(.62,1.,h));
    float waist=h-.966-.286*x+.057*p.z;
    float panel=stepAA(waist);
    float side=x-.085-.282*abs(h-1.041)+.22*(p.z+.086);
    vec3 rib=mix(tide*.41,tide*1.41,.31+.69*chest);
    rib=mix(rib,sea*.32,stepAA(side));
    rib=mix(rib,sunset*.529,band(side-.012,.0074));
    rib=mix(rib,ink*.26,band(side,.0027));
    cloth=mix(cloth,rib,panel);
    float seam=h-.867-.376*x-.134*p.z;
    cloth=mix(cloth,tide*.46,stepAA(seam)*(1.-panel));
    cloth=mix(cloth,ink*.181,band(seam,.0031));
    cloth=mix(cloth,tide*.35,band(waist,.0081));
    cloth=mix(cloth,ink*.231,band(waist,.0051));
    cloth=mix(cloth,sunset,band(waist-.016,.00224));
    cloth=mix(cloth,pearl,band(waist+.008,.00117));

    // The yoke arcs into a tapered V between the shoulder blades.
    float yoke=h-mix(1.287,1.189,back)-.48*x+.051*back*cos(x*21.);
    float inset=x-.142+.071*smoothstep(1.226,1.387,h)+.32*abs(p.z+.057);
    float wing=stepAA(inset)*smoothstep(1.186,1.337,h);
    vec3 shell=mix(ink*.59,tide,.18+.58*chest);
    shell=mix(shell,sunset,.57*wing);
    float under=band(yoke+.019,.006)*stepAA(.163-x);
    cloth=mix(cloth,shell,stepAA(yoke));
    cloth=mix(cloth,ink*.24,band(yoke,.0037));
    cloth=mix(cloth,mix(gold,sunset,back),under);
    cloth=mix(cloth,pearl,band(yoke-.0078,.00185));
    float seamY=x-.093+.055*smoothstep(1.248,1.367,h)-.22*(p.z+.074);
    cloth=mix(cloth,ink*.3,band(seamY,.0016)*smoothstep(1.149,1.264,h));
    // A sunrise set into two breaking lines, with a fine embroidered edge.
    // The same insignia is inlaid in the nose of the shortboard.
    vec2 pSun=vec2(p.x+.058*(1.-back),h-mix(1.219,1.287,back));
    pSun*=mix(1.71,.91,back);
    float r=length(pSun);
    float swash=pSun.y+.009+.0082*sin(48.*pSun.x+.17);
    float suncrest=stepAA(.037-r)*stepAA(swash-.005);
    cloth=mix(cloth,mix(flare,gold,smoothstep(-.011,.045,pSun.y)),suncrest);
    float foam=max(band(swash,.0034)*stepAA(.061-abs(pSun.x)),
                   band(swash+.013,.0019)*stepAA(.043-abs(pSun.x)));
    float halo=band(r-.048,.0019)*stepAA(pSun.y+.001);
    cloth=mix(cloth,pearl,max(foam,halo));
    cloth=mix(cloth,gold,band(r-.055,.00116)*stepAA(pSun.y-.015));
    // Fine zipper teeth and the narrow pull tab, shaded into the storm flap.
    float zip=stepAA(h-.964)*stepAA(1.361-h)*back;
    cloth=mix(cloth,ink*.45,band(p.x,.0081)*zip);
    float groove=1.-smoothstep(1.,4.,fwidth(h)*1150.);
    cloth=mix(cloth,vec3(.104,.169,.178)*(.91+.46*sin(h*1150.)*groove),band(p.x,.00186)*zip);
    float tab=p.x-.009+.11*(h-1.294);
    cloth*=1.-.31*back*band(tab,.0089)*band(h-1.302,.039);

    // Sun-faded raglan sleeves with a cropped band around the back arm.
    float stripe=h-.418*(x-.337)-.034*p.z;
    float split=stepAA(p.x);
    float fade=smoothstep(1.,1.271,stripe);
    vec3 jersey=mix(sunset,pearl,.28+.72*split);
    jersey=mix(mix(tide,sunset,.84),jersey,fade);
    float slash=stripe-1.168+p.z*.414-.088*split;
    jersey=mix(jersey,mix(pearl,flare,split),band(slash,.023));
    jersey=mix(jersey,ink*.58,band(slash-.027,.00385));
    jersey=mix(jersey,gold,band(slash+.031,.00179));
    jersey=mix(jersey,tide*.671,band(slash+.039,.00192));
    float elbow=stripe-.988-.16*p.z;
    jersey=mix(jersey,ink*.8,stepAA(-elbow));
    jersey=mix(jersey,pearl,band(elbow+.009,.0022));
    jersey=mix(jersey,ink,band(elbow,.0038));
    jersey=mix(jersey,sea*.64,band(sleeve-.896,.018));
    jersey=mix(jersey,mix(gold,flare,split),band(sleeve-.913,mix(.004,.009,split)));
    jersey=mix(jersey,gold,band(sleeve-.898,.0019));
    float shoulder=max(arm,smoothstep(1.227,1.279,h)*stepAA(inset-.022));
    shoulder*=1.-smoothstep(1.329,1.411,h);
    cloth=mix(cloth,jersey,shoulder);

    // A rolled collar follows the neck radius across the traps.
    float collar=h-1.367+.013*(1.-nape)+.006*cos(41.*x);
    float welt=h-1.399+.006*(1.-nape);
    cloth=mix(cloth,ink*.714,stepAA(collar));
    cloth=mix(cloth,tide*.77,band(collar-.016,.0088));
    cloth=mix(cloth,ink*.19,band(collar,.0024));
    cloth=mix(cloth,gold,band(collar-.0041,.00113));
    cloth*=1.-.337*band(welt+.017,.0042);
    // Knee panels wrap below the patella. Slim gussets run down the
    // outside of each shin, clear of the leash on the rear ankle.
    float leg=stepAA(.885-h)*torso;
    float outer=x-.138-.47*(h-.611)*(h-.611)+.211*p.z;
    float piping=stepAA(outer)*smoothstep(.34,.51,h)*(1.-smoothstep(.713,.918,h));
    cloth=mix(cloth,tide*.51,piping);
    cloth=mix(cloth,sunset,band(outer-.009,.0032)*piping);
    float knee=h-.492+.22*p.z+.195*x-.027*cos(x*16.);
    float pad=stepAA(-knee);
    vec3 reinforcement=mix(ink*.29,sea*.37,smoothstep(.28,.52,h));
    float keel=h-.293-.411*x-.513*p.z;
    reinforcement=mix(ink*.59,reinforcement,stepAA(keel));
    reinforcement=mix(reinforcement,ink*.22,band(keel,.0027));
    reinforcement=mix(reinforcement,tide*.78,band(keel-.012,.0061));
    reinforcement=mix(reinforcement,sunset,band(keel-.022,.00141));
    cloth=mix(cloth,reinforcement,pad*leg);
    cloth=mix(cloth,ink*.19,band(knee,.0031)*leg);
    cloth=mix(cloth,sea,band(knee+.012,.0021)*leg);
    float ankle=h-.152+.229*p.z;
    cloth=mix(cloth,mix(sunset,flare,split),band(ankle,.013)*leg);
    cloth=mix(cloth,pearl,band(ankle+.024,.0024)*leg);
    cloth=mix(cloth,ink*.3,stepAA(.114-h));
    // A narrow standing welt catches a highlight on its upper edge.
    float seamLine=min(min(abs(waist),abs(yoke)),abs(seam));
    float emboss=1.-smoothstep(.00033,.003,aa(h));
    cloth*=1.+torso*emboss*(.23*band(seamLine-.0047,.0012)-.21*band(seamLine,.0026));
    vec2 threads=vec2(p.x+p.z*.55,p.y)*2390.;
    vec2 freq=fwidth(threads);
    float woven=1.-smoothstep(1.,5.,length(freq));
    cloth*=1.+.138*sin(threads.x+threads.y)*sin(threads.y)*woven;
    roughness=.359+.095*pad+.061*arm;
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
    return mix(vec3(.534,.183,.089),vec3(.594,.255,.165),fair)*(1.-.166*chin);
  }
  void main(){
    if(shoulderCam&&(chart.x<.965||rest.y>1.106||abs(rest.x)<.173))discard;
    vec3 p=rest;
    float sleeve=p.y-.439*(abs(p.x)-.337)*chart.x;
    float bare=max(stepAA(p.y-1.406+.006*(1.-smoothstep(-.064,.005,p.z))),max(stepAA(.081-p.y),stepAA(.869-sleeve)*stepAA(chart.x-.65)));
    float smoothness;
    vec3 color=neoprene(p,chart.x,sleeve,smoothness);
    color=mix(color,complexion(p),bare);
    float wet=mix(.369-.619*(smoothness-.304),.115,bare);
    float metal=0.;
    if(chart.x>1.5){
      bare=0.;
      float u=chart.y;
      color=ink*.43;
      if(chart.x<2.5){
        color=mix(color,tide*.626,band(u-.422,.152));
        color=mix(color,pearl*.88,band(u-.618,.048));
        color=mix(color,detailGold*.74,band(u-.232,.032));
        color*=.6+.4*smoothstep(.03,.31,u);
      }else if(chart.x>3.5&&chart.x<4.5){
        float tooth=sin(u*554.);
        color=mix(ink*.21,vec3(.119,.139,.134),.39+.32*tooth*(1.-smoothstep(.001,.005,fwidth(u))));
        metal=.23;
      }else if(chart.x>4.5&&chart.x<5.5){
        color=detailGold*.76;metal=1.;wet=.56;
      }else if(chart.x>5.5){
        color=mix(vec3(.823,.051,.021),detailGold,band(u-.16,.036)+band(u-.76,.019));
        color*=.869+.11*cos(182.*u)*(1.-smoothstep(.006,.027,fwidth(u)));
      }
    }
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
    float neck=smoothstep(1.369,1.432,p.y);
    skin*=1.-vec3(.29,.37,.4)*neck;
    lit=mix(lit,skin*chart.y,bare);
    vec3 shine=twilight(reflect(-v,n));
    vec3 diffuseWet=mix(vec3(.071,.12,.185),vec3(.415,.43,.58),up);
    lit+=mix(shine,diffuseWet,.65)*(.024+rim*.38)*wet*chart.y;
    lit+=vec3(1.,.611,.383)*(.026*pow(spec,19.)+wet*.311*pow(spec,94.))*hood*(1.-.53*bare);
    float edge=sat(.5+.5*dot(n,normalize(vec3(sun.x,.33,-sun.z))));
    lit+=vec3(1.64,.803,.34)*rim*(.017+.57*edge)*hood*sat((D+.68)*.92);
    lit+=vec3(.011,.031,.048)*pow(1.-facing,1.96)*(1.-bare)*(.49+.51*up);
    lit+=vec3(.137,.037,.012)*bare*pow(sat(-D),3.)*rim;
    float night=nightAt(pWorld);
    vec3 lunar=lit*vec3(.069,.167,.341)+color*vec3(.051,.063,.09);
    lunar+=vec3(.008,.109,.146)*wet*(.12+.8*rim)*sat(.46-.54*n.y);
    lunar+=vec3(.087,.273,.44)*rim*sat(.41+.59*dot(n,moon));
    float skyKey=smoothstep(.26,2.73,contact.w)*sat(.63+.61*dot(n,moon));
    lunar+=skyKey*(color*vec3(.184,.32,.44)+rim*vec3(.09,.229,.376));
    lit=mix(lit,lunar*(1.-.24*silhouette),night);
    float albedo=sat(.166+dot(color,vec3(.32,.53,.11)));
    lit+=bounceLight(pWorld,n,night,barrel)*(.16+.84*albedo+.31*rim)*(.94-.287*bare);
    vec2 wetDrops=droplets(p,facing,spec)*(1.-.91*bare);
    lit*=1.-.429*wetDrops.x;
    lit+=mix(vec3(.831,.789,.762)*(.242+.74*hood),vec3(.092,.244,.322),night)*wetDrops.y;
    lit+=metal*(shine*vec3(.617,.409,.176)+vec3(.243,.092,.027)*rim)*(.58+.42*hood);
    lit*=.49+.51*smoothstep(.009,.133,p.y);
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`
