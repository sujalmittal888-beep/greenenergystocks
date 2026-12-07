import { Html, Line, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer } from '@react-three/postprocessing';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { VAR, type VarKey } from '@/data/constants';
import { layout3d, type GraphData } from '@/lib/graphModel';
import { useColors, type Colors } from '@/state/hooks';
import { reducedMotion } from '@/state/store';

interface Props { data: GraphData; height?: number | string; hero?: boolean; selected?: string | null; onSelect?: (id: string | null) => void; fallback?: ReactNode }
type Tier = 'probe' | 'high' | 'low';
const STEP = 0.22; // seconds between nodes while the network assembles

function Scene({ data, hero, selected, onSelect, c, still, tier, onProbe }: Props & { c: Colors; still: boolean; tier: Tier; onProbe: (fast: boolean) => void }) {
  const low = tier !== 'high';
  const group = useRef<THREE.Group>(null), t0 = useRef<number | null>(null);
  const pos = useMemo(() => layout3d(data), [data]);
  const order = useMemo(() => new Map([...data.nodes].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).map((n, i) => [n.id, i])), [data]);
  const maxNet = Math.max(...data.nodes.map((n) => Math.abs(n.net)), 1e-9), maxE = Math.max(...data.links.map((l) => l.e), 1e-9);
  const probe = useRef({ n: 0, t: 0 }), invalidate = useThree((st) => st.invalidate);
  // Low-power tier renders on demand at ~12 fps instead of every animation frame.
  useEffect(() => { if (tier !== 'low' || still) return; const id = setInterval(() => invalidate(), 80); return () => clearInterval(id); }, [tier, still, invalidate]);
  const nodeRefs = useRef(new Map<string, THREE.Group>()), linkRefs = useRef(new Map<number, THREE.Object3D>()), dots = useRef(new Map<number, THREE.Mesh>());
  useFrame((state, dt) => {
    t0.current ??= state.clock.elapsedTime;
    // Adaptive quality: the first frames render cheaply (no post-processing, reduced resolution). Only if they average
    // under 25 ms does the scene upgrade to bloom / depth of field; otherwise it stays light and renders at ~12 fps.
    if (tier === 'probe' && probe.current.n < 24) { probe.current.n++; if (probe.current.n > 4) probe.current.t += dt; if (probe.current.n === 24) onProbe(probe.current.t / 20 < 0.025); }
    const t = still ? 1e6 : state.clock.elapsedTime - t0.current;
    if (group.current && !still) group.current.rotation.y += dt * (hero ? 0.09 : 0.03);
    for (const n of data.nodes) {
      const g = nodeRefs.current.get(n.id);
      if (g) g.scale.setScalar(Math.min(1, Math.max(0, (t - order.get(n.id)! * STEP) / 0.5)));
    }
    data.links.forEach((l, i) => {
      const on = t > (Math.max(order.get(l.source)!, order.get(l.target)!) + 1.5) * STEP;
      const o = linkRefs.current.get(i); if (o) o.visible = on;
      const d = dots.current.get(i);
      if (d) {
        d.visible = on && !still;
        const a = pos[l.source]!, b = pos[l.target]!, u = (t * (0.08 + 0.5 * (l.e / maxE)) + i * 0.37) % 1;
        d.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      }
    });
  });
  return (
    <>
      <color attach="background" args={[c.bg]} />
      <ambientLight intensity={c.dark ? 0.5 : 1.3} />
      <pointLight position={[8, 10, 8]} intensity={80} />
      <group ref={group}>
        {data.links.map((l, i) => (
          <group key={`${l.source}>${l.target}`} ref={(o) => { if (o) linkRefs.current.set(i, o); }}>
            <Line points={[pos[l.source]!, pos[l.target]!]} color={c.dark ? '#94A3B8' : '#475569'} lineWidth={0.4 + 3 * (l.e / maxE)} transparent opacity={(l.faded ? 0.12 : 0.22) + 0.5 * (l.e / maxE)} dashed={l.faded} dashSize={0.18} gapSize={0.14} />
          </group>
        ))}
        {data.links.map((l, i) => (
          <mesh key={`p${l.source}>${l.target}`} ref={(o) => { if (o) dots.current.set(i, o); }}>
            <sphereGeometry args={[0.045 + 0.05 * (l.e / maxE), 8, 8]} />
            <meshBasicMaterial color={c.dark ? '#FDE68A' : '#B45309'} toneMapped={false} />
          </mesh>
        ))}
        {data.nodes.map((n) => {
          const r = 0.22 + 0.42 * Math.sqrt(Math.abs(n.net) / maxNet), col = n.net >= 0 ? c.transmit : c.receive, macro = VAR[n.id as VarKey].family === 'macro';
          return (
            <group key={n.id} position={pos[n.id]} ref={(o) => { if (o) nodeRefs.current.set(n.id, o); }}>
              <mesh onClick={(e) => { e.stopPropagation(); onSelect?.(n.id === selected ? null : n.id); }}>
                {macro ? <boxGeometry args={[r * 1.5, r * 1.5, r * 1.5]} /> : <sphereGeometry args={[r, 28, 28]} />}
                <meshStandardMaterial color={col} emissive={col} emissiveIntensity={c.dark ? 1.4 : 0.25} toneMapped={false} roughness={0.35} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[r * (macro ? 1.45 : 1.3), 0.035, 8, 40]} />
                <meshBasicMaterial color={c.v(n.id)} toneMapped={false} />
              </mesh>
              <Html center distanceFactor={hero ? 9 : 10} position={[0, -r - 0.42, 0]} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
                <span style={{ color: c.ink, font: '600 13px Inter Variable, sans-serif', textShadow: c.dark ? '0 1px 6px #000' : 'none', outline: n.id === selected ? `1px solid ${c.ink}` : 'none', padding: '1px 4px', borderRadius: 4 }}>
                  {n.net >= 0 ? '▲' : '▼'} {VAR[n.id as VarKey].short}
                </span>
              </Html>
            </group>
          );
        })}
      </group>
      <OrbitControls enablePan={false} enableZoom={!hero} minDistance={5} maxDistance={22} />
      {c.dark && !low && (
        <EffectComposer>
          <Bloom intensity={1.1} luminanceThreshold={0.25} luminanceSmoothing={0.4} mipmapBlur />
          {hero ? <DepthOfField focusDistance={0.02} focalLength={0.06} bokehScale={2.2} /> : <></>}
        </EffectComposer>
      )}
    </>
  );
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('3D view unavailable, falling back to 2D', e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
const hasWebGL = () => { try { const cv = document.createElement('canvas'); return !!(cv.getContext('webgl2') || cv.getContext('webgl')); } catch { return false; } };

/** 3D dependency network (react-three-fiber + drei, bloom / depth of field in the dark theme). Falls back when WebGL is unavailable. */
export default function Network3D(props: Props) {
  const c = useColors(), still = reducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const [tier, setTier] = useState<Tier>('probe'), [visible, setVisible] = useState(true), [ready, setReady] = useState(false);
  useEffect(() => { // mount after first paint; stop rendering while off-screen or in a background tab
    const idle = setTimeout(() => setReady(true), 350);
    const io = new IntersectionObserver((e) => setVisible(e[0]!.isIntersecting && !document.hidden));
    if (wrap.current) io.observe(wrap.current);
    const vis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(idle); io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const fb = props.fallback ?? <p className="p-6 text-sm text-mute">WebGL is not available in this browser — use the 2D network instead.</p>;
  if (!hasWebGL() || props.data.nodes.length < 3) return <>{fb}</>;
  return (
    <Boundary fallback={fb}>
      <div ref={wrap} style={{ height: props.height ?? 520 }} role="img" aria-label="3D dependency network: node size is absolute net dependency, warm nodes transmit, cool nodes receive">
        {ready && (
          <Canvas key={`${props.data.nodes.map((n) => n.id).join()}|${c.dark}`} camera={{ position: [0, 2.5, props.hero ? 13 : 12], fov: 45 }} dpr={tier === 'high' ? [1, 1.75] : 0.75}
            frameloop={!visible ? 'never' : tier === 'low' || still ? 'demand' : 'always'} gl={{ antialias: true, powerPreference: 'high-performance' }}>
            <Scene {...props} c={c} still={still} tier={still ? 'high' : tier} onProbe={(fast) => setTier(fast ? 'high' : 'low')} />
          </Canvas>
        )}
      </div>
    </Boundary>
  );
}
