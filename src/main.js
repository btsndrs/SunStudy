import * as THREE from 'three';
import { createScene } from './scene.js';
import { updateSunLight, getSunTimesForDate, buildSunPathPoints, getSunVector } from './sun.js';
import { loadModelFile } from './loader.js';

// ── State ──────────────────────────────────────────────────────────────────────
let lat = 47.4979;
let lng = 19.0402;
let currentMinutes = 720;   // minutes since midnight (0–1439)
let currentDate = new Date('2026-03-21T12:00:00');
let isPlaying = false;
let animSpeed = 10;         // minutes-of-sun-time per real second
let loadedModel = null;
let sunPathLine = null;
let showSunPath = false;

// ── Build scene ────────────────────────────────────────────────────────────────
const canvas = document.getElementById('canvas');
const { renderer, scene, camera, controls, sky, skyUniforms, sunLight, hemiLight, ground, gridHelper, compass } =
  createScene(canvas);

// ── Helpers ────────────────────────────────────────────────────────────────────
const fmt2 = n => String(n).padStart(2, '0');
const fmtTime = d =>
  isNaN(d?.getTime?.()) ? '—' :
  d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

// ── Sun update ─────────────────────────────────────────────────────────────────
function applySun() {
  const { altitude, altDeg, d } = updateSunLight(
    sunLight, hemiLight, skyUniforms, renderer,
    currentMinutes, currentDate, lat, lng
  );

  // Topbar readouts
  const azimuth = getSunVector(d, lat, lng).azimuth;
  const azDeg = ((THREE.MathUtils.radToDeg(azimuth) + 360) % 360).toFixed(1);

  document.getElementById('sun-time').textContent =
    `${fmt2(d.getHours())}:${fmt2(d.getMinutes())}`;
  document.getElementById('sun-date').textContent =
    currentDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  document.getElementById('sun-alt').textContent = `${altDeg.toFixed(1)}°`;
  document.getElementById('sun-az').textContent  = `${azDeg}°`;
}

// ── Sun times panel ────────────────────────────────────────────────────────────
function refreshSunTimesPanel() {
  const t = getSunTimesForDate(currentDate, lat, lng);
  const rows = [
    { label: 'Sunrise',      key: 'sunrise'    },
    { label: 'Solar Noon',   key: 'solarNoon'  },
    { label: 'Sunset',       key: 'sunset'     },
    { label: 'Golden Hour ↑', key: 'goldenHour' },
  ];
  document.getElementById('sun-times').innerHTML = rows.map(({ label, key }) => `
    <div class="sun-time-row">
      <span class="label">${label}</span>
      <span class="value">${fmtTime(t[key])}</span>
    </div>
  `).join('');

  // Daylight zone on scrubber
  updateDaylightZone(t);
}

function updateDaylightZone(times) {
  const sr = times.sunrise?.getHours() * 60 + times.sunrise?.getMinutes();
  const ss = times.sunset?.getHours()  * 60 + times.sunset?.getMinutes();
  const gh = times.goldenHour?.getHours() * 60 + times.goldenHour?.getMinutes();
  const dawn = times.dawn?.getHours() * 60 + times.dawn?.getMinutes();

  const toPercent = m => (m / 1440) * 100;

  if (!isNaN(sr) && !isNaN(ss)) {
    const zone = document.getElementById('daylight-zone');
    zone.style.left  = toPercent(sr) + '%';
    zone.style.width = toPercent(ss - sr) + '%';

    // Golden hour zones
    const gAm = document.getElementById('golden-zone-am');
    const gPm = document.getElementById('golden-zone-pm');
    if (!isNaN(dawn)) {
      gAm.style.left  = toPercent(dawn) + '%';
      gAm.style.width = toPercent(sr - dawn + 60) + '%';
    }
    if (!isNaN(gh)) {
      gPm.style.left  = toPercent(gh) + '%';
      gPm.style.width = toPercent(ss - gh + 30) + '%';
    }
  }
}

