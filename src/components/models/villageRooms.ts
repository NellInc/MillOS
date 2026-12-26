/**
 * Rooms behind the village's windows (ART F3).
 *
 * `villageRoomLayout.ts` writes on each sheet of glass where it stands in its
 * room, in metres; `villageRoomPictures.ts` draws the rooms. This is the shader:
 * it follows the line of sight through the glass to the far wall, a side wall,
 * the floor or the ceiling, sets the furniture part way in, hangs a curtain or a
 * blind just inside, and lays the sky on the glass. One draw as before, no light.
 *
 * It takes the place of `applyVillageWindows` on the school, the town hall, the
 * pub and the five cottages. The other buildings keep that one.
 */
import * as THREE from 'three';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { ROOM_KINDS, ROOM_LOOKS, ROOM_PICTURE, villageRoomSheet } from './villageRoomPictures';

let pictures: THREE.DataArrayTexture | null = null;

/** The rooms' pictures, drawn once, when the first such window is built. */
function roomPictures(): THREE.DataArrayTexture {
  if (pictures) return pictures;
  const layers = ROOM_KINDS.length * 2;
  const bytes = villageRoomSheet()?.image.data as Uint8Array<ArrayBuffer> | undefined;
  pictures = bytes
    ? new THREE.DataArrayTexture(bytes, ROOM_PICTURE.width, ROOM_PICTURE.height, layers)
    : new THREE.DataArrayTexture(new Uint8Array(layers * 4).fill(128), 1, 1, layers);
  pictures.colorSpace = THREE.SRGBColorSpace;
  pictures.minFilter = THREE.LinearMipmapLinearFilter;
  pictures.magFilter = THREE.LinearFilter;
  pictures.generateMipmaps = true;
  pictures.anisotropy = 4;
  pictures.needsUpdate = true;
  return pictures;
}

const looks = ROOM_KINDS.map((kind) => ROOM_LOOKS[kind]);
const FLOORS = looks.map((look) => new THREE.Color(look.floor));
const CEILINGS = looks.map((look) => new THREE.Color(look.ceiling));
const LAMPS = looks.map((look) => new THREE.Vector4(...look.lamps));

const VERTEX_HEAD = `
attribute vec4 roomAt;
attribute vec4 roomPane;
attribute vec4 roomKind;
varying vec4 vRoomAt;
varying vec4 vRoomPane;
varying vec4 vRoomKind;
varying vec3 vRoomEye;
`;

/** The way to the eye, along the wall to the right, up, and out of the wall. */
const VERTEX_BODY = `
#include <project_vertex>
vRoomAt = roomAt;
vRoomPane = roomPane;
vRoomKind = roomKind;
{
  vec3 toEye = -mvPosition.xyz;
  vec3 roomOut = normalize( normalMatrix * objectNormal );
  vec3 roomUp = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
  vRoomEye = vec3( dot( toEye, cross( roomUp, roomOut ) ), dot( toEye, roomUp ), dot( toEye, roomOut ) );
}
`;

const FRAGMENT_HEAD = `
uniform sampler2DArray roomPictures;
uniform float roomNight;
uniform vec3 roomFloors[ ${looks.length} ];
uniform vec3 roomCeilings[ ${looks.length} ];
uniform vec4 roomLamps[ ${looks.length} ];
varying vec4 vRoomAt;
varying vec4 vRoomPane;
varying vec4 vRoomKind;
varying vec3 vRoomEye;
`;

