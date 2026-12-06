import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorld, MONSTER_SPAWNS, NPC_SPAWNS } from './world.js';
import { AnimatedActor, PlayerActor } from './actors.js';
import { HUD } from './ui.js';
import { GameAudio } from './audio.js';
import { CombatEffects } from './effects.js';

const canvas = document.querySelector('#game-canvas');
const loadingScreen = document.querySelector('#loading-screen');
const loadingLabel = document.querySelector('#loading-label');
const progressFill = document.querySelector('#progress-fill');
const startScreen = document.querySelector('#start-screen');
const hudElement = document.querySelector('#hud');

const CHARACTERS = {
  male: {
    name: 'Kael',
    portrait: 'K',
    body: '/models/role/body/body_1100.glb',
    hair: '/models/role/hair/hair_1100.glb',
  },
  female: {
    name: 'Lyra',
    portrait: 'L',
    body: '/models/role/body/body_1200.glb',
    hair: '/models/role/hair/hair_1200.glb',
  },
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 140);
camera.position.set(4.5, 2.6, 5.5);

const world = createWorld(scene);
const hud = new HUD();
const audio = new GameAudio();
const effects = new CombatEffects(scene);

const manager = new THREE.LoadingManager();
const loader = new GLTFLoader(manager);
const templates = { characters: {}, monsters: {}, npcs: {} };
const keys = new Set();
const clock = new THREE.Clock();

let selectedCharacter = 'male';
let mode = 'loading';
let previewActor = null;
let player = null;
let monsters = [];
let npcs = [];
let actors = [];
let target = null;
let nearestNPC = null;
let elapsed = 0;
let cameraYaw = 0;
let cameraPitch = 0.24;
let cameraDistance = 6.2;
let potionCooldown = 0;
let level = 1;
let experience = 0;
let ignoreMouseMoves = 0;

function loadGLB(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, () => reject(new Error(`Failed to load ${url}`)));
  });
}

async function loadAssets() {
  const jobs = [];
  for (const [key, character] of Object.entries(CHARACTERS)) {
    jobs.push({ type: 'character', key, part: 'body', promise: loadGLB(character.body) });
    jobs.push({ type: 'character', key, part: 'hair', promise: loadGLB(character.hair) });
  }
  for (const spawn of MONSTER_SPAWNS) {
    jobs.push({ type: 'monster', key: spawn.id, promise: loadGLB(`/models/monster/monster_${spawn.id}.glb`) });
  }
  for (const spawn of NPC_SPAWNS) {
    jobs.push({ type: 'npc', key: spawn.id, promise: loadGLB(`/models/npc/npc_${spawn.id}.glb`) });
  }

  let completed = 0;
  const total = jobs.length;
  const tracked = jobs.map((job) => job.promise.finally(() => {
    completed += 1;
    const percentage = Math.round((completed / total) * 100);
    progressFill.style.width = `${percentage}%`;
    loadingLabel.textContent = `Loading local GLB models... ${percentage}%`;
  }));

  const results = await Promise.all(tracked);
  results.forEach((gltf, index) => {
    const job = jobs[index];
    if (job.type === 'character') {
      templates.characters[job.key] ||= { name: CHARACTERS[job.key].name };
      templates.characters[job.key][job.part] = gltf;
    } else if (job.type === 'monster') {
      templates.monsters[job.key] = gltf;
    } else {
      templates.npcs[job.key] = gltf;
    }
  });

  loadingScreen.classList.add('hidden');
  startScreen.classList.remove('hidden');
  mode = 'preview';
  showPreview(selectedCharacter);
}

function showPreview(key) {
  if (previewActor) {
    scene.remove(previewActor.root);
    previewActor = null;
  }
  const character = CHARACTERS[key];
  previewActor = new PlayerActor(templates.characters[key], { name: character.name });
  previewActor.root.position.set(0, 0, 0);
  previewActor.root.rotation.y = Math.PI;
  scene.add(previewActor.root);
}

