import * as THREE from 'three';

function seededRandom(seed = 1234567) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#253b32';
  ctx.fillRect(0, 0, 256, 256);
  const random = seededRandom(77);
  for (let i = 0; i < 2600; i += 1) {
    const shade = 32 + Math.floor(random() * 24);
    ctx.fillStyle = `rgba(${shade},${shade + 20},${shade + 8},${0.08 + random() * 0.16})`;
    const size = 1 + random() * 3;
    ctx.fillRect(random() * 256, random() * 256, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 18);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createTree(random) {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 1.8, 7),
    new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 1 }),
  );
  trunk.position.y = 0.9;
  trunk.castShadow = true;
  group.add(trunk);

  const colors = [0x1f5b43, 0x277052, 0x2f7c59];
  for (let i = 0; i < 3; i += 1) {
    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(1.15 - i * 0.2, 1.7 - i * 0.15, 8),
      new THREE.MeshStandardMaterial({ color: colors[i], roughness: 1 }),
    );
    leaves.position.y = 1.75 + i * 0.62;
    leaves.rotation.y = random() * Math.PI;
    leaves.castShadow = true;
    group.add(leaves);
  }
  return group;
}

function createRock(random) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55 + random() * 0.65, 0),
    new THREE.MeshStandardMaterial({ color: 0x59636a, roughness: 0.96 }),
  );
  rock.scale.set(1, 0.65 + random() * 0.45, 0.8 + random() * 0.5);
  rock.rotation.set(random() * 2, random() * 2, random() * 2);
  rock.position.y = rock.scale.y * 0.35;
  rock.castShadow = true;
  rock.receiveShadow = true;
  return rock;
}

function createPillar(random) {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x777a72, roughness: 0.95 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 1.2), material);
  base.position.y = 0.14;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 2.7, 8), material);
  shaft.position.y = 1.55;
  shaft.rotation.z = (random() - 0.5) * 0.08;
  shaft.castShadow = true;
  group.add(shaft);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.24, 1.0), material);
  cap.position.y = 2.95;
  cap.rotation.y = random() * 0.3;
  cap.castShadow = true;
  group.add(cap);
  return group;
}

function createPortal() {
  const group = new THREE.Group();
  group.position.set(0, 0, -12);

  const stone = new THREE.MeshStandardMaterial({ color: 0x4d5964, roughness: 0.88 });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 3.6, 0.85), stone);
    pillar.position.set(side * 1.65, 1.8, 0);
    pillar.rotation.z = side * -0.06;
    pillar.castShadow = true;
    group.add(pillar);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.7, 0.9), stone);
  lintel.position.y = 3.65;
  lintel.castShadow = true;
  group.add(lintel);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.09, 10, 64),
    new THREE.MeshStandardMaterial({
      color: 0x76d7ff,
      emissive: 0x1c87c7,
      emissiveIntensity: 2.2,
      roughness: 0.25,
      metalness: 0.25,
    }),
  );
  ring.position.y = 1.85;
  group.add(ring);

  const veil = new THREE.Mesh(
    new THREE.CircleGeometry(1.28, 64),
    new THREE.MeshBasicMaterial({
      color: 0x4ab8ef,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  veil.position.set(0, 1.85, 0.02);
  group.add(veil);

  const particleCount = 90;
  const positions = new Float32Array(particleCount * 3);
  const random = seededRandom(912);
  for (let i = 0; i < particleCount; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.3 + random() * 1.2;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 0.55 + random() * 2.6;
    positions[i * 3 + 2] = (random() - 0.5) * 0.35;
  }
  const particles = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)),
    new THREE.PointsMaterial({
      color: 0x9be6ff,
      size: 0.045,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(particles);

  const light = new THREE.PointLight(0x59c7ff, 8, 9, 2);
  light.position.set(0, 1.8, 1);
  group.add(light);

  return { group, ring, veil, particles, light };
}

function createCampfire() {
  const group = new THREE.Group();
  group.position.set(8.5, 0, 4.5);
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({ color: 0x666b68, roughness: 1 }),
    );
    stone.position.set(Math.cos(angle) * 0.55, 0.12, Math.sin(angle) * 0.55);
    group.add(stone);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.8, 7),
    new THREE.MeshBasicMaterial({ color: 0xffa33c, transparent: true, opacity: 0.9 }),
  );
  flame.position.y = 0.45;
  group.add(flame);
  const light = new THREE.PointLight(0xff8a32, 5, 7, 2);
  light.position.y = 0.8;
  group.add(light);
  return { group, flame, light };
}

