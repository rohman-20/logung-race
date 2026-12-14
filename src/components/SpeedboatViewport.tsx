import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  createSpeedboatTextures,
  SpeedboatTextureBundle,
} from '../engine/liveryTextures';
import { buildSpeedboatModel, SpeedboatAssembly } from '../engine/speedboatModel';
import {
  computeModelStats,
  downloadSpeedboatMTL,
  downloadSpeedboatOBJ,
  downloadSpeedboatZipBundle,
  ModelMeshStats,
  serializeSpeedboatToMTL,
  serializeSpeedboatToOBJ,
} from '../engine/objExporter';

export type CameraPresetId = 'hero' | 'side' | 'top' | 'stern' | 'cockpit';
export type ShadingMode = 'pbr' | 'clay' | 'wireframe';

export interface PartVisibilityItem {
  id: string;
  label: string;
  visible: boolean;
}

export interface SpeedboatViewportHandle {
  setCameraPreset: (preset: CameraPresetId) => void;
  downloadOBJ: () => number;
  downloadMTL: () => number;
  downloadZip: () => Promise<number>;
  getPreviewCode: () => { objSnippet: string; mtlText: string; totalObjLines: number };
}

interface SpeedboatViewportProps {
  shadingMode: ShadingMode;
  explodeFactor: number;
  showGrid: boolean;
  partVisibility: Record<string, boolean>;
  onModelReady: (stats: ModelMeshStats, parts: PartVisibilityItem[]) => void;
  onStatsChange: (stats: ModelMeshStats) => void;
}

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  // Matches the user's photo angle: low-angle starboard 3/4 bow view
  hero: { pos: [5.45, 1.62, 2.25], target: [0.0, 0.78, 0.02] },
  // Pure starboard elevation showing "SULTAN Muda" & "Blue Style" profile
  side: { pos: [6.4, 1.18, 0.05], target: [0.0, 0.78, 0.05] },
  // Top-down naval plan view showing foredeck, seats (empty!), and arch
  top: { pos: [0.02, 6.9, 0.15], target: [0.0, 0.65, 0.05] },
  // Stern 3/4 view highlighting Yamaha outboard motor & empty rear bench
  stern: { pos: [3.6, 1.75, -4.4], target: [0.0, 0.75, -0.55] },
  // Close-up cockpit interior view proving 100% passenger-free helm & sport seats
  cockpit: { pos: [1.85, 2.05, -0.95], target: [0.0, 0.72, 0.08] },
};

const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const SpeedboatViewport = forwardRef<
  SpeedboatViewportHandle,
  SpeedboatViewportProps