// ── Sun path arc ───────────────────────────────────────────────────────────────
function refreshSunPath() {
  if (sunPathLine) { scene.remove(sunPathLine); sunPathLine = null; }
  if (!showSunPath) return;

  const pts = buildSunPathPoints(currentDate, lat, lng);
  if (pts.length < 2) return;

  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color: 0xf0a500, transparent: true, opacity: 0.7 });
  sunPathLine = new THREE.Line(geo, mat);
  scene.add(sunPathLine);

  // Tick markers every hour
  const tickGroup = new THREE.Group();
  for (let h = 0; h <= 24; h++) {
    const d = new Date(currentDate);
    d.setHours(h, 0, 0, 0);
    const { x, y, z, altitude } = getSunVector(d, lat, lng);
    if (altitude > 0.005) {
      const sphereGeo = new THREE.SphereGeometry(0.4, 6, 6);
      const sphereMat = new THREE.MeshBasicMaterial({ color: 0xf0a500 });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.position.set(x * 90, y * 90, z * 90);
      tickGroup.add(sphere);
    }
  }
  sunPathLine.add(tickGroup);
}

// ── Model rotation ─────────────────────────────────────────────────────────────
const HALF_PI = Math.PI / 2;
// Accumulated Euler rotation in 90° steps (stored as multiples of π/2)
const modelRotSteps = { x: 0, y: 0, z: 0 };

function applyModelRotation() {
  if (!loadedModel) return;
  // Reset Y to 0 so the box recalc is clean each time
  loadedModel.position.y = 0;
  loadedModel.rotation.set(
    modelRotSteps.x * HALF_PI,
    modelRotSteps.y * HALF_PI,
    modelRotSteps.z * HALF_PI
  );
  // Re-sit on ground after rotation
  const box = new THREE.Box3().setFromObject(loadedModel);
  loadedModel.position.y = -box.min.y;

  // Update readout
  const fmt = s => `${((s % 4 + 4) % 4) * 90}°`;
  document.getElementById('rot-readout').textContent =
    `X ${fmt(modelRotSteps.x)}  Y ${fmt(modelRotSteps.y)}  Z ${fmt(modelRotSteps.z)}`;
}

document.querySelectorAll('.rot-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!loadedModel) return;
    const axis = btn.dataset.axis;      // 'x' | 'y' | 'z'
    const dir  = parseInt(btn.dataset.dir); // +1 | -1
    modelRotSteps[axis] += dir;
    applyModelRotation();
  });
});

document.getElementById('reset-rotation-btn').addEventListener('click', () => {
  modelRotSteps.x = 0;
  modelRotSteps.y = 0;
  modelRotSteps.z = 0;
  applyModelRotation();
});

// ── Model loading ──────────────────────────────────────────────────────────────
function loadModel(file) {
  const overlay = document.getElementById('loading-overlay');
  overlay.style.display = 'flex';

  if (loadedModel) { scene.remove(loadedModel); loadedModel = null; }

  // Reset rotation state for new model
  modelRotSteps.x = 0;
  modelRotSteps.y = 0;
  modelRotSteps.z = 0;

  loadModelFile(file, scene, sunLight, (object, err) => {
    overlay.style.display = 'none';
    if (err) { alert(`Failed to load model: ${err.message}`); return; }
    loadedModel = object;
    scene.add(object);

    // Show rotation panel
    document.getElementById('model-transform-section').style.display = '';
    document.getElementById('rot-readout').textContent = 'X 0°  Y 0°  Z 0°';

    refreshSunPath();
  });
}

// ── Animation loop ─────────────────────────────────────────────────────────────
let lastTs = null;

