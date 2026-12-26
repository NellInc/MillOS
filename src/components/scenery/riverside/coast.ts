import * as T from 'three';
import { type AtmosphereState, sampleCelestial } from '../../../simulation/atmosphere';

export function coastalLight(sky: AtmosphereState) {
  const orbit = sampleCelestial(sky);
  // The coast runs northwards with the lighthouse to the west. Rotate
  // the mill's orbit into the coach once, for the sky, water and windows.
  const sun = new T.Vector3()
    .fromArray(orbit.sunDirection)
    .applyAxisAngle(new T.Vector3(0, 1, 0), T.MathUtils.degToRad(163));
  const daylight = sky.daylight * sky.lightMultiplier;
  const amber = orbit.goldenHour * orbit.sunOpacity * (sky.solarAngle < Math.PI / 2 ? 0.62 : 1);
  const cloud = (sky.cloudCoverage - 0.2) / 0.7;
  const lamps = 1 - 0.68 * daylight * (1 - 0.7 * amber);
  const fill = new T.Color('#bcdbff')
    .lerp(new T.Color('#e0e6ec'), cloud)
    .lerp(new T.Color('#ffdaa3'), 0.38 * amber)
    .multiplyScalar(0.042 + 2.6 * daylight + 0.28 * orbit.moonLightIntensity);
  return { sky, orbit, sun, daylight, amber, cloud, lamps, fill };
}
type Light = ReturnType<typeof coastalLight>;

