import * as THREE from 'three';
import JSZip from 'jszip';
import { SpeedboatAssembly } from './speedboatModel';
import { SpeedboatTextureBundle, canvasToPngBlob } from './liveryTextures';

export interface ModelMeshStats {
  vertices: number;
  triangles: number;
  meshes: number;
  parts: number;
  estimatedObjKb: number;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _normalMatrix = new THREE.Matrix3();

function fmt(n: number): string {
  // Avoid -0.0000 and NaN in exported Wavefront OBJ
  if (!Number.isFinite(n) || Math.abs(n) < 1e-6) return '0';
  return n.toFixed(5).replace(/\.?0+$/, '');
}

function sanitizeObjName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.length > 0 ? cleaned : 'Mesh';
}

/**
 * Computes real vertex, triangle, and estimated .OBJ size statistics from the live Three.js assembly
 */
export function computeModelStats(
  assembly: SpeedboatAssembly,
  visibleOnly = false
): ModelMeshStats {
  let vertices = 0;
  let triangles = 0;
  let meshes = 0;
  let activeParts = 0;

  for (const part of assembly.parts) {
    if (visibleOnly && !part.group.visible) continue;
    activeParts++;
    part.group.traverse((child) => {
      if (child instanceof THREE.Mesh && (!visibleOnly || child.visible)) {
        const geo = child.geometry;
        const pos = geo.getAttribute('position');
        if (!pos) return;
        meshes++;
        vertices += pos.count;
        if (geo.index) {
          triangles += Math.floor(geo.index.count / 3);
        } else {
          triangles += Math.floor(pos.count / 3);
        }
      }
    });
  }

  // Average ~92 bytes per vertex/normal/uv/face line in Wavefront OBJ text
  const estimatedObjKb = Math.max(1, Math.round((vertices * 56 + triangles * 36) / 1024));

  return {
    vertices,
    triangles,
    meshes,
    parts: activeParts,
    estimatedObjKb,
  };
}

/**
 * Generates a spec-compliant Wavefront .OBJ string with:
 * - mtllib reference
 * - Organized `o <PartName>` and `g <MeshName>` hierarchy
 * - Proper `usemtl <MaterialName>` bindings
 * - Clean assembled (un-exploded) world-space coordinates in meters
 */
