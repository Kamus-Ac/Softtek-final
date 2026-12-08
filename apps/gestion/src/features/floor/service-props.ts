import * as THREE from 'three';
import type { FloorArea, FloorTable } from './types';
import type { Table } from '@/types/domain';
import { seatingPlan } from './visual-service';
import { serviceQueue, serviceSignal } from './service-signals';
import { paintServiceGlyph } from './service-glyph';
import { layoutServiceBadges, type BadgeRect } from './service-badges';

type Prop = {
  x: number;
  y: number;
  z: number;
  color?: string;
  scale?: number;
  sy?: number;
};
export function createServiceProps(
  scene: THREE.Scene,
  area: FloorArea,
  tables: Table[],
  operations: FloorTable[],
  threshold: number,
) {
  const group = new THREE.Group();
  group.name = 'service-visuals';
  scene.add(group);
  const dummy = new THREE.Object3D();
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.8,
  });
  const batch = (geometry: THREE.BufferGeometry, rows: Prop[]) => {
    if (!rows.length) {
      geometry.dispose();
      return null;
    }
    const mesh = new THREE.InstancedMesh(geometry, mat, rows.length);
    rows.forEach((row, index) => {
      dummy.position.set(row.x, row.y, row.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(
        row.scale || 1,
        (row.scale || 1) * (row.sy ?? 1),
        row.scale || 1,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, new THREE.Color(row.color || '#fff8ed'));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const plates: Prop[] = [],
    morsels: Prop[] = [],
    outlines: Prop[] = [];
  const arms: {
    x: number;
    z: number;
    yaw: number;
    side: number;
    state: string;
    table: FloorTable | Table;
    seed: number;
  }[] = [];
  const glyphs: {
    sprite: THREE.Sprite;
    table: FloorTable | Table;
    context: CanvasRenderingContext2D;
    texture: THREE.CanvasTexture;
    kind: string;
    anchor: THREE.Vector3;
    bounce: number;
    recommended: boolean;
    seed: number;
  }[] = [];
  const stats = { plates: 0, food: 0, dirty: 0, waiting: 0 };
  for (const placement of area.tables) {
    const table = tables.find((row) => row.id === placement.tableId);
    if (!table) continue;
    const operation = operations.find((row) => row.id === table.id);
    const source = operation || table;
    const initial = serviceSignal(source, NaN, threshold);
    for (const place of seatingPlan(placement, table, operation)) {
      if (!place.guest) continue;
      for (const side of [-1, 1])
        arms.push({
          x: place.x,
          z: place.z,
          yaw: place.yaw,
          side,
          state: place.state,
          table: source,
          seed: place.place * 0.8,
        });
      if (['eating', 'finished', 'dirty'].includes(place.state)) {
        plates.push({
          x: place.plateX,
          y: 0.916,
          z: place.plateZ,
          color: place.state === 'dirty' ? '#d7c4a7' : '#fffaf0',
        });
        stats.plates++;
      }
      if (place.state === 'eating') {
        for (const [dx, dz, color] of [
          [-0.05, 0, '#749842'],
          [0.05, 0.04, '#d3a24e'],
          [0.025, -0.06, '#a15e40'],
        ] as const)
          morsels.push({
            x: place.plateX + dx,
            y: 0.963,
            z: place.plateZ + dz,
            color,
            scale: 0.65,
            sy: 0.45,
          });
        stats.food++;
      }
      if (place.state === 'dirty') {
        for (let i = 0; i < 3; i++)
          morsels.push({
            x: place.plateX + (i - 1) * 0.055,
            y: 0.944,
            z: place.plateZ + (i % 2) * 0.06 - 0.03,
            color: '#9b6038',
            scale: 0.3,
            sy: 0.4,
          });
        stats.dirty++;
      }
      if (place.state === 'waiting') {
        outlines.push({
          x: place.plateX,
          y: 0.916,
          z: place.plateZ,
          color: '#e0a746',
        });
        stats.waiting++;
      }
    }
    if (
      table.status === 'free' &&
      (!operation?.availability || operation.availability === 'ready')
    )
      continue;
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 260;
    const context = canvas.getContext('2d');
    if (!context) continue;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    paintServiceGlyph(context, initial.kind, initial.color, {
      label: table.label,
      recommended: false,
    });
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    sprite.position.set(placement.x, 1.35, placement.z);
    sprite.userData.tableId = table.id;
    sprite.userData.serviceGlyph = true;
    sprite.renderOrder = 10;
    group.add(sprite);
    glyphs.push({
      sprite,
      table: source,
      context,
      texture,
      kind: initial.kind,
      anchor: new THREE.Vector3(placement.x, 1.35, placement.z),
      bounce: 0,
      recommended: false,
      seed: glyphs.length * 0.65,
    });
  }
  batch(new THREE.CylinderGeometry(0.175, 0.16, 0.025, 24), plates);
  batch(new THREE.SphereGeometry(0.12, 10, 7), morsels);
  batch(
    new THREE.TorusGeometry(0.16, 0.015, 5, 24).rotateX(-Math.PI / 2),
    outlines,
  );
  const leaderPositions = new Float32Array(glyphs.length * 6);
  const leaderGeometry = new THREE.BufferGeometry();
  leaderGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(leaderPositions, 3),
  );
  const leaders = new THREE.LineSegments(
    leaderGeometry,
    new THREE.LineBasicMaterial({
      color: '#53765f',
      transparent: true,
      opacity: 0.65,
      depthTest: false,
    }),
  );
  leaders.renderOrder = 8;
  leaders.frustumCulled = false;
  group.add(leaders);
  const armMesh = batch(
    new THREE.CapsuleGeometry(0.043, 0.25, 3, 6),
    arms.map((row) => ({ x: row.x, y: 0.85, z: row.z, color: '#c69d7b' })),
  );
  const shoulder = new THREE.Vector3(),
    hand = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  let lastNow = NaN;
  let ranks = new Map<string, number>();
  let recommendedId = '';
  const signals = new Map(
    tables.map((table) => [
      table.id,
      serviceSignal(
        operations.find((row) => row.id === table.id) || table,
        NaN,
        threshold,
      ),
    ]),
  );
  const update = (seconds: number, now: number, animated: boolean) => {
    if (!Object.is(now, lastNow)) {
      lastNow = now;
      for (const table of tables)
        signals.set(
          table.id,
          serviceSignal(
            operations.find((row) => row.id === table.id) || table,
            now,
            threshold,
          ),
        );
      const queue = serviceQueue(
        tables.map(
          (table) => operations.find((row) => row.id === table.id) || table,
        ),
        now,
        threshold,
      );
      ranks = new Map(queue.map((row, index) => [row.table.id, index]));
      recommendedId =
        queue.find((row) => row.signal.known && row.signal.priority <= 4)?.table
          .id || '';
    }
    if (armMesh) {
      arms.forEach((arm, index) => {
        const kind = signals.get(arm.table.id)!.kind;
        const calling =
          ['urgent', 'welcome', 'attention'].includes(kind) ||
          arm.state === 'waiting';
        const wave = animated ? Math.sin(seconds * 2.7 + arm.seed) * 0.08 : 0;
        const lift = calling && arm.side === 1;
        const eating = arm.state === 'eating';
        const sx = arm.x + Math.cos(arm.yaw) * arm.side * 0.17;
        const sz = arm.z - Math.sin(arm.yaw) * arm.side * 0.17;
        shoulder.set(sx, 0.98, sz);
        hand.set(
          sx +
            Math.sin(arm.yaw) * (eating ? 0.19 : 0.06) +
            Math.cos(arm.yaw) * arm.side * (lift ? 0.1 : 0.03),
          lift ? 1.38 + wave : eating ? 0.93 + wave * 0.5 : 0.65,
          sz +
            Math.cos(arm.yaw) * (eating ? 0.19 : 0.06) -
            Math.sin(arm.yaw) * arm.side * (lift ? 0.1 : 0.03),
        );
        direction.copy(hand).sub(shoulder);
        dummy.position.copy(shoulder).add(hand).multiplyScalar(0.5);
        dummy.quaternion.setFromUnitVectors(up, direction.clone().normalize());
        dummy.scale.set(1, direction.length() / 0.336, 1);
        dummy.updateMatrix();
        armMesh.setMatrixAt(index, dummy.matrix);
      });
      armMesh.instanceMatrix.needsUpdate = true;
    }
    for (const row of glyphs) {
      const signal = signals.get(row.table.id)!;
      const recommended = row.table.id === recommendedId;
      if (signal.kind !== row.kind || row.recommended !== recommended) {
        row.kind = signal.kind;
        row.recommended = recommended;
        paintServiceGlyph(row.context, signal.kind, signal.color, {
          label: row.table.label,
          recommended,
        });
        row.texture.needsUpdate = true;
      }
      row.bounce = animated ? Math.sin(seconds * 2 + row.seed) * 2 : 0;
    }
  };
  update(0, NaN, false);
  return {
    glyphs: glyphs.map((row) => row.sprite),
    stats,
    hasMotion: arms.length > 0 || glyphs.length > 0,
    time: (now: number) => update(0, now, false),
    animate: (seconds: number, enabled: boolean) =>
      update(seconds, lastNow, enabled),
    fit: (
      camera: THREE.Camera,
      width: number,
      height: number,
      enabled: boolean,
      hiddenId: string,
      reserved: BadgeRect[],
    ) => {
      const anchors = glyphs.map((row) => {
        const point = row.anchor.clone().project(camera);
        return {
          id: row.table.id,
          x: ((point.x + 1) * width) / 2,
          y: ((1 - point.y) * height) / 2,
          priority: signals.get(row.table.id)!.priority,
          rank: ranks.get(row.table.id) ?? Infinity,
          depth: point.z,
        };
      });
      const boxes = enabled
        ? layoutServiceBadges(
            anchors.filter(
              (row) => row.id !== hiddenId && row.depth >= -1 && row.depth <= 1,
            ),
            width,
            height,
            reserved,
          )
        : [];
      leaderPositions.fill(0);
      for (const [index, row] of glyphs.entries()) {
        const rect = boxes.find((box) => box.id === row.table.id);
        row.sprite.visible = !!rect;
        if (!rect) continue;
        const depth = anchors[index].depth;
        const toWorld = (x: number, y: number) =>
          new THREE.Vector3(
            (x / width) * 2 - 1,
            1 - (y / height) * 2,
            depth,
          ).unproject(camera);
        row.sprite.position.copy(
          toWorld(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2 + row.bounce,
          ),
        );
        const distance = -row.sprite.position
          .clone()
          .applyMatrix4(camera.matrixWorldInverse).z;
        const pixels =
          camera instanceof THREE.PerspectiveCamera
            ? (2 *
                Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
                distance) /
              height
            : 0.015;
        row.sprite.scale.set(rect.width * pixels, rect.height * pixels, 1);
        const endpoint = toWorld(
          Math.max(
            rect.x + 4,
            Math.min(rect.x + rect.width - 4, anchors[index].x),
          ),
          Math.max(
            rect.y + 4,
            Math.min(rect.y + rect.height - 4, anchors[index].y),
          ),
        );
        row.anchor.toArray(leaderPositions, index * 6);
        endpoint.toArray(leaderPositions, index * 6 + 3);
      }
      leaderGeometry.attributes.position.needsUpdate = true;
      leaders.visible = boxes.length > 0;
      return boxes;
    },
  };
}