// The sky and the far shore are viewed in angular space. Reflected rays hit
// the moving water plane first, so the sun trail follows the eye, even on a dolly.
const sky = `
varying vec3 ray;
uniform float journey, daylight, cloud, amber, sunDisk, moonDisk, stars, rain;
uniform vec3 sun;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float hills(vec2 p) {
  float h=0., a=.52;
  for(int i=0;i<6;i++){ h+=a*noise(p); p=mat2(1.74,1.07,-1.07,1.74)*p+8.;a*=.49; }
  return h;
}
void main() {
  vec3 d=normalize(ray);
  vec3 eye=cameraPosition+vec3(0.,0.,-journey);
  float h=d.y;
  float horizon= -.014;
  float az=atan(d.z,abs(d.x));
  vec2 uv=vec2(az,h);
  float fromSun=length(d-sun);
  float fromMoon=length(d+sun);
  float warm=min(1.,1.14*amber)*exp(-fromSun*2.7);
  vec3 horizonDay=mix(vec3(.61,.88,1.24),vec3(.70,.76,.82),cloud);
  vec3 haze=mix(vec3(.015,.033,.069),horizonDay,daylight);
  haze=mix(haze,vec3(1.86,.67,.215),warm);
  vec3 high=mix(vec3(.003,.009,.031),mix(vec3(.073,.31,.74),vec3(.29,.33,.39),cloud),daylight);
  vec3 c=mix(haze,high,smoothstep(-.02,.39,h));
  if(h>horizon) {
    vec2 skyPoint=d.xz/(h+.12)*vec2(1.6,1.32)+22.;
    float layer=hills(skyPoint+vec2(0,journey*.0004));
    float wisp=hills(uv*vec2(3.,29.)+layer*1.45);
    float cover=smoothstep(.47,.77,wisp+.21*cloud);
    vec3 bank=mix(vec3(.016,.028,.052),vec3(.89,.93,1.02),daylight);
    bank*=mix(1.,.28,cloud)*(.55+.83*layer);
    c=mix(c,mix(bank,vec3(1.28,.48,.17),warm),cover*.86);
    vec2 star=vec2(atan(d.z,d.x),h)*310.;
    float point=1.-smoothstep(.035,.32,length(fract(star)-.5));
    c+=vec3(.62,.78,1.)*point*step(.994,hash(floor(star)))*stars*(1.-cover)*smoothstep(.02,.18,h);
    c+=sunDisk*mix(vec3(1.,.95,.84),vec3(1.8,.66,.16),amber)*exp(-fromSun*13.);
    c+=sunDisk*vec3(7.5,5.5,3.4)*(1.-smoothstep(.020,.022,fromSun));
    c+=moonDisk*vec3(.49,.64,1.)*(.21*exp(-fromMoon*16.)+1.-smoothstep(.012,.014,fromMoon));
  } else {
    vec3 p=eye+d*((-3.55-eye.y)/h);
    vec2 st=vec2(p.x*1.56,p.z*.17);
    float ripple=noise(st+journey*.042)*.66+noise(st*3.6+42.)*.34;
    float band=hills(st*vec2(.135,.22)+18.);
    vec2 bearing=normalize(sun.xz);
    vec2 viewDir=d.xz/max(.001,length(d.xz));
    float glint=smoothstep(.48,.81,ripple+band*.17);
    float path=exp(-length(viewDir-bearing)*14.-abs(h+sun.y)*4.);
    float silver=exp(-length(viewDir+bearing)*18.-abs(h-sun.y)*4.);
    c=mix(vec3(.008,.052,.106)*(.052+daylight),haze*.55,smoothstep(-.31,0.,h)*(ripple*.79+.20));
    c+=mix(vec3(2.2,2.1,1.8),vec3(3.6,1.5,.37),amber)*sunDisk*path*glint;
    c+=vec3(.15,.28,.53)*moonDisk*silver*glint;
    c=mix(c,haze*.5, smoothstep(-.055,horizon,h)*.63);
    // Mirror the beacon and slate shelf in the broken water below it.
    if(d.x>.2){
      vec3 bank=eye+d*((87.-eye.x)/d.x);
      float across=bank.z+64.+(ripple-.45)*3.4;
      float high=-7.1-bank.y+(band-.51)*2.;
      float smear=1.-smoothstep(.56,2.45,abs(across));
      float shore=(1.-smoothstep(9.,13.2,abs(across)))*(1.-smoothstep(-2.6,-.78,high));
      if(high> -3.8 && high<7.9){
        c=mix(c,vec3(.014,.037,.046)*(.08+daylight),shore*.76);
        c=mix(c,vec3(.32,.196,.113),smear*ripple*(1.-.95*daylight));
      }
    }
  }
  // Overlapping headlands, the last one wooded down to its tideline.
  for(int i=0;i<4;i++) {
    float f=float(i);
    float a=az+eye.z*(.00015+.000068*f*f);
    float x=a*(3.+.9*f)+f*19.7+4.8;
    float n=hills(vec2(x,10.+f));
    float peak=(.037+n*.29)*(.99-f*.219);
    peak*=.17+.83*smoothstep(.01,.38,abs(a+.129+f*.015));
    float base=horizon-.004-f*f*.0025;
    float crest=base+peak+.004*noise(vec2(x*81.,f));
    if (i==3) crest+=.009*noise(vec2(x*90.,17.));
    if(h<crest && h>base) {
      vec3 rock=mix(vec3(.188,.226,.325),vec3(.012,.068,.082),f/3.);
      float slope=hills(vec2(x*5.+h*12.,h*17.)+n*8.);
      rock*=.63+.81*slope;
      rock+=mix(vec3(.37,.4,.42),vec3(.52,.32,.21),amber)*sunDisk*smoothstep(.62,.99,slope)*(.8-f*.23);
      rock*=.045+daylight;
      rock=mix(rock,haze,(.26-f*.078)*(.65+warm)+.18*exp(-(h-base)*38.)+rain*(.37-.10*f));
      c=mix(c,rock,smoothstep(0.,.002,crest-h));
    }
    if(h<=base && h>base-peak*.72) {
      c=mix(c,vec3(.019,.089,.127)*(.055+daylight),(.1+.11*f)*smoothstep(base-peak*.72,base,h));
    }
  }
  gl_FragColor=vec4(c,1.);
}`;

