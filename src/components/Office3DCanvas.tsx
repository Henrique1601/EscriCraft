import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DEPARTMENTS, OVERVIEW_CAMERA } from '../../shared/officeLayout.ts';
import type { AgentNode, AgentRuntime, AgentStatus, DepartmentId } from '../../shared/types.ts';

interface Office3DCanvasProps {
  agents: AgentNode[];
  selectedDepartment: DepartmentId | 'all';
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
}

const STATUS_COLORS: Record<AgentStatus, number> = {
  working: 0x22c55e,
  reading: 0x38bdf8,
  bash: 0xf97316,
  waiting_human: 0xfacc15,
  error: 0xef4444,
  idle: 0x475569,
};

const RUNTIME_BODY_COLORS: Record<AgentRuntime, number> = {
  'claude-code': 0xea580c,
  'gemini-cli': 0x2563eb,
  codex: 0x10b981,
  antigravity: 0x8b5cf6,
  custom: 0x64748b,
};

function createLabelSprite(text: string, subtext?: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(10, 14, 24, 0.86)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 56, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text.slice(0, 18), 128, 34);

    if (subtext) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '15px Inter, sans-serif';
      ctx.fillText(subtext.slice(0, 24), 128, 54);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.4, 0.68, 1);
  return sprite;
}

interface AgentRig {
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
  head: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  status: AgentStatus;
}

