/**
 * The corn's ground out to its hedges (finFields): what was cut round the plot, combed
 * by the combine, in place of mown lawn. One sheet with the plots' painted ground
 * (`wheatSoil.ts`), in the same draw. `aCorn` is -1 where only the picture lies, and
 * runs from 0 at the hedge's foot to 1 a stride in.
 */
import * as THREE from 'three';
import { CORN_GROUND } from '../../constants/farmFields';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { GROUND } from './soilPicture';

/** The first plot's ground lies out to the hedges; the others keep the picture's own oblong. */
export function cornGroundGeometry(offsets: readonly number[]): THREE.BufferGeometry {
  const points: number[] = [],
    uv: number[] = [],
    corn: number[] = [],
    index: number[] = [];
  const add = (x: number, z: number, middle: number, rim: number) => {
    points.push(x, EXTERIOR_LAYERS.ground, z);
    uv.push((x - GROUND.x) / GROUND.width + 0.5, (z - GROUND.z - middle) / GROUND.depth + 0.5);
    corn.push(rim);
    return corn.length - 1;
  };
  offsets.forEach((middle, n) => {
    if (n) {
      const at = [-1, 1].flatMap((sz) =>
        [-1, 1].map((sx) =>
          add(
            GROUND.x + (sx * GROUND.width) / 2,
            GROUND.z + middle + (sz * GROUND.depth) / 2,
            middle,
            -1
          )
        )
      );
      index.push(at[0], at[2], at[1], at[1], at[2], at[3]);
      return;
    }
    const [fx, , fz] = SITE_LAYOUT.landmarks.farm.position;
    const rim = CORN_GROUND.map(([x, z]) => new THREE.Vector2(fx - x, fz - z));
    const centre = rim.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(rim.length);
    const inner = rim.map((p) => {
      const way = centre.clone().sub(p);
      return p.clone().add(way.setLength(Math.min(1.5, way.length())));
    });
    const outer = rim.map((p) => add(p.x, p.y, middle, 0)),
      inside = inner.map((p) => add(p.x, p.y, middle, 1));
    const up = (a: number, b: number, c: number) => {
      // x to z is a left hand turn seen from above: face the sky whichever way they come.
      const [ax, az, bx, bz, cx, cz] = [a, b, c].flatMap((i) => [points[i * 3], points[i * 3 + 2]]);
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0) index.push(a, b, c);
      else index.push(a, c, b);
    };
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      up(outer[i], outer[j], inside[i]);
      up(outer[j], inside[j], inside[i]);
    }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(inner, []))
      up(inside[a], inside[b], inside[c]);
  });
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCorn', new THREE.Float32BufferAttribute(corn, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.name = 'wheat-ground';
  return g;
}

/**
 * After the picture is read, before anything is laid on it. The picture repeats, so past
 * its own edge it is nothing. Under it lies the stubble: drills a hand apart, the
 * combine's passes turned one way and back, a chaff line down each, and wheel marks.
 */
