import { duskGLSL } from '../tide/sky'

export const bend=`
  uniform vec4 glide;  // phase, vertical lift, change of heading, charge
  uniform vec4 billow; // mist fraction, apparition, pressure, ending
  vec3 spiritPoint(vec3 rest,float sweep,float kind){
    float t=glide.x;
    float z=max(0.,rest.z-1.48);
    float w=smoothstep(1.4,16.21,z);
    float beat=t*2.21-z*.317-abs(rest.x)*.114;
    // The backbone bends along an arc. Its length is preserved through
    // a turn instead of rotating the entire animal about the muzzle.
    float curve=.051*glide.z+.012*sin(.47*t)+.014*w*sin(beat*.8);
    float a=z*curve;
    float radius=1./(abs(curve)<.0001?.0001:curve);
    float side=(1.-cos(a))*radius;
    float back=abs(a)<.003?z:sin(a)*radius;
    vec3 p=rest;
    float wing=sin(beat+1.46-sweep*.461);
    if(sweep>0.){
      float reach=abs(p.x)*sweep;
      float twist=wing*(.234+.112*glide.w);
      p.y+=reach*twist;
      p.x*=1.-sweep*sweep*twist*twist*.496;
      if(kind>3.5&&kind<4.5){
        p.y+=sweep*.31*sin(z*1.3-t*3.1+rest.x*.187);
        p.x+=sweep*.37*cos(z*.63-t*2.428);
      }
    }
    p.x=side+p.x*cos(a);
    p.z+=back-z-rest.x*sin(a);
    p.y+=w*(1.173+.71*glide.w)*sin(beat)-glide.y*w*2.18;
    p.y+=.28*sin(.72*t-z*.46)*smoothstep(.18,8.31,z);
    p.y+=billow.x*(.074*sin(3.4*rest.z+t*3.71)+.253*sin(z*.892-t*1.964))*w;
    return p;
  }
`
export const spiritVertex=`
  ${bend}
  attribute vec4 anatomy;
  varying vec4 parts;
  varying vec3 world,rest,nWorld;
  void main(){
    rest=position;
    parts=anatomy;
    vec3 p=spiritPoint(position,anatomy.z,anatomy.w);
    world=(modelMatrix*vec4(p,1.)).xyz;
    vec3 local=normal;
    float a=max(0.,p.z-1.48)*.051*glide.z;
    local.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*local.xz;
    local.z+=local.y*.319*cos(glide.x*2.21-p.z*.317)*smoothstep(1.4,16.21,p.z);
    nWorld=normalize(mat3(modelMatrix)*local);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`

