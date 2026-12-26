import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SHOP_CASE, windowMiddle } from '../../constants/meadowBakery';
import { MEADOW_ROW } from '../../constants/meadowWay';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { SHOP_WALLS } from './meadowRow';
import { cames, shopPaneMaterial, shopPanes } from './shopFronts';
import {
  breadWindow,
  caseLamps,
  caseLights,
  cheeseWindow,
  CLOCHE,
  cycleWindow,
  fruitStall,
} from './shopGoods';
import { lampLitMaterial, lightShop } from './shopLight';

const light = visualTerm('journeyLight');
/** Metres. From further off a loaf is a dot, and the painted wall behind it does as well. */
const SEEN = 90;

/** The goods of the shops that have no room behind their glass, lit by the lamps over them. */
export function windowGoods(shops: readonly number[]): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const lay = [
    (m: number) => breadWindow(b, m, true),
    (m: number) => cycleWindow(b, m),
    (m: number) => fruitStall(b, m),
    (m: number) => cheeseWindow(b, m),
  ];
  for (const i of shops) {
    lay[i](windowMiddle(i));
    caseLights(b, i, windowMiddle(i));
    cames(b, i, i === 2);
  }
  const lamps = shops.flatMap((i) => caseLamps(windowMiddle(i), i === 2));
  return lightShop(b.finish({ keepIndices: true }), lamps, 0.15, (k, [x, y], [, up]) => {
    // Undersides and what stands close to the wall get less.
    const deep = (x - MEADOW_ROW.front) / SHOP_CASE.front;
    return k * (up < -0.5 && y < 2.1 ? 0.5 : 1) * (0.72 + 0.28 * Math.min(1, deep * 1.6));
  });
}

/** A bell glass over the Brie, in the panes' own shape. */
function withCloche(panes: THREE.BufferGeometry) {
  const { d, u, r, h } = CLOCHE;
  const line = [
    [r, 0],
    [r, h * 0.62],
    [r * 0.9, h * 0.95],
    [r * 0.55, h + 0.045],
    [0.012, h + 0.062],
  ].map(([a, y]) => new THREE.Vector2(a, y));
  const bell = new THREE.LatheGeometry(line, 22).translate(
    MEADOW_ROW.front + d,
    SHOP_CASE.board + 0.06,
    windowMiddle(3) + u
  );
  const base = panes.attributes.position.count;
  const joined = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'] as const)
    joined.setAttribute(
      name,
      new THREE.Float32BufferAttribute(
        [...panes.attributes[name].array, ...bell.attributes[name].array],
        3
      )
    );
  const rgba = Array.from({ length: bell.attributes.position.count }, () => [
    0.01, 0.014, 0.014, 0.07,
  ]);
  joined.setAttribute(
    'color',
    new THREE.Float32BufferAttribute([...panes.attributes.color.array, ...rgba.flat()], 4)
  );
  // The bell goes first: it stands behind the window it is seen through.
  joined.setIndex([...Array.from(bell.index!.array, (i) => i + base), ...panes.index!.array]);
  joined.computeBoundingSphere();
  panes.dispose();
  bell.dispose();
  return joined;
}

function make(sheet: THREE.Texture | null) {
  // The bakery's own window (F7) has its bread in the counter's mesh; F10 has the other three,
  // and a wall behind the baker's too where there is no room.
  const [room, all] = [artOn('F7'), artOn('F10')];
  const goods = all ? (room ? [1, 2, 3] : [0, 1, 2, 3]) : [];
  const glass = all ? [0, 1, 2, 3] : [0];
  const panes = shopPanes(glass);
  // The painted walls are on the sheet the row's signs share, but their lamps burn all day.
  const walls = SHOP_WALLS.length ? mergeGeometries(SHOP_WALLS) : null;
  for (const g of SHOP_WALLS.splice(0)) g.dispose();
  return {
    walls,
    paint: new THREE.MeshStandardMaterial({
      map: sheet,
      roughness: 0.8,
      emissive: '#ffdcab',
      emissiveMap: sheet,
      emissiveIntensity: 0,
    }),
    goods: goods.length ? windowGoods(goods) : null,
    finish: lampLitMaterial([255, 206, 146], 0),
    panes: all ? withCloche(panes) : panes,
    glazing: shopPaneMaterial(),
  };
}

let made: ReturnType<typeof make> | undefined;

/** The glass of the Meadow shops, and what stands behind it (F7, F10). */
export function MeadowWindows({ sheet }: { sheet: THREE.Texture | null }) {
  const near = useRef<THREE.Group>(null);
  const w = (made ??= make(sheet));
  useFrame(({ camera }) => {
    if (!near.current) return;
    const { x, y, z } = camera.position;
    const along = Math.max(0, Math.abs(z - (MEADOW_ROW.start + 12)) - 12);
    // They face the lane: from behind the row there is nothing to see.
    const seen = x > MEADOW_ROW.front - 8 && Math.hypot(x - MEADOW_ROW.front, y, along) < SEEN;
    near.current.visible = seen;
    const lamps = EXTERIOR_LAMP_LEVEL.value;
    w.paint.emissiveIntensity = (0.5 + 0.12 * lamps) * light.value;
    if (!seen) return;
    w.finish.lightMapIntensity = (6.2 + 0.6 * lamps) * light.value;
    w.glazing.emissiveIntensity = (0.12 + 0.5 * lamps) * light.value;
  });
  return (
    <group userData={{ noStaticBatch: true }}>
      {w.walls && (
        <mesh name="meadow-window-walls" geometry={w.walls} material={w.paint} receiveShadow />
      )}
      <group ref={near} name="meadow-windows">
        {w.goods && (
          <mesh name="meadow-window-goods" geometry={w.goods} material={w.finish} receiveShadow />
        )}
        <mesh name="meadow-window-glass" geometry={w.panes} material={w.glazing} />
      </group>
    </group>
  );
}
