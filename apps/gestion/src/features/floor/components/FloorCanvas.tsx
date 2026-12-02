'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FloorArea } from '../types';
import type { Table } from '@/types/domain';

export default function FloorCanvas({
  area,
  tables,
  onSelect,
}: {
  area: FloorArea;
  tables: Table[];
  onSelect: (id: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selected = useRef(onSelect);
  const commands = useRef<{
    zoom: (factor: number) => void;
    reset: () => void;
  }>({ zoom: () => {}, reset: () => {} });
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    selected.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    let dispose = () => {};
    // Initialize after layout so the canvas has its actual responsive dimensions.
    const timer = window.setTimeout(() => {
      const element = canvas.current;
      if (!element) return;
      const context = element.getContext('webgl2');
      if (!context) {
        setError(
          'WebGL 2 no está disponible. Usa la lista de mesas para consultar y operar.',
        );
        return;
      }
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: element,
          context,
          antialias: true,
        });
      } catch {
        setError(
          'No se pudo iniciar el visor. La lista de mesas sigue disponible.',
        );
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#edf1eb');
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
      camera.up.set(0, 0, -1);
      camera.position.set(area.width / 2, 40, area.depth / 2);
      camera.lookAt(area.width / 2, 0, area.depth / 2);
      const meshes: THREE.Mesh[] = [];
      const sprites: THREE.Sprite[] = [];
      const colors: Record<string, string> = {
        free: '#b5d8be',
        occupied: '#f0d194',
        ordered: '#c9c3ee',
        waiting: '#eeb2ab',
        bill: '#afc8eb',
      };
      for (const placement of area.tables) {
        const table = tables.find((row) => row.id === placement.tableId);
        if (!table) continue;
        const geometry =
          placement.shape === 'round'
            ? new THREE.CylinderGeometry(
                placement.width / 2,
                placement.width / 2,
                0.1,
                32,
              )
            : new THREE.BoxGeometry(placement.width, 0.1, placement.depth);
        const mesh = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({
            color: colors[table.status] || '#d4d8d1',
          }),
        );
        mesh.position.set(placement.x, 0.1, placement.z);
        mesh.rotation.y = -THREE.MathUtils.degToRad(placement.rotation);
        mesh.userData.tableId = table.id;
        scene.add(mesh);
        meshes.push(mesh);
        const labelCanvas = document.createElement('canvas');
        labelCanvas.width = 480;
        labelCanvas.height = 96;
        const label = labelCanvas.getContext('2d');
        if (label) {
          label.fillStyle = '#17261d';
          label.font = 'bold 40px system-ui';
          label.textAlign = 'center';
          label.textBaseline = 'middle';
          label.fillText(table.label.slice(0, 28), 240, 48, 460);
          const texture = new THREE.CanvasTexture(labelCanvas);
          const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: texture, depthTest: false }),
          );
          sprite.position.set(placement.x, 0.3, placement.z);
          sprite.scale.set(2.4, 0.45, 1);
          scene.add(sprite);
          sprites.push(sprite);
        }
      }
      const draw = () => {
        const worldPerPixel =
          (camera.top - camera.bottom) /
          (camera.zoom * Math.max(1, element.clientHeight));
        for (const sprite of sprites)
          sprite.scale.set(200 * worldPerPixel, 40 * worldPerPixel, 1);
        renderer.render(scene, camera);
      };
      const resize = () => {
        const width = Math.max(1, element.clientWidth);
        const height = Math.max(1, element.clientHeight);
        const aspect = width / height;
        const span = Math.max(area.depth + 2, (area.width + 2) / aspect);
        camera.left = (-span * aspect) / 2;
        camera.right = (span * aspect) / 2;
        camera.top = span / 2;
        camera.bottom = -span / 2;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
        draw();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(element);
      const raycaster = new THREE.Raycaster();
      let down = { x: 0, y: 0 };
      const pointerDown = (event: PointerEvent) => {
        down = { x: event.clientX, y: event.clientY };
      };
      const pointerUp = (event: PointerEvent) => {
        if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8)
          return;
        const rect = element.getBoundingClientRect();
        raycaster.setFromCamera(
          new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            (-(event.clientY - rect.top) / rect.height) * 2 + 1,
          ),
          camera,
        );
        const hit = raycaster.intersectObjects(meshes)[0];
        if (hit) selected.current(String(hit.object.userData.tableId));
      };
      const lost = (event: Event) => {
        event.preventDefault();
        setError(
          'Se perdió el contexto gráfico. Usa la lista de mesas o vuelve a abrir el plano.',
        );
      };
      element.addEventListener('pointerdown', pointerDown);
      element.addEventListener('pointerup', pointerUp);
      element.addEventListener('webglcontextlost', lost);
      commands.current = {
        zoom: (factor) => {
          camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, 0.5, 4);
          camera.updateProjectionMatrix();
          draw();
        },
        reset: () => {
          camera.zoom = 1;
          resize();
        },
      };
      resize();
      setError('');
      setReady(true);
      dispose = () => {
        observer.disconnect();
        element.removeEventListener('pointerdown', pointerDown);
        element.removeEventListener('pointerup', pointerUp);
        element.removeEventListener('webglcontextlost', lost);
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
            if (object instanceof THREE.Mesh) object.geometry.dispose();
            for (const material of Array.isArray(object.material)
              ? object.material
              : [object.material]) {
              if ('map' in material && material.map instanceof THREE.Texture)
                material.map.dispose();
              material.dispose();
            }
          }
        });
        renderer.dispose();
        renderer.forceContextLoss();
      };
    }, 0);
    return () => {
      window.clearTimeout(timer);
      dispose();
    };
  }, [area, tables]);

  return (
    <div className="floor-viewport">
      {error ? (
        <p className="note" role="status">
          {error}
        </p>
      ) : (
        <>
          <div className="actions" aria-label="Controles del plano">
            <button
              className="secondary"
              onClick={() => commands.current.zoom(1.2)}
            >
              Acercar plano
            </button>
            <button
              className="secondary"
              onClick={() => commands.current.zoom(1 / 1.2)}
            >
              Alejar plano
            </button>
            <button
              className="secondary"
              onClick={() => commands.current.reset()}
            >
              Centrar plano
            </button>
          </div>
          <p className="floor-help">
            Vista superior de {area.name}. Pulsa una mesa para consultar su
            ficha. También puedes usar la lista con teclado.
          </p>
        </>
      )}
      <canvas
        ref={canvas}
        className="floor-canvas"
        aria-label={'Plano superior de ' + area.name}
        role="img"
        data-ready={ready}
        hidden={!!error}
      />
    </div>
  );
}