function animate(ts) {
  requestAnimationFrame(animate);

  if (isPlaying) {
    if (lastTs !== null) {
      const delta = (ts - lastTs) / 1000;                 // seconds
      currentMinutes = (currentMinutes + delta * animSpeed) % 1440;
      document.getElementById('time-slider').value = Math.round(currentMinutes);
      applySun();
    }
    lastTs = ts;
  } else {
    lastTs = null;
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

// ── UI wiring ──────────────────────────────────────────────────────────────────

// Upload button
document.getElementById('upload-btn').addEventListener('click', () =>
  document.getElementById('file-input').click()
);
document.getElementById('file-input').addEventListener('change', e => {
  if (e.target.files[0]) loadModel(e.target.files[0]);
});

// Drag & drop
const dropOverlay = document.getElementById('drop-overlay');
document.addEventListener('dragover', e => { e.preventDefault(); dropOverlay.classList.add('visible'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) dropOverlay.classList.remove('visible'); });
document.addEventListener('drop', e => {
  e.preventDefault();
  dropOverlay.classList.remove('visible');
  if (e.dataTransfer.files[0]) loadModel(e.dataTransfer.files[0]);
});

// Location inputs
function onLocationChange() {
  lat = parseFloat(document.getElementById('lat').value);
  lng = parseFloat(document.getElementById('lng').value);
  applySun();
  refreshSunTimesPanel();
  refreshSunPath();
}
document.getElementById('lat').addEventListener('change', onLocationChange);
document.getElementById('lng').addEventListener('change', onLocationChange);

// Geolocation
document.getElementById('geo-btn').addEventListener('click', () => {
  navigator.geolocation.getCurrentPosition(
    pos => {
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
      document.getElementById('lat').value = lat.toFixed(4);
      document.getElementById('lng').value = lng.toFixed(4);
      onLocationChange();
    },
    () => alert('Could not get location. Please enter coordinates manually.')
  );
});

// Preset cities
document.getElementById('preset-location').addEventListener('change', e => {
  if (!e.target.value) return;
  [lat, lng] = e.target.value.split(',').map(Number);
  document.getElementById('lat').value = lat;
  document.getElementById('lng').value = lng;
  onLocationChange();
  e.target.value = '';
});

// Date input
function onDateChange(iso) {
  currentDate = new Date(iso + 'T12:00:00');
  applySun();
  refreshSunTimesPanel();
  refreshSunPath();
}
document.getElementById('date-input').addEventListener('change', e => onDateChange(e.target.value));

// Date presets
document.querySelectorAll('.date-preset').forEach(btn =>
  btn.addEventListener('click', () => {
    const d = btn.dataset.date;
    document.getElementById('date-input').value = d;
    onDateChange(d);
  })
);

// Time slider
document.getElementById('time-slider').addEventListener('input', e => {
  currentMinutes = parseInt(e.target.value);
  applySun();
});

// Play / pause
document.getElementById('play-btn').addEventListener('click', () => {
  isPlaying = !isPlaying;
  document.getElementById('play-icon').style.display  = isPlaying ? 'none'  : '';
  document.getElementById('pause-icon').style.display = isPlaying ? ''      : 'none';
});

// Speed
document.getElementById('speed-select').addEventListener('change', e =>
  animSpeed = parseFloat(e.target.value)
);

// Grid toggle
document.getElementById('show-grid').addEventListener('change', e =>
  gridHelper.visible = e.target.checked
);

// Sun path toggle
document.getElementById('show-path').addEventListener('change', e => {
  showSunPath = e.target.checked;
  refreshSunPath();
});

// Compass toggle
document.getElementById('show-compass').addEventListener('change', e =>
  compass.visible = e.target.checked
);

// Shadow softness
document.getElementById('shadow-radius').addEventListener('input', e => {
  sunLight.shadow.radius = parseInt(e.target.value);
});

// Panel collapse
document.getElementById('panel-toggle').addEventListener('click', () =>
  document.getElementById('panel').classList.toggle('collapsed')
);

// ── Initial state ──────────────────────────────────────────────────────────────
applySun();
refreshSunTimesPanel();