/** ART endFarm: the smooth version of what differs goes when endFarm is on for good. */
const SHARP = artOn('endFarm');
export const CORN = /* glsl */ `
  if ( vCorn > -0.5 ) {
    // Its last metre and a half runs out into the stubble.
    vec2 onPicture = 1.0 - smoothstep( vec2( 0.45 ), vec2( 0.496 ), abs( vMapUv - 0.5 ) );
    diffuseColor.a *= onPicture.x * onPicture.y;
    float seeDrill = 1.0 - smoothstep( 0.03, 0.09, soilPixel ), seeHand = 1.0 - smoothstep( 0.1, 0.4, soilPixel );
    // Turned off the rows, or the noise's own squares show through them as a weave.
    vec2 askew = mat2( 0.8, 0.6, -0.6, 0.8 ) * soilAt;
    float broad = wideNoise( askew / 7.0 + 5.0 ).x, stride = wideNoise( askew / 1.7 + 19.0 ).x;
    float hand = mix( 0.5, wideNoise( askew.yx / 0.31 + 3.0 ).x, seeHand );
    // Rows run down the field and wander a hand; headland passes are cut the same way.
    float across = soilAt.x + 0.12 * sin( soilAt.y * 0.23 ) + 0.1 * ( stride - 0.5 );
    float drill = mix( 0.5, 0.5 - 0.5 * cos( across * 41.9 ), seeDrill );
    ${
      SHARP
        ? `// Broken rows a stride long: five metres of one tone read as a smear.
    float comb = mix( 0.5, wideNoise( vec2( across / 0.15, soilAt.y / 0.9 + 3.0 * stride ) ).x, seeHand );`
        : 'float comb = wideNoise( vec2( across / 0.36, soilAt.y / 5.5 + 7.0 * wideNoise( askew / 2.3 ).x ) ).x;'
    }
    float pass = abs( mod( across + 1.425, 3.0 ) - 1.5 );
    float turned = 2.0 * step( 0.5, fract( ( across + 1.425 ) / 6.0 ) ) - 1.0;
    float chaff = ( 1.0 - smoothstep( 0.2, 0.62, pass + 0.5 * ( hand - 0.5 ) ) ) * smoothstep( 0.2, 0.55, stride );
    float wheel = ( 1.0 - smoothstep( 0.1, 0.24 + soilPixel, abs( pass - 1.02 ) ) ) * smoothstep( 0.3, 0.6, broad );
    float straw = 0.6 + 0.1 * turned + 0.34 * ( comb - 0.5 ) + 0.35 * ( drill - 0.5 ) + 0.3 * ( broad - 0.5 )
      + 0.35 * ( hand - 0.5 ) + 0.28 * chaff - 0.32 * wheel;
    vec3 cut = mix( vec3( 0.235, 0.165, 0.092 ), vec3( 0.60, 0.47, 0.265 ), clamp( straw, 0.0, 1.0 ) );
    ${
      SHARP
        ? `// The wheels: bars of the tread pressed into the soil, an edge pushed up on either side of them.
    float rut = abs( pass - 1.02 );
    float bars = mix( 0.5, 0.5 + 0.5 * sin( ( soilAt.y + 0.5 * abs( pass - 1.02 ) ) * 27.0 ), 1.0 - smoothstep( 0.03, 0.09, soilPixel ) );
    float rolled = ( 1.0 - smoothstep( 0.17, 0.2 + soilPixel, rut + 0.05 * ( hand - 0.5 ) ) ) * smoothstep( 0.25, 0.5, broad );
    cut = mix( cut, vec3( 0.20, 0.143, 0.085 ) * ( 0.72 + 0.5 * bars ), 0.75 * rolled );
    cut *= 1.0 + 0.3 * ( 1.0 - smoothstep( 0.02, 0.06 + soilPixel, abs( rut - 0.225 ) ) ) * smoothstep( 0.25, 0.5, broad );
    // Clods as big as a fist, lit on one side.
    vec3 lump = wideNoise( askew / 0.12 + 27.0 );
    cut *= 1.0 + ( 0.5 * ( smoothstep( 0.3, 0.75, lump.x ) - 0.5 ) + 0.16 * ( lump.y - lump.z ) ) * ( 1.0 - smoothstep( 0.03, 0.12, soilPixel ) );
    `
        : ''
    }// Weeds and shed corn come up green where it lies damp.
    cut = mix( cut, vec3( 0.17, 0.20, 0.075 ), 0.4 * smoothstep( 0.62, 0.8, broad * 0.6 + hand * 0.4 ) );
    // Ploughed with the plot, and the seedbed of the spring.
    float slice = 0.5 + 0.5 * sin( across * 19.5 );
    float seen = 1.0 - smoothstep( 0.06, 0.16, soilPixel );
    vec3 fresh = vec3( 0.108, 0.069, 0.040 ) * ( 0.8 + 0.5 * mix( 0.5, slice, seen ) + 0.4 * ( stride - 0.5 ) );
    vec3 bed = vec3( 0.185, 0.122, 0.072 ) * ( 0.75 + 0.5 * hand + 0.3 * ( broad - 0.5 ) );
    cut = mix( cut, mix( bed, fresh, uTillage.y ), uTillage.z * smoothstep( uTillage.x - 0.2, uTillage.x + 0.2, soilAt.x ) );
    float foot = smoothstep( 0.18, 0.62, vCorn + 0.7 * ( hand - 0.5 ) + 0.5 * ( stride - 0.5 ) );
    diffuseColor.rgb = mix( cut, diffuseColor.rgb, diffuseColor.a );
    diffuseColor.a = max( diffuseColor.a, foot );
  }`;