function selectCharacter(key) {
  selectedCharacter = key;
  document.querySelectorAll('.character-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.character === key);
  });
  audio.select();
  showPreview(key);
}

function startGame() {
  audio.init();
  audio.select();
  if (previewActor) {
    scene.remove(previewActor.root);
    previewActor = null;
  }

  startScreen.classList.add('hidden');
  hudElement.classList.remove('hidden');
  hud.hideDeath();
  hud.hideDialog();

  const character = CHARACTERS[selectedCharacter];
  player = new PlayerActor(templates.characters[selectedCharacter], { name: character.name });
  player.setPosition(0, 4);
  player.root.rotation.y = Math.PI;
  player.maxHealth = 100;
  player.health = 100;
  player.kind = 'player';
  scene.add(player.root);
  hud.setPlayer({
    name: character.name,
    portrait: character.portrait,
    health: player.health,
    maxHealth: player.maxHealth,
    xp: experience,
  });

  monsters = MONSTER_SPAWNS.map((spawn) => {
    const actor = new AnimatedActor(templates.monsters[spawn.id], {
      name: spawn.name,
      level: spawn.level,
      faction: 'monster',
      idleAnimation: 'idle',
    });
    actor.kind = 'monster';
    actor.id = spawn.id;
    actor.maxHealth = 48 + spawn.level * 18;
    actor.health = actor.maxHealth;
    actor.spawn = new THREE.Vector3(spawn.x, 0, spawn.z);
    actor.home = actor.spawn.clone();
    actor.wanderTarget = actor.spawn.clone();
    actor.setPosition(spawn.x, spawn.z);
    actor.state = 'idle';
    actor.wanderTimer = 1 + Math.random() * 3;
    actor.attackCooldown = 0;
    actor.attackHitAt = null;
    actor.attacking = false;
    actor.deathTimer = 0;
    actor.root.rotation.y = Math.random() * Math.PI * 2;
    scene.add(actor.root);
    hud.registerActor(actor, 'monster');
    return actor;
  });

  npcs = NPC_SPAWNS.map((spawn) => {
    const actor = new AnimatedActor(templates.npcs[spawn.id], {
      name: spawn.name,
      level: 5,
      faction: 'npc',
      idleAnimation: 'idle',
    });
    actor.kind = 'npc';
    actor.id = spawn.id;
    actor.line = spawn.line;
    actor.maxHealth = 100;
    actor.health = 100;
    actor.setPosition(spawn.x, spawn.z);
    actor.root.rotation.y = Math.atan2(-spawn.x, -spawn.z);
    scene.add(actor.root);
    hud.registerActor(actor, 'npc');
    return actor;
  });

  actors = [...monsters, ...npcs];
  mode = 'playing';
  level = 1;
  experience = 0;
  potionCooldown = 0;
  cameraYaw = 0;
  cameraPitch = 0.24;
  cameraDistance = 6.2;
  hud.setMouseHint(true);
  hud.showToast('Welcome to the Western Reach. Click the world to capture your mouse.', 4200);
  canvas.requestPointerLock?.();
}

function respawn() {
  if (!player) return;
  hud.hideDeath();
  player.dead = false;
  player.health = player.maxHealth;
  player.setPosition(0, 4);
  player.root.rotation.y = Math.PI;
  player.verticalVelocity = 0;
  player.grounded = true;
  player.attacking = false;
  player.attackHitAt = null;
  player.play('idle', 0);
  hud.setPlayerHealth(player.health);
  hud.setTarget(null);
  target = null;
  mode = 'playing';
  hud.setMouseHint(true);
  for (const monster of monsters) respawnMonster(monster, true);
  canvas.requestPointerLock?.();
}

