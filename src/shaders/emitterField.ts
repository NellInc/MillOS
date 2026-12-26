import * as T from 'three';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { visualTerm } from '../runtime/visualTerms';

// A sparse XYZ grid. One header fetch for empty ground, no scene-wide light loop.
// Texel 0 holds the camera-relative grid origin. The first source is inline, followed by a chain
// of (source, next) pairs; neighbouring cells share the same source record.
const SIDE = 32,
  CELL = 3,
  LEVELS = 8,
  HEADER = 1 + SIDE * SIDE * LEVELS,
  WIDTH = 128,
  SIZE = WIDTH * WIDTH;
class SharedField extends T.DataTexture {
  override clone(): this {
    return this;
  }
}
type LightMaterial = T.MeshStandardMaterial | T.MeshBasicMaterial;
type Source = T.Mesh<T.BufferGeometry, LightMaterial | T.Material[]>;
const identity = new T.Matrix4();
const lens = /lamp|fixture|beacon|headlight|taillight|[-_]led\b|indicator-lens/i;
// Locations of the lens faces in the existing combined hardware batches.
// A transfer permission is intentionally distinct from the exterior yard signal.
const caddy = 'packing-staging-shipping-apron-hardware-craft';
const taskLight = 'packing-staging-shipping-apron-matte-craft';
const filterLight = 'facility-corridor-apron-hardware-craft';
const interlocks: Record<string, readonly number[]> = {
  'receiving-north-aisle-hardware-craft': [-9.42, 9.42],
  'rear-gallery-receiving-deck-hardware-craft': [-9.4],
  'shipping-deck-sifter-north-gallery-hardware-craft': [15.4],
  'shipping-west-receiving-east-dock-hardware-craft': [-15.4, 9.4],
};
interface Lens {
  centre: number[];
  axis: number[];
  radius: number;
  range: number;
  tint: string;
}
function luminous(m: T.Material, name: string): m is LightMaterial {
  if (m instanceof T.MeshBasicMaterial)
    return (lens.test(m.name) || lens.test(name)) && m.depthWrite && !m.map;
  return (
    m instanceof T.MeshStandardMaterial &&
    (m.emissive.r !== 0 ||
      m.emissive.g !== 0 ||
      m.emissive.b !== 0 ||
      lens.test(m.name) ||
      !!m.emissiveMap)
  );
}
function candidate(o: T.Object3D): o is Source {
  const m = (o as Source).material;
  if (!m || !(o as Source).isMesh) return false;
  if (Array.isArray(m)) return m.some((mat) => mat && luminous(mat, ''));
  return (
    o.name === caddy ||
    Object.hasOwn(interlocks, o.name) ||
    o.name === taskLight ||
    o.name === filterLight ||
    luminous(m, o.name)
  );
}
function visible(o: T.Object3D | null, scene: T.Scene) {
  for (; o; o = o.parent) {
    if (!o.visible) return false;
    if (o === scene) return true;
  }
  return false;
}
export class EmitterField {
  private data = new Float32Array(SIZE * 4);
  readonly texture = new SharedField(this.data, WIDTH, WIDTH, T.RGBAFormat, T.FloatType);
  private previous = new Float32Array(SIZE * 4);
  private dirtyHeaders = new Int32Array(HEADER);
  private dirtyHeaderCount = 0;
  private prevDirtyHeaders = new Int32Array(HEADER);
  private prevDirtyHeaderCount = 0;
  private lastEnd = 4 * HEADER;
  private instanceWorldCache = new WeakMap<
    T.InstancedMesh,
    {
      instanceMatrix: T.InstancedBufferAttribute;
      matrixVersion: number;
      count: number;
      sx: number;
      sy: number;
      sz: number;
      sr: number;
      worldElements: Float64Array;
      packed: Float64Array; // [px, py, pz, radius] per instance
    }
  >();
  private sources: Source[] = [];
  private displays = new WeakMap<T.Texture, { version: number; tint: T.Color }>();
  private screenTint(map: T.Texture) {
    let entry = this.displays.get(map);
    if (!entry) {
      entry = { version: -1, tint: new T.Color(0.075, 0.52, 0.78) };
      this.displays.set(map, entry);
    }
    if (entry.version === map.version) return entry.tint;
    entry.version = map.version;
    // Read only the game's own instrument canvas, when the painted data changes.
    const image = map.image;
    const pixels =
      map instanceof T.DataTexture && map.image.data instanceof Uint8Array
        ? map.image.data
        : typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement
          ? image.getContext('2d')?.getImageData(0, 0, image.width, image.height).data
          : undefined;
    if (pixels) {
      let r = 0,
        g = 0,
        b = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        r += pixels[i] * pixels[i];
        g += pixels[i + 1] * pixels[i + 1];
        b += pixels[i + 2] * pixels[i + 2];
      }
      entry.tint.setRGB(r, g, b).multiplyScalar(1 / Math.max(1, pixels.length * 160, r, g, b));
    }
    return entry.tint;
  }
  private dock(o: Source, eye: T.Vector3) {
    const schedule = useTruckScheduleStore.getState().truckSchedule;
    for (const x of interlocks[o.name]) {
      const shipping = Math.abs(x) > 10,
        dir = shipping ? -1 : 1;
      const active = schedule[shipping ? 'shipping' : 'receiving'].transferReady;
      const portal = Math.abs(x) === 9.42;
      const z = portal ? -48.84 : -dir * 47.521;
      const axis = this.axis.set(0, 0, dir).transformDirection(o.matrixWorld);
      const p = this.point
        .set(
          x,
          portal ? (active ? 2.59 : 2.97) : active ? 2.55 : 2.93,
          z + dir * (portal ? 0.123 : 0.223)
        )
        .applyMatrix4(o.matrixWorld);
      const distance = Math.hypot(p.x - eye.x, p.z - eye.z);
      if (distance >= 45) continue;
      const c = this.colour
        .set(active ? '#26ff84' : '#ff2712')
        .multiplyScalar(1 - T.MathUtils.smoothstep(distance, 36, 45));
      this.insert(p, c, axis, 0.95, 0.11, portal ? 0.088 : 0.094);
      if (portal) {
        p.set(Math.sign(x) * 9.52 + (active ? -0.055 : 0.055), 1.74, -48.7525).applyMatrix4(
          o.matrixWorld
        );
        this.insert(p, c, axis, 0.24, 0.034, 0.0275);
      } else {
        p.set(x + (active ? 0.03 : -0.03), 2.13, z + dir * 0.175).applyMatrix4(o.matrixWorld);
        this.insert(p, c, axis, 0.16, 0.022, 0.018);
      }
    }
  }
  // Painted parts of combined draws. A process lamp and its display use
  // one sampled reading; no second polling clock or inferred alarm state.
  private pilot(o: Source, eye: T.Vector3, m: LightMaterial) {
    const levels = o.name === 'silo-intake-bin-telemetry-screen';
    const tone = m.userData.instrumentTone;
    if (!tone || !o.parent) return;
    const index = tone === 'normal' ? 0 : tone === 'warning' ? 1 : 2;
    const parent = o.parent.matrixWorld;
    const p = this.point;
    const axis = this.axis;
    const scale = o.name === 'outbound-checkweigher-mast-screen';
    if (scale) {
      p.set(14.326, 1.53, -9.28 + 0.08 * index);
      axis.set(-1, 0, 0);
    } else if (levels) {
      p.set(-0.36 + 0.12 * index, 1.132, -0.106);
      axis.set(0, Math.cos(0.22), Math.sin(0.22));
    } else {
      p.set(0.24 + 0.12 * index, 1.56, 0.358);
      axis.set(0, 0, 1);
    }
    p.addScaledVector(axis, scale ? 0 : levels ? 0.009 : 0.008).applyMatrix4(parent);
    axis.transformDirection(parent);
    const dist = Math.hypot(p.x - eye.x, p.z - eye.z);
    if (dist >= 45) return;
    const c = this.colour
      .set(index === 0 ? '#28ff92' : index === 1 ? '#ff9e1e' : '#ff3021')
      .multiplyScalar(1 - T.MathUtils.smoothstep(dist, 36, 45));
    this.insert(p, c, axis, 0.21, 0.025, 0.015);
    if (scale) {
      // Only green and amber exist on this mast. A fault uses the red
      // face pilot and the amber attention beacon, never a green crown.
      p.set(14.49, index === 0 ? 2.045 : 1.96, -8.99).applyMatrix4(parent);
      if (index === 2) c.set('#ff9e1e').multiplyScalar(1 - T.MathUtils.smoothstep(dist, 36, 45));
      this.insert(p, c, axis.set(0, 0, 0), 0.53, 0.065, -4);
    } else if (levels) {
      p.set(-0.44, index === 0 ? 2.01 : index === 1 ? 2.09 : 2.165, -0.28).applyMatrix4(parent);
      this.insert(p, c, axis.set(0, 0, 0), 0.68, 0.095, -4);
    }
  }
  // Groups address draw corners, not vertices. Cache their bounds only
  // while both buffers and the intersection with drawRange stay unchanged.
  private bounds = new WeakMap<
    object,
    {
      position: T.BufferAttribute | T.InterleavedBufferAttribute;
      index: T.BufferAttribute | null;
      version: number;
      indexVersion: number;
      start: number;
      end: number;
      sphere: T.Sphere;
    }
  >();
  private box = new T.Box3();
  private groupSphere(geo: T.BufferGeometry, group: T.BufferGeometry['groups'][number]) {
    const position = geo.getAttribute('position'),
      index = geo.index;
    if (!position) return;
    const start = Math.max(group.start, geo.drawRange.start);
    const end = Math.min(
      group.start + group.count,
      geo.drawRange.start + geo.drawRange.count,
      index?.count ?? position.count
    );
    if (end - start < 3) return;
    const version = 'data' in position ? position.data.version : position.version;
    const indexVersion = index?.version ?? 0;
    let b = this.bounds.get(group);
    if (
      b &&
      b.position === position &&
      b.index === index &&
      b.version === version &&
      b.indexVersion === indexVersion &&
      b.start === start &&
      b.end === end
    )
      return b.sphere;
    const box = this.box.makeEmpty();
    for (let i = start; i < end; i++)
      box.expandByPoint(this.point.fromBufferAttribute(position, index ? index.getX(i) : i));
    if (!b) {
      b = { position, index, version, indexVersion, start, end, sphere: new T.Sphere() };
      this.bounds.set(group, b);
    } else {
      b.position = position;
      b.index = index;
      b.version = version;
      b.indexVersion = indexVersion;
      b.start = start;
      b.end = end;
    }
    return box.getBoundingSphere(b.sphere);
  }
  private scanAt = -Infinity;
  private matrix = new T.Matrix4();
  private point = new T.Vector3();
  private colour = new T.Color();
  private tint = new T.Color();
  private axis = new T.Vector3();
  private cursor = 0;
  count = 0;
  overflow = 0;
  constructor() {
    this.texture.colorSpace = T.NoColorSpace;
    this.texture.name = 'local-emission';
    this.texture.needsUpdate = true;
  }
  private truck: T.Object3D | undefined;
  private collect = (o: T.Object3D) => {
    if (o.name === 'shipping-truck') this.truck = o;
    if (candidate(o)) this.sources.push(o);
  };
  update(scene: T.Scene, eye: T.Vector3, seconds: number) {
    if (seconds >= this.scanAt || seconds < this.scanAt - 1) {
      this.scanAt = seconds + 1;
      this.sources.length = 0;
      this.truck = undefined;
      scene.traverse(this.collect);
    }
    const legacy = scene.userData.referenceEmitters === true;
    const d = this.data;
    // Clear only header slots touched on the previous frame (exact same zero state as d.fill(0, 0, 4 * HEADER)).
    d[0] = Math.floor(eye.x / CELL) - SIDE / 2;
    d[1] = Math.floor(eye.z / CELL) - SIDE / 2;
    d[2] = 0;
    d[3] = 0;
    const prevDirty = this.prevDirtyHeaders;
    const prevDirtyCount = this.prevDirtyHeaderCount;
    for (let k = 0; k < prevDirtyCount; k++) {
      const h = prevDirty[k];
      d[h] = 0;
      d[h + 1] = 0;
      d[h + 2] = 0;
      d[h + 3] = 0;
    }
    this.dirtyHeaderCount = 0;
    this.cursor = HEADER;
    this.count = this.overflow = 0;
    for (const o of this.sources) {
      const m = o.material;
      if (!m || !visible(o, scene) || o.geometry.drawRange.count < 3) continue;
      if (Array.isArray(m)) {
        if (legacy) continue;
        o.updateWorldMatrix(true, false);
        for (const group of o.geometry.groups) {
          const mat = m[group.materialIndex ?? 0];
          if (!mat?.visible || mat.opacity <= 0 || !luminous(mat, '')) continue;
          const sphere = this.groupSphere(o.geometry, group);
          if (sphere) this.emit(o, mat, eye, false, sphere);
        }
        continue;
      }
      if (!m.visible || m.opacity <= 0) continue;
      if (Object.hasOwn(interlocks, o.name)) {
        if (!legacy) {
          o.updateWorldMatrix(true, false);
          this.dock(o, eye);
        }
        continue;
      }
      if (o.name === caddy) {
        if (!legacy) {
          const locked =
            this.truck?.userData.active === true && this.truck.userData.dockLocked === true;
          o.updateWorldMatrix(true, false);
          const p = this.point.set(locked ? 7.09 : 7.31, 1.28, 45.841).applyMatrix4(o.matrixWorld);
          const dist = Math.hypot(p.x - eye.x, p.z - eye.z);
          if (dist < 45)
            this.insert(
              p,
              this.colour
                .set(locked ? '#2aff7a' : '#ff3012')
                .multiplyScalar(1 - T.MathUtils.smoothstep(dist, 36, 45)),
              this.axis.set(0, 0, 1).transformDirection(o.matrixWorld),
              0.47,
              0.07,
              0.056
            );
        }
        continue;
      }
      if (o.name === taskLight || o.name === filterLight) {
        if (!legacy) {
          o.updateWorldMatrix(true, false);
          const desk = o.name === taskLight;
          const yaw = desk ? -0.22 : 0.34;
          const p = this.point,
            axis = this.axis;
          const x = desk ? -0.42 : 0.14,
            z = desk ? 0.185 : -0.005;
          p.set(
            (desk ? 11.45 : -13.2) + x * Math.cos(yaw) + z * Math.sin(yaw),
            desk ? 1.73 : 1.54,
            (desk ? 44.95 : -25.15) - x * Math.sin(yaw) + z * Math.cos(yaw)
          ).applyMatrix4(o.matrixWorld);
          const dist = Math.hypot(p.x - eye.x, p.z - eye.z);
          if (dist < 45) {
            const a = desk ? -Math.sin(0.28) : 1;
            axis
              .set(a * Math.sin(yaw), desk ? -Math.cos(0.28) : 0, a * Math.cos(yaw))
              .transformDirection(o.matrixWorld);
            const c = this.colour
              .set(desk ? '#ffda92' : '#30ff8a')
              .multiplyScalar((desk ? 4 : 1) * (1 - T.MathUtils.smoothstep(dist, 36, 45)));
            this.insert(p, c, axis, desk ? 1.38 : 0.15, desk ? 0.22 : 0.024, desk ? -5 : 0.016);
          }
        }
        continue;
      }
      this.emit(o, m, eye, legacy);
    }
    d[2] = this.count;
    d[3] = this.overflow;
    const end = this.cursor * 4;
    const prev = this.previous;
    let changed =
      end !== this.lastEnd ||
      prev[0] !== d[0] ||
      prev[1] !== d[1] ||
      prev[2] !== d[2] ||
      prev[3] !== d[3];
    if (!changed) {
      for (let k = 0; k < prevDirtyCount; k++) {
        const h = prevDirty[k];
        if (
          prev[h] !== d[h] ||
          prev[h + 1] !== d[h + 1] ||
          prev[h + 2] !== d[h + 2] ||
          prev[h + 3] !== d[h + 3]
        ) {
          changed = true;
          break;
        }
      }
    }
    const currDirty = this.dirtyHeaders;
    const currDirtyCount = this.dirtyHeaderCount;
    if (!changed) {
      for (let k = 0; k < currDirtyCount; k++) {
        const h = currDirty[k];
        if (
          prev[h] !== d[h] ||
          prev[h + 1] !== d[h + 1] ||
          prev[h + 2] !== d[h + 2] ||
          prev[h + 3] !== d[h + 3]
        ) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) {
      for (let i = 4 * HEADER; i < end; i++) {
        if (prev[i] !== d[i]) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      prev[0] = d[0];
      prev[1] = d[1];
      prev[2] = d[2];
      prev[3] = d[3];
      for (let k = 0; k < prevDirtyCount; k++) {
        const h = prevDirty[k];
        prev[h] = d[h];
        prev[h + 1] = d[h + 1];
        prev[h + 2] = d[h + 2];
        prev[h + 3] = d[h + 3];
      }
      for (let k = 0; k < currDirtyCount; k++) {
        const h = currDirty[k];
        prev[h] = d[h];
        prev[h + 1] = d[h + 1];
        prev[h + 2] = d[h + 2];
        prev[h + 3] = d[h + 3];
      }
      if (end > 4 * HEADER) {
        prev.set(d.subarray(4 * HEADER, end), 4 * HEADER);
      }
      this.lastEnd = end;
      this.texture.needsUpdate = true;
    }
    this.dirtyHeaders = prevDirty;
    this.prevDirtyHeaders = currDirty;
    this.prevDirtyHeaderCount = currDirtyCount;
  }
  private emit(o: Source, m: LightMaterial, eye: T.Vector3, legacy: boolean, group?: T.Sphere) {
    const basic = m instanceof T.MeshBasicMaterial;
    const screen =
      m.name === 'machine-screen' || (m.name.startsWith('console-') && m.name.endsWith('-screen'));
    const strip = m.name === 'console-dispatch-strip-screen';
    const beacon = m.name === 'machine-beacon';
    const fixture = m.name === 'factory-fixture-lens';
    const power = basic
      ? beacon
        ? 3.6
        : 1
      : Math.max(0, m.emissiveIntensity - (m.name === 'exterior-lamp-lens' ? 0.08 : 0));
    if (!power) return;
    const geo = o.geometry;
    const optics = geo.userData.lenses as Lens[] | undefined;
    if (!group && !legacy && optics && !basic) {
      const output = Math.max(
        0,
        power -
          (m.name === 'community-bus-headlamp-optics'
            ? 0.04
            : m.name === 'community-bus-rear-lamp-optics'
              ? 0.025
              : 0)
      );
      if (output === 0) return;
      o.updateWorldMatrix(true, false);
      for (const lens of optics) {
        const p = this.point.fromArray(lens.centre).applyMatrix4(o.matrixWorld);
        const distance = Math.hypot(p.x - eye.x, p.z - eye.z);
        if (distance >= 45) continue;
        const c = this.colour
          .copy(m.emissive)
          .multiply(this.tint.set(lens.tint))
          .multiplyScalar(output * (1 - T.MathUtils.smoothstep(distance, 36, 45)));
        const axis = this.axis.fromArray(lens.axis).transformDirection(o.matrixWorld);
        this.insert(p, c, axis, lens.range, lens.radius, -1);
      }
      return;
    }
    if (!group && !geo.boundingSphere) geo.computeBoundingSphere();
    const sphere = group ?? geo.boundingSphere!;
    o.updateWorldMatrix(true, false);
    if (
      !legacy &&
      (o.name === 'silo-intake-bin-telemetry-screen' ||
        o.name === 'west-mcc-02-milling-mimic' ||
        o.name === 'outbound-checkweigher-mast-screen')
    )
      this.pilot(o, eye, m);
    if (!legacy && o.name === 'near-city-windows' && o instanceof T.InstancedMesh) {
      if (!o.boundingBox) o.computeBoundingBox();
      if (
        o.boundingBox &&
        o.matrixWorld.equals(identity) &&
        o.boundingBox.distanceToPoint(eye) > 55
      )
        return;
    }
    const instances = o instanceof T.InstancedMesh ? o : null;
    let cachedPacked: Float64Array | null = null;
    if (instances && instances.count > 0) {
      const count = instances.count;
      const matVer = instances.instanceMatrix.version;
      const we = o.matrixWorld.elements;
      let entry = this.instanceWorldCache.get(instances);
      let valid =
        entry !== undefined &&
        entry.instanceMatrix === instances.instanceMatrix &&
        entry.matrixVersion === matVer &&
        entry.count === count &&
        entry.sx === sphere.center.x &&
        entry.sy === sphere.center.y &&
        entry.sz === sphere.center.z &&
        entry.sr === sphere.radius;
      if (valid && entry) {
        const cachedWe = entry.worldElements;
        for (let k = 0; k < 16; k++) {
          if (cachedWe[k] !== we[k]) {
            valid = false;
            break;
          }
        }
      }
      if (!valid) {
        const worldElements = entry ? entry.worldElements : new Float64Array(16);
        for (let k = 0; k < 16; k++) worldElements[k] = we[k];
        const packed =
          entry && entry.packed.length >= count * 4 ? entry.packed : new Float64Array(count * 4);
        const tmpMat = this.matrix;
        const tmpPt = this.point;
        for (let idx = 0; idx < count; idx++) {
          instances.getMatrixAt(idx, tmpMat);
          tmpMat.premultiply(o.matrixWorld);
          tmpPt.copy(sphere.center).applyMatrix4(tmpMat);
          const off = idx * 4;
          packed[off] = tmpPt.x;
          packed[off + 1] = tmpPt.y;
          packed[off + 2] = tmpPt.z;
          packed[off + 3] = sphere.radius * tmpMat.getMaxScaleOnAxis();
        }
        entry = {
          instanceMatrix: instances.instanceMatrix,
          matrixVersion: matVer,
          count,
          sx: sphere.center.x,
          sy: sphere.center.y,
          sz: sphere.center.z,
          sr: sphere.radius,
          worldElements,
          packed,
        };
        this.instanceWorldCache.set(instances, entry);
      }
      cachedPacked = entry!.packed;
    }
    for (let i = 0; i < (instances ? instances.count : 1); i++) {
      const mat = this.matrix;
      let matReady = false;
      let p: T.Vector3;
      let radius: number;
      if (instances && cachedPacked) {
        const off = i * 4;
        radius = cachedPacked[off + 3];
        if (!(radius > 0.0001 && radius < 6)) continue;
        const px = cachedPacked[off];
        const pz = cachedPacked[off + 2];
        const distance = Math.hypot(px - eye.x, pz - eye.z);
        if (distance >= 45) continue;
        p = this.point.set(px, cachedPacked[off + 1], pz);
      } else {
        if (instances) {
          instances.getMatrixAt(i, mat);
          mat.premultiply(o.matrixWorld);
        } else mat.copy(o.matrixWorld);
        matReady = true;
        p = this.point.copy(sphere.center).applyMatrix4(mat);
        radius = sphere.radius * mat.getMaxScaleOnAxis();
        if (!(radius > 0.0001 && radius < 6)) continue;
      }
      const distance = Math.hypot(p.x - eye.x, p.z - eye.z);
      if (distance >= 45) continue;
      const c = this.colour.copy(basic ? m.color : m.emissive).multiplyScalar(power * m.opacity);
      if (basic && instances?.instanceColor) {
        instances.getColorAt(i, this.tint);
        c.multiply(this.tint);
      }
      // HMI pixels occupy only part of the glass. Keep their blue-green light
      // separate from the white emissive multiplier of the texture.
      if (screen && !basic && m.emissiveMap) c.multiply(this.screenTint(m.emissiveMap));
      else if (!basic && m.emissiveMap) c.multiplyScalar(0.14);
      if (!(Math.max(c.r, c.g, c.b) > 0.001)) continue;
      const range = fixture
        ? 4.5
        : beacon
          ? 1.65
          : screen
            ? 1.85
            : Math.min(4.5, Math.max(0.12, radius * 6));

      c.multiplyScalar(1 - T.MathUtils.smoothstep(distance, 36, 45));
      const axis = this.axis.set(0, 0, 0);
      const directional =
        !legacy &&
        (o.name === 'near-city-windows' ||
          (!screen &&
            !fixture &&
            !beacon &&
            geo instanceof T.PlaneGeometry &&
            m.side !== T.DoubleSide));
      if (!matReady && (screen || (strip && !legacy) || fixture || directional)) {
        if (instances) {
          instances.getMatrixAt(i, mat);
          mat.premultiply(o.matrixWorld);
        } else mat.copy(o.matrixWorld);
        matReady = true;
      }
      if (screen) {
        axis.set(0, 0, 1).transformDirection(mat);
        p.addScaledVector(axis, 0.12);
      }
      if (strip && !legacy) {
        // Three patches approximate the full luminous width without
        // concentrating the entire strip's output above the printer.
        c.multiplyScalar(0.65);
        for (let patch = -1; patch <= 1; patch++) {
          p.set(patch / 3, 0, 0)
            .applyMatrix4(mat)
            .addScaledVector(axis, 0.12);
          this.insert(p, c, axis, 1.42, 0.26, -6);
        }
        // Printer power lens relative to the dispatch strip (metres).
        if (o.parent && o.name === 'shipping-dispatch-desk-hutch-screen') {
          p.set(0.08, 1.13, 0.191).applyMatrix4(o.parent.matrixWorld);
          this.insert(
            p,
            c.set('#29ff83').multiplyScalar(1 - T.MathUtils.smoothstep(distance, 36, 45)),
            axis,
            0.14,
            0.022,
            0.014
          );
        }
        continue;
      }
      if (fixture) axis.set(0, -1, 0).transformDirection(mat);
      if (directional) axis.set(0, 0, m.side === T.BackSide ? -1 : 1).transformDirection(mat);
      this.insert(
        p,
        c,
        axis,
        range,
        beacon ? 0.22 : screen ? 0.4 : Math.min(1.2, radius),
        legacy ? 0 : screen ? -2 : beacon ? -3 : directional ? -1 : 0
      );
    }
  }
  private insert(p: T.Vector3, c: T.Color, axis: T.Vector3, r: number, soft: number, shape = 0) {
    const d = this.data;
    const left = Math.max(0, Math.floor((p.x - r) / CELL) - d[0]),
      right = Math.min(SIDE - 1, Math.floor((p.x + r) / CELL) - d[0]);
    const low = Math.max(0, Math.floor((p.z - r) / CELL) - d[1]),
      high = Math.min(SIDE - 1, Math.floor((p.z + r) / CELL) - d[1]);
    // Saturating the end slices also covers tunnels and the tops of tall silos.
    const bottom = T.MathUtils.clamp(Math.floor((p.y - r) / CELL), 0, LEVELS - 1);
    const top = T.MathUtils.clamp(Math.floor((p.y + r) / CELL), 0, LEVELS - 1);
    if (this.cursor + 3 + (right - left + 1) * (high - low + 1) * (top - bottom + 1) > SIZE) {
      this.overflow++;
      return;
    }
    const id = this.cursor;
    this.cursor += 3;
    this.count++;
    p.toArray(d, id * 4);
    d[id * 4 + 3] = r;
    c.toArray(d, id * 4 + 4);
    d[id * 4 + 7] = soft;
    axis.toArray(d, id * 4 + 8);
    d[id * 4 + 11] = shape;
    for (let y = bottom; y <= top; y++)
      for (let z = low; z <= high; z++)
        for (let x = left; x <= right; x++) {
          const h = 4 * (1 + x + SIDE * (z + SIDE * y));
          // Skip corner cells wholly outside the light sphere.
          const dx = Math.max(0, Math.abs((x + d[0] + 0.5) * CELL - p.x) - CELL * 0.5);
          const dz = Math.max(0, Math.abs((z + d[1] + 0.5) * CELL - p.z) - CELL * 0.5);
          const dy = Math.max(
            0,
            y === 0 ? 0 : y * CELL - p.y,
            y === LEVELS - 1 ? 0 : p.y - (y + 1) * CELL
          );
          if (dx * dx + dy * dy + dz * dz >= r * r) continue;
          // One bit per 75 cm tile. The mask travels with the link, so
          // rejected pixels need no source, colour or direction fetches.
          const u = 4 * (p.x / CELL - x - d[0]),
            v = 4 * (p.z / CELL - z - d[1]),
            span = (r * 4) / CELL;
          const columns =
            (15 << Math.max(0, Math.floor(u - span))) &
            (15 >> Math.max(0, 3 - Math.floor(u + span)));
          const rows =
            (65535 << (4 * Math.max(0, Math.floor(v - span)))) &
            (65535 >> (4 * Math.max(0, 3 - Math.floor(v + span))));
          if (d[h]) {
            const node = this.cursor++;
            d[4 * node] = d[h];
            d[4 * node + 1] = d[h + 1];
            d[4 * node + 2] = d[h + 2];
            d[h + 1] = node;
          } else {
            this.dirtyHeaders[this.dirtyHeaderCount++] = h;
          }
          d[h] = id;
          d[h + 2] = (columns * 0x1111) & rows;
        }
  }
}
const { minX, maxX, minZ, maxZ, maxY } = SITE_LAYOUT.factory.bounds;
const pars = `
#ifndef MILLOS_NO_SPILL
uniform highp sampler2D millEmitterField;
uniform vec2 millSpillGain;
vec4 millRead(int i){return texelFetch(millEmitterField,ivec2(i%128,i/128),0);}
bool millInside(vec3 p){return p.y<${maxY}. && p.x>${minX}. && p.x<${maxX}. && p.z>${minZ}. && p.z<${maxZ}.;}
vec3 millSpill(vec3 p,vec3 n,vec3 v,vec3 base,vec3 spec,float rough){
 ivec2 cell=ivec2(floor(p.xz/3.)-millRead(0).xy);
 if(any(lessThan(cell,ivec2(0)))||any(greaterThanEqual(cell,ivec2(32))))return vec3(0.);
 int slice=int(clamp(floor(p.y/3.),0.,7.));
 ivec3 link=ivec3(millRead(1+cell.x+32*(cell.y+32*slice)).xyz);
 if(link.x==0)return vec3(0.);
 ivec2 tile=ivec2(floor(fract(p.xz/3.)*4.));
 int bit=1<<(tile.x+4*tile.y);
 vec3 sum=vec3(0.);
 while(link.x>0){
 int id=link.x;
 bool covered=(link.z&bit)!=0;
 link=link.y>0?ivec3(millRead(link.y).xyz):ivec3(0);
 if(!covered)continue;
 vec4 source=millRead(id);vec3 ray=source.xyz-p;
 float d2=dot(ray,ray);
 if(d2>=source.w*source.w||millInside(p)!=millInside(source.xyz))continue;
 vec3 l=ray*inversesqrt(max(.000001,d2));
 vec4 flux=millRead(id+1);vec4 optic=millRead(id+2);vec3 axis=optic.xyz;
 #ifndef MILLOS_OLD_EMITTERS
 float front=-dot(axis,ray);
 if(optic.w>0.){
   // Local coordinates at the lens face. Intersect the ray from the
   // luminous centre with both visor cheeks and its upper plate.
   float radius=optic.w;
   vec2 face=-ray.xy;
   float across=max(0.,d2-front*front);
   if(front<-.038)continue;
   if(front<.003 && front>-.004 && across<=radius*radius){
     float radial=sqrt(across)/radius;
     float ring=.82+.18*cos(radial*26.);
     sum+=flux.rgb*(.85+2.1*ring*(1.-radial*radial));
     continue;
   }
   if(front<-.027)continue;
   if(radius>.08){
     bool inner=radius>.09;
     float side=inner?.094:.087;
     float top=inner?.093:.088;
     float tx=side/max(.00001,abs(face.x));
     float ty=top/max(.00001,face.y);
     if(tx<.995 && front*tx<.077 && face.y*tx>-.032 && face.y*tx<top)continue;
     if(ty<.995 && front*ty<.107 && abs(face.x)*ty<.11)continue;
   }
   flux.rgb*=1.65;
 }else if(optic.w==-4. && abs(ray.y)<.034 && dot(ray.xz,ray.xz)<.0017){
   sum+=flux.rgb*2.4;
   continue;
 }else if(optic.w==-5. || optic.w==-6.){
   if(optic.w==-5. && front<-.012)continue;
   if(optic.w==-6. && front<=-.145)continue;
   // Intersect the desk lamp ray with the stainless writing deck. Keep
   // spill past its edges; shield the cubbies directly under the top.
   if(p.y<.985){
     vec2 hit=source.xz-ray.xz*((source.y-.9875)/max(.0001,ray.y));
     vec2 local=mat2(.975897,-.218230,.218230,.975897)*(hit-vec2(11.45,44.95));
     if(all(lessThan(abs(local),vec2(.86,.41))))continue;
   }
   // Project the printer body into the light path, in the desk's yaw.
   // Stop short of the receiving face so that the case still catches light.
   if(p.y<1.195 && p.y>.97){
     mat2 desk=mat2(.975897,-.218230,.218230,.975897);
     vec2 origin=desk*(p.xz-vec2(11.45,44.95))-vec2(.14,.04);
     vec2 path=desk*ray.xz;
     vec2 inv=mix(vec2(-1.),vec2(1.),step(vec2(0.),path))/max(abs(path),vec2(.00001));
     vec2 a=(-vec2(.139,.129)-origin)*inv,b=(vec2(.139,.129)-origin)*inv;
     vec2 enter=min(a,b),leave=max(a,b);
     float first=max(.002,max(enter.x,enter.y));
     float last=min((1.194-p.y)/max(.0001,ray.y),min(leave.x,leave.y));
     flux.rgb*=1.-smoothstep(0.,.035,last-first);
   }
   if(optic.w==-5.){
     if(d2<.005)sum+=flux.rgb*.5;
     flux.rgb*=smoothstep(.08,.74,front*inversesqrt(max(d2,.00001)));
   }else flux.rgb*=smoothstep(-.145,-.125,front);
 }else if(optic.w==-1. && front<-.006)continue;
 else if(optic.w==-2.){
   // The dispatch backplate lies exactly 25 mm behind the glass.
   // Feather inside that depth so roundoff cannot stipple the metal.
   if(front<=-.145)continue;
   flux.rgb*=smoothstep(-.145,-.125,front);
 }
 else if(optic.w==-3.){
   // The opaque mounting collar interrupts the path below the beacon.
   if(ray.y>.19 && dot(ray.xz,ray.xz)*.0196 < .018225*ray.y*ray.y)continue;
 }
 #endif
 // Glass sits in front of its surround: the bezel catches the near field
 // but the back of the cabinet is shielded by the instrument itself.
 float facing=1.-smoothstep(.13,.26,dot(axis,ray));
 float a=flux.w*flux.w;
 float falloff=1.-d2/(source.w*source.w);
 float wrap=.34*a/(a+d2);
 float diffuse=max(0.,(dot(n,l)+wrap)/(1.+wrap));
 float glint=pow(clamp(dot(reflect(-v,n),l),.00001,1.),mix(42.,3.,rough));
 sum+=flux.rgb*(falloff*falloff*facing*a/(a+d2))*
 (base*diffuse*1.55+spec*glint*(2.8-2.*rough)*step(.001,diffuse));
 }
 return sum;
}
#endif
`;
const gather = `
#ifndef MILLOS_NO_SPILL
if (millSpillGain.x > 0.) outgoingLight+=millSpillGain.x*millSpill(cameraPosition-vViewPosition*mat3(viewMatrix),normal*mat3(viewMatrix),geometryViewDir*mat3(viewMatrix),material.diffuseColor,material.specularColor,material.roughness);
#endif
`;
let field: EmitterField | undefined;
const spill = visualTerm('localSpill');
const gain = {
  get x() {
    return spill.value;
  },
  y: 0,
};
export function installEmitterField() {
  if (field) return;
  field = new EmitterField();
  for (const lib of [T.ShaderLib.standard, T.ShaderLib.physical]) {
    lib.uniforms.millEmitterField = { value: field.texture };
    lib.uniforms.millSpillGain = { value: gain };
    lib.fragmentShader =
      pars +
      lib.fragmentShader.replace(
        '#include <opaque_fragment>',
        gather + '\n#include <opaque_fragment>'
      );
  }
}
export function updateEmitterField(scene: T.Scene, camera: T.Camera, t: number) {
  if (field && spill.value > 0 && !scene.userData.disableEmitterField)
    field.update(scene, camera.position, t);
}
