const STORAGE_KEY = 'roadguard_ai_reports_v1';

const DEFAULT_REPORTS = [
  { id: 'RD-101', location: 'Connaught Place, New Delhi, Delhi', timestamp: '23/12/2026, 10:15 am', type: 'Pothole', severity: 'Critical', confidence: 94, status: 'Reported', lat: 28.6315, lng: 77.2167 },
  { id: 'RD-102', location: 'Western Express Hwy, Mumbai, Maharashtra', timestamp: '23/12/2026, 10:42 am', type: 'Crack', severity: 'High', confidence: 89, status: 'In Progress', lat: 19.1136, lng: 72.8697 },
  { id: 'RD-103', location: 'Silk Board Junction, Bengaluru, Karnataka', timestamp: '23/12/2026, 11:05 am', type: 'Waterlogging', severity: 'Critical', confidence: 92, status: 'Reported', lat: 12.9177, lng: 77.6238 },
  { id: 'RD-104', location: 'HITEC City Main Rd, Hyderabad, Telangana', timestamp: '23/12/2026, 11:30 am', type: 'Uneven Surface', severity: 'Moderate', confidence: 86, status: 'Repaired', lat: 17.4435, lng: 78.3772 },
  { id: 'RD-105', location: 'Anna Salai, Chennai, Tamil Nadu', timestamp: '23/12/2026, 12:10 pm', type: 'Pothole', severity: 'High', confidence: 91, status: 'Reported', lat: 13.0604, lng: 80.2496 }
];

const INDIA_CITIES = [
  { name: 'New Delhi, Delhi', lat: 28.6139, lng: 77.2090 },
  { name: 'Mumbai, Maharashtra', lat: 19.0760, lng: 72.8777 },
  { name: 'Bengaluru, Karnataka', lat: 12.9716, lng: 77.5946 },
  { name: 'Hyderabad, Telangana', lat: 17.3850, lng: 78.4867 },
  { name: 'Chennai, Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { name: 'Kolkata, West Bengal', lat: 22.5726, lng: 88.3639 },
  { name: 'Pune, Maharashtra', lat: 18.5204, lng: 73.8567 },
  { name: 'Jaipur, Rajasthan', lat: 26.9124, lng: 75.7873 },
  { name: 'Ahmedabad, Gujarat', lat: 23.0225, lng: 72.5714 },
  { name: 'Lucknow, Uttar Pradesh', lat: 26.8467, lng: 80.9462 }
];

let reports = loadReports();
let currentSceneType = 'pothole';
let imageLoaded = false;
const uploadedImageKeys = new Set();

function loadReports() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [...DEFAULT_REPORTS];
    const parsed = JSON.parse(saved);
    return parsed.map((r, i) => {
      if (typeof r.lat === 'number' && typeof r.lng === 'number') return r;
      const fallback = DEFAULT_REPORTS[i % DEFAULT_REPORTS.length];
      return { ...r, lat: fallback.lat, lng: fallback.lng };
    });
  } catch {
    return [...DEFAULT_REPORTS];
  }
}

function saveReports() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
}

// Navigation
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function switchTab(tabName) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabName}`));
  if (tabName === 'dashboard') renderDashboard();
  if (tabName === 'map') renderMap();
  if (tabName === 'reports') renderReportsTable();
}

// Dashboard Rendering
function renderDashboard() {
  const total = reports.length;
  const potholes = reports.filter(r => r.type === 'Pothole' && r.status !== 'Repaired').length;
  const waterlogging = reports.filter(r => r.type === 'Waterlogging' && r.status !== 'Repaired').length;
  const repaired = reports.filter(r => r.status === 'Repaired').length;
  const health = total === 0 ? 100 : Math.max(40, Math.round(100 - ((total - repaired) * 6)));

  document.getElementById('kpi-total').textContent = total;
  document.getElementById('kpi-potholes').textContent = potholes;
  document.getElementById('kpi-waterlogging').textContent = waterlogging;
  document.getElementById('kpi-health').textContent = `${health}%`;

  const types = ['Pothole', 'Crack', 'Uneven Surface', 'Waterlogging'];
  const breakdownEl = document.getElementById('breakdown-list');
  breakdownEl.innerHTML = types.map(type => {
    const count = reports.filter(r => r.type === type).length;
    const pct = total ? Math.round((count / total) * 100) : 0;
    return `
      <div class="breakdown-item">
        <div class="breakdown-top">
          <span>${type}</span>
          <span>${count} (${pct}%)</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');

  const recentEl = document.getElementById('recent-list');
  recentEl.innerHTML = reports.slice(0, 4).map(r => `
    <div class="recent-item">
      <div>
        <strong>${r.type} — ${r.location}</strong>
        <span>${r.id} • AI Confidence: ${r.confidence}%</span>
      </div>
      <span class="pill ${r.severity}">${r.severity}</span>
    </div>
  `).join('');
}