export const spiritFragment=`
  ${duskGLSL}
  uniform vec4 billow,glide;
  uniform sampler2D ripples;
  varying vec3 world,rest,nWorld;
  varying vec4 parts;
  vec2 seed(vec2 p){
    vec3 k=fract(vec3(p.x,p.y,p.x)*vec3(.11369,.13787,.09987));
    k+=dot(k,k.yzx+19.343);
    return fract((k.xx+k.yz)*k.zy);
  }
  float constellation(vec2 p){
    vec2 cell=floor(p),star=seed(cell);
    vec2 delta=fract(p)-.17-.66*star;
    float r=length(delta),size=.016+pow(star.x,5.)*.092;
    float w=max(.008,fwidth(p.x)*.54);
    float pulse=.481+.372*cos(clockTime*2.43+491.*star.y);
    return pulse*(1.-smoothstep(size-w,size+w,r))+pulse*exp(-42.*r*r)*.266;
  }
  float stripe(float v,float w){
    float a=abs(v);
    float h=clamp(.66*fwidth(v),.001,.081);
    return 1.-smoothstep(w-h,w+h,a);
  }
  const vec3 aqua=vec3(.137,1.337,1.88);
  const vec3 azure=vec3(.019,.633,1.113);
  const vec3 honey=vec3(1.614,.641,.114);
  const vec3 pearl=vec3(.913,1.237,1.48);
  void main(){
    vec3 v=normalize(cameraPosition-world);
    vec3 n=normalize(nWorld)*(gl_FrontFacing?1.:-1.);
    vec3 facet=normalize(cross(dFdx(world),dFdy(world)));
    n=normalize(mix(n,facet,.16));
    float t=glide.x,night=realms.w;
    float mist=billow.x,amount=billow.y;
    float kind=parts.w;
    float u=parts.x,b=parts.y,z=rest.z;
    vec3 dir=normalize(mix(sun,moon,night));
    float fresnel=pow(1.-sat(dot(v,n)),2.67);
    float light=sat(.5+.5*dot(n,dir));
    float up=sat(.51+.49*n.y);
    float spot=pow(sat(dot(n,normalize(v+dir))),64.);
    float shade=sat(1.-.129*abs(rest.x));
    vec2 skinUV=vec2(abs(rest.x)*.33+rest.z*.182,rest.y*.337+rest.z*.109);
    vec4 wave=texture2D(ripples,skinUV*.311+vec2(.024,-.031)*t);
    vec4 fold=texture2D(ripples,skinUV*.664+vec2(-.061,.047)*t+wave.gr*.061);
    float river=pow(sat((wave.a+.836*fold.a-.174)*1.34),2.);
    vec3 base=mix(vec3(.032,.113,.247),vec3(.013,.037,.104),up);
    vec3 glow=vec3(0.);
    float alpha=1.;
    float power=.74+.164*sin(z*1.226-t*2.181)+.473*glide.w;
    if(kind<.5){
      float angle=abs(b);
      float chin=1.733-.149*sin(1.057*z+.246)-.084*sin(z*2.03);
      float belly=smoothstep(chin-.049,chin+.009,angle);
      float cheek=exp(-sq((angle-1.31)*2.121))*smoothstep(.1,2.13,z);
      base=mix(vec3(.071,.236,.316),vec3(.005,.012,.061),smoothstep(.017,1.,cos(b)*.5+.56));
      base+=vec3(.007,.094,.162)*cheek;
      base*=.73+.312*wave.b+.15*fold.b;
      float ribs=.913+.079*cos(48.*b+.17*z);
      base=mix(base,mix(vec3(.061,.206,.299),vec3(.534,.674,.622),smoothstep(1.746,2.963,angle))*ribs,belly);
      // A double inlaid tide line, interrupted by constellations. Broad
      // light ripples travel through the darker crown.
      float side=angle-chin;
      float foil=stripe(side+.071,.0131)+.731*stripe(side-.006,.006);
      glow+=honey*foil*(.362+.818*cheek)*power;
      float curve=.844+.239*sin(z*.961+.88)+.073*sin(z*2.483);
      float line=angle-curve;
      float mask=smoothstep(.281,2.12,z)*(1.-smoothstep(13.1,15.77,z));
      glow+=aqua*mask*(.816*stripe(line,.014)+.394*exp(-19.*abs(line)));
      glow+=azure*mask*(.139+.397*wave.b)*stripe(line-.085,.024);
      float stars=constellation(vec2(z*3.91,b*6.14))*1.36+.51*constellation(vec2(z*8.1,b*14.37));
      glow+=aqua*stars*mask*power*sat(.31+1.3*cos(b)+.81*cheek);
      glow+=azure*(.016+.213*river)*(.49+.51*cheek);
      // A small smile, gill markings and a bright diamond on the forehead.
      float smile=rest.y-(.087+.076*z-.086*sin(z*1.32+.36))+.143;
      float mouth=(1.-smoothstep(1.47,1.97,z))*stripe(smile,.026);
      base*=1.-.913*mouth;glow*=1.-.81*mouth;
      float lineMask=smoothstep(.951,1.378,angle)*(1.-smoothstep(1.38,1.76,angle));
      float gill=cos(z*17.6-1.51*cos(b));
      glow+=aqua*smoothstep(.614,.998,gill)*lineMask*exp(-sq((z-3.28)*1.49))*.814;
      float glyph=abs(rest.x)*1.217+abs(z-.937)*.564;
      float blaze=stripe(glyph-.311,.034)+stripe(glyph-.217,.011)+exp(-27.*glyph*glyph);
      glow+=honey*blaze*smoothstep(.48,.917,rest.y)*1.064;
    }else if(kind<1.5){
      base=mix(vec3(.011,.077,.159),vec3(.174,.576,.641),u);
      glow+=azure*(.193+.341*u)*power;
    }else if(kind<2.5){
      float seam=sin(63.*u+4.*b);
      base=mix(vec3(.322,.163,.056),vec3(.977,.751,.477),u)*(.887+.113*seam);
      glow+=honey*(.241+.731*pow(u,3.));
      glow+=pearl*.479*smoothstep(.73,.97,u);
    }else if(kind<3.5){
      float vein=u+.051*sin(4.13*u+3.61*b)+.034*b*b;
      float ribs=.5+.5*cos(94.37*vein);
      float stripeMask=pow(ribs,12.);
      vec3 turquoise=mix(vec3(.005,.027,.123),vec3(.027,.367,.478),sat(.79*u+.681*b));
      base=turquoise*(.654+.193*wave.b+.223*ribs);
      float flutter=sin(19.*u-3.*b+t*.93);
      float wing=smoothstep(.632,.972,u)+smoothstep(.496,.986,b);
      float edge=stripe(b-.962+.019*flutter,.019);
      glow+=azure*wing*(.061+.252*river+.201*stripeMask)*power;
      glow+=aqua*(.027+.252*stripeMask)*b*power;
      glow+=honey*edge*(.493+.51*u);
      glow+=pearl*constellation(vec2(11.61*u,9.64*b))*(.219+.668*b);
      alpha=1.-sat(1.39*b+.29*u-.718)*.613;
    }else if(kind<4.5){
      base=mix(vec3(.046,.186,.309),vec3(.516,.889,.914),u);
      glow+=aqua*(.27+.263*u+.212*sin(9.3*u-t*3.4));
      glow+=honey*pow(sat(cos(41.*u-t*3.1)),17.);
      alpha=1.-smoothstep(.64,1.21,u);
    }else if(kind<5.5){
      vec2 p=parts.xy;
      float r=length(p);
      p.x=p.x*1.21+.103;p.y+=.023;
      float iris=length(p);
      float pupil=length(p*vec2(1.25,.93));
      vec3 shell=vec3(.021,.051,.083);
      base=vec3(.004,.011,.021);
      float amber=(1.-smoothstep(.49,.574,iris))*smoothstep(.266,.31,pupil);
      float tint=.81+.157*cos(71.*atan(p.y,p.x)+43.*iris);
      glow=honey*amber*tint*(1.128-.731*p.y);
      glow+=aqua*.384*stripe(r-.789,.039);
      glow+=vec3(3.14)*exp(-129.*dot(p-vec2(-.216,.216),p-vec2(-.216,.216)));
      glow+=vec3(1.186)*exp(-197.*dot(p-vec2(.167,.114),p-vec2(.167,.114)));
      base=mix(base,shell,smoothstep(.713,.906,r));
    }else{
      base=vec3(.943,.64,.164);
      glow+=honey*(.481+.266*sin(8.1*u-2.37*t));
    }
    vec3 key=mix(vec3(2.16,1.322,.62),vec3(.348,.564,1.23),night);
    vec3 sky=mix(vec3(.43,.721,.878),vec3(.717,.713,.949),up);
    vec3 ambient=mix(sky,vec3(.116,.219,.427),night);
    vec3 color=base*(ambient+key*light*light);
    color+=key*(.514*spot+.55*light*light*fresnel);
    color+=vec3(.083,.294,.481)*fresnel*(.273+.473*up);
    color+=glow*(.684+.237*night);
    color+=aqua*river*shade*(1.-smoothstep(.066,2.54,world.y))*.36;
    // Dissolve through a moving band of pearl light. The facial marks
    // persist for a beat after the solid body becomes drifting vapour.
    float vapor=texture2D(ripples,vec2(rest.z*.189,rest.x*.117+rest.y*.191)+vec2(-t*.084,t*.036)).b;
    float fog=sat(.54*vapor+.371*wave.g+.424*fold.b);
    float phase=smoothstep(.03,.834,mist*(1.+.213*(vapor-.56)+z*.008));
    vec3 air=vec3(.063,.367,.544)*(.74+.71*up)+fresnel*pearl*.79;
    air+=glow*.794+vec3(.196,.461,.751)*fog;
    color=mix(color,air,phase);
    float loose=smoothstep(.17,.946,fog)*(.636+.17*fresnel);
    float face=step(4.51,kind);
    alpha*=mix(1.,.014+loose*.73+.394*face,phase);
    alpha*=amount;
    float near=smoothstep(.216,1.61,distance(cameraPosition,world));
    float water=mix(smoothstep(-.59,.133,world.y),1.,mist);
    float opacity=sat(alpha*near*water);
    #ifdef SPIRIT_MIRROR
      if(opacity<.008)discard;
      gl_FragColor=vec4(color*opacity,opacity);
    #else
      gl_FragColor=vec4(color,opacity);
    #endif
    #include <colorspace_fragment>
  }
`
