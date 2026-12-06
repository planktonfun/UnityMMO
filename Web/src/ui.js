import * as THREE from 'three';

export class HUD {
  constructor() {
    this.labelLayer = document.querySelector('#world-labels');
    this.damageLayer = document.querySelector('#damage-layer');
    this.minimap = document.querySelector('#minimap');
    this.minimapContext = this.minimap.getContext('2d');
    this.labels = new Map();
    this.damageNumbers = [];
    this.minimapTimer = 0;
    this.toastTimer = null;
    this.vignetteTimer = null;

    this.playerHealthFill = document.querySelector('#player-health-fill');
    this.playerHealthText = document.querySelector('#player-health-text');
    this.playerXpFill = document.querySelector('#player-xp-fill');
    this.targetFrame = document.querySelector('#target-frame');
    this.targetName = document.querySelector('#target-name');
    this.targetLevel = document.querySelector('#target-level');
    this.targetHealthFill = document.querySelector('#target-health-fill');
    this.interactionPrompt = document.querySelector('#interaction-prompt');
    this.dialog = document.querySelector('#dialog');
    this.dialogName = document.querySelector('#dialog-name');
    this.dialogText = document.querySelector('#dialog-text');
    this.mouseHint = document.querySelector('#mouse-hint');
    this.deathScreen = document.querySelector('#death-screen');
  }

  setPlayer({ name, portrait, health, maxHealth, xp = 0 }) {
    document.querySelector('#player-name').textContent = name;
    document.querySelector('#player-portrait').textContent = portrait;
    this.playerMaxHealth = maxHealth;
    this.playerXpFill.style.width = `${Math.min(100, xp)}%`;
    this.setPlayerHealth(health);
  }

  setPlayerHealth(health) {
    const max = this.playerMaxHealth || 100;
    const percentage = Math.max(0, Math.min(100, (health / max) * 100));
    this.playerHealthFill.style.width = `${percentage}%`;
    this.playerHealthText.textContent = `${Math.ceil(health)} / ${max}`;
  }

  addExperience(amount) {
    const current = Number.parseFloat(this.playerXpFill.style.width) || 0;
    this.playerXpFill.style.width = `${Math.min(100, current + amount)}%`;
  }

  registerActor(actor, kind = 'monster') {
    const element = document.createElement('div');
    element.className = `nameplate ${kind}`;
    element.innerHTML = `<span>${actor.name}</span><span class="level">Lv. ${actor.level}</span><div class="mini-health"><div style="width:100%"></div></div>`;
    if (kind === 'npc') element.querySelector('.mini-health').style.display = 'none';
    this.labelLayer.appendChild(element);
    this.labels.set(actor, { element, kind, healthFill: element.querySelector('.mini-health > div') });
  }

  unregisterActor(actor) {
    const label = this.labels.get(actor);
    if (!label) return;
    label.element.remove();
    this.labels.delete(actor);
  }

  setTarget(actor) {
    if (!actor) {
      this.targetFrame.classList.add('hidden');
      return;
    }
    this.targetFrame.classList.remove('hidden');
    this.targetName.textContent = actor.name;
    this.targetLevel.textContent = `Lv. ${actor.level}`;
    this.targetHealthFill.style.width = `${Math.max(0, (actor.health / actor.maxHealth) * 100)}%`;
  }

