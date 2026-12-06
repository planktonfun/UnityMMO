import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

function firstSkinnedMesh(root) {
  let result = null;
  root.traverse((object) => {
    if (!result && object.isSkinnedMesh) result = object;
  });
  return result;
}

function cloneMaterials(root) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    object.frustumCulled = false;
    if (Array.isArray(object.material)) {
      object.material = object.material.map((material) => material.clone());
    } else if (object.material) {
      object.material = object.material.clone();
    }
  });
}

export class AnimatedActor {
  constructor(template, options = {}) {
    this.name = options.name || 'Actor';
    this.level = options.level || 1;
    this.faction = options.faction || 'neutral';
    this.root = new THREE.Group();
    this.root.name = `${this.name}_Root`;
    this.visual = cloneSkeleton(template.scene);
    this.visual.name = `${this.name}_Visual`;
    this.root.add(this.visual);
    cloneMaterials(this.visual);

    this.mixer = new THREE.AnimationMixer(this.visual);
    this.actions = new Map();
    for (const clip of template.animations || []) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    this.currentAction = null;
    this.flashTime = 0;
    this.dead = false;
    this.play(options.idleAnimation || 'idle', 0);
  }

  play(name, fade = 0.18) {
    const fallback = this.faction === 'monster' ? 'casual' : 'idle';
    const next = this.actions.get(name) || this.actions.get(fallback) || this.actions.values().next().value;
    if (!next) return null;

    if (this.currentAction === next && next.isRunning()) return next;

    next.reset();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();

    if (this.currentAction && this.currentAction !== next) {
      this.currentAction.crossFadeTo(next, fade, false);
    }
    this.currentAction = next;
    return next;
  }

  playOnce(name, fade = 0.12, onFinished = null) {
    const next = this.actions.get(name);
    if (!next) {
      onFinished?.();
      return null;
    }

    next.reset();
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();

    if (this.currentAction && this.currentAction !== next) {
      this.currentAction.crossFadeTo(next, fade, false);
    }
    this.currentAction = next;

    if (onFinished) {
      const handler = (event) => {
        if (event.action !== next) return;
        this.mixer.removeEventListener('finished', handler);
        onFinished();
      };
      this.mixer.addEventListener('finished', handler);
    }
    return next;
  }

  update(dt) {
    this.mixer.update(dt);
    if (this.flashTime > 0) {
      this.flashTime = Math.max(0, this.flashTime - dt);
      const strength = Math.min(1, this.flashTime / 0.15);
      this.visual.traverse((object) => {
        if (!object.isMesh || !object.material?.emissive) return;
        object.material.emissive.setRGB(strength * 0.9, strength * 0.08, strength * 0.04);
      });
    }
  }

  hitFlash(duration = 0.16) {
    this.flashTime = duration;
  }

  get position() {
    return this.root.position;
  }

  setPosition(x, z, y = 0) {
    this.root.position.set(x, y, z);
  }
}

export class PlayerActor {
  constructor(templates, options = {}) {
    this.name = options.name || 'Adventurer';
    this.root = new THREE.Group();
    this.root.name = `${this.name}_Root`;
    this.body = new AnimatedActor(templates.body, { name: `${this.name}_Body`, faction: 'player' });
    this.hair = new AnimatedActor(templates.hair, { name: `${this.name}_Hair`, faction: 'player' });
    this.root.add(this.body.root, this.hair.root);

    this.head = this.body.visual.getObjectByName('Bip001_Head');
    this.body.visual.updateMatrixWorld(true);
    this.headBindRelative = new THREE.Matrix4();
    if (this.head) {
      this.headBindRelative.copy(this.body.visual.matrixWorld).invert().multiply(this.head.matrixWorld);
    } else {
      this.headBindRelative.identity();
    }

    this.dead = false;
    this.attacking = false;
    this.attackCombo = 0;
    this.attackCooldown = 0;
    this.attackHitAt = null;
    this.hurtTimer = 0;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.moveSpeed = 0;
    this.facing = new THREE.Vector3(0, 0, 1);
  }

  play(name, fade = 0.18) {
    this.body.play(name, fade);
    let hairName = 'idle';
    if (name.startsWith('run') || name.startsWith('ride')) hairName = 'run';
    else if (name === 'show') hairName = 'show';
    else if (name.startsWith('idle')) hairName = 'idle';
    this.hair.play(hairName, fade);
  }

  playOnce(name, fade = 0.12, onFinished = null) {
    return this.body.playOnce(name, fade, onFinished);
  }

  update(dt) {
    this.body.update(dt);

    if (this.head) {
      this.body.visual.updateMatrixWorld(true);
      const headRelative = new THREE.Matrix4()
        .copy(this.body.visual.matrixWorld)
        .invert()
        .multiply(this.head.matrixWorld);
      const delta = headRelative.multiply(this.headBindRelative.clone().invert());
      this.hair.visual.matrixAutoUpdate = false;
      this.hair.visual.matrix.copy(delta);
      this.hair.visual.matrix.decompose(
        this.hair.visual.position,
        this.hair.visual.quaternion,
        this.hair.visual.scale,
      );
      this.hair.visual.updateMatrixWorld(true);
    }

    this.hair.update(dt);
  }

  hitFlash(duration = 0.16) {
    this.body.hitFlash(duration);
    this.hair.hitFlash(duration);
  }

  get position() {
    return this.root.position;
  }

  setPosition(x, z, y = 0) {
    this.root.position.set(x, y, z);
  }
}