const FRAGMENT_BODY = `
#include <emissivemap_fragment>
float roomGlass = step( 0.5, abs( vRoomKind.y ) );
float roomBehind = 0.0;
{
  // The slopes and their derivatives are taken for every pixel: a derivative
  // inside the branch below would be undefined along each pane's edge.
  vec3 toEye = vRoomEye;
  float hand = vRoomKind.y < 0.0 ? -1.0 : 1.0;
  float depth = max( abs( vRoomKind.y ), 0.1 );
  vec2 slope = clamp( -toEye.xy / max( toEye.z, 0.02 ), vec2( -6.0 ), vec2( 6.0 ) );
  vec2 size = max( vRoomAt.zw, vec2( 0.1 ) );
  vec2 at = vec2( hand < 0.0 ? size.x - vRoomAt.x : vRoomAt.x, vRoomAt.y );
  vec2 run = vec2( slope.x * hand, slope.y );
  vec2 farAt = at + run * depth;
  float midDepth = depth * 0.45;
  vec2 midAt = at + run * midDepth;
  vec2 farX = dFdx( farAt ) / size, farY = dFdy( farAt ) / size;
  vec2 midX = dFdx( midAt ) / size, midY = dFdy( midAt ) / size;
  vec2 cloth = vRoomPane.xy + slope * 0.09;
  float clothPixel = fwidth( cloth.x ) + 0.0001;
  float heightPixel = fwidth( cloth.y ) + 0.0001;
  if ( roomGlass > 0.5 ) {
    int kind = int( vRoomKind.x + 0.5 );
    float evening = floor( vRoomKind.w + 0.5 );
    float lampOn = evening > 0.5 && evening < 2.5 ? 1.0 : 0.0;
    float drawnIn = evening > 1.5 ? smoothstep( 0.25, 0.6, roomNight ) : 0.0;
    float mine = vRoomKind.z;
    vec4 lamps = roomLamps[ kind ];

    // Where the line of sight ends: far wall, side wall, floor or ceiling.
    vec2 side = mix( -at, size - at, step( 0.0, run ) ) / ( abs( run ) + 0.00001 ) * sign( run + 0.0000001 );
    float reach = min( depth, min( side.x, side.y ) );
    vec3 hit = vec3( at + run * reach, reach );
    vec3 wall;
    if ( reach >= depth - 0.001 ) {
      vec2 st = clamp( farAt / size, 0.002, 0.998 );
      wall = textureGrad( roomPictures, vec3( st.x, 1.0 - st.y, float( kind * 2 ) ),
        vec2( farX.x, -farX.y ), vec2( farY.x, -farY.y ) ).rgb;
    } else if ( side.x < side.y ) {
      // A side wall wears the far wall's own colours, carried round the corner.
      vec2 st = vec2( run.x > 0.0 ? 0.99 : 0.01, clamp( hit.y / size.y, 0.002, 0.998 ) );
      wall = textureGrad( roomPictures, vec3( st.x, 1.0 - st.y, float( kind * 2 ) ),
        vec2( 0.0, farX.y ), vec2( 0.0, farY.y ) ).rgb * 0.84;
      // One picture hangs half way along it: fields under a sky, in a wooden frame.
      vec2 hung = abs( vec2( hit.z - depth * 0.56, hit.y - size.y * 0.55 ) );
      vec2 frame = kind < 4 ? vec2( 0.52, 0.38 ) : vec2( 0.36, 0.27 );
      float soft = 0.004 + 1.5 * heightPixel;
      float rim = max( hung.x - frame.x, hung.y - frame.y );
      float hill = hit.y - size.y * 0.55 + 0.05 * sin( hit.z * 7.0 );
      vec3 scene = mix( vec3( 0.20, 0.27, 0.12 ), vec3( 0.62, 0.70, 0.74 ), smoothstep( -soft, soft, hill ) );
      scene = mix( vec3( 0.80, 0.76, 0.64 ), scene, smoothstep( -0.05 + soft, -0.05 - soft, rim ) );
      scene = mix( vec3( 0.17, 0.09, 0.04 ), scene, smoothstep( -0.02 + soft, -0.02 - soft, rim ) );
      wall = mix( wall, scene, smoothstep( soft, -soft, rim - 0.03 ) );
    } else if ( run.y < 0.0 ) {
      float board = fract( hit.x * 6.0 );
      float seam = smoothstep( 0.0, 0.08, board ) * smoothstep( 1.0, 0.92, board );
      wall = roomFloors[ kind ] * ( 0.86 + 0.14 * mix( 1.0, seam, 1.0 - smoothstep( 0.1, 0.4, clothPixel * 6.0 ) ) );
    } else {
      wall = roomCeilings[ kind ];
    }
    // Corners gather shade.
    float corner = min( min( hit.x, size.x - hit.x ), min( hit.y, size.y - hit.y ) );
    if ( reach < depth - 0.001 ) corner = min( depth - reach, 1.0 );
    wall *= 0.74 + 0.26 * smoothstep( 0.0, 0.45, corner );

    // Daylight falls off with depth; each lamp lights what is round it.
    vec2 lampA = lamps.xy, lampB = lamps.zw;
    float day = mix( 1.0, 0.72, smoothstep( 0.0, depth, reach ) );
    vec2 da = hit.xy - lampA, db = hit.xy - lampB;
    float glow = 0.34 + 0.85 * exp( -dot( da, da ) * 0.55 ) + 0.85 * exp( -dot( db, db ) * 0.55 );
    vec3 room = wall;
    vec3 lit = wall * glow;

    vec2 mt = midAt / size;
    if ( reach > midDepth && mt.x > 0.0 && mt.x < 1.0 && mt.y > 0.0 && mt.y < 1.0 ) {
      vec4 thing = textureGrad( roomPictures, vec3( mt.x, 1.0 - mt.y, float( kind * 2 + 1 ) ),
        vec2( midX.x, -midX.y ), vec2( midY.x, -midY.y ) );
      room = room * ( 1.0 - thing.a ) + thing.rgb * 1.08;
      day = mix( day, 0.92, thing.a );
      vec2 ma = midAt - lampA, mb = midAt - lampB;
      float near = 0.42 + 0.7 * exp( -dot( ma, ma ) * 0.7 ) + 0.7 * exp( -dot( mb, mb ) * 0.7 );
      float bulb = exp( -dot( ma, ma ) * 34.0 ) + exp( -dot( mb, mb ) * 34.0 );
      lit = lit * ( 1.0 - thing.a ) + thing.rgb * ( near + 2.4 * bulb );
      lit += vec3( 0.55 ) * exp( -dot( ma, ma ) * 7.0 );
    }

    // Cloth at the window. Metres from the pane's own edges.
    vec2 pane = vRoomPane.zw;
    float up = clamp( ( cloth.y + pane.y ) / ( 2.0 * pane.y ), 0.0, 1.0 );
    float in01 = pane.x - abs( cloth.x );
    float cover = 0.0;
    vec3 linen = vec3( 0.86, 0.81, 0.70 );
    float fold = 1.0;
    if ( kind < 2 ) {
      // The school's roller blinds, let down as somebody left them.
      float drop = pane.y * mix( 0.16 + 0.42 * mine, 1.86, drawnIn );
      float below = cloth.y - ( pane.y - drop );
      cover = smoothstep( -heightPixel, heightPixel, below );
      linen = vec3( 0.74, 0.58, 0.33 );
      fold = 1.0 - 0.32 * smoothstep( 0.05, 0.03, below ) + 0.06 * sin( cloth.y * 9.0 + mine * 6.0 );
    } else {
      float wide;
      float top = 0.0;
      if ( kind == 7 || ( kind == 5 && size.y < 3.0 && pane.x > 0.6 ) ) {
        // The pub: a short curtain on a brass rail, and the room above it.
        wide = pane.x * 1.05;
        top = up - 0.40;
        linen = vec3( 0.50, 0.12, 0.10 );
        cover = 1.0 - smoothstep( -heightPixel, heightPixel, top * 2.0 * pane.y );
      } else {
        // Tied back at a third of the height, full at the rail.
        float tie = up > 0.34 ? smoothstep( 0.34, 1.0, up ) : ( 0.34 - up ) * 0.8;
        wide = pane.x * mix( 0.17, 0.44, tie );
        wide = mix( wide, pane.x * 1.01, drawnIn );
        cover = 1.0 - smoothstep( wide - clothPixel, wide + clothPixel, in01 );
        linen = kind < 4 ? vec3( 0.42, 0.10, 0.09 )
          : vRoomKind.z > 0.66 ? vec3( 0.74, 0.47, 0.38 )
          : vRoomKind.z > 0.33 ? vec3( 0.52, 0.62, 0.62 ) : vec3( 0.86, 0.79, 0.62 );
        // A gathered heading along the rail.
        float heading = smoothstep( 0.905, 0.915, up );
        cover = max( cover, heading );
        linen *= 1.0 - 0.18 * heading;
      }
      float pleat = in01 / max( wide, 0.02 ) * floor( 3.0 + wide * 9.0 );
      float fine = 1.0 - smoothstep( 0.12, 0.45, clothPixel / max( wide, 0.02 ) * floor( 3.0 + wide * 9.0 ) );
      fold = 0.80 + fine * ( 0.20 * cos( pleat * 6.2832 ) + 0.07 * cos( pleat * 15.0 + mine * 5.0 ) );
      fold *= 1.0 - 0.30 * smoothstep( 0.03, 0.0, abs( up - 0.34 ) ) * ( 1.0 - drawnIn ) * step( 2.5, float( kind ) );
    }
    vec3 cloths = linen * fold;

    // The glass: a paler sky above, the far side of the street below.
    vec3 look = normalize( toEye );
    float ry = -look.y, rx = look.x;
    ry += 0.012 * sin( vRoomPane.x * 9.0 + mine * 20.0 ) * sin( vRoomPane.y * 7.0 );
    float skyline = 0.05 + 0.025 * sin( rx * 11.0 + 1.7 ) + 0.018 * sin( rx * 29.0 );
    vec3 sky = mix( vec3( 0.62, 0.72, 0.82 ), vec3( 0.36, 0.50, 0.68 ), clamp( ry * 1.6, 0.0, 1.0 ) );
    sky = mix( vec3( 0.13, 0.16, 0.12 ), sky, smoothstep( skyline - 0.02, skyline + 0.03, ry ) );
    float gloss = 0.09 + 0.80 * pow( 1.0 - clamp( look.z, 0.0, 1.0 ), 4.0 );

    // Shade under the head and beside the jambs: the wall has a thickness.
    vec2 inset = pane - abs( vRoomPane.xy + slope * 0.05 );
    float reveal = mix( 0.62, 1.0, smoothstep( -0.03, 0.10, min( inset.x, inset.y ) ) );

    vec3 inside = mix( room * day * 0.86, cloths * mix( 0.74, 0.60, drawnIn ), cover ) * reveal;
    diffuseColor.rgb = mix( inside, sky, gloss );
    roughnessFactor = 0.09;
    metalnessFactor = 0.0;
    normal = nonPerturbedNormal;
    roomBehind = ( 1.0 - cover ) * ( 1.0 - gloss );

    // Evening: lamplight in the open rooms, and through the cloth of the others.
    vec3 warm = vec3( 1.0, 0.72, 0.40 );
    float level = lampOn * mix( 0.10, 1.0, roomNight );
    // Cloth drawn against a lamp loses most of its own colour and takes the lamp's.
    vec3 drawnCloth = mix( cloths, vec3( 0.95, 0.72, 0.44 ) * fold, 0.62 );
    vec3 openCloth = cloths * ( 0.40 + 0.25 * exp( -dot( cloth, cloth ) * 0.9 ) );
    vec3 through = mix( openCloth, drawnCloth * ( 0.70 + 0.45 * exp( -dot( cloth, cloth ) * 1.4 ) ), drawnIn );
    vec3 night = mix( lit * 1.15, through, cover ) * warm * level;
    night += room * vec3( 0.030, 0.036, 0.050 ) * roomNight * ( 1.0 - lampOn ) * ( 1.0 - cover );
    totalEmissiveRadiance = night * reveal * ( 1.0 - gloss );
  }
}
`;

/** The sun does not reach the far wall: the room keeps the light of the sky. */
const FRAGMENT_LIGHT = `
#include <lights_fragment_end>
reflectedLight.directDiffuse *= 1.0 - 0.62 * roomBehind;
reflectedLight.indirectDiffuse *= 1.0 + 0.6 * roomBehind;
`;

/** Rooms on every sheet of glass that carries room numbers; nothing else changes. */
export function applyVillageRooms(
  material: THREE.MeshStandardMaterial,
  night = EXTERIOR_LAMP_LEVEL
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roomPictures = { value: roomPictures() };
    shader.uniforms.roomNight = night;
    shader.uniforms.roomFloors = { value: FLOORS };
    shader.uniforms.roomCeilings = { value: CEILINGS };
    shader.uniforms.roomLamps = { value: LAMPS };
    shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace(
      '#include <project_vertex>',
      VERTEX_BODY
    );
    shader.fragmentShader = (FRAGMENT_HEAD + shader.fragmentShader)
      .replace('#include <emissivemap_fragment>', FRAGMENT_BODY)
      .replace('#include <lights_fragment_end>', FRAGMENT_LIGHT);
  };
  material.customProgramCacheKey = () => 'millos-village-rooms-v1';
}