function respawnMonster(monster, immediate = false) {
  monster.dead = false;
  monster.health = monster.maxHealth;
  monster.state = 'idle';
  monster.attacking = false;
  monster.attackHitAt = null;
  monster.attackCooldown = immediate ? 1.5 : 0;
  monster.deathTimer = 0;
  monster.root.visible = true;
  monster.position.copy(monster.spawn);
  monster.play('idle', 0.2);
}

function angleLerp(current, target, amount) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * amount;
}

function resolveCollisions(position, radius) {
  for (const obstacle of world.obstacles) {
    const dx = position.x - obstacle.x;
    const dz = position.z - obstacle.z;
    const distance = Math.hypot(dx, dz);
    const minimum = radius + obstacle.radius;
    if (distance > 0 && distance < minimum) {
      const push = (minimum - distance) / distance;
      position.x += dx * push;
      position.z += dz * push;
    }
  }
  const length = Math.hypot(position.x, position.z);
  if (length > 23.5) {
    position.x = (position.x / length) * 23.5;
    position.z = (position.z / length) * 23.5;
  }
}

function updatePlayer(dt) {
  if (!player) return;
  player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  player.hurtTimer = Math.max(0, player.hurtTimer - dt);
  potionCooldown = Math.max(0, potionCooldown - dt);

  if (player.dead) {
    player.update(dt);
    return;
  }

  const inputX = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const inputZ = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const forward = new THREE.Vector3(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
  const right = new THREE.Vector3(-Math.cos(cameraYaw), 0, Math.sin(cameraYaw));
  const movement = forward.multiplyScalar(inputZ).add(right.multiplyScalar(inputX));
  const moving = movement.lengthSq() > 0.001 && !hud.dialogOpen;
  const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = sprinting ? 4.7 : 2.55;
  player.moveSpeed = moving ? speed : 0;

  if (moving) {
    movement.normalize();
    player.position.addScaledVector(movement, speed * dt);
    const targetRotation = Math.atan2(movement.x, movement.z);
    player.root.rotation.y = angleLerp(player.root.rotation.y, targetRotation, Math.min(1, dt * 13));
    resolveCollisions(player.position, 0.42);
  }

  player.facing.set(Math.sin(player.root.rotation.y), 0, Math.cos(player.root.rotation.y));

  if (keys.has('Space') && player.grounded && !hud.dialogOpen) {
    player.verticalVelocity = 5.1;
    player.grounded = false;
    audio.jump();
    keys.delete('Space');
  }

  if (!player.grounded) {
    player.verticalVelocity -= 13.5 * dt;
    player.position.y += player.verticalVelocity * dt;
    if (player.position.y <= 0) {
      player.position.y = 0;
      player.verticalVelocity = 0;
      player.grounded = true;
    }
  }

  if (!player.attacking) {
    if (!player.grounded) player.play('jump', 0.12);
    else if (moving) player.play(sprinting ? 'run2' : 'run', 0.16);
    else player.play('idle', 0.2);
  }

  player.update(dt);

  if (player.attackHitAt !== null && elapsed >= player.attackHitAt) {
    player.attackHitAt = null;
    performPlayerHit();
  }
}

function performPlayerHit() {
  if (!player || player.dead) return;
  const damage = [20, 25, 32][player.currentAttackIndex || 0];
  let hit = false;
  for (const monster of monsters) {
    if (monster.dead || !monster.root.visible) continue;
    const toMonster = monster.position.clone().sub(player.position);
    const distance = toMonster.length();
    toMonster.y = 0;
    toMonster.normalize();
    const facingDot = toMonster.dot(player.facing);
    if (distance < 2.75 && facingDot > 0.05) {
      hit = true;
      monster.health = Math.max(0, monster.health - damage);
      monster.hitFlash();
      monster.position.addScaledVector(toMonster, 0.32);
      resolveCollisions(monster.position, 0.5);
      effects.hit(monster.position);
      hud.showDamage(monster.position, damage);
      audio.hit();
      target = monster;
      hud.setTarget(monster);

      if (monster.health <= 0) {
        killMonster(monster);
      } else if (!monster.attacking) {
        monster.playOnce('behit', 0.08, () => {
          if (!monster.dead) monster.play(monster.state === 'chase' ? 'run' : 'idle', 0.15);
        });
      }
    }
  }
  if (!hit) audio.attack();
}

function attack(index = null) {
  if (mode !== 'playing' || !player || player.dead || hud.dialogOpen) return;
  if (player.attackCooldown > 0) return;
  player.currentAttackIndex = index ?? player.attackCombo;
  const names = ['attack', 'attack2', 'attack3'];
  const name = names[player.currentAttackIndex];
  player.attackCombo = (player.currentAttackIndex + 1) % names.length;
  player.attacking = true;
  player.attackCooldown = 0.56;
  player.attackHitAt = elapsed + 0.22;
  player.playOnce(name, 0.09, () => {
    player.attacking = false;
    if (!player.dead) player.play('idle', 0.16);
  });
  effects.slash(player.position.clone().addScaledVector(player.facing, 0.65), player.facing);
  audio.attack();
}

function usePotion() {
  if (!player || player.dead || potionCooldown > 0 || player.health >= player.maxHealth) return;
  const amount = Math.min(35, player.maxHealth - player.health);
  player.health += amount;
  potionCooldown = 8;
  hud.setPlayerHealth(player.health);
  hud.showDamage(player.position, amount, 'heal');
  hud.showToast(`Restored ${amount} health.`, 1600);
  audio.interact();
}

function killMonster(monster) {
  monster.dead = true;
  monster.health = 0;
  monster.state = 'dead';
  monster.attacking = false;
  monster.attackHitAt = null;
  monster.deathTimer = 0;
  monster.playOnce('death', 0.12);
  hud.setTarget(null);
  if (target === monster) target = null;
  const reward = 18 + monster.level * 7;
  experience += reward;
  hud.addExperience(reward);
  audio.death();
  hud.showToast(`${monster.name} defeated · +${reward} XP`, 2200);
  if (experience >= 100) {
    experience -= 100;
    level += 1;
    player.maxHealth += 10;
    player.health = player.maxHealth;
    hud.playerMaxHealth = player.maxHealth;
    hud.setPlayerHealth(player.health);
    hud.showToast(`Level ${level} reached! Maximum health increased.`, 3200);
    audio.interact();
  }
}

function damagePlayer(amount) {
  if (!player || player.dead || mode !== 'playing') return;
  player.health = Math.max(0, player.health - amount);
  hud.setPlayerHealth(player.health);
  hud.showDamage(player.position, amount, 'player');
  hud.flashDamage();
  player.hitFlash(0.22);
  audio.hurt();
  if (player.health <= 0) {
    killPlayer();
  } else if (!player.attacking) {
    player.playOnce('hited', 0.08, () => {
      if (!player.dead) player.play('idle', 0.18);
    });
  }
}

function killPlayer() {
  player.dead = true;
  player.attacking = false;
  player.attackHitAt = null;
  mode = 'dead';
  player.playOnce('death', 0.15);
  audio.death();
  hud.setTarget(null);
  hud.clearInteraction();
  hud.setMouseHint(false);
  setTimeout(() => hud.showDeath(), 1100);
}

function updateMonster(monster, dt) {
  if (monster.dead) {
    monster.deathTimer += dt;
    monster.update(dt);
    if (monster.deathTimer > 3) monster.root.visible = false;
    if (monster.deathTimer > 8) respawnMonster(monster);
    return;
  }

  monster.attackCooldown = Math.max(0, monster.attackCooldown - dt);
  const toPlayer = player.position.clone().sub(monster.position);
  toPlayer.y = 0;
  const distance = toPlayer.length();
  const aggroRange = 8.5;

  if (!player.dead && distance < aggroRange) {
    monster.state = 'chase';
    if (distance > 1.55) {
      toPlayer.normalize();
      monster.position.addScaledVector(toPlayer, (1.45 + monster.level * 0.08) * dt);
      monster.root.rotation.y = angleLerp(
        monster.root.rotation.y,
        Math.atan2(toPlayer.x, toPlayer.z),
        Math.min(1, dt * 8),
      );
      resolveCollisions(monster.position, 0.48);
      if (!monster.attacking) monster.play('run', 0.18);
    } else {
      if (!monster.attacking) monster.play('idle', 0.15);
      if (monster.attackCooldown <= 0) {
        monster.attacking = true;
        monster.attackCooldown = 1.7 + Math.random() * 0.5;
        monster.attackHitAt = elapsed + 0.42;
        monster.root.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
        monster.playOnce(monster.level >= 3 ? 'attack2' : 'attack', 0.1, () => {
          monster.attacking = false;
          if (!monster.dead) monster.play('idle', 0.15);
        });
      }
    }
  } else {
    monster.state = 'idle';
    monster.wanderTimer -= dt;
    if (monster.wanderTimer <= 0) {
      monster.wanderTimer = 2.5 + Math.random() * 4;
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * 3.2;
      monster.wanderTarget.set(
        monster.home.x + Math.cos(angle) * radius,
        0,
        monster.home.z + Math.sin(angle) * radius,
      );
    }
    const toWander = monster.wanderTarget.clone().sub(monster.position);
    toWander.y = 0;
    if (toWander.length() > 0.35) {
      toWander.normalize();
      monster.position.addScaledVector(toWander, dt * 0.42);
      monster.root.rotation.y = angleLerp(
        monster.root.rotation.y,
        Math.atan2(toWander.x, toWander.z),
        Math.min(1, dt * 3),
      );
      if (!monster.attacking) monster.play('casual', 0.25);
    } else if (!monster.attacking) {
      monster.play('idle', 0.25);
    }
  }

  if (monster.attackHitAt !== null && elapsed >= monster.attackHitAt) {
    monster.attackHitAt = null;
    const hitDistance = monster.position.distanceTo(player.position);
    if (hitDistance < 2.25 && !player.dead) {
      damagePlayer(5 + monster.level * 2);
      effects.hit(player.position, 0xff5f4f);
    }
  }

  monster.update(dt);
}

function updateNPCs(dt) {
  nearestNPC = null;
  let nearestDistance = 2.8;
  for (const npc of npcs) {
    npc.update(dt);
    const distance = npc.position.distanceTo(player.position);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestNPC = npc;
    }
  }
  if (nearestNPC && !hud.dialogOpen && !player.dead) hud.setInteraction('Talk');
  else hud.clearInteraction();
}

