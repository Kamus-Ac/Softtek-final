import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FloorArea, FloorTable } from './types';
import type { Table } from '@/types/domain';
import { elapsed } from './elapsed';
import { buildDiorama } from './diorama';
import { occupancy, type Occupancy } from './occupancy';
import { serviceSignal, type ServiceSignal } from './service-signals';
import { createServiceProps } from './service-props';
import { overlaps, type BadgeRect } from './service-badges';

export interface FloorScene {
  zoom: (factor: number) => void;
  reset: () => void;
  labels: (visible: boolean) => void;
  time: (now: number) => void;
  detail: (tableId: string) => void;
  motion: (enabled: boolean) => void;
  /** Cámara actual, para conservarla al reconstruir la escena. */
  camera: () => FloorCamera;
  dispose: () => void;
}

export interface FloorCamera {
  position: [number, number, number];
  target: [number, number, number];
  zoom: number;
}

const NO_IDS: readonly string[] = [];

export function createFloorScene({
  canvas,
  area,
  tables,
  operations,
  mode,
  onSelect,
  onLost,
  thresholdSeconds = 120,
  occupancyOf = occupancy,
  serviceProps = true,
  initialCamera,
  highlightTableId = '',
  highlightColor = '#6792ff',
  blockedTableIds = NO_IDS,
  blockedColor = '#e03131',
}: {
  canvas: HTMLCanvasElement;
  area: FloorArea;
  tables: Table[];
  operations: FloorTable[];
  mode: '2d' | '3d';
  onSelect: (id: string) => void;
  onLost: () => void;
  thresholdSeconds?: number;
  /**
   * Color y texto de cada mesa. Gestión usa la ocupación operativa; Zomak-Go
   * pasa su propio estado público (libre, tu mesa, no disponible...).
   */
  occupancyOf?: (table: Table, operation?: FloorTable) => Occupancy;
  /** Pictogramas de servicio (cocina, cuenta...). Solo para el personal. */
  serviceProps?: boolean;
  initialCamera?: FloorCamera | null;
  /** Mesa destacada con anillo pulsante y marcador (p. ej. «Tu mesa»). */
  highlightTableId?: string;
  highlightColor?: string;
  /** Mesas que no se pueden elegir: se cubren con una capa translúcida. */
  blockedTableIds?: readonly string[];
  blockedColor?: string;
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
  if (initialCamera) {
    camera.position.fromArray(initialCamera.position);
    camera.zoom = initialCamera.zoom;
    camera.lookAt(new THREE.Vector3().fromArray(initialCamera.target));
  }
  const controls = is3D ? new OrbitControls(camera, canvas) : undefined;
  if (controls) {
    controls.target.copy(
      initialCamera
        ? new THREE.Vector3().fromArray(initialCamera.target)
        : center,
    );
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
  const meshes: (THREE.Mesh | THREE.Sprite)[] = [];
  const labelRows: {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    context: CanvasRenderingContext2D;
    table: Table;
    operation?: FloorTable;
    signal: ServiceSignal;
  }[] = [];
  let detailedId = '';
  let lastNow = NaN;
  let labelsEnabled = true;
  const diorama = is3D
    ? buildDiorama(scene, area, tables, operations, occupancyOf)
    : null;
  if (diorama) meshes.push(...diorama.hits);
  const props =
    is3D && serviceProps
      ? createServiceProps(scene, area, tables, operations, thresholdSeconds)
      : null;
  if (props) meshes.push(...props.glyphs);
  canvas.dataset.plateFigures = String(props?.stats.plates || 0);
  canvas.dataset.foodFigures = String(props?.stats.food || 0);
  canvas.dataset.dirtyFigures = String(props?.stats.dirty || 0);
  canvas.dataset.waitingPlaces = String(props?.stats.waiting || 0);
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
  const highlight = createHighlight(
    scene,
    area.tables.find(
      (row) =>
        row.tableId === highlightTableId &&
        tables.some((table) => table.id === row.tableId),
    ),
    highlightColor,
    is3D,
  );
  canvas.dataset.highlightTable = highlight ? highlightTableId : '';
  const blockedPlacements = area.tables.filter(
    (row) =>
      blockedTableIds.includes(row.tableId) &&
      tables.some((table) => table.id === row.tableId),
  );
  for (const placement of blockedPlacements)
    createBlockedLayer(scene, placement, blockedColor, is3D);
  canvas.dataset.blockedTables = String(blockedPlacements.length);
  canvas.dataset.guestFigures = String(diorama?.guests || 0);
  canvas.dataset.chairFigures = String(diorama?.chairs || 0);
  canvas.dataset.sceneStyle = is3D ? 'restaurant-diorama' : 'orthographic';
  for (const placement of area.tables) {
    const table = tables.find((row) => row.id === placement.tableId);
    if (!table) continue;
    const operation = operations.find((row) => row.id === table.id);
    // Mismo color de ocupación que la maqueta 3D y la lista.
    const color = occupancyOf(table, operation).color;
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
      // En 2D la etiqueta va debajo de la mesa para no tapar su color.
      sprite.position.set(
        placement.x,
        is3D ? 2.5 : 0.3,
        is3D
          ? placement.z
          : placement.z + Math.max(placement.width, placement.depth) / 2 + 0.3,
      );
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
    const selected = labelRows.find((row) => row.table.id === detailedId);
    const reserved: BadgeRect[] = [];
    if (is3D && selected && labelsEnabled) {
      const width = Math.min(256, canvas.clientWidth - 24);
      const point = selected.sprite.position.clone().project(camera);
      reserved.push({
        x: ((point.x + 1) * canvas.clientWidth) / 2 - width / 2,
        y: ((1 - point.y) * canvas.clientHeight) / 2 - width / 4,
        width,
        height: width / 2,
      });
    }
    const badges =
      props?.fit(
        camera,
        canvas.clientWidth,
        canvas.clientHeight,
        labelsEnabled,
        detailedId,
        reserved,
      ) || [];
    const occupiedLabels: BadgeRect[] = [...badges];
    canvas.dataset.signalBadges = JSON.stringify(badges);
    canvas.dataset.visibleSignals = String(badges.length);
    canvas.dataset.totalSignals = String(props?.glyphs.length || 0);
    // Selected bubble wins; then preserve the most actionable labels.
    const rows = [...labelRows].sort(
      (a, b) =>
        Number(b.table.id === detailedId) - Number(a.table.id === detailedId) ||
        a.signal.priority - b.signal.priority,
    );
    for (const { sprite, table } of rows) {
      const detail = is3D && table.id === detailedId;
      // Non-free tables have their name inside the pictogram, never behind it.
      if (
        !detail &&
        props?.glyphs.some((glyph) => glyph.userData.tableId === table.id)
      ) {
        sprite.visible = false;
        continue;
      }
      const width = detail
        ? Math.min(256, canvas.clientWidth - 24)
        : is3D
          ? 108
          : 168;
      const height = detail ? width / 2 : is3D ? 27 : 42;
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
        is3D && !detail && occupiedLabels.some((row) => overlaps(rect, row));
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
      const height = detail ? 256 : is3D ? 128 : 120;
      if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
        row.texture.dispose();
        ctx.canvas.width = width;
        ctx.canvas.height = height;
      }
      row.sprite.position.y = is3D ? (detail ? 2.5 : 1.45) : 0.3;
      row.sprite.renderOrder = detail ? 12 : 9;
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
        const state = occupancyOf(table, operation);
        ctx.fillText(
          state.kind === 'reserved'
            ? state.label.replace('Reserva próxima', 'Reserva')
            : table.status === 'free'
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
        ctx.fillStyle = '#ffffffed';
        ctx.beginPath();
        ctx.roundRect(8, 8, 496, 112, 32);
        ctx.fill();
        ctx.fillStyle = '#213c31';
        ctx.font = '700 68px system-ui';
        ctx.fillText(table.label.slice(0, 24), 256, 64, 476);
      } else {
        const state = occupancyOf(table, operation);
        ctx.fillStyle = '#ffffffe6';
        ctx.beginPath();
        ctx.roundRect(24, 6, 432, 108, 22);
        ctx.fill();
        ctx.fillStyle = '#17261d';
        ctx.font = '600 46px system-ui';
        ctx.fillText(table.label.slice(0, 24), 240, 40, 416);
        ctx.fillStyle = state.color;
        ctx.beginPath();
        ctx.arc(64, 88, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#33443a';
        ctx.font = '500 32px system-ui';
        ctx.fillText(state.short, 250, 88, 360);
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
          new THREE.Color(
            props
              ? serviceSignal(table, now, thresholdSeconds).color
              : occupancyOf(
                  table,
                  operations.find((row) => row.id === table.id),
                ).color,
          ),
        );
      });
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
    }
    props?.time(now);
    draw();
    canvas.dataset.detailTable = detailedId;
  };
  let motionRequested = false,
    onScreen = true,
    disposed = false,
    contextLost = false;
  let animationFrame = 0,
    lastFrame = 0,
    frames = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const animateFrame = (time: number) => {
    animationFrame = 0;
    if (disposed || contextLost) return;
    if (time - lastFrame >= 1000 / 24) {
      lastFrame = time;
      props?.animate(time / 1000, true);
      highlight?.animate(time / 1000);
      draw();
      canvas.dataset.animationFrames = String(++frames);
    }
    animationFrame = window.requestAnimationFrame(animateFrame);
  };
  const syncMotion = () => {
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    const enabled =
      motionRequested &&
      !reduceMotion.matches &&
      onScreen &&
      document.visibilityState === 'visible' &&
      !contextLost &&
      !disposed &&
      (!!props?.hasMotion || !!highlight);
    canvas.dataset.motion = reduceMotion.matches
      ? 'reduced'
      : !motionRequested
        ? 'paused'
        : !onScreen || document.visibilityState !== 'visible'
          ? 'hidden'
          : enabled
            ? 'running'
            : 'paused';
    if (enabled) animationFrame = window.requestAnimationFrame(animateFrame);
    else if (!disposed && !contextLost) {
      props?.animate(0, false);
      highlight?.animate(NaN);
      draw();
    }
  };
  const intersection = new IntersectionObserver((entries) => {
    onScreen = entries[0]?.isIntersecting ?? false;
    syncMotion();
  });
  intersection.observe(canvas);
  document.addEventListener('visibilitychange', syncMotion);
  reduceMotion.addEventListener('change', syncMotion);
  canvas.dataset.animationFrames = '0';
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
    // A billboard drawn above the scene must also win hit testing.
    const hit =
      raycaster.intersectObjects(
        (props?.glyphs || []).filter((mesh) => mesh.visible),
      )[0] ||
      raycaster.intersectObjects(meshes.filter((mesh) => mesh.visible))[0];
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
    contextLost = true;
    syncMotion();
    onLost();
  };
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('webglcontextlost', lost);
  resize();
  updateTime(NaN);
  return {
    motion: (enabled) => {
      motionRequested = enabled;
      syncMotion();
    },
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
    camera: () => ({
      position: camera.position.toArray() as [number, number, number],
      target: (controls?.target || center).toArray() as [
        number,
        number,
        number,
      ],
      zoom: camera.zoom,
    }),
    detail: (id) => {
      detailedId = id;
      const placement = area.tables.find((row) => row.tableId === id);
      if (controls && placement) {
        const target = new THREE.Vector3(placement.x, 0, placement.z);
        camera.position.add(target.clone().sub(controls.target));
        const direction = camera.position.clone().sub(target);
        direction.setLength(Math.min(direction.length(), 9));
        camera.position.copy(target).add(direction);
        controls.target.copy(target);
        controls.update();
      }
      updateTime(lastNow);
    },
    dispose: () => {
      disposed = true;
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      intersection.disconnect();
      document.removeEventListener('visibilitychange', syncMotion);
      reduceMotion.removeEventListener('change', syncMotion);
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
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.Sprite ||
          object instanceof THREE.Line
        ) {
          if (object instanceof THREE.Mesh || object instanceof THREE.Line)
            geometries.add(object.geometry);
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

/**
 * Resalta una mesa: anillo en el piso que pulsa y, en 3D, un halo de luz y un
 * marcador flotante sobre ella. Sin movimiento, queda fijo y bien visible.
 */
function createHighlight(
  scene: THREE.Scene,
  placement: FloorArea['tables'][number] | undefined,
  color: string,
  is3D: boolean,
) {
  if (!placement) return null;
  const group = new THREE.Group();
  group.name = 'table-highlight';
  group.position.set(placement.x, 0, placement.z);
  group.rotation.y = -THREE.MathUtils.degToRad(placement.rotation);
  const flat = (geometry: THREE.BufferGeometry, opacity: number) =>
    new THREE.Mesh(
      geometry.rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  const sx = placement.width / 2 + (is3D ? 0.75 : 0.35);
  const sz = placement.depth / 2 + (is3D ? 0.75 : 0.35);
  const ring = flat(new THREE.RingGeometry(0.86, 1, 48), 0.95);
  ring.scale.set(sx, 1, sz);
  ring.position.y = is3D ? 0.02 : 0.05;
  const glow = flat(new THREE.CircleGeometry(1, 48), is3D ? 0.28 : 0.22);
  glow.scale.set(sx, 1, sz);
  glow.position.y = is3D ? 0.015 : 0.04;
  ring.renderOrder = glow.renderOrder = 2;
  group.add(glow, ring);
  let pin: THREE.Group | null = null;
  if (is3D) {
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    pin = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 24), material);
    cone.rotation.x = Math.PI;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 20, 14),
      material,
    );
    head.position.y = 0.42;
    pin.add(cone, head);
    pin.position.y = 2.55;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(
        Math.min(sx, sz) * 0.55,
        Math.min(sx, sz) * 0.8,
        1.9,
        32,
        1,
        true,
      ),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    beam.position.y = 0.95;
    group.add(pin, beam);
  }
  scene.add(group);
  return {
    animate: (seconds: number) => {
      const still = !Number.isFinite(seconds);
      const wave = still ? 0 : Math.sin(seconds * 3.2);
      const pulse = 1 + (0.12 * (wave + 1)) / 2;
      ring.scale.set(sx * pulse, 1, sz * pulse);
      (glow.material as THREE.MeshBasicMaterial).opacity =
        (is3D ? 0.28 : 0.22) * (still ? 1 : 0.6 + 0.4 * (1 - (wave + 1) / 2));
      if (pin) pin.position.y = 2.55 + (still ? 0 : 0.15 * wave);
    },
  };
}

