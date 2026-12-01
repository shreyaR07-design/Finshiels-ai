import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RiskLevel } from '../../types';

import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from './proceduralModels';
import { useLanguage } from '../../i18n/LanguageContext';

function afterDrawGauge(fn: () => void): () => void {
  let canceled = false;
  let timerId: number | undefined;
  const rafId = requestAnimationFrame(() => {
    if (!canceled) timerId = window.setTimeout(fn, 0);
  });
  return () => {
    canceled = true;
    cancelAnimationFrame(rafId);
    if (timerId !== undefined) clearTimeout(timerId);
  };
}

interface RiskGauge3DProps {
  score: number; // 0 to 100
  level: RiskLevel | string;
  size?: number; // width/height in px, defaults to 220
  label?: string;
  showDetails?: boolean;
}

export const RiskGauge3D: React.FC<RiskGauge3DProps> = ({
  score,
  level,
  size = 220,
  label,
  showDetails = true,
}) => {
  const { language, localizeRisk } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const resolvedLabel = label || L('Overall Threat Index', 'ಒಟ್ಟು ಅಪಾಯ ಸೂಚ್ಯಂಕ', 'समग्र जोखिम सूचकांक');
  const localizedLevel = localizeRisk(String(level));
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglSupported, setWebglSupported] = useState(true);
  const currentAngleRef = useRef(0);
  const targetAngleRef = useRef(0);

  // Normalize score to angle in radians: from -2.35 (-135deg) to +2.35 (+135deg)
  const clampedScore = Math.max(0, Math.min(100, score));
  targetAngleRef.current = -2.35 + (clampedScore / 100) * 4.7;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Check WebGL availability
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) {
        setWebglSupported(false);
        return;
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      setWebglSupported(false);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL();

    // 1. Scene setup
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
    camera.position.set(0, 0, 5.5);

    const initialSize = Math.max(container.clientWidth || size, 120);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(initialSize, initialSize, false);
    renderer.domElement.className = 'w-full h-full block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    envScene.dispose();
    pmremGenerator.dispose();

    // Master Gauge Group with slight tilt
    const gaugeGroup = new THREE.Group();
    gaugeGroup.rotation.x = 0.2;
    scene.add(gaugeGroup);

    // 2. Metallic Bezel Outer Ring
    const bezelGeo = new THREE.TorusGeometry(1.8, 0.08, 16, 64);
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.9,
      roughness: 0.24,
    });
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    gaugeGroup.add(bezel);

    // 3. Segmented Arc Track (Emerald -> Amber -> Crimson)
    const arcRadius = 1.6;
    const arcTube = 0.06;
    const segments = 36;
    const totalArc = 4.7;
    const startAngle = -Math.PI / 2 - totalArc / 2;

    const arcGroup = new THREE.Group();
    const disposableArcItems: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];

    for (let i = 0; i < segments; i++) {
      const segAngle = totalArc / segments;
      const angle = startAngle + i * segAngle;
      const segGeo = new THREE.TorusGeometry(arcRadius, arcTube, 8, 8, segAngle * 0.85);

      const progress = i / segments;
      let segColor = 0x10b981;
      if (progress > 0.7) {
        segColor = 0xf43f5e;
      } else if (progress > 0.45) {
        segColor = 0xf97316;
      } else if (progress > 0.25) {
        segColor = 0xfbbf24;
      }

      const segMat = new THREE.MeshStandardMaterial({
        color: segColor,
        emissive: segColor,
        emissiveIntensity: progress <= clampedScore / 100 ? 0.75 : 0.1,
        roughness: 0.32,
        metalness: 0.55,
      });

      disposableArcItems.push({ geo: segGeo, mat: segMat });
      const segMesh = new THREE.Mesh(segGeo, segMat);
      segMesh.rotation.z = angle;
      arcGroup.add(segMesh);
    }
    gaugeGroup.add(arcGroup);

    // 4. Central Hub & 3D Needle
    const hubGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.18, 32);
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      metalness: 0.92,
      roughness: 0.2,
      emissive: 0x0284c7,
      emissiveIntensity: 0.3,
    });
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.rotation.x = Math.PI / 2;
    gaugeGroup.add(hub);

    const needleGroup = new THREE.Group();
    needleGroup.position.z = 0.1;

    const needleShape = new THREE.Shape();
    needleShape.moveTo(-0.04, 0);
    needleShape.lineTo(0.04, 0);
    needleShape.lineTo(0.015, 1.45);
    needleShape.lineTo(-0.015, 1.45);
    needleShape.closePath();

    const extrudeSettings = {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
    };
    const needleGeo = new THREE.ExtrudeGeometry(needleShape, extrudeSettings);
    const needleMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.8,
      metalness: 0.85,
      roughness: 0.22,
      clearcoat: 1.0,
    });
    const needleMesh = new THREE.Mesh(needleGeo, needleMat);
    needleMesh.position.set(0, 0, -0.02);
    needleGroup.add(needleMesh);
    gaugeGroup.add(needleGroup);

    // 5. Studio Lighting (Warm Key + Cool Hemisphere Fill)
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0b152c, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(2, 4, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x06b6d4, 1.1);
    fillLight.position.set(-3, -2, 3);
    scene.add(fillLight);

    // Mouse tilt tracking
    let targetTiltX = 0.2;
    let targetTiltY = 0;
    const handlePointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetTiltY = nx * 0.4;
      targetTiltX = 0.2 - ny * 0.3;
    };
    const handlePointerLeave = () => {
      targetTiltX = 0.2;
      targetTiltY = 0;
    };
    container.addEventListener('mousemove', handlePointerMove);
    container.addEventListener('mouseleave', handlePointerLeave);

    let rafId = 0;
    let cancelAfterDraw: (() => void) | null = null;
    let disposed = false;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);

      currentAngleRef.current = THREE.MathUtils.damp(
        currentAngleRef.current,
        targetAngleRef.current,
        5,
        delta
      );
      needleGroup.rotation.z = -currentAngleRef.current;

      gaugeGroup.rotation.x = THREE.MathUtils.damp(gaugeGroup.rotation.x, targetTiltX, 6, delta);
      gaugeGroup.rotation.y = THREE.MathUtils.damp(gaugeGroup.rotation.y, targetTiltY, 6, delta);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        cancelAfterDraw = afterDrawGauge(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      cancelAfterDraw = afterDrawGauge(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 120);
      renderer.setSize(w, w, false);
    };
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelAfterDraw?.();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('mousemove', handlePointerMove);
      container.removeEventListener('mouseleave', handlePointerLeave);
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      disposableArcItems.forEach((item) => {
        item.geo.dispose();
        item.mat.dispose();
      });
      bezelGeo.dispose();
      bezelMat.dispose();
      hubGeo.dispose();
      hubMat.dispose();
      needleGeo.dispose();
      needleMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [size, clampedScore]);

  // Fallback 2D render if WebGL unavailable
  if (!webglSupported) {
    return (
      <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-800 bg-[#081024]">
        <div className="text-3xl font-black font-mono text-cyan-400">{clampedScore} / 100</div>
        <div className="text-sm font-semibold text-slate-300 mt-1">
          {localizedLevel} {L('Risk', 'ಅಪಾಯ', 'जोखिम')}
        </div>
      </div>
    );
  }

  // Color text badge
  const levelColor =
    level === 'Critical'
      ? 'text-rose-400 border-rose-500/40 bg-rose-950/40'
      : level === 'High'
      ? 'text-amber-400 border-amber-500/40 bg-amber-950/40'
      : level === 'Medium'
      ? 'text-amber-300 border-amber-500/30 bg-amber-950/30'
      : 'text-emerald-400 border-emerald-500/40 bg-emerald-950/40';

  return (
    <div className="flex flex-col items-center justify-center select-none w-full max-w-full">
      {/* Dedicated Square 3D Canvas + Centered Readout Wrapper */}
      <div
        className="relative aspect-square w-full mx-auto flex items-center justify-center"
        style={{ maxWidth: size }}
      >
        <div
          ref={mountRef}
          className="w-full h-full cursor-pointer transition-transform duration-300 md:hover:scale-105 flex items-center justify-center"
        />

        {/* Center Readout Overlay */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pt-5">
          <span className="text-2xl sm:text-4xl font-black font-mono tracking-tight text-white drop-shadow-md">
            {Math.round(clampedScore)}
          </span>
          <span className="text-[11px] sm:text-xs uppercase font-mono font-bold tracking-widest text-slate-400">
            / 100
          </span>
        </div>
      </div>

      {/* Label and Risk Level Badge */}
      {showDetails && (
        <div className="mt-1.5 flex flex-col items-center gap-1.5 text-center max-w-full">
          <span className="text-xs sm:text-sm font-bold text-slate-300 tracking-wide">{resolvedLabel}</span>
          <span
            className={`px-3 py-0.5 rounded-full text-[11px] sm:text-xs font-mono font-bold uppercase tracking-wider border ${levelColor}`}
          >
            {localizedLevel} {L('Severity', 'ತೀವ್ರತೆ', 'गंभीरता')}
          </span>
        </div>
      )}
    </div>
  );
};
