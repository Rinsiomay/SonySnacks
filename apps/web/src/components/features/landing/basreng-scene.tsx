"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { buildBasreng, buildCrumbGeometry, buildLeafGeometry } from "./basreng-geometry";
import { BASRENG_BREAK_START, basrengRejoinProgress, scrollState, smoothstep } from "./scroll-state";

const TEXTURES = {
  albedo: "/landing/textures/basreng_albedo.webp",
  normal: "/landing/textures/basreng_normal.webp",
  rough: "/landing/textures/basreng_rough.webp",
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

// Objek bantu untuk menyusun matriks instance, dipakai ulang tiap frame.
const dummy = new THREE.Object3D();

// Pencahayaan studio lembut seperti foto produk: environment map dari RoomEnvironment.
function StudioEnvironment() {
  const gl = useThree((state) => state.gl);
  const env = useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return texture;
  }, [gl]);
  useEffect(() => () => env.dispose(), [env]);
  return <primitive object={env} attach="environment" />;
}

function useBasrengMaterial() {
  const gl = useThree((state) => state.gl);
  const material = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const aniso = gl.capabilities.getMaxAnisotropy();
    const load = (url: string) => {
      const texture = loader.load(url);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = aniso;
      return texture;
    };
    const map = load(TEXTURES.albedo);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshPhysicalMaterial({
      map,
      normalMap: load(TEXTURES.normal),
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: load(TEXTURES.rough),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      // Lapisan "debu" bumbu yang membuat permukaan terlihat kering dan matte.
      sheen: 0.25,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color("#f4efe2"),
    });
  }, [gl]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.normalMap?.dispose();
      material.roughnessMap?.dispose();
      material.dispose();
    },
    [material],
  );
  return material;
}

