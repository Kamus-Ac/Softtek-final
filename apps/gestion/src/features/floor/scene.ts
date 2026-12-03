import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FloorArea, FloorTable } from './types';
import type { Table } from '@/types/domain';
import { elapsed } from './elapsed';
import { buildDiorama, tableColors } from './diorama';
import { serviceSignal, type ServiceSignal } from './service-signals';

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
  thresholdSeconds = 120,
}: {
  canvas: HTMLCanvasElement;
  area: FloorArea;
  tables: Table[];
  operations: FloorTable[];
  mode: '2d' | '3d';
  onSelect: (id: string) => void;
  onLost: () => void;
  thresholdSeconds?: number;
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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = mode === '3d';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e9eeeb');
  const is3D = mode === '3d';
  const camera = is3D
    ? new THREE.PerspectiveCamera(45, 1, 0.1, 1000)
    : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const span = Math.max(area.width, area.depth);
  const center = new THREE.Vector3(area.width / 2, 0, area.depth / 2);
  const fitDistance = (aspect: number) => {
    const halfFov = THREE.MathUtils.degToRad(45 / 2);
    const direction = new THREE.Vector3(0.6, 1.1, 0.8).normalize();
    const right = new THREE.Vector3()
      .crossVectors(camera.up, direction)
      .normalize();
    const vertical = new THREE.Vector3()
      .crossVectors(direction, right)
      .normalize();
    let distance = 0;
    // Fit projected bounds rather than a bounding sphere: retain room for chairs
    // and labels without leaving most of a wide viewport empty.
    for (const x of [-area.width / 2 - 0.6, area.width / 2 + 0.6])
      for (const z of [-area.depth / 2 - 0.6, area.depth / 2 + 0.6])
        for (const y of [-0.35, 1.8]) {
          const point = new THREE.Vector3(x, y, z);
          const towardCamera = point.dot(direction);
          distance = Math.max(
            distance,
            towardCamera +
              Math.abs(point.dot(right)) / (Math.tan(halfFov) * aspect),
            towardCamera + Math.abs(point.dot(vertical)) / Math.tan(halfFov),
          );
        }
    return distance * 1.05;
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
    scene.add(new THREE.HemisphereLight('#fff8e9', '#758d7e', 1.7));
    const sun = new THREE.DirectionalLight('#fff4df', 3);
    sun.position.set(center.x + span * 0.5, span * 1.4, center.z + span * 0.75);
    sun.target.position.copy(center);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -span;
    sun.shadow.camera.right = sun.shadow.camera.top = span;
    sun.shadow.camera.near = 0.1;
    sun.shadow.camera.far = span * 5 + 20;
    sun.shadow.normalBias = 0.03;
    sun.shadow.bias = -0.0003;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(span * 5, span * 5),
      new THREE.ShadowMaterial({ opacity: 0.14 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, -0.345, center.z);
    ground.receiveShadow = true;
    scene.add(ground);
  }
  const meshes: THREE.Mesh[] = [];
  const labelRows: {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    context: CanvasRenderingContext2D;
    table: Table;
    operation?: FloorTable;
    signal: ServiceSignal;
  }[] = [];
  const colors = tableColors;
  let detailedId = '';
  let lastNow = NaN;
  let labelsEnabled = true;
  const diorama = is3D ? buildDiorama(scene, area, tables, operations) : null;
  if (diorama) meshes.push(...diorama.hits);
  const placements = area.tables.filter((placement) =>
    tables.some((table) => table.id === placement.tableId),
  );
  const markers =
    is3D && placements.length
      ? new THREE.InstancedMesh(
          new THREE.RingGeometry(0.48, 0.53, 32).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
          placements.length,
        )
      : null;
  if (markers) {
    const pose = new THREE.Object3D();
    placements.forEach((placement, index) => {
      pose.position.set(placement.x, 0.005, placement.z);
      pose.scale.set(placement.width + 1.8, 1, placement.depth + 1.8);
      pose.updateMatrix();
      markers.setMatrixAt(index, pose.matrix);
    });
    markers.instanceMatrix.needsUpdate = true;
    scene.add(markers);
  }
  canvas.dataset.guestFigures = String(diorama?.guests || 0);
  canvas.dataset.chairFigures = String(diorama?.chairs || 0);
  canvas.dataset.sceneStyle = is3D ? 'restaurant-diorama' : 'orthographic';
  for (const placement of area.tables) {
    const table = tables.find((row) => row.id === placement.tableId);
    if (!table) continue;
    const operation = operations.find((row) => row.id === table.id);
    const color =
      operation?.availability !== 'ready' && operation?.availability
        ? '#b3b7b2'
        : colors[table.status] || '#d4d8d1';
    if (!is3D) {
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
        new THREE.MeshBasicMaterial({ color }),
      );
      mesh.position.set(placement.x, 0.1, placement.z);
      mesh.rotation.y = -THREE.MathUtils.degToRad(placement.rotation);
      mesh.userData.tableId = table.id;
      meshes.push(mesh);
      scene.add(mesh);
    }
    const image = document.createElement('canvas');
    image.width = is3D ? 512 : 480;
    image.height = is3D ? 256 : 96;
    const ctx = image.getContext('2d');
    if (ctx) {
      const texture = new THREE.CanvasTexture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      sprite.position.set(placement.x, is3D ? 2.5 : 0.3, placement.z);
      scene.add(sprite);
      labelRows.push({
        sprite,
        texture,
        context: ctx,
        table,
        operation,
        signal: serviceSignal(operation || table, NaN, thresholdSeconds),
      });
    }
  }
  const draw = () => {
    const occupiedLabels: {
      x: number;
      y: number;
      width: number;
      height: number;
    }[] = [];
    // Selected bubble wins; then preserve the most actionable labels.
    const rows = [...labelRows].sort(
      (a, b) =>
        Number(b.table.id === detailedId) - Number(a.table.id === detailedId) ||
        a.signal.priority - b.signal.priority,
    );
    for (const { sprite, table } of rows) {
      const detail = is3D && table.id === detailedId;
      const width = detail
        ? Math.min(256, canvas.clientWidth - 24)
        : is3D
          ? 168
          : 144;
      const height = detail ? width / 2 : is3D ? 63 : 36;
      const worldPerPixel =
        camera instanceof THREE.OrthographicCamera
          ? (camera.top - camera.bottom) /
            (camera.zoom * Math.max(1, canvas.clientHeight))
          : (2 *
              Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
              camera.position.distanceTo(sprite.position)) /
            Math.max(1, canvas.clientHeight);
      sprite.scale.set(width * worldPerPixel, height * worldPerPixel, 1);
      const point = sprite.position.clone().project(camera);
      const rect = {
        x: ((point.x + 1) * canvas.clientWidth) / 2 - width / 2,
        y: ((1 - point.y) * canvas.clientHeight) / 2 - height / 2,
        width,
        height,
      };
      const collision =
        is3D &&
        !detail &&
        occupiedLabels.some(
          (row) =>
            rect.x < row.x + row.width &&
            rect.x + rect.width > row.x &&
            rect.y < row.y + row.height &&
            rect.y + rect.height > row.y,
        );
      sprite.visible =
        labelsEnabled && !collision && point.z >= -1 && point.z <= 1;
      if (sprite.visible) occupiedLabels.push(rect);
    }
    renderer.render(scene, camera);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.cameraPosition = camera.position.toArray().join(',');
  };
  const updateTime = (now: number) => {
    lastNow = now;
    for (const row of labelRows) {
      const { context: ctx, table, operation } = row;
      row.signal = serviceSignal(operation || table, now, thresholdSeconds);
      const detail = is3D && table.id === detailedId;
      const width = detail || is3D ? 512 : 480;
      const height = detail ? 256 : is3D ? 192 : 120;
      if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
        row.texture.dispose();
        ctx.canvas.width = width;
        ctx.canvas.height = height;
      }
      row.sprite.position.y = is3D ? (detail ? 2.5 : 1.8) : 0.3;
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
        const status = row.signal.label;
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
      } else if (is3D) {
        ctx.fillStyle = '#fffffffa';
        ctx.beginPath();
        ctx.roundRect(8, 8, 496, 176, 25);
        ctx.fill();
        ctx.strokeStyle = row.signal.color;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = '#213c31';
        ctx.font = '700 46px system-ui';
        ctx.fillText(table.label.slice(0, 24), 256, 45, 468);
        ctx.font = '600 34px system-ui';
        const prefix =
          row.signal.kind === 'urgent'
            ? '! '
            : row.signal.kind === 'ready'
              ? '✓ '
              : '';
        ctx.fillText(prefix + row.signal.label, 256, 102, 472);
        ctx.font = '30px system-ui';
        ctx.fillStyle = '#52665b';
        const time = row.signal.anchor ? elapsed(row.signal.anchor, now) : '';
        ctx.fillText(
          row.signal.kind === 'dining' || row.signal.kind === 'finishing'
            ? 'Personal · ' + time
            : row.signal.kind === 'free'
              ? 'Lista para recibir'
              : row.signal.kind === 'ready'
                ? time + ' · listo'
                : row.signal.kind === 'pending'
                  ? time + ' · desde pedido'
                  : time || 'Ver ficha',
          256,
          151,
          472,
        );
      } else {
        ctx.fillStyle = '#17261d';
        ctx.font = '600 52px system-ui';
        if (is3D) {
          const pillWidth = Math.min(
            456,
            ctx.measureText(table.label.slice(0, 24)).width + 64,
          );
          ctx.fillStyle = '#fffffff0';
          ctx.beginPath();
          ctx.roundRect(240 - pillWidth / 2, 14, pillWidth, 92, 28);
          ctx.fill();
          ctx.fillStyle = '#234438';
        }
        ctx.fillText(table.label.slice(0, 24), 240, 60, 416);
      }
      row.texture.needsUpdate = true;
    }
    if (markers) {
      placements.forEach((placement, index) => {
        const table =
          operations.find((row) => row.id === placement.tableId) ||
          tables.find((row) => row.id === placement.tableId)!;
        markers.setColorAt(
          index,
          new THREE.Color(serviceSignal(table, now, thresholdSeconds).color),
        );
      });
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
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
    if (hit) {
      const id =
        hit.instanceId === undefined
          ? hit.object.userData.tableId
          : hit.object.userData.tableIds?.[hit.instanceId];
      if (id) onSelect(String(id));
    }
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
      labelsEnabled = visible;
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
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse((object) => {
        if (object instanceof THREE.DirectionalLight) object.shadow.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          if (object instanceof THREE.Mesh) geometries.add(object.geometry);
          if (object instanceof THREE.InstancedMesh) object.dispose();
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
