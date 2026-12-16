import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { Box, Download, Eye, Grid3x3, RotateCw, X } from 'lucide-react';

interface OakTreeObjModalProps {
  onClose: () => void;
}

interface ModelStats {
  triangles: number;
  vertices: number;
  groups: number;
}

export function OakTreeObjModal({ onClose }: OakTreeObjModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Group | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [downloading, setDownloading] = useState<'obj' | 'mtl' | null>(null);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    if (!modelRef.current) return;
    modelRef.current.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      }
    });
  }, [wireframe]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f7f8fa');

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0.3, 3.3, 10.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0.05, 3.25, 0);
    controls.minDistance = 2.6;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.9;
    controls.update();
    controlsRef.current = controls;

    // Clean sunlit studio lighting matching the reference oak photo
    const hemi = new THREE.HemisphereLight(0xf6fbff, 0xd8dfd0, 1.15);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff9ea, 2.35);
    sun.position.set(-5.8, 10.8, 6.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 32;
    sun.shadow.camera.left = -5.5;
    sun.shadow.camera.right = 5.5;
    sun.shadow.camera.top = 7.5;
    sun.shadow.camera.bottom = -2.5;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xe6f2ff, 0.72);
    rim.position.set(6.5, 5.5, -5.5);
    scene.add(rim);

    // Subtle soft ground shadow receiver (matches crisp white backdrop with soft oak shadow)
    const groundGeo = new THREE.PlaneGeometry(24, 24);
    const groundMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    // Subtle circular studio pedestal ring
    const ringGeo = new THREE.RingGeometry(1.75, 1.79, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xdbe2ea,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);

    const mtlLoader = new MTLLoader();
    mtlLoader.setPath('/models/');
    mtlLoader.load(
      'oak-tree.mtl',
      (materials) => {
        if (disposed) return;
        materials.preload();

        const objLoader = new OBJLoader();
        objLoader.setMaterials(materials);
        objLoader.setPath('/models/');
        objLoader.load(
          'oak-tree.obj',
          (obj) => {
            if (disposed) return;
            let triCount = 0;
            let vertCount = 0;
            let groupCount = 0;

            obj.traverse((child) => {
              if (!(child instanceof THREE.Mesh)) return;
              groupCount++;
              const pos = child.geometry.attributes.position;
              if (pos) {
                vertCount += pos.count;
                triCount += Math.round(pos.count / 3);
              }

              const srcMat = Array.isArray(child.material)
                ? child.material[0]
                : child.material;
              const isLeaf = child.name.includes('Foliage');
              const baseColor =
                srcMat && 'color' in srcMat
                  ? (srcMat as THREE.MeshPhongMaterial).color.clone()
                  : new THREE.Color(isLeaf ? 0x5c801e : 0x725e48);

              const pbrMat = new THREE.MeshStandardMaterial({
                color: baseColor,
                roughness: isLeaf ? 0.62 : 0.9,
                metalness: 0.0,
                side: isLeaf ? THREE.DoubleSide : THREE.FrontSide,
                wireframe,
              });
              child.material = pbrMat;
              child.castShadow = true;
              child.receiveShadow = true;
            });

            modelRef.current = obj;
            scene.add(obj);
            setStats({ triangles: triCount, vertices: vertCount, groups: groupCount });
            setLoading(false);
          },
          undefined,
          () => {
            if (!disposed) {
              setError('Gagal memuat file /models/oak-tree.obj');
              setLoading(false);
            }
          }
        );
      },
      undefined,
      () => {
        if (!disposed) {
          setError('Gagal memuat file /models/oak-tree.mtl');
          setLoading(false);
        }
      }
    );

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      controlsRef.current = null;
      modelRef.current = null;
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleDownload = useCallback(async (type: 'obj' | 'mtl') => {
    setDownloading(type);
    try {
      const filename = type === 'obj' ? 'oak-tree.obj' : 'oak-tree.mtl';
      const resp = await fetch(`/models/${filename}`);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setError(`Gagal mengunduh file ${type.toUpperCase()}`);
    } finally {
      setDownloading(null);
    }
  }, []);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5">
      <div className="relative flex h-full max-h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#071122] text-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#050d1d] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
              <Box className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-wide text-white sm:text-base">
                OAK TREE 3D MODEL <span className="text-emerald-400">.OBJ</span>
              </h2>
              <p className="text-[10px] text-slate-400">
                /models/oak-tree.obj · Siap impor ke Blender, Unity, Unreal & Three.js
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownload('obj')}
              disabled={downloading !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white shadow hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{downloading === 'obj' ? 'Mengunduh...' : 'Download .OBJ'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownload('mtl')}
              disabled={downloading !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.MTL</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Preview 3D"
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3D Viewport */}
        <div className="relative min-h-0 flex-1 bg-[#f7f8fa]">
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85 text-slate-800">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
              <span className="text-xs font-bold">Memuat objek 3D oak-tree.obj...</span>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/85 p-4 text-center text-sm font-bold text-rose-300">
              {error}
            </div>
          )}

          {/* Optional Reference Image PiP */}
          {showRef && (
            <div className="absolute top-3 left-3 w-36 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-lg sm:w-44">
              <div className="bg-slate-900/90 px-2 py-1 text-[10px] font-bold text-white">
                Gambar Referensi
              </div>
              <img
                src="/assets/aistudio/oak-tree-3d-model-9a7b392120_461ade4e.webp"
                alt="Referensi Pohon Oak"
                className="h-28 w-full object-contain bg-white sm:h-32"
              />
            </div>
          )}

          {/* Viewport Quick Controls */}
          <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold shadow cursor-pointer ${
                autoRotate
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-300 bg-white/95 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Putar</span>
            </button>
            <button
              type="button"
              onClick={() => setWireframe((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold shadow cursor-pointer ${
                wireframe
                  ? 'border-cyan-600 bg-cyan-600 text-white'
                  : 'border-slate-300 bg-white/95 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              <span>Mesh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRef((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold shadow cursor-pointer ${
                showRef
                  ? 'border-slate-800 bg-slate-800 text-white'
                  : 'border-slate-300 bg-white/95 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Referensi</span>
            </button>
          </div>
        </div>

        {/* Footer Info */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#050d1d] px-4 py-2 text-[11px] text-slate-300">
          <span>Geser untuk putar 360° · Scroll/Cubitan untuk zoom</span>
          {stats && (
            <span className="font-mono-tabular font-semibold text-emerald-300">
              {stats.triangles.toLocaleString('id-ID')} Segitiga · {stats.groups} Grup Mesh ·
              Material .MTL
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