function interact() {
  if (hud.dialogOpen) {
    hud.hideDialog();
    return;
  }
  if (!nearestNPC || mode !== 'playing') return;
  audio.interact();
  hud.showDialog(nearestNPC.name, nearestNPC.line);
}

function updateTarget() {
  if (target && (target.dead || !target.root.visible)) {
    target = null;
    hud.setTarget(null);
  }
  if (!target && !player.dead) {
    let bestDistance = 5.5;
    for (const monster of monsters) {
      if (monster.dead) continue;
      const distance = monster.position.distanceTo(player.position);
      if (distance < bestDistance) {
        bestDistance = distance;
        target = monster;
      }
    }
    if (target) hud.setTarget(target);
  }
  if (target) {
    hud.targetHealthFill.style.width = `${Math.max(0, (target.health / target.maxHealth) * 100)}%`;
  }
}

function updateCamera(dt) {
  if (mode === 'preview' && previewActor) {
    const angle = elapsed * 0.16 + 0.6;
    camera.position.set(Math.sin(angle) * 5.2, 2.35, Math.cos(angle) * 5.2);
    camera.lookAt(0, 1.05, 0);
    return;
  }
  if (!player) return;

  const focus = player.position.clone().add(new THREE.Vector3(0, 1.12, 0));
  const horizontal = Math.cos(cameraPitch) * cameraDistance;
  const desired = new THREE.Vector3(
    focus.x - Math.sin(cameraYaw) * horizontal,
    focus.y + Math.sin(cameraPitch) * cameraDistance + 0.25,
    focus.z - Math.cos(cameraYaw) * horizontal,
  );
  camera.position.lerp(desired, 1 - Math.exp(-dt * 9));
  camera.lookAt(focus);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  world.update(elapsed);
  effects.update(dt);

  if (mode === 'preview') {
    previewActor?.root.rotation.set(0, Math.PI + Math.sin(elapsed * 0.35) * 0.18, 0);
    previewActor?.update(dt);
  } else if (mode === 'playing') {
    updatePlayer(dt);
    for (const monster of monsters) updateMonster(monster, dt);
    updateNPCs(dt);
    updateTarget();
    hud.update(dt, camera, renderer, actors, player);
  } else if (mode === 'dead') {
    player?.update(dt);
    for (const monster of monsters) {
      if (!monster.dead) monster.update(dt);
    }
    hud.update(dt, camera, renderer, actors, player);
  }

  updateCamera(dt);
  renderer.render(scene, camera);
}