/**
 * Capa roja translúcida sobre una mesa que no se puede elegir: en 2D cubre la
 * mesa con un borde; en 3D, un volumen que envuelve mesa y sillas.
 */
function createBlockedLayer(
  scene: THREE.Scene,
  placement: FloorArea['tables'][number],
  color: string,
  is3D: boolean,
) {
  const group = new THREE.Group();
  group.name = 'table-blocked';
  group.position.set(placement.x, 0, placement.z);
  group.rotation.y = -THREE.MathUtils.degToRad(placement.rotation);
  const material = (opacity: number) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  const round = placement.shape === 'round';
  const pad = is3D ? 0.55 : 0.12;
  const w = placement.width + pad * 2;
  const d = placement.depth + pad * 2;
  if (is3D) {
    const volume = new THREE.Mesh(
      round
        ? new THREE.CylinderGeometry(0.5, 0.5, 1.15, 40)
        : new THREE.BoxGeometry(1, 1.15, 1),
      material(0.22),
    );
    volume.scale.set(w, 1, d);
    volume.position.y = 0.58;
    volume.renderOrder = 3;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(volume.geometry, 30),
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    );
    edges.scale.copy(volume.scale);
    edges.position.copy(volume.position);
    group.add(volume, edges);
  } else {
    const cover = new THREE.Mesh(
      round
        ? new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2)
        : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      material(0.45),
    );
    cover.scale.set(w, 1, d);
    cover.position.y = 0.2;
    const border = new THREE.Mesh(
      round
        ? new THREE.RingGeometry(0.46, 0.5, 40).rotateX(-Math.PI / 2)
        : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      material(round ? 0.95 : 0),
    );
    border.scale.copy(cover.scale);
    border.position.y = 0.21;
    group.add(cover, border);
    if (!round) {
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(
          new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
        ),
        new THREE.LineBasicMaterial({ color, toneMapped: false }),
      );
      line.position.y = 0.22;
      group.add(line);
    }
  }
  scene.add(group);
}
