import * as THREE from 'three';
import type { FloorArea, FloorTable } from './types';
import type { Table } from '@/types/domain';

type Pose = {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  color?: string;
  id?: string;
};
export const tableColors: Record<string, string> = {
  free: '#7caf94',
  occupied: '#d7ac66',
  ordered: '#a89aca',
  waiting: '#db8d73',
  bill: '#80aab7',
};

function roundedBox(
  width: number,
  depth: number,
  height: number,
  radius: number,
) {
  const x = -width / 2,
    z = -depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, z);
  shape.lineTo(x + width - radius, z);
  shape.quadraticCurveTo(x + width, z, x + width, z + radius);
  shape.lineTo(x + width, z + depth - radius);
  shape.quadraticCurveTo(x + width, z + depth, x + width - radius, z + depth);
  shape.lineTo(x + radius, z + depth);
  shape.quadraticCurveTo(x, z + depth, x, z + depth - radius);
  shape.lineTo(x, z + radius);
  shape.quadraticCurveTo(x, z, x + radius, z);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    curveSegments: 4,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -height / 2, 0);
  return geometry;
}

function floorTexture() {
  const image = document.createElement('canvas');
  image.width = image.height = 512;
  const ctx = image.getContext('2d')!;
  ctx.fillStyle = '#ddd9cd';
  ctx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    ctx.fillStyle = ['#dedbd0', '#e5e1d7', '#dad7ca', '#e1ddd2'][row % 4];
    ctx.fillRect(0, row * 64, 512, 63);
    ctx.fillStyle = '#c2beaf';
    ctx.fillRect(0, row * 64, 512, 1);
    const seam = row % 2 ? 160 : 352;
    ctx.fillRect(seam, row * 64, 1, 64);
    ctx.strokeStyle = '#cac5b64d';
    for (let grain = 0; grain < 10; grain++) {
      const y = row * 64 + 6 + grain * 5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(120, y + 3, 340, y - 3, 512, y);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Stylized furniture, not camera-derived walls or a reconstruction. */
export function buildDiorama(
  scene: THREE.Scene,
  area: FloorArea,
  tables: Table[],
  operations: FloorTable[],
) {
  const group = new THREE.Group();
  group.name = 'restaurant-diorama';
  scene.add(group);
  const hits: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  const batch = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    rows: Pose[],
    selectable = false,
  ) => {
    if (!rows.length) {
      geometry.dispose();
      return null;
    }
    const mesh = new THREE.InstancedMesh(geometry, material, rows.length);
    rows.forEach((row, index) => {
      dummy.position.set(row.x, row.y, row.z);
      dummy.rotation.set(0, row.yaw || 0, 0);
      dummy.scale.set(row.sx ?? 1, row.sy ?? 1, row.sz ?? 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      if (row.color) mesh.setColorAt(index, new THREE.Color(row.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (selectable) {
      mesh.userData.tableIds = rows.map((row) => row.id);
      hits.push(mesh);
    }
    return mesh;
  };
  const material = (color: string) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0 });
  const wood = material('#ae8260'),
    darkWood = material('#40554b'),
    upholstery = material('#586d5b');
  const stone = material('#f7f5ec'),
    metal = material('#394a43');
  const texture = floorTexture();
  texture.repeat.set(Math.max(1, area.width / 4), Math.max(1, area.depth / 4));
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(area.width + 0.4, 0.25, area.depth + 0.4),
    material('#d8dcd4'),
  );
  floor.position.set(area.width / 2, -0.2, area.depth / 2);
  floor.receiveShadow = true;
  group.add(floor);
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(area.width, area.depth),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(area.width / 2, -0.064, area.depth / 2);
  surface.receiveShadow = true;
  group.add(surface);
  // Low frame marks the configured area only; it is not a measured wall.
  batch(new THREE.BoxGeometry(1, 1, 1), material('#567667'), [
    {
      x: area.width / 2,
      y: 0.04,
      z: -0.16,
      sx: area.width + 0.4,
      sy: 0.26,
      sz: 0.1,
    },
    {
      x: -0.16,
      y: 0.04,
      z: area.depth / 2,
      sx: 0.1,
      sy: 0.26,
      sz: area.depth + 0.4,
    },
  ]);
  const round: Pose[] = [],
    rectangle: Pose[] = [],
    roundRims: Pose[] = [],
    rectRims: Pose[] = [],
    pedestals: Pose[] = [],
    feet: Pose[] = [];
  const seats: Pose[] = [],
    backs: Pose[] = [],
    legs: Pose[] = [],
    bodies: Pose[] = [],
    heads: Pose[] = [],
    hair: Pose[] = [];
  let chairs = 0;
  for (const placement of area.tables) {
    const table = tables.find((row) => row.id === placement.tableId);
    if (!table) continue;
    const operation = operations.find((row) => row.id === table.id);
    const unavailable = operation && operation.availability !== 'ready';
    const color = unavailable
      ? '#a2aaa3'
      : tableColors[table.status] || '#a2aaa3';
    const yaw = -THREE.MathUtils.degToRad(placement.rotation);
    const top = {
      x: placement.x,
      y: 0.83,
      z: placement.z,
      yaw,
      sx: placement.width,
      sz: placement.depth,
      id: table.id,
    };
    (placement.shape === 'round' ? round : rectangle).push(top);
    (placement.shape === 'round' ? roundRims : rectRims).push({
      ...top,
      y: 0.775,
      sx: placement.width + 0.06,
      sz: placement.depth + 0.06,
      color,
    });
    pedestals.push({ x: placement.x, y: 0.4, z: placement.z });
    feet.push({
      x: placement.x,
      y: 0.04,
      z: placement.z,
      sx: Math.min(0.6, placement.width * 0.6),
      sz: Math.min(0.6, placement.depth * 0.6),
    });
    const guestCount = Math.min(operation?.activeVisit?.guestCount ?? 0, 8);
    const count = Math.min(Math.max(table.seats || 0, guestCount), 8);
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2;
      const localX = Math.cos(angle) * (placement.width / 2 + 0.43);
      const localZ = Math.sin(angle) * (placement.depth / 2 + 0.43);
      const x = placement.x + localX * Math.cos(yaw) + localZ * Math.sin(yaw);
      const z = placement.z - localX * Math.sin(yaw) + localZ * Math.cos(yaw);
      const face = Math.atan2(placement.x - x, placement.z - z);
      seats.push({
        x,
        y: 0.43,
        z,
        yaw: face,
        color: unavailable ? '#9aa39b' : '#647a68',
      });
      backs.push({
        x: x - Math.sin(face) * 0.2,
        y: 0.69,
        z: z - Math.cos(face) * 0.2,
        yaw: face,
      });
      for (const dx of [-0.17, 0.17])
        for (const dz of [-0.17, 0.17])
          legs.push({
            x: x + dx * Math.cos(face) + dz * Math.sin(face),
            y: 0.2,
            z: z - dx * Math.sin(face) + dz * Math.cos(face),
          });
      chairs++;
      if (index < guestCount) {
        bodies.push({
          x,
          y: 0.83,
          z,
          yaw: face,
          color: ['#42615d', '#ac795b', '#73859e', '#8e7896'][index % 4],
        });
        heads.push({
          x,
          y: 1.17,
          z,
          color: ['#d7b391', '#a77958', '#c39470'][index % 3],
        });
        hair.push({
          x,
          y: 1.24,
          z,
          sy: 0.64,
          color: ['#4d443c', '#726052', '#3c4543'][index % 3],
        });
      }
    }
  }
  batch(new THREE.CylinderGeometry(0.5, 0.5, 0.13, 32), wood, round, true);
  batch(roundedBox(1, 1, 0.13, 0.12), wood, rectangle, true);
  batch(new THREE.CylinderGeometry(0.5, 0.5, 0.055, 32), stone, roundRims);
  batch(roundedBox(1, 1, 0.055, 0.12), stone, rectRims);
  batch(new THREE.CylinderGeometry(0.075, 0.1, 0.7, 8), metal, pedestals);
  batch(new THREE.CylinderGeometry(0.5, 0.5, 0.055, 16), metal, feet);
  batch(roundedBox(0.45, 0.45, 0.08, 0.08), upholstery, seats);
  batch(new THREE.BoxGeometry(0.44, 0.4, 0.065), darkWood, backs);
  batch(new THREE.CylinderGeometry(0.022, 0.026, 0.4, 5), darkWood, legs);
  const people = new THREE.Group();
  people.name = 'declared-guests';
  const bodyMesh = batch(
    new THREE.CapsuleGeometry(0.135, 0.25, 3, 7),
    stone,
    bodies,
  );
  const headMesh = batch(new THREE.SphereGeometry(0.16, 10, 8), stone, heads);
  const hairMesh = batch(new THREE.SphereGeometry(0.165, 10, 8), stone, hair);
  for (const mesh of [bodyMesh, headMesh, hairMesh])
    if (mesh) people.attach(mesh);
  group.add(people);
  return { hits, guests: bodies.length, chairs };
}
