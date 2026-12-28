/**
 * Thermoscope — Realistic 3D Temperature Studio
 * Vanilla JS + Three.js r128 (with pure CSS fallback if WebGL/Three.js fails)
 *
 * 3D environments:
 *  - COLD (< 8°C): snow terrain, 3D cloud clusters, falling 3D rain streaks, water puddle
 *  - MILD (8°C–55°C): rolling green hills, glowing sun + halo, drifting clouds, pollen motes
 *  - HOT (>= 55°C): orange desert dunes, intense low sun, rising embers, heat-wave ribbons
 */

(() => {
  "use strict";

  // ---------- DOM ----------
  const tempInput      = document.getElementById("temp-input");
  const unitSelect     = document.getElementById("unit-select");
  const inputUnit      = document.getElementById("input-unit");
  const convertBtn     = document.getElementById("convert-btn");
  const resetBtn       = document.getElementById("reset-btn");
  const errorBox       = document.getElementById("error-box");
  const statusBadge    = document.getElementById("status-badge");

  const scaleTabs      = Array.from(document.querySelectorAll(".scale-tab"));

  const valC           = document.getElementById("val-c");
  const valF           = document.getElementById("val-f");
  const valK           = document.getElementById("val-k");
  const barC           = document.getElementById("bar-c");
  const barF           = document.getElementById("bar-f");
  const barK           = document.getElementById("bar-k");
  const noteC          = document.getElementById("note-c");
  const noteF          = document.getElementById("note-f");
  const noteK          = document.getElementById("note-k");

  const heroLiquid     = document.getElementById("hero-liquid");
  const heroSceneName  = document.getElementById("hero-scene-name");
  const heroSceneTemp  = document.getElementById("hero-scene-temp");
  const metricCount    = document.getElementById("metric-count");

  const presetGrid     = document.getElementById("preset-grid");
  const historyList    = document.getElementById("history-list");
  const clearHistoryBtn= document.getElementById("clear-history");

  const timelineSlider = document.getElementById("timeline-slider");
  const tlC            = document.getElementById("tl-c");
  const tlF            = document.getElementById("tl-f");
  const tlK            = document.getElementById("tl-k");
  const tlEnv          = document.getElementById("tl-env");

  const ctaOpen        = document.getElementById("cta-open");
  const ctaExplore     = document.getElementById("cta-explore");

  const webglCanvas    = document.getElementById("webgl-canvas");
  const cssFallback    = document.getElementById("css-fallback");
  const bgVideo        = document.getElementById("bg-video");

  // ---------- State ----------
  let currentUnit = "C";
  let conversionCount = 0;
  let history = [];

  // ---------- Constants ----------
  const ABS_ZERO = { C: -273.15, F: -459.67, K: 0 };
  const UNIT_SYMBOL = { C: "°C", F: "°F", K: "K" };

  // ---------- Conversions ----------
  const cToF = (c) => (c * 9) / 5 + 32;
  const cToK = (c) => c + 273.15;
  const fToC = (f) => ((f - 32) * 5) / 9;
  const fToK = (f) => ((f - 32) * 5) / 9 + 273.15;
  const kToC = (k) => k - 273.15;
  const kToF = (k) => ((k - 273.15) * 9) / 5 + 32;

  const fmt = (n) => Number(n).toFixed(2);

  // ---------- Helpers ----------
  function getNote(c) {
    if (c < -200) return "Cryogenic · near absolute zero";
    if (c < -40)  return "Extreme cold · polar air";
    if (c < 8)    return "Freezing · icy rain & snow";
    if (c < 26)   return "Comfortable · sunny daylight";
    if (c < 55)   return "Warm · pleasant heat";
    if (c < 100)  return "Hot · rising heat";
    if (c < 1000) return "Very hot · intense thermal motion";
    return "Extreme heat · desert solar range";
  }

  function getBarPct(c) {
    const min = -273.15;
    const max = 6000;
    const pct = ((c - min) / (max - min)) * 100;
    return Math.max(2, Math.min(100, pct));
  }

  function getScene(c) {
    if (c < 8) return "cold";
    if (c >= 55) return "hot";
    return "mild";
  }

  function getSceneLabel(c) {
    const s = getScene(c);
    if (s === "cold") return "Snow & Rain (3D)";
    if (s === "hot")  return "Desert Heat (3D)";
    return "Sunny Hills (3D)";
  }

  // ---------- Validation ----------
  function validate(raw, unit) {
    if (raw === "" || raw === null) {
      return { ok: false, msg: "Please enter a temperature value." };
    }
    const num = Number(raw);
    if (!Number.isFinite(num)) {
      return { ok: false, msg: "That is not a valid number. Try again." };
    }
    if (num < ABS_ZERO[unit]) {
      return {
        ok: false,
        msg: `Value is below absolute zero for ${UNIT_SYMBOL[unit]}. Minimum is ${ABS_ZERO[unit]} ${UNIT_SYMBOL[unit]}.`,
      };
    }
    return { ok: true, value: num };
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.add("is-visible");
    statusBadge.textContent = "ERROR";
    statusBadge.style.background = "var(--hot-soft)";
    statusBadge.style.color = "var(--hot)";
    statusBadge.style.borderColor = "rgba(212,59,47,0.3)";
  }

  function clearError() {
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
  }

  function setStatus(text) {
    statusBadge.textContent = text;
    statusBadge.style.background = "var(--green-soft)";
    statusBadge.style.color = "var(--green)";
    statusBadge.style.borderColor = "rgba(63,143,91,0.25)";
  }

  // ============================================================
  //  THREE.JS REALISTIC 3D WORLD
  // ============================================================
  const World3D = {
    ready: false,
    scene: null,
    camera: null,
    renderer: null,
    clock: null,
    groups: {},
    particles: {},
    sunLight: null,
    hemiLight: null,

    init() {
      if (typeof THREE === "undefined" || !webglCanvas) {
        cssFallback.classList.add("is-active");
        return;
      }

      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas: webglCanvas,
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0xcfe3f3, 0.0022);

        this.camera = new THREE.PerspectiveCamera(
          52,
          window.innerWidth / window.innerHeight,
          0.1,
          2500
        );
        this.camera.position.set(0, 10, 34);
        this.camera.lookAt(0, 5, 0);

        this.clock = new THREE.Clock();

        // Lights
        this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x88aacc, 0.85);
        this.scene.add(this.hemiLight);

        this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.2);
        this.sunLight.position.set(40, 60, 30);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 1024;
        this.sunLight.shadow.mapSize.height = 1024;
        this.sunLight.shadow.camera.near = 1;
        this.sunLight.shadow.camera.far = 200;
        this.sunLight.shadow.camera.left = -60;
        this.sunLight.shadow.camera.right = 60;
        this.sunLight.shadow.camera.top = 60;
        this.sunLight.shadow.camera.bottom = -60;
        this.scene.add(this.sunLight);

        // Build all 3 environments
        this.buildColdWorld();
        this.buildMildWorld();
        this.buildHotWorld();

        // Sky dome (gradient sphere)
        this.buildSkyDome();

        // Resize handler
        window.addEventListener("resize", () => this.onResize());

        this.ready = true;
        this.animate();
      } catch (err) {
        console.warn("WebGL init failed, using CSS fallback:", err);
        cssFallback.classList.add("is-active");
      }
    },

    buildSkyDome() {
      const skyGeo = new THREE.SphereGeometry(900, 32, 20);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          topColor: { value: new THREE.Color(0x6bbff2) },
          bottomColor: { value: new THREE.Color(0xfdf4d8) },
          offset: { value: 120 },
          exponent: { value: 0.75 },
        },
        vertexShader: `
          varying vec3 vWorldPosition;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPosition = worldPos.xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 topColor;
          uniform vec3 bottomColor;
          uniform float offset;
          uniform float exponent;
          varying vec3 vWorldPosition;
          void main() {
            float h = normalize(vWorldPosition + offset).y;
            gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
          }
        `,
      });
      this.skyDome = new THREE.Mesh(skyGeo, skyMat);
      this.scene.add(this.skyDome);
    },

    // ---------- COLD WORLD ----------
    buildColdWorld() {
      const group = new THREE.Group();
      group.visible = false;

      // Snowy terrain
      const geo = new THREE.PlaneGeometry(220, 220, 96, 96);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const dist = Math.sqrt(x * x + y * y);
        const h =
          Math.sin(x * 0.06) * Math.cos(y * 0.06) * 4.5 +
          Math.sin(dist * 0.04) * 3.2 +
          (Math.random() - 0.5) * 0.6;
        pos.setZ(i, h);
      }
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: 0xeef6fc,
        roughness: 0.85,
        metalness: 0.05,
        flatShading: false,
      });
      const terrain = new THREE.Mesh(geo, mat);
      terrain.rotation.x = -Math.PI / 2;
      terrain.position.y = -4;
      terrain.receiveShadow = true;
      group.add(terrain);

      // 3D clouds (clusters of white spheres)
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        transparent: true,
        opacity: 0.92,
      });

      for (let c = 0; c < 8; c++) {
        const cloud = new THREE.Group();
        const pieces = 5 + Math.floor(Math.random() * 4);
        for (let p = 0; p < pieces; p++) {
          const r = 2.5 + Math.random() * 2.5;
          const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), cloudMat);
          sphere.position.set(
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 6
          );
          cloud.add(sphere);
        }
        cloud.position.set(
          (Math.random() - 0.5) * 140,
          18 + Math.random() * 14,
          -20 - Math.random() * 70
        );
        cloud.userData.speed = 0.4 + Math.random() * 0.8;
        group.add(cloud);
      }

      // 3D rain streaks (InstancedMesh)
      const rainCount = 1100;
      const rainGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 4);
      const rainMat = new THREE.MeshBasicMaterial({
        color: 0xa8d4f0,
        transparent: true,
        opacity: 0.65,
      });
      const rain = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
      const dummy = new THREE.Object3D();
      const rainData = [];

      for (let i = 0; i < rainCount; i++) {
        const x = (Math.random() - 0.5) * 180;
        const y = Math.random() * 70;
        const z = (Math.random() - 0.5) * 140;
        rainData.push({ x, y, z, speed: 36 + Math.random() * 28 });
        dummy.position.set(x, y, z);
        dummy.rotation.z = 0.12;
        dummy.updateMatrix();
        rain.setMatrixAt(i, dummy.matrix);
      }
      rain.instanceMatrix.needsUpdate = true;
      group.add(rain);
      this.particles.rain = { mesh: rain, data: rainData, dummy };

      // Snowflakes (Points)
      const snowCount = 700;
      const snowPos = new Float32Array(snowCount * 3);
      const snowData = [];
      for (let i = 0; i < snowCount; i++) {
        const x = (Math.random() - 0.5) * 190;
        const y = Math.random() * 60;
        const z = (Math.random() - 0.5) * 140;
        snowPos[i * 3] = x;
        snowPos[i * 3 + 1] = y;
        snowPos[i * 3 + 2] = z;
        snowData.push({ x, y, z, speed: 4 + Math.random() * 5, drift: Math.random() * 2 });
      }
      const snowGeo = new THREE.BufferGeometry();
      snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
      const snowMat = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.9,
        transparent: true,
        opacity: 0.88,
      });
      const snow = new THREE.Points(snowGeo, snowMat);
      group.add(snow);
      this.particles.snow = { mesh: snow, data: snowData };

      // Reflective puddle disc
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x7fb8e0,
        roughness: 0.15,
        metalness: 0.6,
        transparent: true,
        opacity: 0.55,
      });
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(14, 32), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(12, -3.2, 10);
      group.add(puddle);

      this.groups.cold = group;
      this.scene.add(group);
    },

    // ---------- MILD WORLD ----------
    buildMildWorld() {
      const group = new THREE.Group();
      group.visible = true;

      // Rolling green hills
      const geo = new THREE.PlaneGeometry(240, 240, 110, 110);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const dist = Math.sqrt(x * x + y * y);
        const h =
          Math.sin(x * 0.045) * Math.cos(y * 0.045) * 6.5 +
          Math.sin(dist * 0.03) * 5.0 +
          Math.sin(x * 0.11 + y * 0.09) * 1.4;
        pos.setZ(i, h);
      }
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: 0x7ec46a,
        roughness: 0.88,
        metalness: 0.02,
      });
      const terrain = new THREE.Mesh(geo, mat);
      terrain.rotation.x = -Math.PI / 2;
      terrain.position.y = -6;
      terrain.receiveShadow = true;
      group.add(terrain);

      // Glowing 3D sun
      const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe680 });
      const sun = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 24), sunMat);
      sun.position.set(42, 44, -60);
      group.add(sun);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffd266,
        transparent: true,
        opacity: 0.28,
        side: THREE.BackSide,
      });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(13, 24, 24), haloMat);
      halo.position.copy(sun.position);
      group.add(halo);
      this.mildSun = sun;
      this.mildHalo = halo;

      // Soft 3D clouds
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        transparent: true,
        opacity: 0.85,
      });
      for (let c = 0; c < 6; c++) {
        const cloud = new THREE.Group();
        for (let p = 0; p < 5; p++) {
          const r = 2.2 + Math.random() * 2.2;
          const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), cloudMat);
          s.position.set(
            (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 2,
            (Math.random() - 0.5) * 5
          );
          cloud.add(s);
        }
        cloud.position.set(
          (Math.random() - 0.5) * 150,
          22 + Math.random() * 12,
          -30 - Math.random() * 60
        );
        cloud.userData.speed = 0.35 + Math.random() * 0.7;
        group.add(cloud);
      }

      // Floating light pollen motes
      const moteCount = 260;
      const motePos = new Float32Array(moteCount * 3);
      const moteData = [];
      for (let i = 0; i < moteCount; i++) {
        const x = (Math.random() - 0.5) * 160;
        const y = 2 + Math.random() * 30;
        const z = (Math.random() - 0.5) * 120;
        motePos[i * 3] = x;
        motePos[i * 3 + 1] = y;
        motePos[i * 3 + 2] = z;
        moteData.push({
          x, y, z,
          phase: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 0.6,
        });
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({
        color: 0xfff7cc,
        size: 0.7,
        transparent: true,
        opacity: 0.8,
      });
      const motes = new THREE.Points(moteGeo, moteMat);
      group.add(motes);
      this.particles.motes = { mesh: motes, data: moteData };

      this.groups.mild = group;
      this.scene.add(group);
    },

    // ---------- HOT WORLD ----------
    buildHotWorld() {
      const group = new THREE.Group();
      group.visible = false;

      // Desert dunes terrain
      const geo = new THREE.PlaneGeometry(260, 260, 110, 110);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const h =
          Math.sin(x * 0.055) * 9.0 +
          Math.cos(y * 0.07) * 7.0 +
          Math.sin((x + y) * 0.04) * 4.5 +
          Math.sin(x * 0.14) * 1.8;
        pos.setZ(i, h);
      }
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: 0xe89b52,
        roughness: 0.92,
        metalness: 0.04,
      });
      const terrain = new THREE.Mesh(geo, mat);
      terrain.rotation.x = -Math.PI / 2;
      terrain.position.y = -10;
      terrain.receiveShadow = true;
      group.add(terrain);

      // Intense low sun
      const sunMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const sun = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 24), sunMat);
      sun.position.set(-48, 28, -70);
      group.add(sun);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xff7a33,
        transparent: true,
        opacity: 0.35,
        side: THREE.BackSide,
      });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 24), haloMat);
      halo.position.copy(sun.position);
      group.add(halo);
      this.hotSun = sun;
      this.hotHalo = halo;

      // Rising 3D embers (Points)
      const emberCount = 520;
      const emberPos = new Float32Array(emberCount * 3);
      const emberData = [];
      for (let i = 0; i < emberCount; i++) {
        const x = (Math.random() - 0.5) * 180;
        const y = Math.random() * 50;
        const z = (Math.random() - 0.5) * 130;
        emberPos[i * 3] = x;
        emberPos[i * 3 + 1] = y;
        emberPos[i * 3 + 2] = z;
        emberData.push({
          x, y, z,
          speed: 3.5 + Math.random() * 6,
          sway: Math.random() * 2,
          phase: Math.random() * Math.PI * 2,
        });
      }
      const emberGeo = new THREE.BufferGeometry();
      emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
      const emberMat = new THREE.PointsMaterial({
        color: 0xff8c42,
        size: 1.3,
        transparent: true,
        opacity: 0.9,
      });
      const embers = new THREE.Points(emberGeo, emberMat);
      group.add(embers);
      this.particles.embers = { mesh: embers, data: emberData };

      // Heat wave ribbons (transparent orange planes)
      this.heatWaves = [];
      for (let i = 0; i < 4; i++) {
        const wGeo = new THREE.PlaneGeometry(160, 14);
        const wMat = new THREE.MeshBasicMaterial({
          color: 0xff9a4d,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const wave = new THREE.Mesh(wGeo, wMat);
        wave.position.set(0, 4 + i * 7, -30 - i * 12);
        wave.userData.phase = i * 1.3;
        group.add(wave);
        this.heatWaves.push(wave);
      }

      this.groups.hot = group;
      this.scene.add(group);
    },

    setScene(sceneName) {
      if (!this.ready) return;
      Object.keys(this.groups).forEach((key) => {
        this.groups[key].visible = key === sceneName;
      });

      // Adjust lighting & fog & sky per scene
      if (sceneName === "cold") {
        this.hemiLight.color.setHex(0xcfe6ff);
        this.hemiLight.groundColor.setHex(0x7a9bb8);
        this.hemiLight.intensity = 0.9;
        this.sunLight.color.setHex(0xd9ecff);
        this.sunLight.intensity = 0.75;
        this.scene.fog.color.setHex(0x9cb7cc);
        this.scene.fog.density = 0.0042;
        this.skyDome.material.uniforms.topColor.value.setHex(0x6c8ea8);
        this.skyDome.material.uniforms.bottomColor.value.setHex(0xd3e1ec);
      } else if (sceneName === "hot") {
        this.hemiLight.color.setHex(0xffd2a1);
        this.hemiLight.groundColor.setHex(0xd4722a);
        this.hemiLight.intensity = 1.05;
        this.sunLight.color.setHex(0xffb066);
        this.sunLight.intensity = 1.5;
        this.scene.fog.color.setHex(0xffb86b);
        this.scene.fog.density = 0.0035;
        this.skyDome.material.uniforms.topColor.value.setHex(0xff8647);
        this.skyDome.material.uniforms.bottomColor.value.setHex(0xffe3b5);
      } else {
        this.hemiLight.color.setHex(0xffffff);
        this.hemiLight.groundColor.setHex(0x88aacc);
        this.hemiLight.intensity = 0.9;
        this.sunLight.color.setHex(0xfff4d6);
        this.sunLight.intensity = 1.25;
        this.scene.fog.color.setHex(0xcfe3f3);
        this.scene.fog.density = 0.0022;
        this.skyDome.material.uniforms.topColor.value.setHex(0x6bbff2);
        this.skyDome.material.uniforms.bottomColor.value.setHex(0xfdf4d8);
      }
    },

    onResize() {
      if (!this.ready) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    },

    animate() {
      requestAnimationFrame(() => this.animate());
      if (!this.ready) return;

      const dt = Math.min(this.clock.getDelta(), 0.05);
      const t = this.clock.elapsedTime;

      // Gentle camera sway
      this.camera.position.x = Math.sin(t * 0.12) * 1.8;
      this.camera.position.y = 10 + Math.sin(t * 0.18) * 0.7;
      this.camera.lookAt(0, 5, 0);

      // Cold: rain & snow fall
      if (this.groups.cold && this.groups.cold.visible) {
        // Rain
        if (this.particles.rain) {
          const { mesh, data, dummy } = this.particles.rain;
          for (let i = 0; i < data.length; i++) {
            const p = data[i];
            p.y -= p.speed * dt;
            if (p.y < -6) {
              p.y = 65 + Math.random() * 10;
              p.x = (Math.random() - 0.5) * 180;
              p.z = (Math.random() - 0.5) * 140;
            }
            dummy.position.set(p.x, p.y, p.z);
            dummy.rotation.z = 0.12;
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
        // Snow
        if (this.particles.snow) {
          const { mesh, data } = this.particles.snow;
          const arr = mesh.geometry.attributes.position.array;
          for (let i = 0; i < data.length; i++) {
            const p = data[i];
            p.y -= p.speed * dt;
            if (p.y < -2) {
              p.y = 55 + Math.random() * 10;
              p.x = (Math.random() - 0.5) * 190;
              p.z = (Math.random() - 0.5) * 140;
            }
            arr[i * 3] = p.x + Math.sin(t * 0.8 + i) * 0.6;
            arr[i * 3 + 1] = p.y;
            arr[i * 3 + 2] = p.z;
          }
          mesh.geometry.attributes.position.needsUpdate = true;
        }
        // Cloud drift
        this.groups.cold.children.forEach((obj) => {
          if (obj.userData.speed) {
            obj.position.x += obj.userData.speed * dt;
            if (obj.position.x > 90) obj.position.x = -90;
          }
        });
      }

      // Mild: motes drift + cloud drift + sun pulse
      if (this.groups.mild && this.groups.mild.visible) {
        if (this.particles.motes) {
          const { mesh, data } = this.particles.motes;
          const arr = mesh.geometry.attributes.position.array;
          for (let i = 0; i < data.length; i++) {
            const p = data[i];
            arr[i * 3] = p.x + Math.sin(t * p.speed + p.phase) * 2.4;
            arr[i * 3 + 1] = p.y + Math.cos(t * p.speed * 0.8 + p.phase) * 1.6;
            arr[i * 3 + 2] = p.z;
          }
          mesh.geometry.attributes.position.needsUpdate = true;
        }
        this.groups.mild.children.forEach((obj) => {
          if (obj.userData.speed) {
            obj.position.x += obj.userData.speed * dt;
            if (obj.position.x > 95) obj.position.x = -95;
          }
        });
        if (this.mildHalo) {
          const s = 1 + Math.sin(t * 1.4) * 0.05;
          this.mildHalo.scale.setScalar(s);
        }
      }

      // Hot: embers rise + heat waves oscillate
      if (this.groups.hot && this.groups.hot.visible) {
        if (this.particles.embers) {
          const { mesh, data } = this.particles.embers;
          const arr = mesh.geometry.attributes.position.array;
          for (let i = 0; i < data.length; i++) {
            const p = data[i];
            p.y += p.speed * dt;
            if (p.y > 58) {
              p.y = -2 + Math.random() * 4;
              p.x = (Math.random() - 0.5) * 180;
              p.z = (Math.random() - 0.5) * 130;
            }
            arr[i * 3] = p.x + Math.sin(t * 1.4 + p.phase) * 1.4;
            arr[i * 3 + 1] = p.y;
            arr[i * 3 + 2] = p.z;
          }
          mesh.geometry.attributes.position.needsUpdate = true;
        }
        if (this.heatWaves) {
          this.heatWaves.forEach((w, idx) => {
            w.position.y = 4 + idx * 7 + Math.sin(t * 1.6 + w.userData.phase) * 2.2;
            w.material.opacity = 0.10 + Math.abs(Math.sin(t * 1.2 + idx)) * 0.12;
          });
        }
        if (this.hotHalo) {
          const s = 1 + Math.sin(t * 1.8) * 0.07;
          this.hotHalo.scale.setScalar(s);
        }
      }

      this.renderer.render(this.scene, this.camera);
    },
  };

  // ============================================================
  //  UI + SCENE SYNC
  // ============================================================
  function applyScene(celsius) {
    const scene = getScene(celsius);
    document.body.dataset.scene = scene;

    // Update hero 3D thermometer
    const pct = 12 + getBarPct(celsius) * 0.78;
    heroLiquid.style.height = pct.toFixed(1) + "%";

    if (scene === "cold") {
      heroLiquid.style.background = "linear-gradient(180deg, #bfe3ff, #58b4e8 55%, #2f7fd6)";
    } else if (scene === "hot") {
      heroLiquid.style.background = "linear-gradient(180deg, #ffd08a, #e0712d 55%, #d43b2f)";
    } else {
      heroLiquid.style.background = "linear-gradient(180deg, #b8e6c8, #58c08a 55%, #2f8f5b)";
    }

    heroSceneName.textContent = getSceneLabel(celsius);
    heroSceneTemp.textContent = fmt(celsius) + " °C";

    // Switch Three.js world
    World3D.setScene(scene);

    // Slightly adjust video opacity
    if (bgVideo) {
      bgVideo.style.opacity = scene === "mild" ? "0.22" : "0.32";
    }
  }

  function renderResults(c, f, k) {
    valC.textContent = fmt(c);
    valF.textContent = fmt(f);
    valK.textContent = fmt(k);

    barC.style.width = getBarPct(c) + "%";
    barF.style.width = getBarPct(fToC(f)) + "%";
    barK.style.width = getBarPct(kToC(k)) + "%";

    noteC.textContent = getNote(c);
    noteF.textContent = getNote(fToC(f));
    noteK.textContent = getNote(kToC(k));

    [valC, valF, valK].forEach((el) => {
      el.classList.remove("is-updated");
      void el.offsetWidth;
      el.classList.add("is-updated");
    });

    applyScene(c);
    conversionCount += 1;
    metricCount.textContent = String(conversionCount);
  }

  function clearResultsUI() {
    valC.textContent = "—";
    valF.textContent = "—";
    valK.textContent = "—";
    barC.style.width = "0%";
    barF.style.width = "0%";
    barK.style.width = "0%";
    noteC.textContent = "Awaiting input";
    noteF.textContent = "Awaiting input";
    noteK.textContent = "Awaiting input";
  }

  // ---------- History ----------
  function addHistory(c, f, k) {
    history.unshift({ c, f, k });
    if (history.length > 8) history.pop();
    renderHistory();
  }

  function renderHistory() {
    if (history.length === 0) {
      historyList.innerHTML = '<p class="history-empty">No conversions yet.</p>';
      return;
    }
    historyList.innerHTML = "";
    history.forEach((item) => {
      const row = document.createElement("div");
      row.className = "history-item";

      const dot = document.createElement("span");
      dot.className = "h-dot";
      const scene = getScene(item.c);
      dot.style.background =
        scene === "cold" ? "#2f7fd6" : scene === "hot" ? "#d43b2f" : "#3f8f5b";

      const values = document.createElement("span");
      values.className = "h-values";
      values.textContent = `${fmt(item.c)} °C · ${fmt(item.f)} °F · ${fmt(item.k)} K`;

      row.appendChild(dot);
      row.appendChild(values);
      historyList.appendChild(row);
    });
  }

  // ---------- Unit tabs ----------
  function setUnit(unit) {
    currentUnit = unit;
    unitSelect.value = unit;
    inputUnit.textContent = UNIT_SYMBOL[unit];

    scaleTabs.forEach((tab) => {
      const isMatch = tab.dataset.unit === unit;
      tab.classList.toggle("is-active", isMatch);
      tab.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });
  }

  scaleTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setUnit(tab.dataset.unit);
      clearError();
      tempInput.focus();
    });
  });

  // ---------- Convert ----------
  function convert() {
    clearError();
    const raw = tempInput.value.trim();
    const unit = currentUnit;

    const res = validate(raw, unit);
    if (!res.ok) {
      showError(res.msg);
      return;
    }

    const n = res.value;
    let c, f, k;

    if (unit === "C") {
      c = n; f = cToF(n); k = cToK(n);
    } else if (unit === "F") {
      c = fToC(n); f = n; k = fToK(n);
    } else {
      c = kToC(n); f = kToF(n); k = n;
    }

    renderResults(c, f, k);
    addHistory(c, f, k);
    setStatus("CONVERTED");

    timelineSlider.value = String(Math.max(-273.15, Math.min(6000, c)));
    syncTimelineReadout(c);
  }

  function resetAll() {
    tempInput.value = "";
    setUnit("C");
    clearResultsUI();
    clearError();
    setStatus("READY");
    history = [];
    renderHistory();

    applyScene(20);
    timelineSlider.value = "20";
    syncTimelineReadout(20);
    tempInput.focus();
  }

  // ---------- Timeline ----------
  function syncTimelineReadout(c) {
    const f = cToF(c);
    const k = cToK(c);
    tlC.textContent = fmt(c) + " °C";
    tlF.textContent = fmt(f) + " °F";
    tlK.textContent = fmt(k) + " K";
    tlEnv.textContent = getSceneLabel(c);
  }

  timelineSlider.addEventListener("input", () => {
    const c = Number(timelineSlider.value);
    syncTimelineReadout(c);
    applyScene(c);

    const f = cToF(c);
    const k = cToK(c);
    valC.textContent = fmt(c);
    valF.textContent = fmt(f);
    valK.textContent = fmt(k);
    barC.style.width = getBarPct(c) + "%";
    barF.style.width = getBarPct(f) + "%";
    barK.style.width = getBarPct(k) + "%";
    noteC.textContent = getNote(c);
    noteF.textContent = getNote(c);
    noteK.textContent = getNote(c);
  });

  // ---------- Presets ----------
  presetGrid.addEventListener("click", (e) => {
    const btn = e.target.closest(".preset");
    if (!btn) return;
    const cVal = Number(btn.dataset.c);
    tempInput.value = String(cVal);
    setUnit("C");
    convert();
    document.getElementById("studio").scrollIntoView({ behavior: "smooth" });
  });

  // ---------- History clear ----------
  clearHistoryBtn.addEventListener("click", () => {
    history = [];
    renderHistory();
  });

  // ---------- CTA ----------
  ctaOpen.addEventListener("click", () => {
    document.getElementById("studio").scrollIntoView({ behavior: "smooth" });
    tempInput.focus({ preventScroll: true });
  });

  ctaExplore.addEventListener("click", () => {
    document.getElementById("timeline").scrollIntoView({ behavior: "smooth" });
  });

  // ---------- Events ----------
  convertBtn.addEventListener("click", convert);
  resetBtn.addEventListener("click", resetAll);

  tempInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      convert();
    }
  });

  tempInput.addEventListener("input", clearError);

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const id = link.getAttribute("href");
      const target = document.querySelector(id);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  // ---------- 3D Card Tilt on Hover (subtle interactive 3D UI) ----------
  function initCardTilt() {
    const cards = document.querySelectorAll(".tilt-card");
    cards.forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width - 0.5;
        const py = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `perspective(900px) rotateY(${px * 8}deg) rotateX(${-py * 8}deg) translateY(-2px)`;
      });
      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });
  }

  // ---------- Init ----------
  function init() {
    World3D.init();
    setUnit("C");
    clearResultsUI();
    renderHistory();
    syncTimelineReadout(20);
    applyScene(20);
    initCardTilt();
    setStatus("READY");
  }

  window.addEventListener("DOMContentLoaded", init);
})();