export const MONSTER_SPAWNS = [
  { x: -7, z: -5, id: 2000, name: 'Briar Wolf', level: 1 },
  { x: -11, z: -10, id: 2001, name: 'Stone Crawler', level: 2 },
  { x: 8, z: -8, id: 2002, name: 'Ashfang', level: 2 },
  { x: 13, z: -3, id: 2003, name: 'Ancient Sentinel', level: 3 },
  { x: -13, z: 4, id: 2004, name: 'Mire Stalker', level: 2 },
  { x: 4, z: -16, id: 2005, name: 'Crag Brute', level: 3 },
];

export const NPC_SPAWNS = [
  { x: 5.5, z: 4.0, id: 3000, name: 'Elder Rowan', line: 'The portal has been quiet for years. Now monsters gather beyond the treeline, and the Western Reach needs an adventurer.' },
  { x: 8.5, z: 7.0, id: 3001, name: 'Scout Mira', line: 'Keep moving in battle and watch your footing. The brutes to the north hit hard, but they are slow to turn.' },
  { x: -5.5, z: 6.5, id: 3002, name: 'Merchant Tovin', line: 'No potions for sale today, friend. Consider this a demonstration build: all models, animations, and combat run entirely in your browser.' },
];

export function createWorld(scene) {
  const random = seededRandom(20261206);
  const obstacles = [];

  scene.background = new THREE.Color(0x0b1c2a);
  scene.fog = new THREE.FogExp2(0x0b1c2a, 0.018);

  const hemisphere = new THREE.HemisphereLight(0xc7d7e8, 0x39414a, 1.8);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(0xffe3b0, 3.2);
  sun.position.set(-12, 20, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(34, 96),
    new THREE.MeshStandardMaterial({ map: makeGroundTexture(), color: 0x9bb09b, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(64, 64, 0x567061, 0x3b5145);
  grid.position.y = 0.012;
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  scene.add(grid);

  const boundary = new THREE.Mesh(
    new THREE.RingGeometry(24.4, 25.0, 96),
    new THREE.MeshBasicMaterial({ color: 0x6f8f79, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  boundary.rotation.x = -Math.PI / 2;
  boundary.position.y = 0.02;
  scene.add(boundary);

  const pathMaterial = new THREE.MeshStandardMaterial({ color: 0x5b5b4d, roughness: 1 });
  for (let i = 0; i < 18; i += 1) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.06, 7), pathMaterial);
    const t = i / 17;
    stone.position.set(Math.sin(t * Math.PI * 1.3) * 2.2, 0.03, 8 - t * 19);
    stone.rotation.y = random() * Math.PI;
    stone.scale.z = 0.75 + random() * 0.5;
    stone.receiveShadow = true;
    scene.add(stone);
  }

  for (let i = 0; i < 34; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 16 + random() * 10;
    const tree = createTree(random);
    tree.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    const scale = 0.8 + random() * 0.75;
    tree.scale.setScalar(scale);
    scene.add(tree);
    obstacles.push({ x: tree.position.x, z: tree.position.z, radius: 0.55 * scale });
  }

  for (let i = 0; i < 28; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 10 + random() * 14;
    const rock = createRock(random);
    rock.position.x = Math.cos(angle) * radius;
    rock.position.z = Math.sin(angle) * radius;
    scene.add(rock);
    if (radius < 21) obstacles.push({ x: rock.position.x, z: rock.position.z, radius: 0.55 });
  }

  for (const [x, z, rotation] of [[-9, 9, 0.2], [11, 8, -0.4], [-14, -4, 0.7], [15, -10, -0.2]]) {
    const pillar = createPillar(random);
    pillar.position.set(x, 0, z);
    pillar.rotation.y = rotation;
    scene.add(pillar);
    obstacles.push({ x, z, radius: 0.75 });
  }

  const portal = createPortal();
  scene.add(portal.group);
  obstacles.push({ x: 0, z: -12, radius: 2.1 });

  const campfire = createCampfire();
  scene.add(campfire.group);

  const starPositions = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i += 1) {
    starPositions[i * 3] = (random() - 0.5) * 100;
    starPositions[i * 3 + 1] = 18 + random() * 35;
    starPositions[i * 3 + 2] = (random() - 0.5) * 100;
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(starPositions, 3)),
    new THREE.PointsMaterial({ color: 0xb8d9f2, size: 0.08, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scene.add(stars);

  return {
    obstacles,
    portal,
    campfire,
    update(time) {
      portal.ring.rotation.z = time * 0.22;
      portal.veil.material.opacity = 0.16 + Math.sin(time * 1.8) * 0.045;
      portal.particles.rotation.y = time * 0.16;
      portal.light.intensity = 7 + Math.sin(time * 2.3) * 1.2;
      campfire.flame.scale.y = 0.86 + Math.sin(time * 13) * 0.12 + Math.sin(time * 21) * 0.06;
      campfire.flame.rotation.y = time * 1.7;
      campfire.light.intensity = 4.5 + Math.sin(time * 17) * 0.7;
      stars.rotation.y = time * 0.002;
    },
  };
}
