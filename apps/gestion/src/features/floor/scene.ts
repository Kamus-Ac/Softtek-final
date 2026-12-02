import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FloorArea, FloorTable } from './types';
import type { Table } from '@/types/domain';
import { elapsed } from './elapsed';
import { labels } from '@/config/navigation';

export interface FloorScene {
  zoom: (factor: number) => void;
  reset: () => void;
  labels: (visible: boolean) => void;
  time: (now: number) => void;
  detail: (tableId: string) => void;
  dispose: () => void;
}

export function createFloorScene({
  canvas,
  area,
  tables,
  operations,
  mode,
  onSelect,
  onLost,
}: {
  canvas: HTMLCanvasElement;
  area: FloorArea;
  tables: Table[];
  operations: FloorTable[];
  mode: '2d' | '3d';
  onSelect: (id: string) => void;
  onLost: () => void;
}): FloorScene {
  const context = canvas.getContext('webgl2');
  if (!context)
    throw new Error(
      'WebGL 2 no está disponible. Usa la lista de mesas para consultar y operar.',
    );
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#edf1eb');
  const is3D = mode === '3d';
  const camera = is3D
    ? new THREE.PerspectiveCamera(45, 1, 0.1, 1000)
    : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const span = Math.max(area.width, area.depth);
  const center = new THREE.Vector3(area.width / 2, 0, area.depth / 2);
  const fitDistance = (aspect: number) => {
    const halfFov = THREE.MathUtils.degToRad(45 / 2);
    const limitingFov = Math.min(
      halfFov,
      Math.atan(Math.tan(halfFov) * aspect),
    );
    const radius = Math.hypot(area.width, area.depth) / 2 + 1;
    return (radius / Math.sin(limitingFov)) * 1.05;
  };
  const home = () => {
    if (camera instanceof THREE.OrthographicCamera) {
      camera.up.set(0, 0, -1);
      camera.position.set(center.x, 40, center.z);
    } else {
      camera.up.set(0, 1, 0);
      camera.position
        .copy(center)
        .add(
          new THREE.Vector3(0.6, 1.1, 0.8).setLength(
            fitDistance(camera.aspect),
          ),
        );
    }
    camera.zoom = 1;
    camera.lookAt(center);
  };
  home();
  const controls = is3D ? new OrbitControls(camera, canvas) : undefined;
  if (controls) {
    controls.target.copy(center);
    controls.enableDamping = false;
    controls.autoRotate = false;
    controls.minDistance = 2;
    controls.maxDistance = Math.max(
      span * 4,
      fitDistance(
        camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1,
      ) * 2,
    );
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.update();
    scene.add(new THREE.HemisphereLight('#ffffff', '#6e7766', 2.5));
    const sun = new THREE.DirectionalLight('#fff4dc', 2);
    sun.position.set(center.x + 5, 15, center.z + 4);
    scene.add(sun);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(area.width, area.depth),
      new THREE.MeshStandardMaterial({ color: '#e1e8dc', roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(center.x, -0.01, center.z);
    scene.add(floor);
  }
  const meshes: THREE.Mesh[] = [];
  const labelRows: {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    context: CanvasRenderingContext2D;
    table: Table;
    operation?: FloorTable;
  }[] = [];
  const colors: Record<string, string> = {
    free: '#b5d8be',
    occupied: '#f0d194',
    ordered: '#c9c3ee',
    waiting: '#eeb2ab',
    bill: '#afc8eb',
  };
  const people: THREE.Vector3[] = [];
  let detailedId = '';
  let lastNow = NaN;
  const legGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8);
  const legMaterial = new THREE.MeshStandardMaterial({
    color: '#59654f',
    roughness: 1,
  });
  for (const placement of area.tables) {
    const table = tables.find((row) => row.id === placement.tableId);
    if (!table) continue;
    const operation = operations.find((row) => row.id === table.id);
    const color =
      operation?.availability !== 'ready' && operation?.availability
        ? '#b3b7b2'
        : colors[table.status] || '#d4d8d1';
    const geometry =
      placement.shape === 'round'
        ? new THREE.CylinderGeometry(
            placement.width / 2,
            placement.width / 2,
            0.12,
            24,
          )
        : new THREE.BoxGeometry(placement.width, 0.12, placement.depth);
    const mesh = new THREE.Mesh(
      geometry,
      is3D
        ? new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
        : new THREE.MeshBasicMaterial({ color }),
    );
    mesh.position.set(placement.x, is3D ? 0.85 : 0.1, placement.z);
    mesh.rotation.y = -THREE.MathUtils.degToRad(placement.rotation);
    mesh.userData.tableId = table.id;
    meshes.push(mesh);
    scene.add(mesh);
    if (is3D) {
      const leg = new THREE.Mesh(legGeometry, legMaterial);
      leg.position.set(placement.x, 0.375, placement.z);
      scene.add(leg);
      const count = Math.min(operation?.activeVisit?.guestCount ?? 0, 8);
      const angle = THREE.MathUtils.degToRad(placement.rotation);
      for (let index = 0; index < count; index++) {
        const position = (index * Math.PI * 2) / count;
        const x = Math.cos(position) * (placement.width / 2 + 0.5);
        const z = Math.sin(position) * (placement.depth / 2 + 0.5);
        people.push(
          new THREE.Vector3(
            placement.x + x * Math.cos(angle) - z * Math.sin(angle),
            0,
            placement.z + x * Math.sin(angle) + z * Math.cos(angle),
          ),
        );
      }
    }
    const image = document.createElement('canvas');
    image.width = is3D ? 512 : 480;
    image.height = is3D ? 256 : 96;
    const ctx = image.getContext('2d');
    if (ctx) {
      const texture = new THREE.CanvasTexture(image);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, depthTest: false }),
      );
      sprite.position.set(placement.x, is3D ? 2.5 : 0.3, placement.z);
      scene.add(sprite);
      labelRows.push({ sprite, texture, context: ctx, table, operation });
    }
  }
  if (people.length) {
    const body = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.13, 0.19, 0.75, 8),
      new THREE.MeshStandardMaterial({ color: '#446853', roughness: 1 }),
      people.length,
    );
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.17, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#b7ca9a', roughness: 1 }),
      people.length,
    );
    const transform = new THREE.Matrix4();
    people.forEach((position, index) => {
      transform.makeTranslation(position.x, 0.5, position.z);
      body.setMatrixAt(index, transform);
      transform.makeTranslation(position.x, 1.05, position.z);
      heads.setMatrixAt(index, transform);
    });
    scene.add(body, heads);
  }
  canvas.dataset.guestFigures = String(people.length);
  const draw = () => {
    for (const { sprite, table } of labelRows) {
      const detail = is3D && table.id === detailedId;
      const worldPerPixel =
        camera instanceof THREE.OrthographicCamera
          ? (camera.top - camera.bottom) /
            (camera.zoom * Math.max(1, canvas.clientHeight))
          : (2 *
              Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
              camera.position.distanceTo(sprite.position)) /
            Math.max(1, canvas.clientHeight);
      sprite.scale.set(
        (detail ? 256 : 200) * worldPerPixel,
        (detail ? 128 : 40) * worldPerPixel,
        1,
      );
    }
    renderer.render(scene, camera);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.cameraPosition = camera.position.toArray().join(',');
  };
  const updateTime = (now: number) => {
    lastNow = now;
    for (const row of labelRows) {
      const { context: ctx, table, operation } = row;
      const detail = is3D && table.id === detailedId;
      const width = detail ? 512 : 480;
      const height = detail ? 256 : 96;
      if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
        row.texture.dispose();
        ctx.canvas.width = width;
        ctx.canvas.height = height;
      }
      row.sprite.position.y = is3D ? (detail ? 2.5 : 1.5) : 0.3;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (detail) {
        ctx.fillStyle = '#fffffff0';
        ctx.beginPath();
        ctx.roundRect(4, 4, 504, 248, 16);
        ctx.fill();
        ctx.fillStyle = '#17261d';
        ctx.font = 'bold 32px system-ui';
        ctx.fillText(table.label.slice(0, 26), 256, 40, 480);
        ctx.font = '28px system-ui';
        const status =
          operation?.availability === 'blocked'
            ? 'Bloqueada'
            : operation?.availability === 'cleaning'
              ? 'En limpieza'
              : labels[table.status] || table.status;
        ctx.fillText(status, 256, 90, 480);
        ctx.fillText(
          table.status === 'free'
            ? 'Sin visita activa'
            : 'En mesa: ' +
                elapsed(
                  operation?.activeVisit?.openedAt || operation?.occupiedAt,
                  now,
                ),
          256,
          144,
          480,
        );
        const count = operation?.activeVisit?.guestCount;
        ctx.fillText(
          'Comensales: ' +
            (count ?? '?') +
            ' · Pedidos: ' +
            (operation?.activeOrders ?? '?'),
          256,
          202,
          480,
        );
      } else {
        ctx.fillStyle = '#17261d';
        ctx.font = 'bold 40px system-ui';
        ctx.fillText(table.label.slice(0, 28), 240, 48, 460);
      }
      row.texture.needsUpdate = true;
    }
    draw();
    canvas.dataset.detailTable = detailedId;
  };
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight),
      aspect = width / height;
    if (camera instanceof THREE.OrthographicCamera) {
      const fit = Math.max(area.depth + 2, (area.width + 2) / aspect);
      camera.left = (-fit * aspect) / 2;
      camera.right = (fit * aspect) / 2;
      camera.top = fit / 2;
      camera.bottom = -fit / 2;
    } else {
      const target = controls?.target || center;
      const direction = camera.position.clone().sub(target);
      direction.multiplyScalar(
        fitDistance(aspect) / fitDistance(camera.aspect),
      );
      camera.position.copy(target).add(direction);
      camera.aspect = aspect;
      if (controls)
        controls.maxDistance = Math.max(span * 4, fitDistance(aspect) * 2);
    }
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  };
  controls?.addEventListener('change', draw);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const raycaster = new THREE.Raycaster();
  let down = { x: 0, y: 0 };
  const pointerDown = (event: PointerEvent) => {
    down = { x: event.clientX, y: event.clientY };
  };
  const pointerUp = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        (-(event.clientY - box.top) / box.height) * 2 + 1,
      ),
      camera,
    );
    const hit = raycaster.intersectObjects(meshes)[0];
    if (hit) onSelect(String(hit.object.userData.tableId));
  };
  const lost = (event: Event) => {
    event.preventDefault();
    onLost();
  };
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('webglcontextlost', lost);
  resize();
  updateTime(NaN);
  return {
    zoom: (factor) => {
      if (camera instanceof THREE.OrthographicCamera)
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, 0.5, 4);
      else {
        const target = controls?.target || center;
        const direction = camera.position.clone().sub(target);
        direction.setLength(
          THREE.MathUtils.clamp(
            direction.length() / factor,
            2,
            controls?.maxDistance || span * 4,
          ),
        );
        camera.position.copy(target).add(direction);
      }
      camera.updateProjectionMatrix();
      controls?.update();
      draw();
    },
    reset: () => {
      home();
      controls?.target.copy(center);
      controls?.update();
      resize();
    },
    labels: (visible) => {
      labelRows.forEach((row) => {
        row.sprite.visible = visible;
      });
      draw();
    },
    time: updateTime,
    detail: (id) => {
      detailedId = id;
      const placement = area.tables.find((row) => row.tableId === id);
      if (controls && placement) {
        const target = new THREE.Vector3(placement.x, 0, placement.z);
        camera.position.add(target.clone().sub(controls.target));
        controls.target.copy(target);
        controls.update();
      }
      updateTime(lastNow);
    },
    dispose: () => {
      observer.disconnect();
      controls?.removeEventListener('change', draw);
      controls?.dispose();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('webglcontextlost', lost);
      const geometries = new Set<THREE.BufferGeometry>([legGeometry]);
      const materials = new Set<THREE.Material>([legMaterial]);
      const textures = new Set<THREE.Texture>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          if (object instanceof THREE.Mesh) geometries.add(object.geometry);
          for (const material of Array.isArray(object.material)
            ? object.material
            : [object.material]) {
            materials.add(material);
            if ('map' in material && material.map instanceof THREE.Texture)
              textures.add(material.map);
          }
        }
      });
      geometries.forEach((item) => item.dispose());
      textures.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
      renderer.dispose();
      // A connected canvas may be reused by a React effect update.
      if (!canvas.isConnected) renderer.forceContextLoss();
    },
  };
}