// AI Scanner Canvas & Upload
const canvas = document.getElementById('ai-canvas');
const ctx = canvas.getContext('2d');
const uploadZone = document.getElementById('upload-zone');
const fileInput = document.getElementById('image-upload');
const runAiBtn = document.getElementById('run-ai-btn');
const clearScanBtn = document.getElementById('clear-scan-btn');
const scanOverlay = document.getElementById('scan-overlay');
const resultsEl = document.getElementById('detection-results');
const reportForm = document.getElementById('submit-report-form');

uploadZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const fileKey = `${file.name}-${file.size}-${file.lastModified}`;
  if (uploadedImageKeys.has(fileKey)) {
    const banner = document.getElementById('upload-activation');
    banner.classList.remove('hidden');
    banner.innerHTML = '<span class="pulse-dot"></span><span>⚠️ This image has already been uploaded and reported! Duplicate skipped.</span>';
    fileInput.value = '';
    return;
  }
  uploadedImageKeys.add(fileKey);

  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      currentSceneType = 'custom';
      imageLoaded = true;
      runAiBtn.disabled = false;
      const banner = document.getElementById('upload-activation');
      banner.classList.remove('hidden');
      banner.innerHTML = '<span class="pulse-dot"></span><span>Image uploaded! Detecting damage, fetching live India GPS address &amp; auto-submitting...</span>';
      autoDetectAndSubmitUpload();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

function drawRoadBackground() {
  // Asphalt gradient
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#1e2430');
  grad.addColorStop(1, '#2b3240');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle asphalt grain
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let i = 0; i < 220; i++) {
    ctx.fillRect((i * 73) % canvas.width, (i * 41) % canvas.height, 2, 2);
  }

  // Road shoulders
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 18, canvas.width, 6);
  ctx.fillRect(0, canvas.height - 24, canvas.width, 6);

  // Dashed yellow center lane markings
  ctx.fillStyle = '#eab308';
  for (let x = 20; x < canvas.width; x += 90) {
    ctx.fillRect(x, canvas.height / 2 - 4, 48, 8);
  }
}

