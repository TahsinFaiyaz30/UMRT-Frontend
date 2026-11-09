/** Artistically reconstructed ice geology for unresolved Pluto/Charon regions.
 * Evaluated in 3D body coordinates, never claimed as spacecraft measurements.
 * Fixed sample budget on every device; derivative filtering removes subpixels.
 */
export const reconstructedIceGLSL = /* glsl */ `
uniform sampler2D uIceMicrostructure;
vec3 iceHash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float iceNoise(vec3 p) {
  vec3 cell=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(iceHash(cell).x,iceHash(cell+vec3(1,0,0)).x,f.x),
    mix(iceHash(cell+vec3(0,1,0)).x,iceHash(cell+vec3(1,1,0)).x,f.x),f.y),
    mix(mix(iceHash(cell+vec3(0,0,1)).x,iceHash(cell+vec3(1,0,1)).x,f.x),
    mix(iceHash(cell+vec3(0,1,1)).x,iceHash(cell+vec3(1,1,1)).x,f.x),f.y),f.z);
}
float iceCraters(vec3 p,float frequency,float seed,float abundance,float footprint) {
  vec3 q=p*frequency, base=floor(q);
  float height=0.;
  // Project cell centres onto the sphere so craters stay round at the poles
  // and longitude seam. Thin-shell selection keeps crater density bounded.
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) {
    vec3 cell=base+vec3(float(x),float(y),float(z));
    vec3 random=iceHash(cell+seed);
    if(random.z>abundance)continue;
    vec3 centre=cell+.18+random*.64;
    float radial=length(centre);
    if(abs(radial-frequency)>.44)continue;
    float radius=.23+random.y*.32;
    float r=length(q-centre*(frequency/radial))/radius;
    if(r>1.55)continue;
    float bowl=-.72*(1.-smoothstep(.12,.94,r));
    float rimWidth=max(.12,footprint*frequency/radius*.8);
    float rim=.32*exp(-pow((r-1.)/rimWidth,2.))*.12/rimWidth;
    float ejecta=.08*exp(-pow((r-1.20)/.24,2.));
    float peak=.13*exp(-r*r*65.)*smoothstep(.37,.52,radius);
    float resolved=1.-smoothstep(.35,1.1,footprint*frequency/radius);
    height+=(bowl+rim+ejecta+peak)*radius/frequency*resolved;
  }
  return height;
}
void applyReconstructedIce(inout vec3 color,inout vec3 N,vec3 localPoint,float strength,float bodyKind) {
  vec3 p=normalize(localPoint);
  vec3 pdx=dFdx(p),pdy=dFdy(p);
  float footprint=max(length(pdx),length(pdy));
  vec2 uvX=p.yz*1.7+vec2(.17,.31),uvY=p.zx*1.7+vec2(.43,.79),uvZ=p.xy*1.7+vec2(.67,.13);
  vec2 uvXdx=dFdx(uvX),uvXdy=dFdy(uvX),uvYdx=dFdx(uvY),uvYdy=dFdy(uvY),uvZdx=dFdx(uvZ),uvZdy=dFdy(uvZ);
  float height=0.,colorDetail=0.;
  // Fully observed texels contribute exactly zero simulated height/colour.
  // Keep derivatives outside divergent flow: neighbouring reconstructed pixels
  // must still contribute to the gradient at the observation blend boundary.
  if(strength>0.) {
  float charon=step(1.5,bodyKind);
  float seed=mix(17.3,71.9,charon);
  vec3 offset=vec3(seed,seed*.43,-seed*.17);
  float broad=iceNoise(p*13.+offset);
  vec3 warp=vec3(broad,iceNoise(p*13.+offset.yzx),iceNoise(p*13.+offset.zxy))-.5;
  float mediumFilter=1.-smoothstep(.25,.9,footprint*43.);
  float fineFilter=1.-smoothstep(.25,.9,footprint*117.);
  float ridges=1.-abs(iceNoise(p*43.+warp*1.4+offset)*2.-1.);
  float broken=iceNoise(p*117.+warp*2.+offset);
  vec3 weights=pow(abs(p),vec3(4.)); weights/=dot(weights,vec3(1.));
  // Triplanar sampling keeps the exemplar's apparent scale and shape at the
  // poles. The borrowed fine texture is labelled simulation, not a new survey.
  float photographed=textureGrad(uIceMicrostructure,uvX,uvXdx,uvXdy).r*weights.x
    +textureGrad(uIceMicrostructure,uvY,uvYdx,uvYdy).r*weights.y
    +textureGrad(uIceMicrostructure,uvZ,uvZdx,uvZdy).r*weights.z-.502;
  height=(ridges-.6)*mix(.0021,.0010,charon)*mediumFilter;
  height+=(broken-.5)*mix(.0005,.00035,charon)*fineFilter;
  height+=(broad-.5)*.0008;
  height+=photographed*.00045;
  height+=iceCraters(p,16.,seed,mix(.31,.88,charon),footprint)*.19;
  height+=iceCraters(p,46.,seed+9.,mix(.24,.72,charon),footprint)*.14
    *(1.-smoothstep(.25,.85,footprint*46.));
  height*=strength;
  colorDetail=((broken-.5)*.10*fineFilter+photographed*.92)*strength;
  }

  // Surface-gradient bump mapping: height is in body-radius units. Recover
  // that radius from derivatives so moon size/zoom cannot change the relief.
  vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
  vec3 px=dFdx(localPoint),py=dFdy(localPoint);
  float radius=sqrt((dot(dx,dx)+dot(dy,dy))/max(dot(px,px)+dot(py,py),1e-16));
  vec3 tx=cross(dy,N),ty=cross(N,dx);
  float determinant=dot(dx,tx);
  vec3 gradient=(dFdx(height)*tx+dFdy(height)*ty)*radius;
  gradient*=sign(determinant)/max(abs(determinant),1e-12);
  gradient*=min(1.,.68/max(length(gradient),.001));
  // At a silhouette the differential basis becomes singular. Fade only this
  // grazing correction instead of allowing unstable normals to sparkle.
  float grazing=smoothstep(.025,.14,abs(dot(N,normalize(-vViewPosition))));
  N=normalize(N-gradient*grazing);
  color*=clamp(1.+height*72.+colorDetail,.62,1.34);
}
`;