function Basreng({ onUnavailable }: { onUnavailable: () => void }) {
  const { chunks, crumbs, leaves } = useMemo(() => buildBasreng({ seed: 21 }), []);
  const material = useBasrengMaterial();
  const crumbGeo = useMemo(() => buildCrumbGeometry(), []);
  const leafGeo = useMemo(() => buildLeafGeometry(), []);
  const leafMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), []);
  const viewportWidth = useThree((state) => state.viewport.width);
  const canvas = useThree((state) => state.gl.domElement);

  const outer = useRef<THREE.Group>(null);
  const group = useRef<THREE.Group>(null);
  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const crumbMesh = useRef<THREE.InstancedMesh>(null);
  const leafMesh = useRef<THREE.InstancedMesh>(null);
  const motion = useRef({ e: 0, intro: 0, shake: 0, mx: 0, my: 0, after: 0 });

  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onUnavailable);
    return () => canvas.removeEventListener("webglcontextlost", onUnavailable);
  }, [canvas, onUnavailable]);

  // Warna serpihan daun per instance, dari hijau tua sampai hijau zaitun sesuai foto.
  useLayoutEffect(() => {
    const mesh = leafMesh.current;
    if (!mesh) return;
    const dark = new THREE.Color().setRGB(40 / 255, 52 / 255, 20 / 255, THREE.SRGBColorSpace);
    const light = new THREE.Color().setRGB(92 / 255, 104 / 255, 70 / 255, THREE.SRGBColorSpace);
    const c = new THREE.Color();
    leaves.forEach((leaf, i) => mesh.setColorAt(i, c.copy(dark).lerp(light, leaf.tint)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [leaves]);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const st = motion.current;
    const p = scrollState.hero;

    // Mulai pecah di 28% scroll hero, lalu menyatu lagi di section penutup.
    const explodeTarget = easeOutCubic(clamp01((p - BASRENG_BREAK_START) / 0.6)) * (1 - basrengRejoinProgress(scrollState.cta));
    st.e = THREE.MathUtils.damp(st.e, explodeTarget, 5, dt);
    st.intro = THREE.MathUtils.damp(st.intro, smoothstep(0, 0.3, p), 5, dt);
    // Getaran "retak" sebelum pecah.
    const shakeTarget = Math.sin(clamp01((p - 0.14) / 0.16) * Math.PI) * (p < 0.3 ? 1 : 0);
    st.shake = THREE.MathUtils.damp(st.shake, shakeTarget, 10, dt);
    st.mx = THREE.MathUtils.damp(st.mx, scrollState.mouseX, 3, dt);
    st.my = THREE.MathUtils.damp(st.my, scrollState.mouseY, 3, dt);
    st.after = THREE.MathUtils.damp(st.after, scrollState.after * (1 - scrollState.cta), 4, dt);

    const e = st.e;
    const spread = 1 + st.after * 0.9;
    // Di layar sempit (HP), stik dibesarkan relatif ke lebar layar.
    const narrow = viewportWidth < 4;
    const responsive = narrow ? viewportWidth / 6.6 : Math.min(0.9, viewportWidth / 8.2);

    if (outer.current) {
      outer.current.scale.setScalar(responsive * (1 + 0.15 * st.intro));
      // Awalnya di kanan atas supaya tidak menutupi judul, lalu ke tengah saat di-scroll.
      const side = viewportWidth > 6 ? 1 : 0;
      outer.current.position.x = (1 - st.intro) * 1.1 * side;
      outer.current.position.y =
        Math.sin(t * 0.9) * 0.06 * (1 - e) + (1 - st.intro) * (narrow ? 0.95 : side ? 0.55 : 0.9);
    }
    if (group.current) {
      const g = group.current;
      g.rotation.x = 0.7 - st.intro * 0.35 + st.my * 0.25 + Math.sin(t * 0.5) * 0.05;
      g.rotation.y = Math.sin(t * 0.35) * 0.3 + st.mx * 0.4 + st.intro * 0.4 + e * t * 0.05;
      g.rotation.z = -0.36 + st.intro * 0.25;
      g.position.x = (Math.random() - 0.5) * 0.05 * st.shake;
      g.position.y = (Math.random() - 0.5) * 0.05 * st.shake;
    }

    chunks.forEach((c, i) => {
      const m = chunkRefs.current[i];
      if (!m) return;
      const crack = st.shake * 0.025 + Math.min(e, 0.05) * 0.4;
      const d = c.dist * e * spread;
      const fx = Math.sin(t * c.speed + c.phase) * 0.18 * e;
      const fy = Math.cos(t * c.speed * 0.8 + c.phase) * 0.18 * e;
      m.position.set(
        c.center.x + c.dir.x * (d + crack) + fx + c.drift.x * e * t * 0.1,
        c.center.y + c.dir.y * (d + crack) + fy,
        c.center.z + c.dir.z * (d + crack),
      );
      m.rotation.set(c.spin.x * e + e * t * c.drift.x, c.spin.y * e + e * t * c.drift.y, c.spin.z * e + e * t * c.drift.z);
    });

    const vis = smoothstep(0.0, 0.12, e) * (1 - 0.5 * st.after);
    const k = e * 1.1 * (1 + st.after * 0.6);
    const cm = crumbMesh.current;
    if (cm) {
      crumbs.forEach((cr, i) => {
        dummy.position.set(
          cr.start.x + cr.vel.x * k + Math.sin(t * 0.6 + i) * 0.05 * e,
          cr.start.y + cr.vel.y * k - 0.6 * k * k + Math.cos(t * 0.5 + i) * 0.05 * e,
          cr.start.z + cr.vel.z * k,
        );
        dummy.rotation.set(cr.rot.x + t * 0.6 * e, cr.rot.y + t * 0.4 * e, cr.rot.z);
        dummy.scale.copy(cr.stretch).multiplyScalar(cr.scale * vis);
        dummy.updateMatrix();
        cm.setMatrixAt(i, dummy.matrix);
      });
      cm.instanceMatrix.needsUpdate = true;
    }
    const lm = leafMesh.current;
    if (lm) {
      leaves.forEach((leaf, i) => {
        dummy.position.set(
          leaf.start.x + leaf.vel.x * k + Math.sin(t * 0.8 + i) * 0.08 * e,
          leaf.start.y + leaf.vel.y * k - 0.4 * k * k + Math.cos(t * 0.7 + i) * 0.08 * e,
          leaf.start.z + leaf.vel.z * k,
        );
        // Daun berputar pelan seperti melayang.
        dummy.rotation.set(leaf.rot.x + t * 1.1 * e, leaf.rot.y + t * 0.8 * e, leaf.rot.z + t * 0.5 * e);
        dummy.scale.setScalar(leaf.scale * vis);
        dummy.updateMatrix();
        lm.setMatrixAt(i, dummy.matrix);
      });
      lm.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={outer}>
      <group ref={group}>
        {chunks.map((c, i) => (
          <mesh
            key={i}
            ref={(el) => {
              chunkRefs.current[i] = el;
            }}
            geometry={c.geometry}
            material={material}
            position={c.center}
            castShadow
            receiveShadow
          />
        ))}
        <instancedMesh ref={crumbMesh} args={[crumbGeo, material, crumbs.length]} frustumCulled={false} castShadow />
        <instancedMesh ref={leafMesh} args={[leafGeo, leafMat, leaves.length]} frustumCulled={false} />
      </group>
    </group>
  );
}

export default function BasrengScene({ onReady, onUnavailable }: { onReady: () => void; onUnavailable: () => void }) {
  return (
    <Canvas
      style={{ width: "100%", height: "100%" }}
      dpr={[1, 2]}
      shadows="percentage"
      camera={{ position: [0, 0, 8], fov: 35 }}
      scene={{ environmentIntensity: 0.38 }}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.9 }}
      onCreated={onReady}
    >
      <StudioEnvironment />
      <hemisphereLight args={["#fffaf0", "#d9b48a", 0.35]} />
      {/* Key light lembut dari kanan atas, memberi bayangan di sela pecahan. */}
      <directionalLight
        position={[4, 6, 7]}
        intensity={1.9}
        color="#fff6ea"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
      />
      {/* Rim light hangat dari belakang supaya siluet dan pori terbaca. */}
      <directionalLight position={[-5, 2, -6]} intensity={1.3} color="#ffd2a8" />
      <directionalLight position={[0, -5, 3]} intensity={0.35} color="#ffe9cc" />
      <Basreng onUnavailable={onUnavailable} />
    </Canvas>
  );
}
