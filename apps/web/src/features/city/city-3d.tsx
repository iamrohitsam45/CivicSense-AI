'use client';
import type { MapPointDto } from '@civicsense/shared-types';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { inset, inside, project, SAMPLE_WARDS, wardCounts } from './geometry';

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

function Wards({ active, onPick, open }: { active: number | null; onPick: (i: number | null) => void; open: number[] }) {
  const shapes = useMemo(
    () => SAMPLE_WARDS.map((w) => {
      const s = new THREE.Shape(inset(w).map(([x, y]) => new THREE.Vector2(x, y)));
      return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false });
    }),
    [],
  );
  const max = Math.max(1, ...open);
  return shapes.map((g, i) => (
    <mesh
      key={SAMPLE_WARDS[i]!.name} geometry={g} rotation={FLAT} position={[0, active === i ? 0.18 : 0, 0]}
      onPointerOver={(e) => { e.stopPropagation(); onPick(i); }} onPointerOut={() => onPick(null)} onClick={(e) => { e.stopPropagation(); onPick(i); }}
    >
      {/* Brighter ground means more open reports in that ward. */}
      <meshStandardMaterial color={active === i ? '#3f6df0' : new THREE.Color('#0d1840').lerp(new THREE.Color('#23409c'), open[i]! / max)} roughness={0.9} />
    </mesh>
  ));
}

function Buildings() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const r = random(77);
    const out: [number, number, number, number][] = [];
    for (const w of SAMPLE_WARDS) {
      const ring = inset(w, 0.88);
      const [cx, cy] = w.center;
      const core = Math.exp(-Math.hypot(cx + 1.6, cy + 0.6) / 4);
      for (let i = 0, n = 0; i < 140 && n < 46; i++) {
        const p: [number, number] = [cx + (r() - 0.5) * 4.2, cy + (r() - 0.5) * 4.2];
        if (!inside(p, ring)) continue;
        out.push([p[0], p[1], 0.08 + r() * r() * (0.35 + core * 1.3), 0.09 + r() * 0.11]);
        n++;
      }
    }
    return out;
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    items.forEach(([x, y, h, s], i) => {
      m.compose(new THREE.Vector3(x, 0.16 + h / 2, -y), new THREE.Quaternion(), new THREE.Vector3(s, h, s));
      ref.current!.setMatrixAt(i, m);
      ref.current!.setColorAt(i, c.set(i % 5 ? '#4460b4' : '#7d97de'));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.instanceColor!.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} raycast={() => null}>
      <boxGeometry />
      <meshStandardMaterial roughness={0.7} metalness={0.1} />
    </instancedMesh>
  );
}

/** One beacon per stored report, at its rounded public position. */
function Beacons({ points }: { points: MapPointDto[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => points.slice(0, 400), [points]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    list.forEach((p, i) => {
      const [x, y] = project(p.lng, p.lat);
      const h = p.resolved ? 0.5 : p.severity === 'CRITICAL' ? 1.9 : p.severity === 'HIGH' ? 1.25 : 0.85;
      m.compose(new THREE.Vector3(x, 0.16 + h / 2, -y), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
      ref.current!.setMatrixAt(i, m);
      ref.current!.setColorAt(i, c.set(p.resolved ? '#2ee6a0' : p.severity === 'CRITICAL' ? '#ff5f7e' : '#7eb0ff'));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [list]);
  useFrame(({ clock }) => {
    const mat = ref.current?.material as THREE.MeshBasicMaterial | undefined;
    if (mat) mat.opacity = 0.78 + Math.sin(clock.elapsedTime * 1.6) * 0.14;
  });
  if (!list.length) return null;
  return (
    <instancedMesh key={list.length} ref={ref} args={[undefined, undefined, list.length]} raycast={() => null}>
      <cylinderGeometry args={[0.032, 0.05, 1, 6]} />
      <meshBasicMaterial transparent opacity={0.85} toneMapped={false} />
    </instancedMesh>
  );
}

export default function City3D({ points, active, onPick }: { points: MapPointDto[]; active: number | null; onPick: (i: number | null) => void }) {
  const open = useMemo(() => wardCounts(points).map((w) => w.open), [points]);
  return (
    <Canvas dpr={[1, 1.6]} camera={{ position: [3.5, 11.5, 15.5], fov: 39 }} gl={{ antialias: true, powerPreference: 'low-power' }} aria-hidden>
      <hemisphereLight args={['#a9c1ff', '#0a1330', 1.05]} />
      <directionalLight position={[6, 10, 4]} intensity={1.7} />
      <group position={[-0.4, 0.6, 0]}>
        <Wards active={active} onPick={onPick} open={open} />
        <Buildings />
        <Beacons points={points} />
      </group>
      <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.35} minPolarAngle={0.5} maxPolarAngle={1.2} />
    </Canvas>
  );
}