function loadSampleScene(type) {
  currentSceneType = type;
  imageLoaded = true;
  runAiBtn.disabled = false;
  drawRoadBackground();

  if (type === 'pothole') {
    // Outer crumbled rim
    ctx.fillStyle = '#3b4252';
    ctx.beginPath();
    ctx.ellipse(270, 230, 86, 54, 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Deep cavity
    ctx.fillStyle = '#0f131a';
    ctx.beginPath();
    ctx.ellipse(270, 232, 72, 42, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'crack') {
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(140, 120);
    ctx.lineTo(220, 180);
    ctx.lineTo(200, 250);
    ctx.lineTo(310, 320);
    ctx.moveTo(220, 180);
    ctx.lineTo(320, 160);
    ctx.moveTo(200, 250);
    ctx.lineTo(145, 290);
    ctx.stroke();
  } else if (type === 'uneven') {
    ctx.fillStyle = '#3f4756';
    ctx.beginPath();
    ctx.moveTo(120, 270);
    ctx.quadraticCurveTo(260, 165, 420, 260);
    ctx.lineTo(420, 310);
    ctx.lineTo(120, 310);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (type === 'waterlogging') {
    const waterGrad = ctx.createRadialGradient(320, 250, 20, 320, 250, 175);
    waterGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    waterGrad.addColorStop(1, 'rgba(14, 116, 144, 0.35)');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.ellipse(320, 250, 170, 70, 0, 0, Math.PI * 2);
    ctx.fill();
    // Water ripples
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(300, 245, 60, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

runAiBtn.addEventListener('click', () => {
  if (!imageLoaded) return;
  scanOverlay.classList.add('active');
  runAiBtn.disabled = true;

  setTimeout(() => {
    scanOverlay.classList.remove('active');
    runAiBtn.disabled = false;
    const detections = getDetectionsForScene(currentSceneType);
    drawBoundingBoxes(detections);
    renderDetectionResults(detections);
  }, 1100);
});

function getDetectionsForScene(type) {
  const presets = {
    pothole: [{ label: 'Pothole', conf: 94, severity: 'Critical', box: [185, 175, 170, 110], color: '#ef4444' }],
    crack: [{ label: 'Crack', conf: 89, severity: 'High', box: [130, 110, 200, 220], color: '#f97316' }],
    uneven: [{ label: 'Uneven Surface', conf: 86, severity: 'Moderate', box: [115, 195, 315, 120], color: '#eab308' }],
    waterlogging: [{ label: 'Waterlogging', conf: 92, severity: 'Critical', box: [145, 175, 350, 150], color: '#38bdf8' }],
    custom: [{ label: 'Pothole', conf: 91, severity: 'High', box: [180, 140, 220, 150], color: '#ef4444' }]
  };
  return presets[type] || presets.pothole;
}

function drawBoundingBoxes(detections) {
  detections.forEach(d => {
    const [x, y, w, h] = d.box;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);

    const text = `${d.label} ${d.conf}%`;
    ctx.fillStyle = d.color;
    ctx.fillRect(x, y - 24, ctx.measureText(text).width + 16, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(text, x + 8, y - 7);
  });
}

function getVehicleImpact(type) {
  const impacts = {
    Pothole: [
      { label: '🏍️ Bikers (2-Wheelers)', pct: 95, level: 'high', note: 'Severe fall & rim-bend risk' },
      { label: '🚗 Cars', pct: 75, level: 'med', note: 'Tire blowout & suspension damage' },
      { label: '🚌 Buses / Trucks', pct: 45, level: 'low', note: 'Axle jolt & cargo shift' },
      { label: '🚶 Pedestrians', pct: 60, level: 'med', note: 'Trip & ankle sprain hazard' }
    ],
    Crack: [
      { label: '🏍️ Bikers (2-Wheelers)', pct: 72, level: 'med', note: 'Wheel wobble & skidding' },
      { label: '🚗 Cars', pct: 45, level: 'low', note: 'Minor vibration & tire wear' },
      { label: '🚌 Buses / Trucks', pct: 35, level: 'low', note: 'Gradual road-base fatigue' },
      { label: '🚶 Pedestrians', pct: 40, level: 'low', note: 'Uneven footing' }
    ],
    'Uneven Surface': [
      { label: '🏍️ Bikers (2-Wheelers)', pct: 80, level: 'high', note: 'Loss of balance at speed' },
      { label: '🚗 Cars', pct: 60, level: 'med', note: 'Bottoming out & alignment shift' },
      { label: '🚌 Buses / Trucks', pct: 50, level: 'med', note: 'Passenger discomfort & sway' },
      { label: '🚶 Pedestrians', pct: 45, level: 'low', note: 'Stumble risk' }
    ],
    Waterlogging: [
      { label: '🏍️ Bikers (2-Wheelers)', pct: 90, level: 'high', note: 'Hydroplaning & hidden potholes' },
      { label: '🚗 Cars', pct: 78, level: 'high', note: 'Engine hydrolock & brake fade' },
      { label: '🚌 Buses / Trucks', pct: 55, level: 'med', note: 'Reduced traction & splash' },
      { label: '🚶 Pedestrians', pct: 85, level: 'high', note: 'Flooded walkway & infection risk' }
    ]
  };
  return impacts[type] || impacts.Pothole;
}

function renderImpactHTML(type) {
  const rows = getVehicleImpact(type);
  return `
    <div class="impact-box">
      <h4>🚦 Vehicle Harmfulness Comparison</h4>
      ${rows.map(r => `
        <div class="impact-row">
          <div class="impact-label">
            <span>${r.label} — <span class="muted">${r.note}</span></span>
            <strong>${r.pct}%</strong>
          </div>
          <div class="impact-bar">
            <div class="impact-fill ${r.level}" style="width: ${r.pct}%"></div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderDetectionResults(detections) {
  const primary = detections[0];
  resultsEl.innerHTML = detections.map(d => `
    <div class="detection-card ${d.severity}">
      <strong>${d.label}</strong>
      <div class="muted">Confidence: ${d.conf}% • Severity: ${d.severity}</div>
    </div>
  `).join('') + renderImpactHTML(primary.label);

  document.getElementById('report-type').value = primary.label;
  document.getElementById('report-severity').value = primary.severity;
  reportForm.classList.remove('hidden');
}

clearScanBtn.addEventListener('click', () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  imageLoaded = false;
  runAiBtn.disabled = true;
  document.getElementById('upload-activation').classList.add('hidden');
  resultsEl.innerHTML = '<p class="muted">Run AI detection on an image to view bounding boxes, confidence scores, and severity classification.</p>';
  reportForm.classList.add('hidden');
});

reportForm.addEventListener('submit', e => {
  e.preventDefault();
  const location = document.getElementById('report-location').value.trim();
  const type = document.getElementById('report-type').value;
  const severity = document.getElementById('report-severity').value;
  if (!location) return;

  const newReport = {
    id: `RD-${101 + reports.length}`,
    location,
    timestamp: new Date().toLocaleString('en-IN'),
    type,
    severity,
    confidence: Math.floor(85 + Math.random() * 12),
    status: 'Reported',
    image: imageLoaded ? canvas.toDataURL('image/jpeg', 0.6) : '',
    lat: 28.6139,
    lng: 77.2090
  };

  reports.unshift(newReport);
  saveReports();
  reportForm.reset();
  alert(`Damage report ${newReport.id} logged successfully!`);
  switchTab('reports');
});

// Live Map (Leaflet + OpenStreetMap)
let leafletMap = null;
let markersLayer = null;
let transportMarker = null;
let selectedTransport = 'bus';

const TRANSPORT_MODES = {
  bus: { icon: '🚌', label: 'Bus', speedKmh: 30 },
  bike: { icon: '🏍️', label: 'Bike', speedKmh: 40 },
  car: { icon: '🚗', label: 'Car', speedKmh: 45 },
  walk: { icon: '🚶', label: 'Walk', speedKmh: 5 }
};

function getDistanceText(lat, lng) {
  const ref = lastKnownGPS || { lat: 28.6139, lng: 77.2090 };
  const R = 6371;
  const dLat = (lat - ref.lat) * Math.PI / 180;
  const dLng = (lng - ref.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(ref.lat * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distStr = km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;
  const speed = TRANSPORT_MODES[selectedTransport].speedKmh;
  const mins = Math.max(1, Math.round((km / speed) * 60));
  return `${distStr} (~${mins} min by ${TRANSPORT_MODES[selectedTransport].label})`;
}

function updateTransportMode(mode) {
  selectedTransport = mode;
  if (transportMarker) {
    const iconHtml = `<div style="font-size:22px; background:rgba(56,189,248,0.25); border:2px solid #38bdf8; border-radius:50%; width:34px; height:34px; display:grid; place-items:center; box-shadow:0 0 12px #38bdf8;">${TRANSPORT_MODES[mode].icon}</div>`;
    transportMarker.setIcon(L.divIcon({ html: iconHtml, className: '', iconSize: [34, 34], iconAnchor: [17, 17] }));
  }
  renderMap();
}

function getInjuryColorHex(severity) {
  if (severity === 'Critical') return '#ef4444'; // Red
  if (severity === 'High' || severity === 'Moderate') return '#eab308'; // Yellow
  return '#22c55e'; // Green
}

function initLeafletMap() {
  if (leafletMap || typeof L === 'undefined') return;
  leafletMap = L.map('city-map').setView([22.5937, 78.9629], 5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(leafletMap);
  markersLayer = L.layerGroup().addTo(leafletMap);

  const busIcon = L.divIcon({
    html: '<div style="font-size:22px; background:rgba(56,189,248,0.25); border:2px solid #38bdf8; border-radius:50%; width:34px; height:34px; display:grid; place-items:center; box-shadow:0 0 12px #38bdf8;">🚌</div>',
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17]
  });
  transportMarker = L.marker([28.6139, 77.2090], { icon: busIcon }).addTo(leafletMap).bindPopup('Live Transport GPS');
}

let mapVoiceAlertSpoken = false;

function renderMap() {
  initLeafletMap();
  if (!leafletMap || !markersLayer) return;
  setTimeout(() => leafletMap.invalidateSize(), 100);
  markersLayer.clearLayers();

  const activeCount = reports.filter(r => r.status !== 'Repaired').length;
  const alertBanner = document.getElementById('traveler-alert-banner');
  const alertText = document.getElementById('traveler-alert-text');
  if (alertBanner && alertText) {
    if (activeCount > 0) {
      alertBanner.classList.remove('hidden');
      alertText.textContent = `${activeCount} active road damage zone(s) reported for travelers — Slow down and be careful!`;
      if (!mapVoiceAlertSpoken && 'speechSynthesis' in window) {
        mapVoiceAlertSpoken = true;
        const ref = lastKnownGPS || { lat: 28.6139, lng: 77.2090 };
        const R = 6371;
        let nearest = null;
        let minKm = Infinity;
        reports.forEach(r => {
          if (r.status === 'Repaired') return;
          const rLat = r.lat || 28.6139;
          const rLng = r.lng || 77.2090;
          const dLat = (rLat - ref.lat) * Math.PI / 180;
          const dLng = (rLng - ref.lng) * Math.PI / 180;
          const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(ref.lat * Math.PI / 180) * Math.cos(rLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
          const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          if (km < minKm) {
            minKm = km;
            nearest = r;
          }
        });
        const meters = Math.max(10, Math.round(minKm * 1000));
        const utter = new SpeechSynthesisUtterance(
          `Drive carefully, road is damaged ${meters} meters away.`
        );
        utter.lang = 'en-IN';
        window.speechSynthesis.speak(utter);
      }
    } else {
      alertBanner.classList.add('hidden');
    }
  }

  reports.forEach(r => {
    const lat = r.lat || 28.6139;
    const lng = r.lng || 77.2090;
    const color = getInjuryColorHex(r.severity);
    const marker = L.circleMarker([lat, lng], {
      radius: 9,
      fillColor: color,
      color: '#ffffff',
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9
    }).addTo(markersLayer);

    const distText = getDistanceText(lat, lng);
    marker.bindTooltip(`${r.type} — ${distText}`);
    marker.bindPopup(`
      <strong>${r.id}: ${r.type}</strong><br>
      <span style="color:#ef4444; font-weight:bold;">⚠️ Road Damaged — Be Careful!</span><br>
      📍 <b>${distText}</b><br>
      Condition: <b>${r.severity}</b> • Status: <b>${r.status}</b><br>
      <small>${r.location}</small>
    `);
    marker.on('click', () => showPinDetail(r.id));
    if (window._focusReportId === r.id) {
      setTimeout(() => marker.openPopup(), 250);
    }
  });
}

function focusReportOnMap(report) {
  window._focusReportId = report.id;
  // Do not auto-switch to the Live Map tab; it will render when the user opens it
}

function showPinDetail(id) {
  const r = reports.find(item => item.id === id);
  if (!r) return;
  document.getElementById('map-pin-detail').innerHTML = `
    <div class="detection-card ${r.severity}">
      <strong>${r.id} — ${r.type}</strong>
      ${r.image ? `<img src="${r.image}" alt="${r.type}" class="report-thumb" style="width:100%; height:130px; margin:8px 0;">` : ''}
      <p class="muted" style="margin: 6px 0;">Distance: <strong>${getDistanceText(r.lat || 28.6139, r.lng || 77.2090)}</strong></p>
      <p class="muted" style="margin: 6px 0;">Location: ${r.location}</p>
      <p class="muted" style="margin: 4px 0;">Time: ${r.timestamp || 'Just now'}</p>
      <p class="muted">Severity: <span class="pill ${r.severity}">${r.severity}</span></p>
      <p class="muted" style="margin-top: 6px;">AI Confidence: ${r.confidence}%</p>
      <p class="muted" style="margin-top: 6px;">Status: <span class="pill ${r.status}">${r.status}</span></p>
    </div>
    ${renderImpactHTML(r.type)}
  `;
}

// Reports Table
['filter-type', 'filter-severity', 'filter-status'].forEach(id => {
  document.getElementById(id).addEventListener('change', renderReportsTable);
});

function renderReportsTable() {
  const typeF = document.getElementById('filter-type').value;
  const sevF = document.getElementById('filter-severity').value;
  const statusF = document.getElementById('filter-status').value;

  const filtered = reports.filter(r =>
    (typeF === 'All' || r.type === typeF) &&
    (sevF === 'All' || r.severity === sevF) &&
    (statusF === 'All' || r.status === statusF)
  );

  const tbody = document.getElementById('reports-tbody');
  tbody.innerHTML = filtered.map(r => `
    <tr>
      <td><strong>${r.id}</strong></td>
      <td>${r.image ? `<img src="${r.image}" alt="${r.type}" class="report-thumb">` : '<span class="muted">—</span>'}</td>
      <td>${r.location}</td>
      <td><span class="muted">${r.timestamp || 'Just now'}</span></td>
      <td>${r.type}</td>
      <td><span class="pill ${r.severity}">${r.severity}</span></td>
      <td>${r.confidence}%</td>
      <td><span class="pill ${r.status}">${r.status}</span></td>
      <td>
        <button type="button" class="btn btn-sm btn-secondary" onclick="cycleStatus('${r.id}')">Update Status</button>
        <button type="button" class="btn btn-sm btn-outline" onclick="deleteReport('${r.id}')">🗑️ Delete</button>
      </td>
    </tr>
  `).join('');
}

function cycleStatus(id) {
  const order = ['Reported', 'In Progress', 'Repaired'];
  const r = reports.find(item => item.id === id);
  if (!r) return;
  r.status = order[(order.indexOf(r.status) + 1) % order.length];
  saveReports();
  renderReportsTable();
}

function deleteReport(id) {
  reports = reports.filter(item => item.id !== id);
  saveReports();
  renderReportsTable();
  renderDashboard();
  renderMap();
}

// Initial render
renderDashboard();
startLiveTransportTracker();

let lastKnownGPS = null;
let localReportsAdded = false;

function ensureLocalAreaReports(lat, lng) {
  if (localReportsAdded) return;
  const hasNearby = reports.some(r => Math.abs((r.lat || 0) - lat) < 0.05 && Math.abs((r.lng || 0) - lng) < 0.05);
  if (!hasNearby) {
    const localSamples = [
      { type: 'Pothole', severity: 'Critical', confidence: 93, dLat: 0.004, dLng: 0.005, status: 'Reported' },
      { type: 'Waterlogging', severity: 'High', confidence: 88, dLat: -0.003, dLng: 0.004, status: 'Reported' },
      { type: 'Crack', severity: 'Moderate', confidence: 85, dLat: 0.002, dLng: -0.004, status: 'In Progress' }
    ];
    localSamples.forEach((s, idx) => {
      reports.unshift({
        id: `RD-LOC-${idx + 1}`,
        location: `Local Area Road (${(lat + s.dLat).toFixed(4)}, ${(lng + s.dLng).toFixed(4)})`,
        timestamp: new Date().toLocaleString('en-IN'),
        type: s.type,
        severity: s.severity,
        confidence: s.confidence,
        status: s.status,
        lat: lat + s.dLat,
        lng: lng + s.dLng
      });
    });
    saveReports();
    renderMap();
  }
  localReportsAdded = true;
}

function startLiveTransportTracker() {
  let hasCenteredOnUser = false;
  if (navigator.geolocation) {
    navigator.geolocation.watchPosition(
      pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        lastKnownGPS = { lat, lng };
        ensureLocalAreaReports(lat, lng);
        if (transportMarker) {
          transportMarker.setLatLng([lat, lng]);
          if (!hasCenteredOnUser && leafletMap) {
            leafletMap.setView([lat, lng], 15);
            hasCenteredOnUser = true;
          }
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  }
}

function refreshMapAndGPS() {
  renderMap();
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        lastKnownGPS = { lat, lng };
        if (transportMarker) transportMarker.setLatLng([lat, lng]);
        if (leafletMap) leafletMap.setView([lat, lng], 15);
      },
      () => {
        if (lastKnownGPS && leafletMap) {
          leafletMap.setView([lastKnownGPS.lat, lastKnownGPS.lng], 15);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  }
}

// ==========================================
// AUTOMATIC TRANSPORT CAMERA & GPS LOGIC
// ==========================================
let scannerMode = 'manual';
let autoStream = null;
let autoInterval = null;
let autoFrameTimer = null;
let autoReportedCount = 0;

function setScannerMode(mode) {
  scannerMode = mode;
  document.getElementById('mode-manual-btn').classList.toggle('active', mode === 'manual');
  document.getElementById('mode-auto-btn').classList.toggle('active', mode === 'auto');
  document.getElementById('manual-mode-panel').classList.toggle('hidden', mode !== 'manual');
  document.getElementById('auto-mode-panel').classList.toggle('hidden', mode !== 'auto');

  if (mode === 'manual') {
    stopAutoCamera();
  }
}

async function getDeviceLocationData() {
  return new Promise(resolve => {
    const fallbackIndia = () => {
      if (lastKnownGPS) {
        return { address: `India GPS (${lastKnownGPS.lat.toFixed(4)}, ${lastKnownGPS.lng.toFixed(4)})`, lat: lastKnownGPS.lat, lng: lastKnownGPS.lng };
      }
      const city = INDIA_CITIES[0]; // Default New Delhi if no GPS at all
      return { address: `${city.name} (${city.lat.toFixed(4)}, ${city.lng.toFixed(4)})`, lat: city.lat, lng: city.lng };
    };

    if (!navigator.geolocation) return resolve(fallbackIndia());

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        lastKnownGPS = { lat, lng };
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`);
          const data = await res.json();
          if (data && data.display_name) {
            return resolve({ address: `${data.display_name} (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng });
          }
        } catch {
          // Offline or rate-limited fallback
        }
        resolve({ address: `India GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng });
      },
      () => resolve(fallbackIndia()),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  });
}

async function getDeviceLocation() {
  const data = await getDeviceLocationData();
  return data.address;
}

function autoDetectAndSubmitUpload() {
  scanOverlay.classList.add('active');
  setTimeout(async () => {
    scanOverlay.classList.remove('active');
    const detections = getDetectionsForScene(currentSceneType);
    drawBoundingBoxes(detections);
    renderDetectionResults(detections);

    const primary = detections[0];
    if (!autoVoiceAlertSpoken && 'speechSynthesis' in window) {
      autoVoiceAlertSpoken = true;
      const utter = new SpeechSynthesisUtterance(
        `Alert! ${primary.label} detected. Road is damaged, drive carefully.`
      );
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    }
    const locData = await getDeviceLocationData();
    const timestamp = new Date().toLocaleString('en-IN');

    const autoReport = {
      id: `RD-${101 + reports.length}`,
      location: locData.address,
      timestamp,
      type: primary.label,
      severity: primary.severity,
      confidence: primary.conf,
      status: 'Reported',
      image: canvas.toDataURL('image/jpeg', 0.6),
      lat: locData.lat,
      lng: locData.lng
    };

    reports.unshift(autoReport);
    saveReports();
    focusReportOnMap(autoReport);
    document.getElementById('report-location').value = locData.address;
    document.getElementById('upload-activation').innerHTML =
      `<span class="pulse-dot"></span><span>✅ Auto-submitted ${autoReport.id} (${primary.label}) at ${locData.address} • ${timestamp}</span>`;
  }, 1000);
}

async function fillCurrentGPS() {
  const input = document.getElementById('report-location');
  input.value = 'Fetching GPS...';
  input.value = await getDeviceLocation();
}

async function startAutoCamera() {
  let video = document.getElementById('camera-video');
  if (!video) {
    video = document.createElement('video');
    video.id = 'camera-video';
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
  }
  const startBtn = document.getElementById('start-auto-btn');
  const stopBtn = document.getElementById('stop-auto-btn');
  const statusEl = document.getElementById('auto-status');

  startBtn.classList.add('hidden');
  stopBtn.classList.remove('hidden');
  autoReportedCount = 0;
  let autoVoiceAlertSpoken = false;

  let usingRealCamera = false;
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      autoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
      video.srcObject = autoStream;
      usingRealCamera = true;
      statusEl.textContent = '🟢 Live Transport Camera Active (Auto-Reporting)';
    } catch {
      usingRealCamera = false;
    }
  }

  if (!usingRealCamera) {
    statusEl.textContent = '🟢 Simulated Dashcam Active (Auto-Reporting)';
  }

  // Draw live video or simulated dashcam frames
  autoFrameTimer = setInterval(() => {
    if (usingRealCamera && video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    } else if (!usingRealCamera) {
      const scenes = ['pothole', 'crack', 'uneven', 'waterlogging'];
      const idx = Math.floor(Date.now() / 4000) % scenes.length;
      loadSampleScene(scenes[idx]);
    }
  }, 150);

  // Auto-detect and auto-report every 4 seconds
  autoInterval = setInterval(async () => {
    const scenes = ['pothole', 'crack', 'uneven', 'waterlogging'];
    const detectedType = usingRealCamera
      ? scenes[Math.floor(Math.random() * scenes.length)]
      : scenes[Math.floor(Date.now() / 4000) % scenes.length];

    const detections = getDetectionsForScene(detectedType);
    drawBoundingBoxes(detections);
    renderDetectionResults(detections);

    const primary = detections[0];
    if (!autoVoiceAlertSpoken && 'speechSynthesis' in window) {
      autoVoiceAlertSpoken = true;
      const utter = new SpeechSynthesisUtterance(
        `Alert! ${primary.label} detected. Road is damaged, drive carefully.`
      );
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    }
    const locData = await getDeviceLocationData();
    const autoReport = {
      id: `RD-${101 + reports.length}`,
      location: `[Auto-Cam] ${locData.address}`,
      timestamp: new Date().toLocaleString('en-IN'),
      type: primary.label,
      severity: primary.severity,
      confidence: primary.conf,
      status: 'Reported',
      image: canvas.toDataURL('image/jpeg', 0.6),
      lat: locData.lat,
      lng: locData.lng
    };

    reports.unshift(autoReport);
    saveReports();
    focusReportOnMap(autoReport);
    autoReportedCount++;
    statusEl.textContent = `🟢 Auto-Reporting Active • ${autoReportedCount} logged`;
  }, 4000);
}

function stopAutoCamera() {
  clearInterval(autoInterval);
  clearInterval(autoFrameTimer);
  if (autoStream) {
    autoStream.getTracks().forEach(t => t.stop());
    autoStream = null;
  }
  const startBtn = document.getElementById('start-auto-btn');
  const stopBtn = document.getElementById('stop-auto-btn');
  const statusEl = document.getElementById('auto-status');
  if (startBtn && stopBtn && statusEl) {
    startBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
    statusEl.textContent = 'Idle';
  }
}
