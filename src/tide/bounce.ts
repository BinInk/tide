// The same capillary field as the reef and the face of the wave. A rough
// surface reflects a wide patch of surrounding water. Integrate over the
// patch with mipmaps rather than flashing subpixel highlights at speed.
export const waterBounce=`
  uniform sampler2D ripples;
  uniform vec4 contact;
  uniform float surge,ember;
  uniform vec4 rideLight;
  vec3 bounceLight(vec3 p,vec3 n,float night,float hood){
    vec3 rel=p-contact.xyz;
    float wall=rideLight.w;
    float above=dot(rel,rideLight.xyz);
    float distanceToFoam=max(0.,mix(rel.y+.51*abs(rel.x),above,wall)+contact.w);
    float near=exp(-2.71*distanceToFoam);
    float exposed=sat(.53-.52*mix(n.y,dot(rideLight.xyz,n),wall)+.13*n.x+.14*n.z);
    vec2 uv=rel.xy*vec2(.177,.15)+rel.z*vec2(.037,.101);
    uv+=vec2(.073*p.x-.156*clockTime,.054*clockTime-.0019*p.z);
    vec4 band=textureLod(ripples,uv,2.9);
    vec4 caustic=textureLod(ripples,uv*vec2(.713,1.077)+.02*band.rg+vec2(.0,.047*clockTime),2.05);
    float lace=smoothstep(.167,.676,.46*band.a+caustic.a);
    float pool=.21+.53*band.b+.413*lace;
    vec3 scattered=mix(vec3(.109,.276,.241),vec3(.019,.196,.228),hood);
    scattered*=.14+.11*lace+.31*near;
    float wake=smoothstep(-.38,.59,rel.z+.17*band.r);
    vec3 plankton=vec3(.005,.254,.435)*(.107+near*(.249+wake*1.73))*(.31+.69*surge);
    vec3 light=mix(scattered,plankton,night);
    vec3 V=normalize(cameraPosition-p);
    float rim=pow(1.-sat(dot(n,V)),2.63);
    float beam=.62+.38*dot(n,rideLight.xyz);
    vec3 ice=mix(vec3(.092,.258,.271),vec3(.144,.36,.473),night);
    vec3 reflected=wall*ice*(.766*rim+.067*beam+.054*exposed)*pool;
    reflected+=vec3(1.061,.46,.094)*ember*(.23+.74*rim)*sat(.63+.48*n.z);
    float sky=smoothstep(.21,2.93,contact.w);
    reflected+=sky*night*vec3(.051,.148,.293)*(.16+.143*exposed+.92*rim)*(.61+.32*pool);
    return light*pool*exposed*exp(-.51*contact.w)+reflected;
  }
`