  showToast(text, duration = 2600) {
    const toast = document.querySelector('#toast');
    toast.textContent = text;
    toast.classList.remove('hidden');
    toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.classList.add('hidden'), 220);
    }, duration);
  }

  showDamage(position, amount, type = 'monster') {
    const element = document.createElement('div');
    element.className = `damage-number${type === 'player' ? ' player-hit' : ''}${type === 'heal' ? ' heal' : ''}`;
    element.textContent = type === 'player' ? `-${amount}` : `${amount}`;
    this.damageLayer.appendChild(element);
    this.damageNumbers.push({
      element,
      position: position.clone(),
      life: 0,
      duration: 0.95,
      drift: (Math.random() - 0.5) * 0.35,
    });
  }

  flashDamage() {
    const vignette = document.querySelector('#damage-vignette');
    vignette.style.opacity = '0.85';
    clearTimeout(this.vignetteTimer);
    this.vignetteTimer = setTimeout(() => { vignette.style.opacity = '0'; }, 130);
  }

  setInteraction(text = 'Talk') {
    this.interactionPrompt.querySelector('span').textContent = text;
    this.interactionPrompt.classList.remove('hidden');
  }

  clearInteraction() {
    this.interactionPrompt.classList.add('hidden');
  }

  showDialog(name, text) {
    this.dialogName.textContent = name;
    this.dialogText.textContent = text;
    this.dialog.classList.remove('hidden');
    document.exitPointerLock?.();
  }

  hideDialog() {
    this.dialog.classList.add('hidden');
  }

  get dialogOpen() {
    return !this.dialog.classList.contains('hidden');
  }

  setMouseHint(visible, text = 'Click the world to capture your mouse') {
    this.mouseHint.textContent = text;
    this.mouseHint.style.opacity = visible ? '1' : '0';
  }

  showDeath() {
    this.deathScreen.classList.remove('hidden');
    document.exitPointerLock?.();
  }

  hideDeath() {
    this.deathScreen.classList.add('hidden');
  }

  project(position, camera, renderer) {
    const projected = position.clone().project(camera);
    const width = renderer.domElement.clientWidth;
    const height = renderer.domElement.clientHeight;
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      visible: projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 1.15 && Math.abs(projected.y) < 1.15,
    };
  }

  update(dt, camera, renderer, actors, player) {
    for (const [actor, label] of this.labels) {
      if (!actor.root.visible) {
        label.element.style.display = 'none';
        continue;
      }
      const position = actor.position.clone();
      position.y += actor.kind === 'npc' ? 2.0 : 2.15;
      const screen = this.project(position, camera, renderer);
      label.element.style.display = screen.visible ? '' : 'none';
      if (!screen.visible) continue;
      label.element.style.left = `${screen.x}px`;
      label.element.style.top = `${screen.y}px`;
      if (label.healthFill && actor.maxHealth) {
        label.healthFill.style.width = `${Math.max(0, (actor.health / actor.maxHealth) * 100)}%`;
      }
    }

    for (let i = this.damageNumbers.length - 1; i >= 0; i -= 1) {
      const item = this.damageNumbers[i];
      item.life += dt;
      const progress = item.life / item.duration;
      if (progress >= 1) {
        item.element.remove();
        this.damageNumbers.splice(i, 1);
        continue;
      }
      const worldPosition = item.position.clone();
      worldPosition.y += progress * 0.85;
      worldPosition.x += item.drift * progress;
      const screen = this.project(worldPosition, camera, renderer);
      item.element.style.left = `${screen.x}px`;
      item.element.style.top = `${screen.y}px`;
      item.element.style.opacity = `${1 - progress}`;
      item.element.style.transform = `translate(-50%, -50%) scale(${1 + progress * 0.18})`;
    }

    this.minimapTimer += dt;
    if (this.minimapTimer >= 0.08) {
      this.minimapTimer = 0;
      this.drawMinimap(actors, player);
    }
  }

  drawMinimap(actors, player) {
    const ctx = this.minimapContext;
    const size = this.minimap.width;
    const center = size / 2;
    const scale = 2.9;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, center - 5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0b1a20';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(112, 145, 125, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath();
      ctx.arc(center, center, i * 17, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(center, 0);
    ctx.lineTo(center, size);
    ctx.moveTo(0, center);
    ctx.lineTo(size, center);
    ctx.stroke();

    const mapPoint = (position) => ({ x: center + position.x * scale, y: center + position.z * scale });

    for (const actor of actors) {
      if (!actor.root.visible || actor.dead) continue;
      const point = mapPoint(actor.position);
      ctx.fillStyle = actor.kind === 'npc' ? '#f2cf72' : '#ef6b6b';
      ctx.beginPath();
      ctx.arc(point.x, point.y, actor.kind === 'npc' ? 3 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const portal = mapPoint(new THREE.Vector3(0, 0, -12));
    ctx.strokeStyle = '#69cfff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(portal.x, portal.y, 4, 0, Math.PI * 2);
    ctx.stroke();

    if (player) {
      const point = mapPoint(player.position);
      ctx.translate(point.x, point.y);
      ctx.rotate(Math.atan2(player.facing.x, player.facing.z));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 3);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(151, 190, 230, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(center, center, center - 4, 0, Math.PI * 2);
    ctx.stroke();
  }
}
