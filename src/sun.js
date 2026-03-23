import * as THREE from 'three';
import SunCalc from 'suncalc';

/**
 * Convert SunCalc position to Three.js direction vector.
 * Coordinate system: X = East, Y = Up, Z = South.
 * SunCalc azimuth: 0 = south, increases westward (clockwise from above).
 */
export function getSunVector(date, lat, lng) {
  const pos = SunCalc.getPosition(date, lat, lng);
  const { altitude, azimuth } = pos;

  const x = -Math.sin(azimuth) * Math.cos(altitude); // East
  const y =  Math.sin(altitude);                       // Up
  const z =  Math.cos(azimuth)  * Math.cos(altitude); // South

  return { x, y, z, altitude, azimuth };
}

export function updateSunLight(sunLight, hemiLight, skyUniforms, renderer, minutes, date, lat, lng) {
  const d = new Date(date);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);

  const { x, y, z, altitude } = getSunVector(d, lat, lng);
  const altDeg = THREE.MathUtils.radToDeg(altitude);
  const dist = 120;

  sunLight.position.set(x * dist, y * dist, z * dist);
  sunLight.visible = altitude > 0.005;

  // ── Light colour & intensity ──────────────────────────────────
  let sunColor, sunIntensity, hemiSkyColor, hemiGroundColor, hemiIntensity, exposure;

  if (altDeg <= -8) {
    // Deep night
    sunColor = 0x000000;    sunIntensity = 0;
    hemiSkyColor = 0x05050f; hemiGroundColor = 0x020204; hemiIntensity = 0.08;
    exposure = 0.15;
  } else if (altDeg <= -4) {
    // Astronomical / nautical twilight
    const t = (altDeg + 8) / 4;
    sunColor = 0x1a0a30;    sunIntensity = 0;
    hemiSkyColor = 0x1a1030; hemiGroundColor = 0x0a0808; hemiIntensity = 0.12 + 0.08 * t;
    exposure = 0.20 + 0.10 * t;
  } else if (altDeg <= 0) {
    // Civil twilight
    const t = (altDeg + 4) / 4;
    sunColor = 0xff3300;    sunIntensity = 0.15 * t;
    hemiSkyColor = 0x3a1828; hemiGroundColor = 0x1a0e10; hemiIntensity = 0.2 + 0.1 * t;
    exposure = 0.30 + 0.20 * t;
  } else if (altDeg <= 6) {
    // Golden / magic hour
    const t = altDeg / 6;
    sunColor = 0xff6600;    sunIntensity = 1.0 + 1.0 * t;
    hemiSkyColor = 0x5a2a10; hemiGroundColor = 0x2a1808; hemiIntensity = 0.3 + 0.2 * t;
    exposure = 0.50 + 0.20 * t;
  } else if (altDeg <= 20) {
    // Morning / afternoon
    const t = (altDeg - 6) / 14;
    sunColor = 0xffcc88;    sunIntensity = 2.0 + 1.0 * t;
    hemiSkyColor = 0x8ab4d4; hemiGroundColor = 0x6b7a3e; hemiIntensity = 0.5 + 0.2 * t;
    exposure = 0.70 + 0.20 * t;
  } else {
    // Full daylight
    sunColor = 0xfff6e8;    sunIntensity = 3.0;
    hemiSkyColor = 0x8ab4d4; hemiGroundColor = 0x6b7a3e; hemiIntensity = 0.8;
    exposure = 1.0;
  }

  sunLight.color.set(sunColor);
  sunLight.intensity = sunIntensity;
  hemiLight.color.set(hemiSkyColor);
  hemiLight.groundColor.set(hemiGroundColor);
  hemiLight.intensity = hemiIntensity;
  renderer.toneMappingExposure = exposure;

  // Sky shader
  const sunDir = new THREE.Vector3(x, Math.max(y, -0.1), z).normalize();
  skyUniforms.sunPosition.value.copy(sunDir);

  if (altDeg < 6) {
    skyUniforms.rayleigh.value = 4;
    skyUniforms.turbidity.value = 10;
    skyUniforms.mieCoefficient.value = 0.02;
  } else {
    skyUniforms.rayleigh.value = 3;
    skyUniforms.turbidity.value = 8;
    skyUniforms.mieCoefficient.value = 0.005;
  }

  return { altitude, altDeg, d };
}

export function getSunTimesForDate(date, lat, lng) {
  return SunCalc.getTimes(date, lat, lng);
}

export function buildSunPathPoints(date, lat, lng) {
  const points = [];
  for (let m = 0; m <= 1440; m += 4) {
    const d = new Date(date);
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    const { x, y, z, altitude } = getSunVector(d, lat, lng);
    if (altitude > 0.005) {
      points.push(new THREE.Vector3(x * 90, y * 90, z * 90));
    }
  }
  return points;
}
