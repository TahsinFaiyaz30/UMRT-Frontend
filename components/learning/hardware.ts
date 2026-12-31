import * as THREE from 'three';

// Extra surface detail for close inspection. Work in the original model frame
// so the cell lines remain fixed to each wing at every viewing angle.
const cells = `
  bool port = localPoint.z < 0.;
  vec2 along = port ? vec2(-.974,-.227) : vec2(.882,-.471);
  vec2 mount = port ? vec2(-15.414,-19.848) : vec2(13.299,-20.241);
  vec2 p = localPoint.zy - mount;
  vec2 xy = vec2(dot(p, along),dot(p,vec2(-along.y,along.x)) * (port ? -1. : 1.));
  vec2 grid = xy/vec2(27.95,13.66);
  vec2 module = grid * vec2(8.,4.);
  vec2 cell = module * vec2(9.,5.);
  vec2 df = max(fwidth(cell),vec2(.001));
  vec2 c = abs(fract(cell)-.5);
  vec2 seam = min(vec2(1.),max(vec2(0.),(.5-c)/df));
  vec2 mdf = max(fwidth(module),vec2(.001));
  vec2 border = (.5-abs(fract(module)-.5))/mdf;
  float rail = 1.-smoothstep(.01,.88,min(border.x,border.y));
  float gap = 1.-seam.x*seam.y;
  float variation = fract(sin(dot(floor(module),vec2(26.24,1.723)))*24.91);
  vec3 silicon = mix(vec3(.012,.023,.079),vec3(.026,.064,.17),variation);
  silicon += vec3(.009,.014,.025)*gap + .16*diffuseColor.rgb;
  silicon = mix(silicon,vec3(.40,.34,.27),rail*.8);
  float trim = min(1.-grid.x,min(grid.y,1.-grid.y));
  diffuseColor.rgb = mix(vec3(.37,.29,.18),silicon,smoothstep(.0,.006,trim));
`;

const blanket = `
  // Sections of the reflective thermal cover lie on either side of
  // the central feed. Fine seams sit on top of the original blanket folds.
  vec2 disk = localPoint.zy - vec2(-2.49,13.41);
  float r = length(disk);
  float sector = atan(disk.x,disk.y) * 12. / 3.141593;
  float seam = abs(fract(sector)-.5) / max(.001,fwidth(sector));
  float ridge = .93 + .07*cos(6.283*sector);
  float grain = fract(sin(dot(floor(disk*29.),vec2(3.46,37.18)))*202.88);
  vec3 cloth = mix(vec3(.53,.52,.49), diffuseColor.rgb,.43);
  cloth *= (ridge + (grain-.5)*.045) * (.92+.08*smoothstep(.13,.8,seam));
  diffuseColor.rgb = mix(cloth, diffuseColor.rgb,smoothstep(11.6,12.,r));
`;

export function finishHardware(material: THREE.MeshPhysicalMaterial) {
  const solar = material.name === 'solar_L' || material.name === 'solar_R';
  const dish = material.name === 'cover';
  if (material.map) material.map.anisotropy = 4;
  material.roughness = solar ? 0.31 : dish ? 0.39 : 0.48;
  material.metalness = material.name === 'foil' ? 0.27 : 0.06;
  material.specularIntensity = solar ? 0.58 : 0.85;
  if (!solar && !dish) return;
  const detail = solar ? cells : blanket;
  material.customProgramCacheKey = () => material.name;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 localPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlocalPoint = position;',
      );
    shader.fragmentShader =
      'varying vec3 localPoint;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + detail);
  };
}