>(function SpeedboatViewport(
  { shadingMode, explodeFactor, showGrid, partVisibility, onModelReady, onStatsChange },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs bridging React props to the single stable Three.js engine instance
  const assemblyRef = useRef<SpeedboatAssembly | null>(null);
  const texturesRef = useRef<SpeedboatTextureBundle | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const setPresetRef = useRef<(preset: CameraPresetId) => void>(() => {});
  const explodeTargetRef = useRef<number>(explodeFactor);
  const explodeCurrentRef = useRef<number>(explodeFactor);
  const clayMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const wireMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const originalMatsRef = useRef<Map<THREE.Mesh, THREE.Material | THREE.Material[]>>(new Map());

  const onModelReadyRef = useRef(onModelReady);
  onModelReadyRef.current = onModelReady;
  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  useImperativeHandle(ref, () => ({
    setCameraPreset: (preset) => setPresetRef.current(preset),
    downloadOBJ: () => {
      if (!assemblyRef.current) return 0;
      return downloadSpeedboatOBJ(assemblyRef.current, false);
    },
    downloadMTL: () => {
      if (!assemblyRef.current || !texturesRef.current) return 0;
      return downloadSpeedboatMTL(assemblyRef.current, texturesRef.current);
    },
    downloadZip: async () => {
      if (!assemblyRef.current || !texturesRef.current) return 0;
      return downloadSpeedboatZipBundle(assemblyRef.current, texturesRef.current, false);
    },
    getPreviewCode: () => {
      if (!assemblyRef.current || !texturesRef.current) {
        return { objSnippet: '', mtlText: '', totalObjLines: 0 };
      }
      const fullObj = serializeSpeedboatToOBJ(assemblyRef.current, {
        mtlFilename: 'logung_speedboat.mtl',
        includeHiddenParts: false,
      });
      const lines = fullObj.split('\n');
      const mtlText = serializeSpeedboatToMTL(assemblyRef.current, texturesRef.current);
      return {
        objSnippet: lines.slice(0, 90).join('\n'),
        mtlText,
        totalObjLines: lines.length,
      };
    },
  }));

  // One-time WebGL & Scene initialization
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL tidak tersedia pada perangkat atau browser ini.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Konteks WebGL terputus. Memulihkan tampilan...');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRenderRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Scene + Studio Backdrop & Horizon Fog
    const bgHex = 0xe9eef4;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 13, 30);

    // Procedural Studio Environment Reflections (RoomEnvironment on all devices)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Perspective Camera
    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      100
    );
    const initialPreset = CAMERA_PRESETS.hero;
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.0;
    controls.maxDistance = 13.5;
    controls.maxPolarAngle = Math.PI * 0.492;
    controls.minPolarAngle = 0.08;
    controls.update();

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xebf4ff, 0xc3cedc, 0.95);
    hemiLight.position.set(0, 12, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.25);
    keyLight.position.set(6.5, 9.0, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    const shadowBound = 4.6;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fillLight.position.set(-6.0, 4.5, 3.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 1.15);
    rimLight.position.set(-3.5, 5.5, -7.5);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.4, 6.5, 1.8);
      softbox.position.set(2.8, 5.4, 1.2);
      softbox.lookAt(0, 0.7, 0);
      scene.add(softbox);
    }

    // Build Textures & 12-Component Speedboat Model
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createSpeedboatTextures(maxAniso);
    const assembly = buildSpeedboatModel(textures, isSoftwareGl);
    scene.add(assembly.root);
    assemblyRef.current = assembly;
    texturesRef.current = textures;

    // Cache original PBR materials for instant shading-mode toggling
    const origMap = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    assembly.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        origMap.set(obj, obj.material);
      }
    });
    originalMatsRef.current = origMap;

    const clayMat = new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x1459d1,
      wireframe: true,
    });
    clayMatRef.current = clayMat;
    wireMatRef.current = wireMat;

    // Studio Ground Plane, Contact Shadow & Architectural Meter Grid
    const shadowFloorGeo = new THREE.PlaneGeometry(36, 36);
    shadowFloorGeo.rotateX(-Math.PI / 2);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.position.y = 0.0;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const contactGeo = new THREE.PlaneGeometry(3.2, 6.6);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.position.set(0, 0.002, 0.02);
    scene.add(contactPlane);

    const grid = new THREE.GridHelper(22, 22, 0xb2c0d2, 0xd4dde8);
    grid.position.y = 0.001;
    scene.add(grid);
    gridRef.current = grid;

    // Report initial real stats & part list to UI
    const initialStats = computeModelStats(assembly, false);
    const initialParts: PartVisibilityItem[] = assembly.parts.map((p) => ({
      id: p.id,
      label: p.label,
      visible: true,
    }));
    onModelReadyRef.current(initialStats, initialParts);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================================
    // Coalesced On-Demand Rendering Loop + Smooth Damped Transitions
    // =========================================================================
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    let camTransitionActive = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;

        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsAnotherFrame = false;

        // Smooth camera preset glide (cancels on arrival or user drag)
        if (camTransitionActive) {
          if (isSoftwareGl) {
            camera.position.copy(_targetCamPos);
            controls.target.copy(_targetLookAt);
            camTransitionActive = false;
          } else {
            const lambda = 7.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, lambda, dt);

            if (
              camera.position.distanceTo(_targetCamPos) < 0.012 &&
              controls.target.distanceTo(_targetLookAt) < 0.008
            ) {
              camera.position.copy(_targetCamPos);
              controls.target.copy(_targetLookAt);
              camTransitionActive = false;
            } else {
              needsAnotherFrame = true;
            }
          }
        }

        // Smooth exploded assembly interpolation
        const expDiff = Math.abs(explodeCurrentRef.current - explodeTargetRef.current);
        if (expDiff > 0.001) {
          explodeCurrentRef.current = isSoftwareGl
            ? explodeTargetRef.current
            : THREE.MathUtils.damp(explodeCurrentRef.current, explodeTargetRef.current, 8.5, dt);
          const f = explodeCurrentRef.current;
          assembly.parts.forEach((p) => {
            p.group.position.copy(p.explodeOffset).multiplyScalar(f);
          });
          if (Math.abs(explodeCurrentRef.current - explodeTargetRef.current) > 0.001) {
            needsAnotherFrame = true;
          }
        }

        const controlsMoved = controls.update();
        if (controlsMoved && !isSoftwareGl) {
          needsAnotherFrame = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsAnotherFrame)) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;

    setPresetRef.current = (preset: CameraPresetId) => {
      const cfg = CAMERA_PRESETS[preset];
      _targetCamPos.set(...cfg.pos);
      _targetLookAt.set(...cfg.target);
      camTransitionActive = true;
      lastTime = performance.now();
      requestRender();
    };

    const onControlStart = () => {
      // Never fight user manual camera input
      camTransitionActive = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      assembly.dispose();
      clayMat.dispose();
      wireMat.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  // React to shading mode changes without tearing down WebGL
  useEffect(() => {
    const assembly = assemblyRef.current;
    const clayMat = clayMatRef.current;
    const wireMat = wireMatRef.current;
    if (!assembly || !clayMat || !wireMat) return;

    assembly.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (shadingMode === 'pbr') {
          const orig = originalMatsRef.current.get(obj);
          if (orig) obj.material = orig;
        } else if (shadingMode === 'clay') {
          obj.material = clayMat;
        } else {
          obj.material = wireMat;
        }
      }
    });
    requestRenderRef.current();
  }, [shadingMode]);

  // React to exploded view slider
  useEffect(() => {
    explodeTargetRef.current = explodeFactor;
    requestRenderRef.current();
  }, [explodeFactor]);

  // React to studio grid visibility
  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid;
      requestRenderRef.current();
    }
  }, [showGrid]);

  // React to component visibility toggles & recalculate live export stats
  useEffect(() => {
    const assembly = assemblyRef.current;
    if (!assembly) return;
    let changed = false;
    for (const part of assembly.parts) {
      const nextVis = partVisibility[part.id] ?? true;
      if (part.group.visible !== nextVis) {
        part.group.visible = nextVis;
        changed = true;
      }
    }
    if (changed) {
      onStatsChangeRef.current(computeModelStats(assembly, true));
      requestRenderRef.current();
    }
  }, [partVisibility]);

  return (
    <div className="relative w-full h-full bg-[#e9eef4] select-none">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#e9eef4] p-6 z-20">
          <div className="max-w-md rounded-xl border border-slate-300 bg-white p-6 text-center shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Tampilan 3D Tidak Tersedia</h2>
            <p className="mt-2 text-sm text-slate-600">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
});
