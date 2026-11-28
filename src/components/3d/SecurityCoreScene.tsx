import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ShieldAlert,
  Play,
  Pause,
  Maximize2,
  ExternalLink,
  Sparkles,
  Info,
  CheckCircle2,
  X,
  Eye,
  Sliders,
  Compass,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { RiskBadge } from '../common/RiskBadge';
import { ThreatNodeData } from './ThreatNode';

export const DEMO_THREAT_NODES: ThreatNodeData[] = [
  {
    id: 'threat-1',
    name: 'Mule Account Burst Inversion',
    category: 'Transaction Fraud',
    severity: 'Critical',
    description: '3 consecutive transfers of ₹99,990 flagged right beneath statutory limit to recipient MULE-9912.',
    targetModule: 'fraud',
    position: [2.3, 0.8, 1.2],
    color: 0xa855f7, // Purple/Critical
  },
  {
    id: 'threat-2',
    name: 'Bank KYC Deceptive Domain (.xyz)',
    category: 'URL Phishing',
    severity: 'Critical',
    description: 'Active smishing vector targeting NetBanking credentials via http://hdfc-kyc-service.xyz.',
    targetModule: 'url',
    position: [-2.1, 1.4, -0.9],
    color: 0xf43f5e, // Rose/High
  },
  {
    id: 'threat-3',
    name: 'Reverse QR UPI Collect Trap',
    category: 'UPI Safety',
    severity: 'High',
    description: 'Marketplace buyer asking seller to scan QR code and input UPI PIN to "receive payment".',
    targetModule: 'upi',
    position: [1.6, -1.5, 1.8],
    color: 0xf59e0b, // Amber/Medium
  },
  {
    id: 'threat-4',
    name: 'Nocturnal Velocity Anomaly (02:14 AM)',
    category: 'Transaction Fraud',
    severity: 'Medium',
    description: 'High-value card transactions executed during off-hours window with IP proxy detected.',
    targetModule: 'fraud',
    position: [-1.8, -1.1, -1.6],
    color: 0x38bdf8, // Cyan/Info
  },
  {
    id: 'threat-5',
    name: 'Verified Retail Settlement Gateway',
    category: 'Nominal Traffic',
    severity: 'Low',
    description: 'Swiggy & Amazon e-commerce checkout batch cleared with zero risk triggers.',
    targetModule: 'fraud',
    position: [0.3, 2.2, -1.0],
    color: 0x10b981, // Emerald/Low
  },
];

interface SecurityCoreSceneProps {
  onNavigateToModule: (module: string) => void;
  selectedRiskFilter?: string;
}

type CameraPreset = 'command' | 'radar' | 'orbit' | 'macro';

