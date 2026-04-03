import * as THREE from 'three';
import './style.css';

// --- CONFIGURATION ---
const CONFIG = {
  LANE_WIDTH: 3,
  LANES: [-3, 0, 3],
  INITIAL_SPEED: 0.5,
  SPEED_INCREMENT: 0.00015,
  JUMP_FORCE: 0.22,
  GRAVITY: 0.0085,
  POWERUP_DURATION: 10000,
  MISSION_TARGET: 50,
};

class Game {
  constructor() {
    this.state = 'START';
    this.score = 0;
    this.coins = 0;
    this.speed = CONFIG.INITIAL_SPEED;
    this.currentLane = 1;
    this.playerVelocityY = 0;
    this.isJumping = false;
    this.multiplier = 1;
    this.achievementsReached = new Set();
    this.missionProgress = 0;
    
    this.activePowerups = { magnet: 0, shield: 0, multiplier: 0 };

    this.initThree();
    this.initHUD();
    this.loadAssets();
    this.createWorld();
    this.addEventListeners();
    this.animate();
  }

  initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020205);
    this.scene.fog = new THREE.Fog(0x020205, 10, 100);

    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.position.set(0, 6, 12);
    this.camera.lookAt(0, 2, -5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const pl = new THREE.PointLight(0x00f2fe, 2, 50);
    pl.position.set(0, 10, 0);
    this.scene.add(pl);
  }

  initHUD() {
    this.elements = {
      score: document.getElementById('score-value'),
      coins: document.getElementById('coin-value'),
      finalScore: document.getElementById('final-score-value'),
      startScreen: document.getElementById('start-screen'),
      gameOver: document.getElementById('game-over'),
      hud: document.getElementById('hud'),
      powerups: document.getElementById('active-powerups'),
      achPop: document.getElementById('achievement-pop'),
      achDesc: document.getElementById('ach-desc'),
      missionProgress: document.getElementById('mission-progress'),
    };
  }

  loadAssets() {
    const loader = new THREE.TextureLoader();
    this.textures = {
      road: loader.load('/assets/road.png'),
      player: loader.load('/assets/player.png'),
      barrier: loader.load('/assets/barrier.png'),
      coin: loader.load('/assets/coin.png'),
      magnet: loader.load('/assets/magnet.png'),
      shield: loader.load('/assets/shield.png'),
      multiplier: loader.load('/assets/multiplier.png'),
    };
    this.textures.road.wrapS = this.textures.road.wrapT = THREE.RepeatWrapping;
  }

  createWorld() {
    // Ground
    const groundGeo = new THREE.PlaneGeometry(15, 2000);
    const groundMat = new THREE.MeshPhongMaterial({ map: this.textures.road, side: THREE.DoubleSide });
    this.ground = new THREE.Mesh(groundGeo, groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // Player
    const playerGeo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const playerMat = new THREE.MeshStandardMaterial({ 
      map: this.textures.player, 
      emissive: 0x00f2fe, 
      emissiveIntensity: 0.8
    });
    this.player = new THREE.Mesh(playerGeo, playerMat);
    this.player.position.y = 0.6;
    this.player.castShadow = true;
    this.scene.add(this.player);

    // Trail particles container
    this.trail = [];
    
    // Shield
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true, transparent: true, opacity: 0.2 })
    );
    this.player.add(this.shieldMesh);

    this.obstacles = [];
    this.collectibles = [];
    this.powerups = [];
    this.lastSpawnZ = -50;
    this.decorations = [];
    
    // Initial decor
    for(let i=0; i<30; i++) this.spawnDecor(-i * 20);
  }

  spawnDecor(z) {
    const side = Math.random() > 0.5 ? 1 : -1;
    const h = 10 + Math.random() * 30;
    const geo = new THREE.BoxGeometry(8, h, 8);
    const mat = new THREE.MeshStandardMaterial({ 
      color: 0x050505,
      emissive: side > 0 ? 0x00f2fe : 0xff4757,
      emissiveIntensity: 0.1
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(side * 15, h/2, z);
    this.scene.add(m);
    this.decorations.push(m);
  }

  spawnItems() {
    if (this.lastSpawnZ - this.player.position.z > -200) {
      this.lastSpawnZ -= 35;
      const type = Math.random();
      if (type < 0.5) this.spawnObstacle(this.lastSpawnZ);
      else if (type < 0.85) this.spawnCoin(this.lastSpawnZ);
      else this.spawnPowerup(this.lastSpawnZ);
      
      if(Math.random() > 0.5) this.spawnDecor(this.lastSpawnZ - 150);
    }
  }

  spawnObstacle(z) {
    const lane = Math.floor(Math.random() * 3);
    const isFloat = Math.random() > 0.8;
    const geo = new THREE.BoxGeometry(2.5, isFloat ? 2 : 4, 1.5);
    const mat = new THREE.MeshStandardMaterial({ map: this.textures.barrier, emissive: 0xff4757, emissiveIntensity: 0.5 });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(CONFIG.LANES[lane], isFloat ? 5 : 2, z);
    this.scene.add(m);
    this.obstacles.push({ mesh: m, isFloat });
  }

  spawnCoin(z) {
    const lane = Math.floor(Math.random() * 3);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 32, 32),
      new THREE.MeshStandardMaterial({ map: this.textures.coin, emissive: 0xffd700, emissiveIntensity: 1 })
    );
    m.position.set(CONFIG.LANES[lane], 1.2, z);
    this.scene.add(m);
    this.collectibles.push(m);
  }

  spawnPowerup(z) {
    const lane = Math.floor(Math.random() * 3);
    const r = Math.random();
    const type = r < 0.33 ? 'magnet' : (r < 0.66 ? 'shield' : 'multiplier');
    const colors = { magnet: 0x00f2fe, shield: 0xff00ff, multiplier: 0x00ff00 };
    
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 1.2),
      new THREE.MeshStandardMaterial({ map: this.textures[type], emissive: colors[type], emissiveIntensity: 1 })
    );
    m.position.set(CONFIG.LANES[lane], 1.5, z);
    this.scene.add(m);
    this.powerups.push({ mesh: m, type });
  }

  update(delta) {
    if (this.state !== 'PLAYING') return;

    this.speed += CONFIG.SPEED_INCREMENT;
    this.score += Math.floor(this.speed * 10 * this.multiplier);
    this.player.position.z -= this.speed;
    this.camera.position.z -= this.speed;
    this.textures.road.offset.y -= this.speed * 0.04;

    // Movement smoothing
    const tx = CONFIG.LANES[this.currentLane];
    this.player.position.x += (tx - this.player.position.x) * 0.18;
    this.player.rotation.z = -(tx - this.player.position.x) * 0.1;

    // Jump Physics
    if (this.isJumping) {
      this.playerVelocityY -= CONFIG.GRAVITY;
      this.player.position.y += this.playerVelocityY;
      if (this.player.position.y <= 0.6) {
        this.player.position.y = 0.6;
        this.isJumping = false;
      }
    }

    this.spawnItems();
    this.handleCollisions();
    this.updatePowerups(delta);
    this.updateVisualEffects();
    this.checkProgression();
    this.updateHUD();
  }

  handleCollisions() {
    const pBox = new THREE.Box3().setFromObject(this.player);

    this.obstacles.forEach((obs, i) => {
      if (pBox.intersectsBox(new THREE.Box3().setFromObject(obs.mesh))) {
        if (this.activePowerups.shield > 0) {
          this.activePowerups.shield = 0;
          this.scene.remove(obs.mesh);
          this.obstacles.splice(i, 1);
        } else {
          this.gameOver();
        }
      }
      if (obs.mesh.position.z > this.player.position.z + 15) {
        this.scene.remove(obs.mesh);
        this.obstacles.splice(i, 1);
      }
    });

    this.collectibles.forEach((c, i) => {
      // Magnet
      if (this.activePowerups.magnet > 0 && c.position.distanceTo(this.player.position) < 20) {
        c.position.lerp(this.player.position, 0.15);
      }

      if (pBox.intersectsBox(new THREE.Box3().setFromObject(c))) {
        this.coins++;
        this.missionProgress++;
        this.scene.remove(c);
        this.collectibles.splice(i, 1);
      }
      if (c.position.z > this.player.position.z + 15) {
        this.scene.remove(c);
        this.collectibles.splice(i, 1);
      }
      c.rotation.y += 0.08;
    });

    this.powerups.forEach((pw, i) => {
      if (pBox.intersectsBox(new THREE.Box3().setFromObject(pw.mesh))) {
        this.activePowerups[pw.type] = CONFIG.POWERUP_DURATION;
        this.scene.remove(pw.mesh);
        this.powerups.splice(i, 1);
      }
      pw.mesh.rotation.y += 0.05;
    });
  }

  updatePowerups(delta) {
    for (let k in this.activePowerups) {
      if (this.activePowerups[k] > 0) {
        this.activePowerups[k] -= delta;
        if (this.activePowerups[k] < 0) this.activePowerups[k] = 0;
      }
    }
    this.multiplier = this.activePowerups.multiplier > 0 ? 2 : 1;
    this.shieldMesh.visible = this.activePowerups.shield > 0;
  }

  updateVisualEffects() {
    // Player Glow flickering
    this.player.material.emissiveIntensity = 0.8 + Math.sin(Date.now() * 0.01) * 0.2;
    
    // Trail ghosting
    if (Math.random() > 0.7) {
      const ghost = this.player.clone();
      ghost.material = ghost.material.clone();
      ghost.material.transparent = true;
      ghost.material.opacity = 0.5;
      this.scene.add(ghost);
      this.trail.push({ mesh: ghost, life: 1.0 });
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      const t = this.trail[i];
      t.life -= 0.05;
      t.mesh.material.opacity = t.life;
      t.mesh.scale.multiplyScalar(0.95);
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        this.trail.splice(i, 1);
      }
    }
  }

  checkProgression() {
    const checkpoints = [1000, 5000, 10000, 50000];
    checkpoints.forEach(cp => {
      if (this.score >= cp && !this.achievementsReached.has(cp)) {
        this.achievementsReached.add(cp);
        this.showAchievement(`${cp} POINTS CLEARED`);
      }
    });

    // Mission Update
    const progressPerc = Math.min((this.missionProgress / CONFIG.MISSION_TARGET) * 100, 100);
    this.elements.missionProgress.style.width = `${progressPerc}%`;
    if (this.missionProgress >= CONFIG.MISSION_TARGET && !this.achievementsReached.has('MISSION')) {
      this.achievementsReached.add('MISSION');
      this.showAchievement("MISSION ACCOMPLISHED!");
    }
  }

  showAchievement(text) {
    this.elements.achDesc.innerText = text;
    this.elements.achPop.classList.remove('hidden');
    setTimeout(() => this.elements.achPop.classList.add('hidden'), 3000);
  }

  updateHUD() {
    this.elements.score.innerText = this.score;
    this.elements.coins.innerText = this.coins;
    
    this.elements.powerups.innerHTML = '';
    const icons = { magnet: '🧲', shield: '🛡️', multiplier: '2X' };
    for (let k in this.activePowerups) {
      if (this.activePowerups[k] > 0) {
        const div = document.createElement('div');
        div.className = 'powerup-icon';
        div.innerHTML = `<div class="powerup-timer" style="transform: scaleY(${this.activePowerups[k]/CONFIG.POWERUP_DURATION})"></div><span>${icons[k]}</span>`;
        this.elements.powerups.appendChild(div);
      }
    }
  }

  gameOver() {
    this.state = 'GAMEOVER';
    this.elements.gameOver.classList.remove('hidden');
    this.elements.finalScore.innerText = this.score;
  }

  restart() {
    location.reload(); // Simple nuclear restart for clean state
  }

  addEventListeners() {
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'PLAYING') return;
      if (e.key.toLowerCase() === 'a' && this.currentLane > 0) this.currentLane--;
      if (e.key.toLowerCase() === 'd' && this.currentLane < 2) this.currentLane++;
      if (e.key === ' ' && !this.isJumping) {
        this.isJumping = true;
        this.playerVelocityY = CONFIG.JUMP_FORCE;
      }
    });

    // Mobile Swipe Controls
    let touchStartX = 0;
    let touchStartY = 0;
    window.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    window.addEventListener('touchend', (e) => {
      if (this.state !== 'PLAYING') return;
      const dx = e.changedTouches[0].screenX - touchStartX;
      const dy = e.changedTouches[0].screenY - touchStartY;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 30 && this.currentLane < 2) this.currentLane++;
        else if (dx < -30 && this.currentLane > 0) this.currentLane--;
      } else {
        if (dy < -40 && !this.isJumping) {
          this.isJumping = true;
          this.playerVelocityY = CONFIG.JUMP_FORCE;
        }
      }
    }, { passive: true });

    document.getElementById('btn-start').addEventListener('click', () => {
      this.elements.startScreen.classList.add('hidden');
      this.elements.hud.classList.remove('hidden');
      this.state = 'PLAYING';
    });

    document.getElementById('btn-restart').addEventListener('click', () => this.restart());
    
    document.querySelectorAll('.skin-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.skin-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.player.material.emissive.setHex(btn.dataset.skin === 'neon-gold' ? 0xffd700 : (btn.dataset.skin === 'phantom' ? 0xff00ff : 0x00f2fe));
      });
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  animate() {
    const now = Date.now();
    const delta = this.lastTime ? now - this.lastTime : 0;
    this.lastTime = now;
    
    requestAnimationFrame(() => this.animate());
    this.update(delta);
    this.renderer.render(this.scene, this.camera);
  }
}

new Game();
