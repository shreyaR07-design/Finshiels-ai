import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from './proceduralModels';

interface ImmersiveSceneProps {
  activeModule?: string;
  intensity?: 'subtle' | 'medium' | 'vibrant';
  reducedMotion?: boolean;
}

function afterDraw(fn: () => void): () => void {
  let canceled = false;
  let timerId: number | undefined;
  const rafId = requestAnimationFrame(() => {
    if (!canceled) {
      timerId = window.setTimeout(fn, 0);
    }
  });
  return () => {
    canceled = true;
    cancelAnimationFrame(rafId);
    if (timerId !== undefined) clearTimeout(timerId);
  };
}

/**
 * ImmersiveScene: Persistent global ambient 3D cyberspace renderer.
 * Keeps the WebGL context mounted across module switches, adapts dynamically
 * via refs, uses InstancedMesh telemetry nodes, RoomEnvironment IBL, and
 * software-WebGL afterDraw pacing.
 */
export const ImmersiveScene: React.FC<ImmersiveSceneProps> = ({
  intensity = 'subtle',
  reducedMotion = false,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL();

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040711, 0.042);

    const initW = Math.max(container.clientWidth || window.innerWidth, 1);
    const initH = Math.max(container.clientHeight || window.innerHeight, 1);

    const camera = new THREE.PerspectiveCamera(
      55,
      initW / initH,
      0.1,
      180
    );
    camera.position.set(0, 4, 18);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(initW, initH, false);
    renderer.domElement.className = 'w-full h-full block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    // Studio IBL on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    envScene.dispose();
    pmremGenerator.dispose();

    // 1. Cyber Horizon Grid Floor
    const gridHelper = new THREE.GridHelper(120, 60, 0x06b6d4, 0x142247);
    gridHelper.position.y = -6;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.16;
    scene.add(gridHelper);

    // 2. InstancedMesh Cyber Telemetry Node Constellation
    const nodeCount = isSoftwareGl ? 72 : 128;
    const nodeGeo = new THREE.OctahedronGeometry(0.14, 0);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.78,
      roughness: 0.28,
      emissive: 0x0891b2,
      emissiveIntensity: 0.35,
    });
    const instancedNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, nodeCount);
    const dummy = new THREE.Object3D();
    const palette = [
      new THREE.Color(0x06b6d4),
      new THREE.Color(0xa855f7),
      new THREE.Color(0xf43f5e),
      new THREE.Color(0x10b981),
    ];

    for (let i = 0; i < nodeCount; i++) {
      dummy.position.set(
        (Math.random() - 0.5) * 56,
        (Math.random() - 0.2) * 22,
        (Math.random() - 0.5) * 46
      );
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      const s = 0.7 + Math.random() * 1.1;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instancedNodes.setMatrixAt(i, dummy.matrix);
      instancedNodes.setColorAt(i, palette[i % palette.length]);
    }
    instancedNodes.instanceMatrix.needsUpdate = true;
    if (instancedNodes.instanceColor) instancedNodes.instanceColor.needsUpdate = true;
    instancedNodes.computeBoundingSphere();
    scene.add(instancedNodes);

    // 3. Multi-Part Outer Orbital Ring Assembly
    const ringGroup = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(9, 0.055, 10, 72);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      metalness: 0.85,
      roughness: 0.28,
      transparent: true,
      opacity: 0.2,
    });
    const ring1 = new THREE.Mesh(ringGeo, ringMat);
    ring1.rotation.x = Math.PI / 2.3;
    ringGroup.add(ring1);

    const ring2 = new THREE.Mesh(ringGeo, ringMat);
    ring2.scale.setScalar(1.38);
    ring2.rotation.y = Math.PI / 4;
    ringGroup.add(ring2);
    scene.add(ringGroup);

    // 4. Hemisphere + Rim Lighting
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x081024, 1.0);
    scene.add(hemiLight);

    const pointLight1 = new THREE.PointLight(0x06b6d4, 2.2, 55);
    pointLight1.position.set(10, 8, 5);
    scene.add(pointLight1);

    const pointLight2 = new THREE.PointLight(0xa855f7, 1.8, 55);
    pointLight2.position.set(-10, -4, 5);
    scene.add(pointLight2);

    const handleMouseMove = (e: MouseEvent) => {
      mouseRef.current.targetX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      mouseRef.current.targetY = -(e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth || window.innerWidth, 1);
      const h = Math.max(container.clientHeight || window.innerHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    let rafId = 0;
    let cancelAfterDraw: (() => void) | null = null;
    let disposed = false;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      const targetGridOpacity =
        intensityRef.current === 'vibrant'
          ? 0.32
          : intensityRef.current === 'medium'
            ? 0.22
            : 0.14;
      gridMat.opacity = THREE.MathUtils.damp(gridMat.opacity, targetGridOpacity, 4, delta);

      if (!reducedMotionRef.current) {
        const dampAlpha = 1 - Math.exp(-3.0 * delta);
        mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * dampAlpha;
        mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * dampAlpha;

        camera.position.x = mouseRef.current.x * 2.2;
        camera.position.y = 4 + mouseRef.current.y * 1.3;
        camera.lookAt(0, 0, 0);

        instancedNodes.rotation.y = elapsed * 0.018;
        instancedNodes.rotation.x = Math.sin(elapsed * 0.03) * 0.04;
        gridHelper.position.z = (elapsed * 1.8) % 4;
        ringGroup.rotation.z = elapsed * 0.015;
        ringGroup.rotation.y = elapsed * 0.01;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        cancelAfterDraw = afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      cancelAfterDraw = afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelAfterDraw?.();
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      nodeGeo.dispose();
      nodeMat.dispose();
      gridHelper.geometry.dispose();
      gridMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden opacity-90 transition-opacity duration-700"
      aria-hidden="true"
    />
  );
};
