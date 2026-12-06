import * as THREE from 'three';

export class CombatEffects {
  constructor(scene) {
    this.scene = scene;
    this.effects = [];
  }

  slash(position, direction, color = 0xffe39a) {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.92, 28, 1, -0.95, 1.9), material);
    mesh.position.copy(position);
    mesh.position.y = 1.0;
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.atan2(direction.x, direction.z) - Math.PI / 2;
    this.scene.add(mesh);
    this.effects.push({ type: 'slash', object: mesh, life: 0, duration: 0.28 });
  }

  hit(position, color = 0xffb15c) {
    const count = 14;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y + 1.0;
      positions[i * 3 + 2] = position.z;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 2.8;
      velocities.push(new THREE.Vector3(Math.cos(angle) * speed, 1.2 + Math.random() * 2.4, Math.sin(angle) * speed));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color,
      size: 0.075,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    this.scene.add(points);
    this.effects.push({ type: 'hit', object: points, velocities, life: 0, duration: 0.55 });
  }

  update(dt) {
    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i];
      effect.life += dt;
      const progress = effect.life / effect.duration;
      if (progress >= 1) {
        this.scene.remove(effect.object);
        effect.object.geometry?.dispose();
        effect.object.material?.dispose();
        this.effects.splice(i, 1);
        continue;
      }

      if (effect.type === 'slash') {
        effect.object.scale.setScalar(0.8 + progress * 0.8);
        effect.object.material.opacity = (1 - progress) * 0.85;
      } else {
        const attribute = effect.object.geometry.attributes.position;
        for (let j = 0; j < effect.velocities.length; j += 1) {
          const velocity = effect.velocities[j];
          velocity.y -= dt * 7;
          attribute.array[j * 3] += velocity.x * dt;
          attribute.array[j * 3 + 1] += velocity.y * dt;
          attribute.array[j * 3 + 2] += velocity.z * dt;
        }
        attribute.needsUpdate = true;
        effect.object.material.opacity = 1 - progress;
      }
    }
  }
}
