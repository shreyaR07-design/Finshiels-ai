import * as THREE from 'three';
import { ThreatNodeData } from './ThreatNode';

export interface ProceduralMetalMaps {
  albedoMap: THREE.CanvasTexture;
  roughnessBumpMap: THREE.CanvasTexture;
  circuitBumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface SecurityCoreRig {
  root: THREE.Group;
  innerCrystal: THREE.Mesh;
  quantumSeed: THREE.Mesh;
  upperStator: THREE.Mesh;
  lowerStator: THREE.Mesh;
  hexCollar: THREE.Mesh;
  polymerBand: THREE.Mesh;
  conduitGroup: THREE.Group;
  ring1: THREE.Group;
  ring2: THREE.Group;
  ring3: THREE.Group;
  radarSweep: THREE.Mesh;
  dispose: () => void;
}

export interface ThreatSentinelRig {
  group: THREE.Group;
  hitboxMesh: THREE.Mesh;
  gimbalMesh: THREE.Mesh;
  capMesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Probes WebGL2 UNMASKED_RENDERER_WEBGL to detect software rasterizers (SwiftShader/llvmpipe)
 * so rendering parameters and frame pacing adapt cleanly without blocking UI.
 */
export function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl2 = probeCanvas.getContext('webgl2');
    if (!gl2) return true;
    const ext = gl2.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl2.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    gl2.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

/**
 * Generates zero-404 procedural CanvasTexture PBR maps for brushed titanium and circuit etching.
 */
export function createProceduralMetalMaps(maxAnisotropy: number): ProceduralMetalMaps {
  // 1. Brushed Alloy Albedo (SRGBColorSpace)
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = 512;
  albedoCanvas.height = 512;
  const aCtx = albedoCanvas.getContext('2d');
  if (aCtx) {
    aCtx.fillStyle = '#0f213b';
    aCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y++) {
      const lum = 18 + Math.sin(y * 0.25) * 6 + ((y * 37) % 14);
      aCtx.fillStyle = `rgb(${Math.round(lum * 0.55)}, ${Math.round(lum * 0.95)}, ${Math.round(lum * 1.45)})`;
      aCtx.fillRect(0, y, 512, 1);
    }
    aCtx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    aCtx.lineWidth = 1;
    for (let x = 0; x < 512; x += 64) {
      aCtx.beginPath();
      aCtx.moveTo(x, 0);
      aCtx.lineTo(x, 512);
      aCtx.stroke();
    }
  }
  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(2, 2);
  albedoMap.anisotropy = maxAnisotropy;

  // 2. Brushed Roughness / Bump Data Map (NoColorSpace)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d');
  if (rCtx) {
    rCtx.fillStyle = '#4a4a4a';
    rCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 2) {
      const shade = 55 + ((y * 19) % 52);
      rCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      rCtx.fillRect(0, y, 512, 1);
    }
  }
  const roughnessBumpMap = new THREE.CanvasTexture(roughCanvas);
  roughnessBumpMap.colorSpace = THREE.NoColorSpace;
  roughnessBumpMap.wrapS = THREE.RepeatWrapping;
  roughnessBumpMap.wrapT = THREE.RepeatWrapping;
  roughnessBumpMap.repeat.set(3, 3);
  roughnessBumpMap.anisotropy = maxAnisotropy;

  // 3. Hex / Circuit Etch Bump Map (NoColorSpace)
  const circuitCanvas = document.createElement('canvas');
  circuitCanvas.width = 512;
  circuitCanvas.height = 512;
  const cCtx = circuitCanvas.getContext('2d');
  if (cCtx) {
    cCtx.fillStyle = '#808080';
    cCtx.fillRect(0, 0, 512, 512);
    cCtx.strokeStyle = '#d4d4d4';
    cCtx.lineWidth = 2;
    const step = 48;
    for (let y = 0; y < 512 + step; y += step) {
      for (let x = 0; x < 512 + step; x += step) {
        const offsetX = (Math.round(y / step) % 2) * (step / 2);
        cCtx.beginPath();
        for (let k = 0; k < 6; k++) {
          const angle = (Math.PI / 3) * k + Math.PI / 6;
          const px = x + offsetX + Math.cos(angle) * 20;
          const py = y + Math.sin(angle) * 20;
          if (k === 0) cCtx.moveTo(px, py);
          else cCtx.lineTo(px, py);
        }
        cCtx.closePath();
        cCtx.stroke();
      }
    }
  }
  const circuitBumpMap = new THREE.CanvasTexture(circuitCanvas);
  circuitBumpMap.colorSpace = THREE.NoColorSpace;
  circuitBumpMap.wrapS = THREE.RepeatWrapping;
  circuitBumpMap.wrapT = THREE.RepeatWrapping;
  circuitBumpMap.repeat.set(2, 2);
  circuitBumpMap.anisotropy = maxAnisotropy;

