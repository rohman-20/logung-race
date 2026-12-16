import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';

export interface OakTreeLodGeometry {
  barkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
}

export interface OakTreeObjAssets {
  /** Normalized to height = 1.0m, grounded cleanly at y = 0 */
  lod0: OakTreeLodGeometry; // Hero shoreline & promenade (crisp close-up 3D oak)
  lod1: OakTreeLodGeometry; // Mid shoreline & lower hills
  lod2: OakTreeLodGeometry; // Far mountain ridges
  rawHeight: number;
  widthToHeight: number;
}

interface RawMeshChunk {
  name: string;
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
}

// Each sculpted 7-lobe oak leaf in /models/oak-tree.obj is exactly 18 triangles (54 vertices)
// with vertex 0 of every 54-vertex block anchored at the leaf petiole stem base.
const LEAF_VERT_STRIDE = 54;

/**
 * Merges multiple non-indexed OBJ mesh chunks into a single normalized BufferGeometry
 * with baked vertex colors from the .MTL materials.
 * For foliage chunks, supports stride-based leaf LOD decimation while scaling each kept
 * 3D lobed oak leaf cleanly around its petiole base so the silhouette stays 100% lush.
 */
function buildMergedNormalizedGeometry(
  chunks: RawMeshChunk[],
  invHeight: number,
  minY: number,
  leafStride = 1,
  leafScale = 1.0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  for (const chunk of chunks) {
    const posAttr = chunk.geometry.getAttribute('position');
    const normAttr = chunk.geometry.getAttribute('normal');
    if (!posAttr) continue;

    const count = posAttr.count;
    const r = chunk.color.r;
    const g = chunk.color.g;
    const b = chunk.color.b;

    const canDecimateLeaves =
      leafStride > 1 && count >= LEAF_VERT_STRIDE && count % LEAF_VERT_STRIDE === 0;

    if (canDecimateLeaves) {
      const leafCount = count / LEAF_VERT_STRIDE;
      for (let leafIdx = 0; leafIdx < leafCount; leafIdx += leafStride) {
        const base = leafIdx * LEAF_VERT_STRIDE;
        // Anchor = petiole stem base (vertex 0 of triangle 0 in each oak leaf)
        const ax = posAttr.getX(base);
        const ay = posAttr.getY(base);
        const az = posAttr.getZ(base);

        for (let k = 0; k < LEAF_VERT_STRIDE; k++) {
          const vi = base + k;
          const px = (ax + (posAttr.getX(vi) - ax) * leafScale) * invHeight;
          const py = (ay + (posAttr.getY(vi) - ay) * leafScale - minY) * invHeight;
          const pz = (az + (posAttr.getZ(vi) - az) * leafScale) * invHeight;
          positions.push(px, py, pz);

          if (normAttr) {
            normals.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          } else {
            normals.push(0, 1, 0);
          }
          colors.push(r, g, b);
        }
      }
    } else {
      for (let vi = 0; vi < count; vi++) {
        positions.push(
          posAttr.getX(vi) * invHeight,
          (posAttr.getY(vi) - minY) * invHeight,
          posAttr.getZ(vi) * invHeight
        );
        if (normAttr) {
          normals.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
        } else {
          normals.push(0, 1, 0);
        }
        colors.push(r, g, b);
      }
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

let cachedPromise: Promise<OakTreeObjAssets> | null = null;

/**
 * Loads /models/oak-tree.obj + /models/oak-tree.mtl once and caches GPU-ready
 * normalized multi-LOD geometries for high-FPS instanced rendering across the world.
 */
export function loadOakTreeObjAssets(): Promise<OakTreeObjAssets> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = new Promise<OakTreeObjAssets>((resolve, reject) => {
    const mtlLoader = new MTLLoader();
    mtlLoader.setPath('/models/');
    mtlLoader.load(
      'oak-tree.mtl',
      (materials) => {
        materials.preload();
        const objLoader = new OBJLoader();
        objLoader.setMaterials(materials);
        objLoader.setPath('/models/');
        objLoader.load(
          'oak-tree.obj',
          (obj) => {
            const box = new THREE.Box3().setFromObject(obj);
            const size = new THREE.Vector3();
            box.getSize(size);
            const rawHeight = Math.max(0.1, size.y);
            const invHeight = 1 / rawHeight;
            const minY = box.min.y;
            const widthToHeight = Math.max(size.x, size.z) / rawHeight;

            const trunkChunks: RawMeshChunk[] = [];
            const barkFullChunks: RawMeshChunk[] = [];
            const foliageChunks: RawMeshChunk[] = [];

            obj.traverse((child) => {
              if (!(child instanceof THREE.Mesh)) return;
              const srcMat = Array.isArray(child.material)
                ? child.material[0]
                : child.material;
              const isLeaf = child.name.includes('Foliage');
              const baseColor =
                srcMat && 'color' in srcMat
                  ? (srcMat as THREE.MeshPhongMaterial).color.clone()
                  : new THREE.Color(isLeaf ? 0x5c801e : 0x725e48);

              const chunk: RawMeshChunk = {
                name: child.name,
                geometry: child.geometry,
                color: baseColor,
              };

              if (isLeaf) {
                foliageChunks.push(chunk);
              } else {
                // Trunk + primary branches for LOD0/LOD1; trunk-only for far LOD2
                if (child.name === 'Oak_Trunk') {
                  trunkChunks.push(chunk);
                  barkFullChunks.push(chunk);
                } else if (child.name === 'Oak_Branches') {
                  barkFullChunks.push(chunk);
                }
              }
            });

            // Build 3 real-geometry LOD levels straight from /models/oak-tree.obj
            const lod0: OakTreeLodGeometry = {
              barkGeo: buildMergedNormalizedGeometry(barkFullChunks, invHeight, minY, 1, 1.0),
              foliageGeo: buildMergedNormalizedGeometry(foliageChunks, invHeight, minY, 2, 1.24),
            };

            const lod1: OakTreeLodGeometry = {
              barkGeo: lod0.barkGeo, // Shared bark geometry (zero extra VRAM)
              foliageGeo: buildMergedNormalizedGeometry(foliageChunks, invHeight, minY, 5, 1.66),
            };

            const lod2: OakTreeLodGeometry = {
              barkGeo: buildMergedNormalizedGeometry(
                trunkChunks.length > 0 ? trunkChunks : barkFullChunks,
                invHeight,
                minY,
                1,
                1.0
              ),
              foliageGeo: buildMergedNormalizedGeometry(foliageChunks, invHeight, minY, 10, 2.2),
            };

            // Dispose temporary parsed OBJ geometries & materials now that merged buffers exist
            obj.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.geometry.dispose();
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach((m) => m.dispose());
              }
            });

            resolve({
              lod0,
              lod1,
              lod2,
              rawHeight,
              widthToHeight,
            });
          },
          undefined,
          (err) => {
            cachedPromise = null;
            reject(err);
          }
        );
      },
      undefined,
      (err) => {
        cachedPromise = null;
        reject(err);
      }
    );
  });

  return cachedPromise;
}