export function Office3DCanvas({
  agents,
  selectedDepartment,
  selectedAgentId,
  onSelectAgent,
}: Office3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rigsRef = useRef<Map<string, AgentRig>>(new Map());
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(OVERVIEW_CAMERA.pos.x, OVERVIEW_CAMERA.pos.y, OVERVIEW_CAMERA.pos.z),
    target: new THREE.Vector3(OVERVIEW_CAMERA.target.x, OVERVIEW_CAMERA.target.y, OVERVIEW_CAMERA.target.z),
    active: false,
  });

  const onSelectAgentRef = useRef(onSelectAgent);
  onSelectAgentRef.current = onSelectAgent;

  // Build static 3D world once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a11);
    scene.fog = new THREE.FogExp2(0x070a11, 0.014);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      200,
    );
    camera.position.set(OVERVIEW_CAMERA.pos.x, OVERVIEW_CAMERA.pos.y, OVERVIEW_CAMERA.pos.z);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 7;
    controls.maxDistance = 48;
    controls.target.set(OVERVIEW_CAMERA.target.x, OVERVIEW_CAMERA.target.y, OVERVIEW_CAMERA.target.z);

    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
    });

    // Studio Lighting
    const ambient = new THREE.AmbientLight(0xcbd5e1, 0.75);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    dirLight.position.set(16, 28, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 80;
    const d = 26;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(-20, 12, -16);
    scene.add(rimLight);

    // Base floor + subtle grid
    const baseFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 56),
      new THREE.MeshStandardMaterial({ color: 0x0b101b, roughness: 0.9, metalness: 0.1 }),
    );
    baseFloor.rotation.x = -Math.PI / 2;
    baseFloor.receiveShadow = true;
    scene.add(baseFloor);

    const grid = new THREE.GridHelper(64, 64, 0x1e293b, 0x111827);
    grid.position.y = 0.01;
    scene.add(grid);

    // Department zones
    for (const dept of Object.values(DEPARTMENTS)) {
      const { x, z, w, d: depth } = dept.floorBounds;
      const zoneGeo = new THREE.BoxGeometry(w, 0.08, depth);
      const zoneMat = new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.75,
        metalness: 0.15,
      });
      const zoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
      zoneMesh.position.set(x, 0.04, z);
      zoneMesh.receiveShadow = true;
      scene.add(zoneMesh);

      // Glowing border
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.04, 0.09, depth + 0.04));
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: dept.accentHex, transparent: true, opacity: 0.55 }),
      );
      line.position.set(x, 0.045, z);
      scene.add(line);

      // Department floating sign
      const deptLabel = createLabelSprite(dept.label.toUpperCase());
      deptLabel.position.set(x, 2.8, z - depth / 2 + 0.4);
      deptLabel.scale.set(3.2, 0.85, 1);
      scene.add(deptLabel);
    }

    // Cozy Lounge / Coffee Corner
    const loungeFloor = new THREE.Mesh(
      new THREE.BoxGeometry(6, 0.08, 6),
      new THREE.MeshStandardMaterial({ color: 0x1e1b2e, roughness: 0.8 }),
    );
    loungeFloor.position.set(-14, 0.04, 12);
    loungeFloor.receiveShadow = true;
    scene.add(loungeFloor);

    const coffeeTable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.55, 16),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 }),
    );
    coffeeTable.position.set(-14, 0.3, 12);
    coffeeTable.castShadow = true;
    scene.add(coffeeTable);

    const loungeLabel = createLabelSprite('CAFÉ & PAUSA');
    loungeLabel.position.set(-14, 2.3, 9.5);
    scene.add(loungeLabel);

    // Raycasting for clicking agents
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(scene.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj.userData?.agentId) {
            onSelectAgentRef.current(obj.userData.agentId as string);
            return;
          }
          obj = obj.parent;
        }
      }
      onSelectAgentRef.current(null);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    // Animation Loop
    const clock = new THREE.Clock();
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      if (cameraGoalRef.current.active) {
        camera.position.lerp(cameraGoalRef.current.pos, 0.06);
        controls.target.lerp(cameraGoalRef.current.target, 0.06);
        if (camera.position.distanceTo(cameraGoalRef.current.pos) < 0.08) {
          cameraGoalRef.current.active = false;
        }
      }

      for (const [id, rig] of rigsRef.current.entries()) {
        const phase = id.length * 0.7;
        if (rig.status === 'working' || rig.status === 'bash') {
          rig.leftArm.rotation.x = -0.6 + Math.sin(t * 14 + phase) * 0.28;
          rig.rightArm.rotation.x = -0.6 + Math.cos(t * 14 + phase) * 0.28;
          rig.head.rotation.y = Math.sin(t * 2.2 + phase) * 0.14;
          rig.beacon.visible = false;
        } else if (rig.status === 'reading') {
          rig.leftArm.rotation.x = -0.35;
          rig.rightArm.rotation.x = -0.35;
          rig.head.rotation.y = Math.sin(t * 1.4 + phase) * 0.35;
          rig.beacon.visible = false;
        } else if (rig.status === 'waiting_human') {
          rig.leftArm.rotation.x = -2.2;
          rig.rightArm.rotation.x = -0.2;
          rig.beacon.visible = true;
          rig.beacon.position.y = 2.15 + Math.sin(t * 5) * 0.14;
          rig.beacon.rotation.y = t * 2.5;
          rig.beaconMat.emissiveIntensity = 0.9 + Math.sin(t * 6) * 0.5;
        } else if (rig.status === 'error') {
          rig.beacon.visible = true;
          rig.beacon.position.y = 2.15 + Math.sin(t * 8) * 0.1;
          rig.beacon.rotation.y = t * 4;
        } else {
          rig.leftArm.rotation.x = -0.15;
          rig.rightArm.rotation.x = -0.15;
          rig.head.rotation.y = Math.sin(t * 0.6 + phase) * 0.08;
          rig.beacon.visible = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rigsRef.current.clear();
    };
  }, []);

  // Camera focus when department changes
  useEffect(() => {
    if (selectedDepartment === 'all') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(OVERVIEW_CAMERA.pos.x, OVERVIEW_CAMERA.pos.y, OVERVIEW_CAMERA.pos.z),
        target: new THREE.Vector3(OVERVIEW_CAMERA.target.x, OVERVIEW_CAMERA.target.y, OVERVIEW_CAMERA.target.z),
        active: true,
      };
    } else {
      const dept = DEPARTMENTS[selectedDepartment];
      cameraGoalRef.current = {
        pos: new THREE.Vector3(dept.cameraPos.x, dept.cameraPos.y, dept.cameraPos.z),
        target: new THREE.Vector3(dept.cameraTarget.x, dept.cameraTarget.y, dept.cameraTarget.z),
        active: true,
      };
    }
  }, [selectedDepartment]);

  // Sync agents to 3D desks & rigs
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    for (const agent of agents) {
      let rig = rigsRef.current.get(agent.id);
      if (!rig) {
        const group = new THREE.Group();
        group.position.set(agent.deskPos.x, 0.08, agent.deskPos.z);
        group.rotation.y = agent.deskPos.rotY || 0;
        group.userData = { agentId: agent.id };

        // Desk
        const deskTop = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 0.1, 1.0),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }),
        );
        deskTop.position.set(0, 0.72, -0.35);
        deskTop.castShadow = true;
        deskTop.receiveShadow = true;
        group.add(deskTop);

        // Desk legs
        const legGeo = new THREE.BoxGeometry(0.08, 0.7, 0.08);
        const legMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });
        for (const [lx, lz] of [
          [-0.85, -0.78],
          [0.85, -0.78],
          [-0.85, 0.08],
          [0.85, 0.08],
        ]) {
          const leg = new THREE.Mesh(legGeo, legMat);
          leg.position.set(lx, 0.35, lz);
          group.add(leg);
        }

        // Monitor
        const screenMat = new THREE.MeshStandardMaterial({
          color: STATUS_COLORS[agent.status],
          emissive: STATUS_COLORS[agent.status],
          emissiveIntensity: 0.75,
          roughness: 0.2,
        });
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.06), screenMat);
        monitor.position.set(0, 1.12, -0.58);
        monitor.castShadow = true;
        group.add(monitor);

        const stand = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.16, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x334155 }),
        );
        stand.position.set(0, 0.84, -0.58);
        group.add(stand);

        // Chair
        const chair = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, 0.48, 0.55),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 }),
        );
        chair.position.set(0, 0.24, 0.42);
        group.add(chair);

        // Character Torso
        const torso = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.56, 0.28),
          new THREE.MeshStandardMaterial({
            color: RUNTIME_BODY_COLORS[agent.runtime],
            roughness: 0.5,
          }),
        );
        torso.position.set(0, 0.78, 0.38);
        torso.castShadow = true;
        group.add(torso);

        // Character Head
        const head = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.36, 0.36),
          new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 }),
        );
        head.position.set(0, 1.28, 0.38);
        head.castShadow = true;
        group.add(head);

        // Arms
        const armGeo = new THREE.BoxGeometry(0.13, 0.42, 0.13);
        const armMat = new THREE.MeshStandardMaterial({ color: RUNTIME_BODY_COLORS[agent.runtime] });
        const leftArm = new THREE.Mesh(armGeo, armMat);
        leftArm.position.set(-0.32, 0.82, 0.25);
        group.add(leftArm);

        const rightArm = new THREE.Mesh(armGeo, armMat);
        rightArm.position.set(0.32, 0.82, 0.25);
        group.add(rightArm);

        // Alert Beacon (! Diamond)
        const beaconMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xfacc15,
          emissiveIntensity: 1.1,
        });
        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), beaconMat);
        beacon.position.set(0, 2.15, 0.38);
        beacon.visible = false;
        group.add(beacon);

        // Selection Ring on floor
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.28, 32), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(0, 0.03, 0);
        group.add(ring);

        // Nameplate Sprite
        const label = createLabelSprite(agent.name, agent.runtime);
        label.position.set(0, 1.85, 0.35);
        group.add(label);

        scene.add(group);
        rig = {
          group,
          screenMat,
          head,
          leftArm,
          rightArm,
          beacon,
          beaconMat,
          ringMat,
          status: agent.status,
        };
        rigsRef.current.set(agent.id, rig);
      }

      // Update dynamic state
      rig.status = agent.status;
      const colorHex = STATUS_COLORS[agent.status];
      rig.screenMat.color.setHex(colorHex);
      rig.screenMat.emissive.setHex(colorHex);
      rig.screenMat.emissiveIntensity = agent.status === 'idle' ? 0.18 : 0.9;
      rig.ringMat.opacity = selectedAgentId === agent.id ? 0.9 : 0;

      if (agent.status === 'error') {
        rig.beaconMat.color.setHex(0xef4444);
        rig.beaconMat.emissive.setHex(0xef4444);
      } else {
        rig.beaconMat.color.setHex(0xfacc15);
        rig.beaconMat.emissive.setHex(0xfacc15);
      }
    }
  }, [agents, selectedAgentId]);

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', cursor: 'grab' }}
      aria-label="Escritório 3D dos Agentes"
    />
  );
}
