/**
 * The year, kind by kind (E17). A birch is yellow while the oak beside it is
 * still green, a beech goes copper and a rowan red, and each stands bare in its
 * own colour of twig.
 *
 * Every mesh of the valley's forest holds one kind, so the kind rides one
 * attribute with one value for the whole mesh (`treeKind`), and the uniforms are
 * lists by kind. A spray that has fallen does not close up: far trees are drawn
 * with one to three limbs, and without their sprays they would be poles. It becomes a
 * bare bough, its foot in the wood (`bareShift`, `treeLevels.ts`), drawn from the second
 * half of the sheet (`sprayPixels.ts`), and so does its shadow.
 */
import * as THREE from 'three';
import { sampleTreeLook, type TreeLook } from '../../../simulation/seasonLook';
import { SEASON_UNIFORMS, SEASONS } from '../../../shaders/seasonShade';
import { SPRAY_TONE } from './sprayPixels';
import { TREE_KINDS, type TreeKind } from './treeKinds';

interface KindYear {
  /** 0 the first to turn, 1 the last. */
  late: number;
  /** Two autumn colours; each spray is somewhere between them. */
  turned: readonly [string, string];
  twig: string;
  /** Share of the sprays in blossom at the height of it. */
  blooms: number;
}

export const KIND_YEARS: Record<TreeKind, KindYear> = {
  birch: { late: 0, turned: ['#a8801f', '#c4a02c'], twig: '#695850', blooms: 0 },
  birchTall: { late: 0.05, turned: ['#a8801f', '#c4a02c'], twig: '#695850', blooms: 0 },
  rowan: { late: 0.12, turned: ['#803a26', '#aa643a'], twig: '#6f6459', blooms: 0.5 },
  lime: { late: 0.22, turned: ['#7c7a30', '#c98a3a'], twig: '#6a594e', blooms: 0 },
  apple: { late: 0.4, turned: ['#a07a2c', '#a8602c'], twig: '#6a5c50', blooms: 0.78 },
  willow: { late: 0.45, turned: ['#97924a', '#b3a452'], twig: '#a08443', blooms: 0 },
  pollard: { late: 0.55, turned: ['#97924a', '#b3a452'], twig: '#9a6a35', blooms: 0 },
  beech: { late: 0.6, turned: ['#7d4a24', '#a8703a'], twig: '#7a6656', blooms: 0 },
  oak: { late: 0.9, turned: ['#7c5528', '#a37434'], twig: '#6b6153', blooms: 0 },
  oakOld: { late: 1, turned: ['#745026', '#9a6c30'], twig: '#6b6153', blooms: 0 },
};

const kinds = Object.keys(TREE_KINDS) as TreeKind[];
const colours = (pick: (year: KindYear) => string) =>
  kinds.map((kind) => {
    const { r, g, b } = new THREE.Color(pick(KIND_YEARS[kind]));
    return new THREE.Vector3(r, g, b).divideScalar(SPRAY_TONE);
  });

export const KIND_UNIFORMS = {
  uKindNow: { value: kinds.map(() => new THREE.Vector4(0, 1, 0, 0)) },
  uKindTurnedA: { value: colours((year) => year.turned[0]) },
  uKindTurnedB: { value: colours((year) => year.turned[1]) },
  uKindTwig: { value: colours((year) => year.twig) },
  uSeasonCold: SEASON_UNIFORMS.uSeasonCold,
  /** The same for the fragment, by a name no ground text has. */
  uTreeCold: SEASON_UNIFORMS.uSeasonCold,
};

const _look: TreeLook = { turn: 0, density: 1, fresh: 0, bloom: 0 };
/** Every kind at this position of the year. */
export function setTreeYear(position: number) {
  for (let k = 0; k < kinds.length; k++) {
    const { late, blooms } = KIND_YEARS[kinds[k]];
    sampleTreeLook(position, late, blooms, _look);
    KIND_UNIFORMS.uKindNow.value[k].set(_look.turn, _look.density, _look.fresh, _look.bloom);
  }
}

const kindAttributes = new Map<number, THREE.InstancedBufferAttribute>();
/** One value for every tree of a mesh. Shared by the kind's meshes. */
export function kindAttribute(kind: number): THREE.InstancedBufferAttribute {
  let made = kindAttributes.get(kind);
  if (!made) {
    made = new THREE.InstancedBufferAttribute(new Float32Array([kind]), 1, false, 1 << 20);
    kindAttributes.set(kind, made);
  }
  return made;
}

/** With E17 on the valley's trees carry `treeKind` and the sheet has its second half. */
export const TREE_YEARS = SEASONS;

export const TREE_SEASON_PARS = /* glsl */ `
attribute float leafSeed;
attribute float treeKind;
attribute vec3 bareShift;
#ifdef LEAF_FADE
  attribute float treeFade;
#endif
uniform vec4 uKindNow[${kinds.length}];
uniform vec3 uKindTurnedA[${kinds.length}];
uniform vec3 uKindTurnedB[${kinds.length}];
uniform vec3 uKindTwig[${kinds.length}];
uniform vec4 uSeasonCold;
/** 2 on a spray that is only its twigs. */
float seasonBareSpray = 0.0;
float seasonTree() {
  #ifdef USE_INSTANCING
    return fract( sin( dot( floor( instanceMatrix[ 3 ].xz * 2.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  #else
    return 0.5;
  #endif
}
bool seasonShed( vec4 now, float tree ) {
  return now.y < 1.0 && leafSeed >= now.y + 1.6 * ( tree - 0.5 ) * now.y * ( 1.0 - now.y );
}
bool seasonBlooms( vec4 now, float tree ) {
  return now.w > 0.0 && fract( leafSeed * 13.7 + 0.31 ) < now.w * ( 0.7 + 0.6 * tree );
}
`;

