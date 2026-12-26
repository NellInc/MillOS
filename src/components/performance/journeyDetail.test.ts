import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { cullDistantPaint, DISTANCE_LOD } from './DistanceLod';
import { resolveFactoryInteriorDetailVisibility } from './distantFactoryInteriorLod';

import { compactBranchIndex } from '../exterior/ProcFloraDressing';
import { inspectionKernel } from '../machines/machineInspectionGeometry';

it('drops only collapsed branch triangles, preserving narrow faces and shared source data', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1e-8, 0], 3)
  );
  g.setIndex([0, 1, 2, 0, 1, 3, 1, 1, 3]);
  expect(Array.from(compactBranchIndex(g)!.array)).toEqual([0, 1, 3]);
  expect(g.index!.count).toBe(9);
  g.addGroup(0, 9);
  expect(compactBranchIndex(g)).toBe(g.index);
  g.dispose();
});

it('keeps the creased stock inside the screen clearance with outward normals', () => {
  const g = inspectionKernel(),
    p = new THREE.Vector3(),
    n = new THREE.Vector3();
  g.computeBoundingSphere();
  expect(g.boundingSphere!.radius).toBeLessThanOrEqual(0.039);
  for (let i = 0; i < g.attributes.position.count; i++) {
    p.fromBufferAttribute(g.attributes.position, i);
    n.fromBufferAttribute(g.attributes.normal, i);
    expect(n.length()).toBeCloseTo(1, 5);
    expect(p.dot(n)).toBeGreaterThan(0);
  }
  expect(g.attributes.color.count).toBe(g.attributes.position.count);
  g.dispose();
});

afterEach(() => {
  DISTANCE_LOD.enabled = true;
  DISTANCE_LOD.walkRows = 0;
  DISTANCE_LOD.temporalRows = 0;
  setVisualTerm('journeyLettering', 1);
});

it('resolves distant internal services at walking scale, preserving overview, zoom and hysteresis', () => {
  const eye = new THREE.PerspectiveCamera(75, 1.6, 0.8, 960);
  const focal = (eye.projectionMatrix.elements[5] * 540) / 2;
  const show = resolveFactoryInteriorDetailVisibility;
  expect(show(true, 11.76, 185.84, focal)).toBe(false);
  expect(show(true, 34.7, 133.68, focal)).toBe(false);
  expect(show(true, 34.7, 133.68, focal * 2)).toBe(true);
  expect(show(true, 11.76, 185.84)).toBe(true);
  expect(show(true, 0, 125, focal)).toBe(true);
  expect(show(false, 0, 125, focal)).toBe(false);
  expect(show(false, 0, 119, focal)).toBe(true);
  expect(show(false, 40, 53, focal * 0.5)).toBe(true);
});

it('keeps the original frustum test and honours zoom, resize, scale and caller-owned paint', () => {
  const label = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.29));
  const original = label.intersectsFrustum;
  const detach = cullDistantPaint(label, 0.29);
  const camera = new THREE.PerspectiveCamera(75, 1.6, 0.8, 960);
  function projects(depth: number, zoom = 1, scale = 1) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    label.position.z = -depth;
    label.scale.setScalar(scale);
    label.updateMatrixWorld();
    return label.intersectsFrustum(
      new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
    );
  }
  expect(projects(162)).toBe(true);
  DISTANCE_LOD.walkRows = 540;
  expect(projects(10)).toBe(true);
  expect(projects(100)).toBe(true);
  expect(projects(162)).toBe(false);
  expect(projects(100)).toBe(false);
  expect(projects(82)).toBe(true);
  expect(projects(162, 2.5)).toBe(true);
  expect(projects(162)).toBe(false);
  expect(projects(162, 1, 2)).toBe(true);
  DISTANCE_LOD.walkRows = 1080;
  expect(projects(162)).toBe(true);
  DISTANCE_LOD.walkRows = 540;
  label.castShadow = true;
  expect(projects(162)).toBe(true);
  label.castShadow = false;
  label.visible = false;
  expect(projects(162)).toBe(false);
  DISTANCE_LOD.enabled = false;
  expect(projects(162)).toBe(true);
  DISTANCE_LOD.enabled = true;
  expect(setVisualTerm('journeyLettering', 0)).toBe(true);
  expect(projects(162)).toBe(true);
  expect(projects(-2)).toBe(false);
  expect(label.visible).toBe(false);
  detach();
  expect(label.intersectsFrustum).toBe(original);
  expect(Object.hasOwn(label, 'intersectsFrustum')).toBe(false);
  label.geometry.dispose();
  label.material.dispose();
});

it('resolves subpixel temporal paint from either approach and restores it on zoom', () => {
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.2));
  const detach = cullDistantPaint(label, 0.2);
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.5, 500);
  function drawn(depth: number, zoom = 1) {
    label.position.z = -depth;
    label.updateMatrixWorld();
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    return label.intersectsFrustum(
      new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
    );
  }
  expect(drawn(160)).toBe(true);
  DISTANCE_LOD.temporalRows = 540;
  expect(drawn(160)).toBe(false);
  expect(drawn(90)).toBe(true);
  expect(drawn(12)).toBe(true);
  expect(drawn(90)).toBe(true);
  expect(drawn(160, 2)).toBe(true);
  expect(drawn(160)).toBe(false);
  DISTANCE_LOD.temporalRows = 1080;
  expect(drawn(160)).toBe(true);
  expect(label.visible).toBe(true);
  detach();
  label.geometry.dispose();
  label.material.dispose();
});