export function serializeSpeedboatToOBJ(
  assembly: SpeedboatAssembly,
  options: {
    mtlFilename?: string;
    includeHiddenParts?: boolean;
    includeExplodedPositions?: boolean;
  } = {}
): string {
  const mtlFilename = options.mtlFilename ?? 'logung_speedboat.mtl';
  const includeHidden = options.includeHiddenParts ?? false;
  const keepExploded = options.includeExplodedPositions ?? false;

  // Temporarily reset exploded part offsets if exporting assembled geometry
  const savedPositions = assembly.parts.map((p) => p.group.position.clone());
  if (!keepExploded) {
    assembly.parts.forEach((p) => p.group.position.set(0, 0, 0));
  }
  assembly.root.updateMatrixWorld(true);

  const lines: string[] = [
    '# Logung 3D Speedboat (No Passengers)',
    '# Generated Wavefront OBJ — Real-world scale in meters (Y-up, Bow +Z)',
    `mtllib ${mtlFilename}`,
    '',
  ];

  let vOffset = 1;
  let vtOffset = 1;
  let vnOffset = 1;

  const invRootMatrix = assembly.root.matrixWorld.clone().invert();
  const localMatrix = new THREE.Matrix4();

  for (const part of assembly.parts) {
    if (!includeHidden && !part.group.visible) continue;

    lines.push(`o ${sanitizeObjName(part.id)}`);

    part.group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!includeHidden && !child.visible) return;

      const geo = child.geometry;
      const posAttr = geo.getAttribute('position');
      if (!posAttr || posAttr.count === 0) return;

      const uvAttr = geo.getAttribute('uv');
      const normAttr = geo.getAttribute('normal');

      // Matrix relative to boat root (so root rotation/preview spin never skews exported OBJ)
      localMatrix.multiplyMatrices(invRootMatrix, child.matrixWorld);
      _normalMatrix.getNormalMatrix(localMatrix);

      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      const matName = sanitizeObjName(mat?.name || 'Default_Material');

      lines.push(`g ${sanitizeObjName(child.name || 'Part_Mesh')}`);
      lines.push(`usemtl ${matName}`);
      lines.push('s 1');

      // Vertices
      for (let i = 0; i < posAttr.count; i++) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(localMatrix);
        lines.push(`v ${fmt(_v.x)} ${fmt(_v.y)} ${fmt(_v.z)}`);
      }

      // Texture coordinates
      const hasUv = Boolean(uvAttr && uvAttr.count === posAttr.count);
      if (hasUv && uvAttr) {
        for (let i = 0; i < uvAttr.count; i++) {
          lines.push(`vt ${fmt(uvAttr.getX(i))} ${fmt(uvAttr.getY(i))}`);
        }
      }

      // Normals
      const hasNorm = Boolean(normAttr && normAttr.count === posAttr.count);
      if (hasNorm && normAttr) {
        for (let i = 0; i < normAttr.count; i++) {
          _n.fromBufferAttribute(normAttr, i).applyMatrix3(_normalMatrix).normalize();
          lines.push(`vn ${fmt(_n.x)} ${fmt(_n.y)} ${fmt(_n.z)}`);
        }
      }

      // Faces
      const formatVertexRef = (idx: number): string => {
        const vi = vOffset + idx;
        if (hasUv && hasNorm) return `${vi}/${vtOffset + idx}/${vnOffset + idx}`;
        if (hasUv) return `${vi}/${vtOffset + idx}`;
        if (hasNorm) return `${vi}//${vnOffset + idx}`;
        return `${vi}`;
      };

      const index = geo.getIndex();
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          const a = index.getX(i);
          const b = index.getX(i + 1);
          const c = index.getX(i + 2);
          lines.push(`f ${formatVertexRef(a)} ${formatVertexRef(b)} ${formatVertexRef(c)}`);
        }
      } else {
        for (let i = 0; i < posAttr.count; i += 3) {
          lines.push(`f ${formatVertexRef(i)} ${formatVertexRef(i + 1)} ${formatVertexRef(i + 2)}`);
        }
      }

      vOffset += posAttr.count;
      if (hasUv && uvAttr) vtOffset += uvAttr.count;
      if (hasNorm && normAttr) vnOffset += normAttr.count;
      lines.push('');
    });
  }

  // Restore viewport exploded offsets
  if (!keepExploded) {
    assembly.parts.forEach((p, idx) => p.group.position.copy(savedPositions[idx]));
    assembly.root.updateMatrixWorld(true);
  }

  return lines.join('\n');
}

/**
 * Generates matching Wavefront .MTL material library referencing our procedural PNG texture maps
 */