/** Rime and old snow on wood: the upper side of a limb takes more. */
export const TREE_SEASON_COLOUR = /* glsl */ `
  {
    vec4 now = uKindNow[ int( treeKind + 0.5 ) ];
    float tree = seasonTree();
    float up = clamp( normalize( normal ).y, 0.0, 1.0 );
    if ( leafSeed >= 0.0 ) {
      int kind = int( treeKind + 0.5 );
      float own = fract( leafSeed * 5.3 );
      // Each tree has its own white, from hawthorn cream to apple pink, grey with its own shade
      // underneath and in the middle of the crown, and with the twigs between the flowers from afar.
      if ( seasonBlooms( now, tree ) )
        vColor.rgb = mix( vec3( 1.62, 1.27, 1.32 ), vec3( 1.5, 1.4, 1.27 ), fract( tree * 3.7 ) ) * ( 0.84 + 0.24 * own )
          * ( 0.62 + 0.38 * smoothstep( -0.5, 0.8, normalize( normal ).y ) ) * ( 1.0 - 0.3 * clamp( length( normal ) - 1.0, 0.0, 1.0 ) )
          * ( 1.0 - 0.2 * smoothstep( 40.0, 180.0, distance( ( modelMatrix * instanceMatrix[ 3 ] ).xyz, cameraPosition ) ) );
      else if ( seasonShed( now, tree ) ) {
        // Warm and brown, darker than any ground in frost: the sky between the twigs is what lightens it.
        vColor.rgb = uKindTwig[ kind ] * vec3( 1.0, 0.95, 0.87 ) * ( 0.74 + 0.3 * own );
        vColor.rgb = mix( vColor.rgb, vec3( 1.0, 1.12, 1.22 ), 0.04 * uSeasonCold.x );
      } else {
        float turn = clamp( now.x * 2.6 - 1.2 * tree - 0.5 * leafSeed, 0.0, 1.0 );
        // A row of one kind is not one colour: half of it is the tree's, half the bough's.
        vec3 turned = mix( uKindTurnedA[ kind ], uKindTurnedB[ kind ], 0.35 * own + 0.65 * fract( tree * 5.3 ) ) * ( 0.76 + 0.44 * fract( tree * 9.1 ) );
        // Between green and gold a leaf is both at once, not grey.
        vColor.rgb = mix( vColor.rgb, turned, turn ) * ( 1.0 + 0.35 * turn * ( 1.0 - turn ) );
        // A willow is the first gold-green of the year, and hangs in its own shade.
        vColor.rgb *= mix( vec3( 1.0 ), kind == ${kinds.indexOf('willow')} ? vec3( 1.72, 1.68, 1.08 ) : vec3( 1.26, 1.32, 0.68 ), now.z );
      }
    } else {
      // A limb among leaves that have turned stands in their shade: pale, it was a loose grey stick.
      vColor.rgb *= mix( vec3( 1.0 ), vec3( 0.86, 0.66, 0.46 ), min( 1.0, 3.0 * now.x ) * min( 1.0, 2.0 * now.y ) * smoothstep( 2.0, 3.6, position.y ) );
      // None on the roots: they would be white thorns in the grass.
      // Nor on far ones: a white line thinner than a pixel is a row of dots.
      float lies = smoothstep( 0.35, 0.8, up ) * smoothstep( 0.5, 1.4, position.y )
        * ( 1.0 - smoothstep( 14.0, 34.0, distance( ( modelMatrix * instanceMatrix[ 3 ] ).xyz, cameraPosition ) ) );
      vColor.rgb = mix( vColor.rgb, vec3( 1.25, 1.38, 1.56 ), 0.42 * lies * smoothstep( 0.0, 0.35, uSeasonCold.y ) );
    }
  }
`;

/** The other level's sprays still close to a point; a shed one keeps its twig. */
export const TREE_SEASON_FALL = /* glsl */ `
  {
    #ifdef LEAF_FADE
      if ( leafSeed >= 0.0 && ( treeFade > 0.0 ? leafSeed < treeFade : ( treeFade < 0.0 && leafSeed >= - treeFade ) ) )
        transformed = vec3( 0.0 );
    #endif
    // The bole goes into its boughs as the crown thins (treeLevels.ts gives the metres).
    if ( leafSeed < -1.0 )
      transformed += normalize( normal ) * ( leafSeed + 1.0 ) * ( 1.0 - uKindNow[ int( treeKind + 0.5 ) ].y );
    #ifdef USE_MAP
      vec2 cell = vMapUv;
      vMapUv.x *= 0.5;
      if ( leafSeed >= 0.0 ) {
        vec4 now = uKindNow[ int( treeKind + 0.5 ) ];
        float tree = seasonTree();
        if ( seasonBlooms( now, tree ) )
          vMapUv = ( vec2( 7.0, 1.0 ) + fract( cell * vec2( 4.0, 2.0 ) ) ) / vec2( 8.0, 2.0 );
        else if ( seasonShed( now, tree ) ) {
          vMapUv.x += 0.5;
          seasonBareSpray = 2.0;
          transformed = bareShift.x > 900.0 ? vec3( 0.0 ) : transformed + bareShift;
        }
      } else if ( bareShift.x > 900.0 && uKindNow[ int( treeKind + 0.5 ) ].y < 0.4 ) transformed = vec3( 0.0 );
    #endif
  }
`;