export const SecurityCoreScene: React.FC<SecurityCoreSceneProps> = ({
  onNavigateToModule,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [activeThreat, setActiveThreat] = useState<ThreatNodeData | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);
  const [explodedFactor, setExplodedFactor] = useState(0); // 0 to 1
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('command');
  const [controlsCollapsed, setControlsCollapsed] = useState(false);

  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;

  const explodedRef = useRef(0);
  explodedRef.current = explodedFactor;

  const cameraPresetRef = useRef<CameraPreset>('command');
  cameraPresetRef.current = cameraPreset;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Check WebGL availability
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
      if (!gl) {
        setWebglSupported(false);
        return;
      }
    } catch {
      setWebglSupported(false);
      return;
    }

    // 1. Scene & Atmosphere Setup
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040711, 0.05);

    const initW = Math.max(container.clientWidth, 240);
    const initH = Math.max(container.clientHeight, 200);
    const camera = new THREE.PerspectiveCamera(45, initW / initH, 0.1, 100);
    camera.position.set(0, 1.2, 7.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(initW, initH, false);
    renderer.domElement.className = 'w-full h-full block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    // Master Group
    const coreGroup = new THREE.Group();
    scene.add(coreGroup);

    // 1. Central Quantum Core (Geodesic icosahedron)
    const coreGeo = new THREE.IcosahedronGeometry(1.2, 2);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.9,
      transparent: true,
      opacity: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreGroup.add(coreMesh);

    // Outer Wireframe Shield Shell 1
    const wireMat1 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.4,
    });
    const wireMesh1 = new THREE.Mesh(coreGeo, wireMat1);
    wireMesh1.scale.setScalar(1.08);
    coreGroup.add(wireMesh1);

    // Outer Wireframe Shield Shell 2 (Explodable)
    const wireMat2 = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
    });
    const wireMesh2 = new THREE.Mesh(coreGeo, wireMat2);
    wireMesh2.scale.setScalar(1.25);
    coreGroup.add(wireMesh2);

    // Inner pulsing plasma core
    const innerGeo = new THREE.SphereGeometry(0.7, 24, 24);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      wireframe: false,
    });
    const innerCore = new THREE.Mesh(innerGeo, innerMat);
    coreGroup.add(innerCore);

    // 2. Concentric Gimbal Orbital Rings (With Exploded Distance Tracking)
    const ringGeo1 = new THREE.TorusGeometry(2.1, 0.03, 16, 120);
    const ringMat1 = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.3,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI / 3;
    ring1.rotation.y = Math.PI / 6;
    coreGroup.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(2.6, 0.025, 16, 120);
    const ringMat2 = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      roughness: 0.2,
      metalness: 0.85,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.3,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI / 4;
    ring2.rotation.z = Math.PI / 4;
    coreGroup.add(ring2);

    const ringGeo3 = new THREE.TorusGeometry(3.1, 0.02, 16, 140);
    const ringMat3 = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.3,
      metalness: 0.9,
      transparent: true,
      opacity: 0.65,
    });
    const ring3 = new THREE.Mesh(ringGeo3, ringMat3);
    ring3.rotation.y = Math.PI / 2;
    coreGroup.add(ring3);

    // 3. Scanning Radar Pulse Plane
    const radarGeo = new THREE.RingGeometry(0.4, 3.5, 64, 1, 0, Math.PI / 2.8);
    const radarMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const radarMesh = new THREE.Mesh(radarGeo, radarMat);
    radarMesh.rotation.x = Math.PI / 2;
    coreGroup.add(radarMesh);

    // 4. Contact Shadow Plane at Base
    const shadowGeo = new THREE.PlaneGeometry(6, 6);
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 0, 64, 64, 60);
      grad.addColorStop(0, 'rgba(6, 182, 212, 0.3)');
      grad.addColorStop(0.5, 'rgba(4, 7, 17, 0.8)');
      grad.addColorStop(1, 'rgba(4, 7, 17, 0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -2.6;
    scene.add(shadowMesh);

    // 5. Floating Cyber Particle Swarm
    const particleCount = 480;
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);

    const color1 = new THREE.Color(0x06b6d4); // Cyan
    const color2 = new THREE.Color(0xa855f7); // Purple

    for (let i = 0; i < particleCount; i++) {
      const radius = 1.8 + Math.random() * 2.8;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);

      const mixedColor = color1.clone().lerp(color2, Math.random());
      colors[i * 3] = mixedColor.r;
      colors[i * 3 + 1] = mixedColor.g;
      colors[i * 3 + 2] = mixedColor.b;
    }

    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.PointsMaterial({
      size: 0.05,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
    });
    const particleSystem = new THREE.Points(particleGeo, particleMat);
    coreGroup.add(particleSystem);

    // 6. Interactive Threat Marker Meshes
    const threatMeshMap = new Map<THREE.Mesh, ThreatNodeData>();
    const threatNodesGroup = new THREE.Group();
    coreGroup.add(threatNodesGroup);

    DEMO_THREAT_NODES.forEach((threat) => {
      const markerGroup = new THREE.Group();
      markerGroup.position.set(...threat.position);

      // Core sphere
      const markerGeo = new THREE.SphereGeometry(0.13, 20, 20);
      const markerMat = new THREE.MeshStandardMaterial({
        color: threat.color,
        emissive: threat.color,
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.8,
      });
      const markerMesh = new THREE.Mesh(markerGeo, markerMat);
      markerMesh.userData = { threat };
      markerGroup.add(markerMesh);
      threatMeshMap.set(markerMesh, threat);

      // Pulsing beacon ring
      const beaconGeo = new THREE.RingGeometry(0.18, 0.24, 28);
      const beaconMat = new THREE.MeshBasicMaterial({
        color: threat.color,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      });
      const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
      beaconMesh.lookAt(camera.position);
      markerGroup.add(beaconMesh);

      // Line to center
      const lineMat = new THREE.LineBasicMaterial({
        color: threat.color,
        transparent: true,
        opacity: 0.25,
      });
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(...threat.position).multiplyScalar(-1),
      ]);
      const line = new THREE.Line(lineGeo, lineMat);
      markerGroup.add(line);

      threatNodesGroup.add(markerGroup);
    });

    // 7. Lighting Rig (Warm Key, Cool Fill, Cyber Accent)
    const ambientLight = new THREE.AmbientLight(0x0a1628, 1.4);
    scene.add(ambientLight);

    const cyanLight = new THREE.PointLight(0x06b6d4, 3.5, 20);
    cyanLight.position.set(4, 5, 4);
    scene.add(cyanLight);

    const purpleLight = new THREE.PointLight(0xa855f7, 3, 20);
    purpleLight.position.set(-4, -3, 3);
    scene.add(purpleLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(0, 8, 6);
    scene.add(keyLight);

    // Raycaster for user interaction
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let hoveredMesh: THREE.Mesh | null = null;

    // Mouse parallax tracking
    const mouseTarget = { x: 0, y: 0 };
    const onMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      mouse.x = x;
      mouse.y = y;
      mouseTarget.x = x * 0.45;
      mouseTarget.y = y * 0.3;

      // Raycasting
      raycaster.setFromCamera(mouse, camera);
      const meshes = Array.from(threatMeshMap.keys());
      const intersects = raycaster.intersectObjects(meshes, false);

      if (intersects.length > 0) {
        const hit = intersects[0].object as THREE.Mesh;
        if (hoveredMesh !== hit) {
          if (hoveredMesh) hoveredMesh.scale.set(1, 1, 1);
          hoveredMesh = hit;
          hoveredMesh.scale.set(1.5, 1.5, 1.5);
          container.style.cursor = 'pointer';
        }
      } else {
        if (hoveredMesh) {
          hoveredMesh.scale.set(1, 1, 1);
          hoveredMesh = null;
          container.style.cursor = 'default';
        }
      }
    };

    const onClick = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const meshes = Array.from(threatMeshMap.keys());
      const intersects = raycaster.intersectObjects(meshes, false);

      if (intersects.length > 0) {
        const hit = intersects[0].object as THREE.Mesh;
        const threat = threatMeshMap.get(hit);
        if (threat) {
          setActiveThreat(threat);
        }
      }
    };

    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('click', onClick);

    // Resize handler (supports orientation changes, sidebar toggle, and dynamic mobile height)
    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    // Target camera positions for presets
    const presetPositions: Record<CameraPreset, { x: number; y: number; z: number }> = {
      command: { x: 0, y: 1.2, z: 7.2 },
      radar: { x: 0, y: 8.5, z: 1.5 },
      orbit: { x: 5.5, y: 3.2, z: 5.5 },
      macro: { x: 0, y: 0.3, z: 3.8 },
    };

    // Animation Loop
    let animId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      const elapsed = clock.getElapsedTime();

      if (!isPausedRef.current) {
        // Continuous Core Rotation
        coreMesh.rotation.y += 0.35 * delta;
        wireMesh1.rotation.y -= 0.25 * delta;
        wireMesh2.rotation.x += 0.15 * delta;
        innerCore.scale.setScalar(0.7 + Math.sin(elapsed * 3) * 0.08);

        // Orbital ring kinematics
        ring1.rotation.z += 0.45 * delta;
        ring2.rotation.y += 0.4 * delta;
        ring3.rotation.x += 0.3 * delta;

        // Radar scan sweep
        radarMesh.rotation.z += 0.95 * delta;

        // Particle cloud slow drift
        particleSystem.rotation.y += 0.09 * delta;
      }

      // Smooth Exploded View Layer Separation Interpolation
      const exp = explodedRef.current;
      const targetScale1 = 1 + exp * 0.45;
      const targetScale2 = 1 + exp * 0.9;
      const targetScale3 = 1 + exp * 1.35;

      ring1.scale.setScalar(THREE.MathUtils.damp(ring1.scale.x, targetScale1, 4, delta));
      ring2.scale.setScalar(THREE.MathUtils.damp(ring2.scale.x, targetScale2, 4, delta));
      ring3.scale.setScalar(THREE.MathUtils.damp(ring3.scale.x, targetScale3, 4, delta));
      wireMesh2.scale.setScalar(THREE.MathUtils.damp(wireMesh2.scale.x, 1.25 + exp * 0.8, 4, delta));

      // Camera preset interpolation + damped parallax
      const targetCam = presetPositions[cameraPresetRef.current] || presetPositions.command;
      const finalX = targetCam.x + mouseTarget.x * 2;
      const finalY = targetCam.y + mouseTarget.y * 1.5;
      const finalZ = targetCam.z;

      camera.position.x = THREE.MathUtils.damp(camera.position.x, finalX, 3.5, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, finalY, 3.5, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, finalZ, 3.5, delta);
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('click', onClick);

      // Disposal
      coreGeo.dispose();
      coreMat.dispose();
      wireMat1.dispose();
      wireMat2.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      ringGeo3.dispose();
      ringMat3.dispose();
      radarGeo.dispose();
      radarMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();

      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full min-w-0 rounded-2xl border border-cyan-500/35 bg-gradient-to-b from-[#061026] via-[#040817] to-[#060c1d] overflow-hidden shadow-2xl shadow-cyan-950/40 flex flex-col">
      {/* Background Cyber Grid */}
      <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none" />

      {/* Top Header Badge & Preset Navigation (in-flow on mobile/tablet, floating overlay on lg+) */}
      <div className="relative lg:absolute lg:top-4 lg:inset-x-4 z-20 p-2.5 sm:p-3 lg:p-0 border-b border-slate-800/70 lg:border-none bg-[#061026]/80 lg:bg-transparent flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-3 lg:pointer-events-none">
        <div className="flex items-center gap-2 lg:pointer-events-auto min-w-0 max-w-full">
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/50 bg-slate-950/90 px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-base text-cyan-300 backdrop-blur-md shadow-xl font-bold min-w-0 max-w-full">
            <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-cyan-400 shrink-0" />
            <span className="uppercase tracking-wider truncate">
              FinShield 3D Security Core
            </span>
          </div>

          <div className="hidden xl:flex items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-950/80 px-3.5 py-2 text-xs sm:text-sm font-mono font-semibold text-purple-200 backdrop-blur-md shrink-0">
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
            <span>Interactive Threat Constellation</span>
          </div>
        </div>

        {/* Camera Preset Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/90 border border-slate-800 backdrop-blur-md lg:pointer-events-auto w-full sm:w-auto max-w-full">
          <button
            type="button"
            onClick={() => setCameraPreset('command')}
            className={`min-h-[40px] sm:min-h-[36px] px-2 py-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-mono font-semibold transition-all cursor-pointer ${
              cameraPreset === 'command'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Command View
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('radar')}
            className={`min-h-[40px] sm:min-h-[36px] px-2 py-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-mono font-semibold transition-all cursor-pointer ${
              cameraPreset === 'radar'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Top Radar
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('orbit')}
            className={`min-h-[40px] sm:min-h-[36px] px-2 py-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-mono font-semibold transition-all cursor-pointer ${
              cameraPreset === 'orbit'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Orbit Angle
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('macro')}
            className={`min-h-[40px] sm:min-h-[36px] px-2 py-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-mono font-semibold transition-all cursor-pointer ${
              cameraPreset === 'macro'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Core Macro
          </button>
        </div>
      </div>

      {/* 3D WebGL Canvas Container */}
      {webglSupported ? (
        <div
          ref={mountRef}
          className="relative w-full h-[210px] sm:h-[280px] lg:h-[480px] xl:h-[520px] [@media(max-height:500px)]:h-[200px] select-none touch-pan-y"
        />
      ) : (
        <div className="h-[210px] sm:h-[280px] lg:h-[480px] [@media(max-height:500px)]:h-[200px] flex flex-col items-center justify-center p-5 text-center space-y-3 bg-slate-950/90">
          <ShieldAlert className="h-10 w-10 sm:h-12 sm:w-12 text-cyan-400" />
          <div className="font-bold text-white text-base sm:text-lg">Hardware 3D Acceleration Standby</div>
          <p className="text-xs sm:text-base text-slate-300 max-w-md">
            WebGL rendering is running in heuristic safeguard mode. Real-time transaction scanning and fraud detection remain fully operational.
          </p>
        </div>
      )}

      {/* Unified Bottom Control Dock (in-flow on mobile/tablet, floating overlay on lg+) */}
      <div className="relative lg:absolute lg:bottom-3 lg:inset-x-6 z-20 p-2.5 sm:p-3 lg:p-0 border-t border-slate-800/70 lg:border-none bg-[#060c1d]/90 lg:bg-transparent lg:pointer-events-none">
        <div className="max-w-4xl mx-auto lg:pointer-events-auto">
          {/* Collapse/Expand Toggle */}
          <div className="flex justify-center mb-1.5 lg:-mb-1">
            <button
              type="button"
              onClick={() => setControlsCollapsed(!controlsCollapsed)}
              className="flex min-h-[38px] items-center gap-1.5 px-3 py-1 rounded-lg lg:rounded-b-none lg:rounded-t-lg bg-slate-900/90 border lg:border-b-0 border-slate-700 text-xs font-mono font-semibold text-slate-300 hover:text-white cursor-pointer backdrop-blur-md"
            >
              {controlsCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Show 3D Controls</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Collapse Dock</span>
                </>
              )}
            </button>
          </div>

          {!controlsCollapsed && (
            <div className="rounded-xl lg:rounded-2xl border border-slate-700/80 bg-slate-950/95 backdrop-blur-lg p-3 sm:p-4 shadow-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              {/* Exploded View Slider */}
              <div className="flex items-center gap-2 w-full lg:w-auto min-w-0">
                <Sliders className="h-4 w-4 text-cyan-400 shrink-0" />
                <span className="text-xs sm:text-sm font-mono font-bold text-slate-300 whitespace-nowrap">
                  Exploded:
                </span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={explodedFactor}
                  onChange={(e) => setExplodedFactor(parseFloat(e.target.value))}
                  className="flex-1 min-w-0 lg:flex-none lg:w-32 accent-cyan-400 cursor-pointer"
                />
                <span className="text-xs font-mono font-bold text-cyan-400 w-9 text-right shrink-0">
                  {Math.round(explodedFactor * 100)}%
                </span>
              </div>

              {/* Threat Nodes Quick Selector */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full lg:w-auto min-w-0">
                <span className="text-xs font-mono font-bold text-slate-400 whitespace-nowrap hidden xl:inline">
                  Select Threat:
                </span>
                {DEMO_THREAT_NODES.slice(0, 3).map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setActiveThreat(node)}
                    className={`min-h-[40px] sm:min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-mono font-semibold transition-all flex items-center gap-1.5 cursor-pointer min-w-0 max-w-full ${
                      activeThreat?.id === node.id
                        ? 'border-cyan-400 bg-cyan-950/90 text-white shadow-md'
                        : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: `#${node.color.toString(16).padStart(6, '0')}` }}
                    />
                    <span className="truncate max-w-[140px] sm:max-w-[120px]">{node.name}</span>
                  </button>
                ))}
              </div>

              {/* Motion Control Button */}
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPaused(!isPaused)}
                  className="w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 min-h-[40px] sm:min-h-[38px] text-xs font-mono font-semibold text-slate-200 hover:text-white hover:border-cyan-500 transition-all cursor-pointer"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Selected Threat Detail Modal (full-viewport on mobile/tablet so it never clips) */}
      {activeThreat && (
        <div className="fixed inset-0 z-50 lg:absolute lg:z-30 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg max-h-[90dvh] lg:max-h-full overflow-y-auto rounded-2xl border border-cyan-500/50 bg-[#08122a] p-4 sm:p-6 shadow-2xl space-y-3 sm:space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <RiskBadge level={activeThreat.severity} size="sm" />
                  <span className="text-xs font-mono text-slate-300 font-semibold">
                    Category: {activeThreat.category}
                  </span>
                </div>
                <h4 className="text-base sm:text-xl font-bold text-white tracking-tight break-words">
                  {activeThreat.name}
                </h4>
              </div>

              <button
                type="button"
                onClick={() => setActiveThreat(null)}
                aria-label="Dismiss threat detail"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs sm:text-base text-slate-200 leading-relaxed bg-slate-900/80 p-3 sm:p-4 rounded-xl border border-slate-800">
              {activeThreat.description}
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setActiveThreat(null)}
                className="w-full sm:w-auto min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Dismiss
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigateToModule(activeThreat.targetModule);
                  setActiveThreat(null);
                }}
                className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 sm:px-5 py-2.5 text-sm sm:text-base font-bold text-slate-950 shadow-lg hover:brightness-110 transition-all cursor-pointer"
              >
                <span>Investigate in {activeThreat.category}</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