export function serializeSpeedboatToMTL(
  assembly: SpeedboatAssembly,
  textures: SpeedboatTextureBundle
): string {
  const textureFileByInstance = new Map<THREE.Texture, string>([
    [textures.hullSide.texture, textures.hullSide.filename],
    [textures.sideBodon.texture, textures.sideBodon.filename],
    [textures.foredeck.texture, textures.foredeck.filename],
    [textures.windshield.texture, textures.windshield.filename],
    [textures.outboard.texture, textures.outboard.filename],
    [textures.dashboard.texture, textures.dashboard.filename],
  ]);

  const lines: string[] = [
    '# Logung 3D Speedboat — Wavefront Material Library (.MTL)',
    '# Compatible with Blender, Maya, 3ds Max, Cinema 4D, Unreal Engine, Unity',
    '',
  ];

  const seen = new Set<string>();

  for (const mat of Object.values(assembly.materials)) {
    const matName = sanitizeObjName(mat.name || 'Default_Material');
    if (seen.has(matName)) continue;
    seen.add(matName);

    const std = mat as THREE.MeshStandardMaterial;
    const color = std.color ? std.color.clone() : new THREE.Color(0xffffff);
    const roughness = typeof std.roughness === 'number' ? std.roughness : 0.5;
    const metalness = typeof std.metalness === 'number' ? std.metalness : 0.0;
    const opacity = std.transparent ? std.opacity : 1.0;

    // Convert PBR roughness to Phong Ns shininess (10..900)
    const ns = Math.round(THREE.MathUtils.clamp((1 - roughness) * (1 - roughness) * 900, 12, 900));
    const ksVal = THREE.MathUtils.clamp(0.15 + (1 - roughness) * 0.65 + metalness * 0.2, 0.1, 0.95);

    lines.push(`newmtl ${matName}`);
    lines.push(`Ka 0.1500 0.1500 0.1500`);
    lines.push(`Kd ${fmt(color.r)} ${fmt(color.g)} ${fmt(color.b)}`);
    lines.push(`Ks ${fmt(ksVal)} ${fmt(ksVal)} ${fmt(ksVal)}`);
    lines.push(`Ns ${ns}`);
    lines.push(`d ${fmt(opacity)}`);
    lines.push(`illum ${opacity < 0.99 ? 4 : 2}`);

    if (std.map) {
      const texFilename = textureFileByInstance.get(std.map);
      if (texFilename) {
        lines.push(`map_Kd ${texFilename}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadSpeedboatOBJ(assembly: SpeedboatAssembly, includeHidden = false): number {
  const objText = serializeSpeedboatToOBJ(assembly, {
    mtlFilename: 'logung_speedboat.mtl',
    includeHiddenParts: includeHidden,
    includeExplodedPositions: false,
  });
  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  triggerBrowserDownload(blob, 'logung_speedboat.obj');
  return blob.size;
}

export function downloadSpeedboatMTL(
  assembly: SpeedboatAssembly,
  textures: SpeedboatTextureBundle
): number {
  const mtlText = serializeSpeedboatToMTL(assembly, textures);
  const blob = new Blob([mtlText], { type: 'text/plain;charset=utf-8' });
  triggerBrowserDownload(blob, 'logung_speedboat.mtl');
  return blob.size;
}

export async function downloadSpeedboatZipBundle(
  assembly: SpeedboatAssembly,
  textures: SpeedboatTextureBundle,
  includeHidden = false
): Promise<number> {
  const zip = new JSZip();

  const objText = serializeSpeedboatToOBJ(assembly, {
    mtlFilename: 'logung_speedboat.mtl',
    includeHiddenParts: includeHidden,
    includeExplodedPositions: false,
  });
  const mtlText = serializeSpeedboatToMTL(assembly, textures);

  zip.file('logung_speedboat.obj', objText);
  zip.file('logung_speedboat.mtl', mtlText);

  const [hullPng, bodonPng, deckPng, windshieldPng, outboardPng, dashPng] = await Promise.all([
    canvasToPngBlob(textures.hullSide.canvas),
    canvasToPngBlob(textures.sideBodon.canvas),
    canvasToPngBlob(textures.foredeck.canvas),
    canvasToPngBlob(textures.windshield.canvas),
    canvasToPngBlob(textures.outboard.canvas),
    canvasToPngBlob(textures.dashboard.canvas),
  ]);

  zip.file(textures.hullSide.filename, hullPng);
  zip.file(textures.sideBodon.filename, bodonPng);
  zip.file(textures.foredeck.filename, deckPng);
  zip.file(textures.windshield.filename, windshieldPng);
  zip.file(textures.outboard.filename, outboardPng);
  zip.file(textures.dashboard.filename, dashPng);

  zip.file(
    'README.txt',
    [
      'Logung 3D Speedboat — Wavefront OBJ Package (Tanpa Penumpang)',
      '=============================================================',
      'Isi paket:',
      '- logung_speedboat.obj     (Geometri 3D skala meter, 12 komponen terpisah)',
      '- logung_speedboat.mtl     (Definisi material & referensi tekstur)',
      '- speedboat_hull.png       (Tekstur gelcoat lambung polos)',
      '- speedboat_bodon.png      (Tekstur bodon samping kanan/kiri polos)',
      '- speedboat_deck.png       (Tekstur dek haluan & teak step pad)',
      '- speedboat_windshield.png (Tekstur kaca depan smoked gelap)',
      '- yamaha_outboard.png      (Tekstur mesin tempel Yamaha)',
      '- helm_dashboard.png       (Tekstur panel instrumen kokpit)',
      '',
      'Cara buka di Blender / Maya / 3ds Max / C4D:',
      '1. Ekstrak seluruh file ZIP ke satu folder yang sama.',
      '2. Pilih File -> Import -> Wavefront (.obj) -> logung_speedboat.obj.',
      '3. Material dan tekstur akan otomatis terpasang pada objek.',
    ].join('\n')
  );

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBrowserDownload(zipBlob, 'logung_speedboat_obj_package.zip');
  return zipBlob.size;
}