export function coast(scene: T.Scene) {
  const journey = { value: 0 };
  const uniforms = {
    journey,
    sun: new T.Uniform(new T.Vector3()),
    daylight: new T.Uniform(0),
    cloud: new T.Uniform(0),
    amber: new T.Uniform(0),
    sunDisk: new T.Uniform(0),
    moonDisk: new T.Uniform(0),
    stars: new T.Uniform(0),
    rain: new T.Uniform(0),
  };
  const dome = new T.Mesh(
    new T.SphereGeometry(450, 40, 20),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
    void main(){ray=position-cameraPosition; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: sky,
    })
  );
  dome.renderOrder = -1;
  scene.add(dome);
  const world = new T.Group();
  scene.add(world);
  const basic = (color: string) => new T.MeshBasicMaterial({ color });
  function part(geometry: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) {
    const obj = new T.Mesh(geometry, m);
    obj.position.set(x, y, z);
    world.add(obj);
  }
  // A small harbour light beyond the near shore. All distances in metres.
  const stone = basic('#223439'),
    chalk = new T.MeshStandardMaterial({ color: '#cec0a2', roughness: 0.96 }),
    roof = basic('#602922');
  const lantern = basic('#ffd697');
  const islandZ = -64;
  let seed = 214;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const slate = new T.MeshStandardMaterial({
    color: '#3c4850',
    roughness: 0.93,
    flatShading: true,
  });
  const base = new T.CylinderGeometry(1, 1, 1, 32, 3).scale(4.2, 2.16, 10.2);
  const pos = base.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i),
      y = pos.getY(i);
    pos.setY(i, Math.max(-1.06, y + 0.16 * Math.sin(z * 2.3) - 0.009 * z * z));
  }
  part(base, slate, 87, -2.49, islandZ);
  for (let i = 0; i < 114; i++) {
    const a = random() * Math.PI * 2;
    const size = 0.36 + random() ** 2 * 1.33;
    const rock = new T.DodecahedronGeometry(1, 0).rotateZ(a).scale(size, size * 0.67, size * 1.46);
    const rp = rock.getAttribute('position');
    for (let j = 0; j < rp.count; j++) rp.setY(j, Math.max(rp.getY(j), -0.08));
    part(
      rock,
      i % 4 === 0 ? stone : slate,
      87 + Math.sin(a) * (3 + random() * 2),
      -3.46 + random() * 1.16,
      islandZ + Math.cos(a) * (8 + random() * 4)
    );
  }
  // Keeper's cottage, tiled roof, two lit windows, chimney and lantern rail.
  part(new T.BoxGeometry(2.48, 1.85, 3.89), chalk, 86, -0.88, islandZ - 4.14);
  for (const side of [-1, 1]) {
    part(
      new T.BoxGeometry(1.62, 0.13, 4.28).rotateZ(-side * 0.47),
      roof,
      86 + 0.696 * side,
      0.336,
      islandZ - 4.14
    );
    part(new T.BoxGeometry(0.051, 0.49, 0.39), lantern, 84.75, -0.65, islandZ - 4.14 + side * 1.15);
  }
  part(new T.BoxGeometry(0.46, 1.22, 0.44), stone, 86, 0.735, islandZ - 5.44);
  part(new T.BoxGeometry(0.052, 1.12, 0.59), roof, 84.75, -0.962, islandZ - 4.14);
  part(new T.TorusGeometry(1.57, 0.036, 5, 24).rotateX(Math.PI / 2), stone, 87, 6.64, islandZ);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    part(
      new T.CylinderGeometry(0.027, 0.027, 0.57, 5),
      stone,
      87 + 1.57 * Math.cos(a),
      6.38,
      islandZ + 1.57 * Math.sin(a)
    );
  }
  function tower(r1: number, r2: number, y: number, length: number, m: T.Material) {
    part(new T.CylinderGeometry(r1, r2, length, 20), m, 87, y, islandZ);
  }
  tower(1.12, 1.7, 1.75, 8.4, chalk);
  tower(1.248, 1.304, 4.17, 0.83, roof);
  tower(1.247, 1.223, 5.59, 0.19, stone);
  tower(1.68, 1.26, 5.96, 0.38, stone);
  tower(0.91, 0.91, 6.67, 1.12, lantern);
  tower(0, 1.24, 7.64, 0.92, roof);
  tower(0.064, 0.064, 8.23, 0.69, stone);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    part(
      new T.CylinderGeometry(0.053, 0.053, 1.14, 6),
      stone,
      87 + 0.92 * Math.cos(a),
      6.65,
      islandZ + 0.92 * Math.sin(a)
    );
  }
  for (let j = 0; j < 3; j++)
    part(new T.BoxGeometry(0.25, 0.46, 0.22), stone, 85.49 + 0.135 * j, 0.25 + 1.88 * j, islandZ);
  // Foreground trees move in parallax. Keep a clearing around the lighthouse.
  const spray: number[] = [];
  function triangle(a: number[], b: number[], c: number[]) {
    spray.push(...a, ...b, ...c);
  }
  for (let i = 0; i < 240; i++) {
    const a = i * 2.4;
    const h = 0.23 + (0.765 * i) / 240;
    const r = (1.09 - h) * (0.112 + 0.155 * random());
    const tip = [r * Math.sin(a), h - r * 0.46, r * Math.cos(a)];
    const left = [r * 0.43 * Math.sin(a - 0.59), h - r * 0.28, r * 0.43 * Math.cos(a - 0.59)];
    const right = [r * 0.43 * Math.sin(a + 0.59), h - r * 0.28, r * 0.43 * Math.cos(a + 0.59)];
    const stem = [0, h + 0.035, 0];
    triangle(stem, left, tip);
    triangle(stem, tip, right);
    for (let j = 0; j < 6; j++) {
      const f = 0.19 + 0.11 * j;
      const leaf = [tip[0] * f, tip[1] * f + h * (1 - f), tip[2] * f];
      const spread = r * (1.18 - f) * 0.49;
      triangle(leaf, tip, [
        leaf[0] + spread * Math.sin(a + j * 2.4),
        leaf[1] - (random() - 0.34) * spread,
        leaf[2] + spread * Math.cos(a + j * 2.4),
      ]);
    }
  }
  const branches = new T.BufferGeometry();
  branches.setAttribute('position', new T.Float32BufferAttribute(spray, 3));
  const needles = basic('#ffffff');
  needles.side = T.DoubleSide;
  const firs = new T.InstancedMesh(branches, needles, 250);
  const pose = new T.Object3D();
  let count = 0;
  for (let i = 0; i < 238; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const z = 35 - random() * 170;
    if (side > 0 && z < -26 && z > -85) continue;
    const x = side * (10 + random() * 17),
      height = 1.4 + random() ** 2 * 5.8;
    const color = new T.Color().setHSL(0.42 + random() * 0.1, 0.29, 0.024 + random() * 0.056);
    pose.position.set(x, -3.69, z);
    pose.rotation.y = random() * 6;
    pose.scale.setScalar(height);
    pose.updateMatrix();
    firs.setMatrixAt(count, pose.matrix);
    firs.setColorAt(count++, color);
  }
  firs.count = count;
  world.add(firs);
  const mist = new T.FogExp2(0);
  scene.fog = mist;
  return {
    move(time: number) {
      world.position.z = journey.value = time * 3.15;
    },
    illuminate({ sky, orbit, sun, daylight, amber, cloud }: Light) {
      uniforms.sun.value.copy(sun);
      uniforms.daylight.value = daylight;
      uniforms.cloud.value = cloud;
      uniforms.amber.value = amber;
      uniforms.sunDisk.value = orbit.sunOpacity;
      uniforms.moonDisk.value = orbit.moonOpacity;
      uniforms.stars.value = orbit.starOpacity;
      uniforms.rain.value = sky.precipitation;
      // The beacon is only 87 m away. Keep its masonry distinct from
      // the farther rain-veiled headlands, even under a storm deck.
      mist.density = sky.fogDensity * (0.75 + 0.48 * sky.precipitation);
      mist.color.setRGB(0.015 + daylight * 0.64, 0.033 + daylight * 0.74, 0.069 + daylight * 0.83);
      lantern.color.set('#ffd697').multiplyScalar(4 - 3.6 * daylight);
      const shade = 0.075 + daylight;
      needles.color.setScalar(shade);
      stone.color.set('#223439').multiplyScalar(shade);
      roof.color.set('#602922').multiplyScalar(shade);
      chalk.color.set('#cec0a2').multiplyScalar(0.18 + 0.82 * daylight);
      slate.color.set('#3c4850').multiplyScalar(0.14 + 0.86 * daylight);
    },
  };
}