document.querySelectorAll('.character-card').forEach((card) => {
  card.addEventListener('click', () => selectCharacter(card.dataset.character));
});
document.querySelector('#enter-world').addEventListener('click', startGame);
document.querySelector('#respawn-button').addEventListener('click', respawn);
document.querySelector('#dialog').addEventListener('click', () => hud.hideDialog());

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);

  if (event.repeat) return;
  if (event.code === 'KeyE') interact();
  if (event.code === 'Digit1') attack(0);
  if (event.code === 'Digit2') attack(1);
  if (event.code === 'Digit3') attack(2);
  if (event.code === 'KeyQ') usePotion();
});

window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('mousedown', (event) => {
  if (mode !== 'playing' || hud.dialogOpen) return;
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock?.();
    return;
  }
  if (event.button === 0) attack();
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas || mode !== 'playing') return;
  if (ignoreMouseMoves > 0) {
    ignoreMouseMoves -= 1;
    return;
  }
  cameraYaw -= event.movementX * 0.0024;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + event.movementY * 0.0018, -0.08, 0.82);
});

canvas.addEventListener('wheel', (event) => {
  if (mode !== 'playing') return;
  event.preventDefault();
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * 0.005, 3.6, 9.0);
}, { passive: false });

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) ignoreMouseMoves = 2;
  hud.setMouseHint(!locked && mode === 'playing' && !hud.dialogOpen);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (new URLSearchParams(window.location.search).has('debug')) {
  window.__UNITYMMO__ = {
    getState: () => ({
      mode,
      player: player ? { x: player.position.x, y: player.position.y, z: player.position.z, health: player.health, dead: player.dead } : null,
      monsters: monsters.map((monster) => ({ name: monster.name, x: monster.position.x, z: monster.position.z, health: monster.health, dead: monster.dead, state: monster.state })),
      camera: { yaw: cameraYaw, pitch: cameraPitch, distance: cameraDistance },
      nearestNPC: nearestNPC?.name || null,
      dialogOpen: hud.dialogOpen,
    }),
    teleport: (x, z) => player?.setPosition(x, z),
    face: (x, z) => {
      if (player) player.root.rotation.y = Math.atan2(x - player.position.x, z - player.position.z);
    },
    setCamera: (yaw, pitch = 0.24, distance = cameraDistance) => {
      cameraYaw = yaw;
      cameraPitch = pitch;
      cameraDistance = distance;
    },
    attack: (index = 0) => {
      if (player) player.attackCooldown = 0;
      attack(index);
    },
  };
}

loadAssets().catch((error) => {
  console.error(error);
  loadingLabel.textContent = `Could not load the game: ${error.message}`;
  progressFill.style.background = '#d9544d';
});

animate();