  return {
    albedoMap,
    roughnessBumpMap,
    circuitBumpMap,
    dispose: () => {
      albedoMap.dispose();
      roughnessBumpMap.dispose();
      circuitBumpMap.dispose();
    },
  };
}

/**
 * Radial contact shadow texture anchored beneath the core pedestal.
 */
export function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
    grad.addColorStop(0, 'rgba(3, 8, 20, 0.92)');
    grad.addColorStop(0.38, 'rgba(6, 182, 212, 0.24)');
    grad.addColorStop(0.7, 'rgba(4, 7, 17, 0.45)');
    grad.addColorStop(1, 'rgba(4, 7, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the hero FinShield Security Core as a 10-part composite THREE.Group
 * spanning primary machined housings, refractive sapphire core, plasma conduits,
 * matte polymer collar, grounded pedestal at y = -2.2, and gimbal orbital rings.
 */
export function buildSecurityCoreGroup(
  isSoftwareGl: boolean,
  metalMaps: ProceduralMetalMaps
): SecurityCoreRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Shared PBR Materials with crisp roughness/metalness contrast between adjacent assemblies
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    map: metalMaps.albedoMap,
    roughnessMap: metalMaps.roughnessBumpMap,
    bumpMap: metalMaps.circuitBumpMap,
    bumpScale: 0.018,
    metalness: 0.9,
    roughness: 0.28,
  });
  mats.push(titaniumMat);

  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughnessMap: metalMaps.roughnessBumpMap,
    bumpMap: metalMaps.roughnessBumpMap,
    bumpScale: 0.012,
    metalness: 0.88,
    roughness: 0.3,
  });
  mats.push(darkAlloyMat);

  // Contrasting matte anodized polymer band (roughness delta >= 0.44 from adjacent titanium)
  const mattePolymerMat = new THREE.MeshStandardMaterial({
    color: 0x0b1325,
    metalness: 0.1,
    roughness: 0.76,
  });
  mats.push(mattePolymerMat);

  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0284c7,
    emissiveIntensity: 0.42,
    metalness: 0.85,
    roughness: 0.25,
  });
  mats.push(cyanAccentMat);

  const violetAccentMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x7e22ce,
    emissiveIntensity: 0.38,
    metalness: 0.82,
    roughness: 0.28,
  });
  mats.push(violetAccentMat);

  // 1. Central Refractive Sapphire Armor Shell (MeshPhysicalMaterial)
  const crystalGeo = new THREE.IcosahedronGeometry(1.05, 1);
  geos.push(crystalGeo);
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0369a1,
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.06,
    ior: 1.65,
    thickness: 1.35,
    transmission: isSoftwareGl ? 0 : 0.7,
    transparent: true,
    opacity: isSoftwareGl ? 0.5 : 1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  mats.push(crystalMat);
  const innerCrystal = new THREE.Mesh(crystalGeo, crystalMat);
  innerCrystal.castShadow = true;
  innerCrystal.receiveShadow = true;
  root.add(innerCrystal);

  // 2. Inner Quantum Seed
  const seedGeo = new THREE.OctahedronGeometry(0.56, 1);
  geos.push(seedGeo);
  const seedMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0x9333ea,
    emissiveIntensity: 0.95,
    metalness: 0.45,
    roughness: 0.26,
  });
  mats.push(seedMat);
  const quantumSeed = new THREE.Mesh(seedGeo, seedMat);
  root.add(quantumSeed);

  // 3. Upper & Lower Lathe Machined Titanium Stator Housings
  const statorPoints = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.74, 0.0),
    new THREE.Vector2(0.92, 0.14),
    new THREE.Vector2(0.84, 0.34),
    new THREE.Vector2(0.54, 0.46),
    new THREE.Vector2(0.28, 0.56),
    new THREE.Vector2(0.01, 0.58),
  ];
  const statorGeo = new THREE.LatheGeometry(statorPoints, 32);
  geos.push(statorGeo);

  const upperStator = new THREE.Mesh(statorGeo, titaniumMat);
  upperStator.position.y = 1.08;
  upperStator.castShadow = true;
  upperStator.receiveShadow = true;
  root.add(upperStator);

  const lowerStator = new THREE.Mesh(statorGeo, titaniumMat);
  lowerStator.position.y = -1.08;
  lowerStator.rotation.x = Math.PI;
  lowerStator.castShadow = true;
  lowerStator.receiveShadow = true;
  root.add(lowerStator);

  // 4. Beveled Hexagonal Extruded Armor Shield Collar
  const hexShape = new THREE.Shape();
  const outerR = 1.38;
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();

  const hexHole = new THREE.Path();
  const innerR = 1.14;
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    if (i === 0) hexHole.moveTo(x, y);
    else hexHole.lineTo(x, y);
  }
  hexHole.closePath();
  hexShape.holes.push(hexHole);

  const hexGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 3,
  });
  hexGeo.center();
  hexGeo.computeVertexNormals();
  geos.push(hexGeo);

  const hexCollar = new THREE.Mesh(hexGeo, darkAlloyMat);
  hexCollar.rotation.x = Math.PI / 2;
  hexCollar.castShadow = true;
  hexCollar.receiveShadow = true;
  root.add(hexCollar);

  // 5. Contrasting Matte Polymer Equatorial Telemetry Ring
  const bandGeo = new THREE.TorusGeometry(1.18, 0.07, 16, 48);
  geos.push(bandGeo);
  const polymerBand = new THREE.Mesh(bandGeo, mattePolymerMat);
  polymerBand.rotation.x = Math.PI / 2;
  polymerBand.castShadow = true;
  root.add(polymerBand);

  // 6. Three Curved TubeGeometry Plasma Conduits linking upper & lower stators
  const conduitGroup = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cos * 0.72, -1.25, sin * 0.72),
      new THREE.Vector3(cos * 1.48, -0.5, sin * 1.48),
      new THREE.Vector3(cos * 1.56, 0.0, sin * 1.56),
      new THREE.Vector3(cos * 1.48, 0.5, sin * 1.48),
      new THREE.Vector3(cos * 0.72, 1.25, sin * 0.72),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.042, 10, false);
    geos.push(tubeGeo);
    const tubeMesh = new THREE.Mesh(tubeGeo, i === 1 ? violetAccentMat : cyanAccentMat);
    tubeMesh.castShadow = true;
    conduitGroup.add(tubeMesh);
  }
  root.add(conduitGroup);

  // 7. Grounded Bottom-Center Pedestal & Flange (seated flush at y = -2.2)
  const pedestalPoints = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(1.15, 0.0),
    new THREE.Vector2(1.06, 0.1),
    new THREE.Vector2(0.68, 0.16),
    new THREE.Vector2(0.46, 0.34),
    new THREE.Vector2(0.42, 0.58),
    new THREE.Vector2(0.01, 0.58),
  ];
  const pedestalGeo = new THREE.LatheGeometry(pedestalPoints, 36);
  geos.push(pedestalGeo);
  const pedestal = new THREE.Mesh(pedestalGeo, darkAlloyMat);
  pedestal.position.y = -2.2; // Exact bottom-center flush contact plane
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  root.add(pedestal);

  const pedRimGeo = new THREE.TorusGeometry(0.92, 0.03, 12, 48);
  geos.push(pedRimGeo);
  const pedRim = new THREE.Mesh(pedRimGeo, cyanAccentMat);
  pedRim.rotation.x = Math.PI / 2;
  pedRim.position.y = -2.07;
  root.add(pedRim);

  // 8. Three Multi-Part Gimbal Orbital Rings with Beveled Relay Clamps
  const createGimbalRing = (
    radius: number,
    tube: number,
    ringMat: THREE.Material,
    clampMat: THREE.Material
  ) => {
    const grp = new THREE.Group();
    const rGeo = new THREE.TorusGeometry(radius, tube, 16, 96);
    geos.push(rGeo);
    const rMesh = new THREE.Mesh(rGeo, ringMat);
    rMesh.castShadow = true;
    grp.add(rMesh);

    const clampGeo = new THREE.BoxGeometry(0.16, 0.12, 0.16);
    geos.push(clampGeo);
    for (let k = 0; k < 2; k++) {
      const clamp = new THREE.Mesh(clampGeo, clampMat);
      const ang = k * Math.PI;
      clamp.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, 0);
      grp.add(clamp);
    }
    return grp;
  };

  const ring1 = createGimbalRing(2.05, 0.032, cyanAccentMat, mattePolymerMat);
  ring1.rotation.x = Math.PI / 3;
  ring1.rotation.y = Math.PI / 6;
  root.add(ring1);

  const ring2 = createGimbalRing(2.55, 0.026, violetAccentMat, darkAlloyMat);
  ring2.rotation.x = -Math.PI / 4;
  ring2.rotation.z = Math.PI / 4;
  root.add(ring2);

  const ring3Mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.9,
    roughness: 0.3,
    transparent: true,
    opacity: 0.72,
  });
  mats.push(ring3Mat);
  const ring3 = createGimbalRing(3.05, 0.022, ring3Mat, mattePolymerMat);
  ring3.rotation.y = Math.PI / 2;
  root.add(ring3);

  // 9. Scanning Radar Sweep Sector
  const radarGeo = new THREE.RingGeometry(0.55, 3.35, 48, 1, 0, Math.PI / 3);
  geos.push(radarGeo);
  const radarMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mats.push(radarMat);
  const radarSweep = new THREE.Mesh(radarGeo, radarMat);
  radarSweep.rotation.x = Math.PI / 2;
  radarSweep.position.y = -0.15;
  root.add(radarSweep);

  return {
    root,
    innerCrystal,
    quantumSeed,
    upperStator,
    lowerStator,
    hexCollar,
    polymerBand,
    conduitGroup,
    ring1,
    ring2,
    ring3,
    radarSweep,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds a 4-part composite Threat Sentinel assembly for each interactive threat node.
 */
export function buildThreatSentinelGroup(threat: ThreatNodeData): ThreatSentinelRig {
  const group = new THREE.Group();
  group.position.set(...threat.position);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Part 1: Faceted Octahedral Sensor Crystal (raycast target)
  const hitGeo = new THREE.OctahedronGeometry(0.16, 0);
  geos.push(hitGeo);
  const hitMat = new THREE.MeshStandardMaterial({
    color: threat.color,
    emissive: threat.color,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.75,
  });
  mats.push(hitMat);
  const hitboxMesh = new THREE.Mesh(hitGeo, hitMat);
  hitboxMesh.userData = { threat };
  hitboxMesh.castShadow = true;
  group.add(hitboxMesh);

  // Part 2: Metallic Gimbal Collar
  const gimbalGeo = new THREE.TorusGeometry(0.24, 0.022, 12, 32);
  geos.push(gimbalGeo);
  const gimbalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.26,
  });
  mats.push(gimbalMat);
  const gimbalMesh = new THREE.Mesh(gimbalGeo, gimbalMat);
  gimbalMesh.rotation.x = Math.PI / 2.4;
  group.add(gimbalMesh);

  // Part 3: Matte Ceramic Emitter Base Cap (high roughness contrast)
  const capPoints = [
    new THREE.Vector2(0.01, -0.22),
    new THREE.Vector2(0.14, -0.2),
    new THREE.Vector2(0.1, -0.11),
    new THREE.Vector2(0.01, -0.1),
  ];
  const capGeo = new THREE.LatheGeometry(capPoints, 16);
  geos.push(capGeo);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.12,
    roughness: 0.78,
  });
  mats.push(capMat);
  const capMesh = new THREE.Mesh(capGeo, capMat);
  group.add(capMesh);

  // Part 4: Curved Energy Conduit Tether to Core Origin
  const invTarget = new THREE.Vector3(...threat.position).multiplyScalar(-1);
  const midPt = invTarget.clone().multiplyScalar(0.5);
  midPt.y += 0.35;
  const tetherCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    midPt,
    invTarget,
  ]);
  const tetherGeo = new THREE.TubeGeometry(tetherCurve, 20, 0.012, 6, false);
  geos.push(tetherGeo);
  const tetherMat = new THREE.MeshBasicMaterial({
    color: threat.color,
    transparent: true,
    opacity: 0.32,
  });
  mats.push(tetherMat);
  const tetherMesh = new THREE.Mesh(tetherGeo, tetherMat);
  group.add(tetherMesh);

  return {
    group,
    hitboxMesh,
    gimbalMesh,
    capMesh,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Instanced orbital relay satellites surrounding the Security Core.
 * Calls computeBoundingSphere() after populating matrices to avoid culling artifacts.
 */
export function buildOrbitalRelayInstancedMesh(count = 48): {
  mesh: THREE.InstancedMesh;
  dispose: () => void;
} {
  const geo = new THREE.OctahedronGeometry(0.055, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.85,
    roughness: 0.28,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x06b6d4),
    new THREE.Color(0x38bdf8),
    new THREE.Color(0xa855f7),
    new THREE.Color(0x10b981),
  ];

  for (let i = 0; i < count; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 3.25 + (i % 4) * 0.32;

    dummy.position.set(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi) * 0.72,
      r * Math.sin(phi) * Math.sin(theta)
    );
    dummy.rotation.set(theta * 0.5, phi, 0);
    const s = 0.85 + (i % 3) * 0.25;
    dummy.scale.set(s, s * 1.4, s);
    dummy.updateMatrix();

    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, palette[i % palette.length]);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();

  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
