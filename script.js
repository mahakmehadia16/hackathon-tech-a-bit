/* script.js - Optimized front-end prototype for Statement 9
   - Batch DOM updates for speed
   - Event delegation for response buttons
   - Chart updated only when inventory changes
   - Small demo donor set (~10)
   - Uses localStorage to persist demo state
*/

/* -------------------- Utilities -------------------- */
function genId() { return Math.random().toString(36).slice(2, 10); }
function daysAgo(n) { if (n == null) return null; const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString(); }
function toDateStr(iso) { if (!iso) return 'Never'; return new Date(iso).toLocaleDateString(); }
function nowISO() { return new Date().toISOString(); }

// Haversine distance (km)
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = v => v * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Eligibility: lastDonation null OR >= 90 days ago
function isEligible(lastDonation) {
  if (!lastDonation) return true;
  const d = new Date(lastDonation);
  const ninety = new Date(); ninety.setDate(ninety.getDate() - 90);
  return d <= ninety;
}

/* -------------------- Storage Keys & Demo Data -------------------- */
const STORAGE = {
  donors: 's9_donors_v2',
  requests: 's9_requests_v2',
  inventory: 's9_inventory_v2'
};

const DEMO_DONORS = [
  { id: genId(), name: "Asha Verma", bloodGroup: "O+", lastDonation: daysAgo(120), lat: 28.7041, lng: 77.1025, contact: "+91-9000012345" },
  { id: genId(), name: "Rahul Singh", bloodGroup: "A+", lastDonation: daysAgo(40), lat: 28.7049, lng: 77.1032, contact: "+91-9000012346" },
  { id: genId(), name: "Priya Sharma", bloodGroup: "B+", lastDonation: null, lat: 28.7090, lng: 77.1000, contact: "+91-9000012347" },
  { id: genId(), name: "Vikram Patel", bloodGroup: "O+", lastDonation: daysAgo(200), lat: 28.7200, lng: 77.1100, contact: "+91-9000012348" },
  { id: genId(), name: "Sana Khan", bloodGroup: "AB+", lastDonation: daysAgo(95), lat: 28.6950, lng: 77.0900, contact: "+91-9000012349" },
  { id: genId(), name: "Arjun Mehta", bloodGroup: "O-", lastDonation: daysAgo(365), lat: 28.7042, lng: 77.1200, contact: "+91-9000012350" },
  { id: genId(), name: "Neha Joshi", bloodGroup: "B+", lastDonation: daysAgo(150), lat: 28.7100, lng: 77.1050, contact: "+91-9000012351" },
  { id: genId(), name: "Karan Gupta", bloodGroup: "A-", lastDonation: daysAgo(180), lat: 28.7030, lng: 77.0980, contact: "+91-9000012352" },
  { id: genId(), name: "Meera Iyer", bloodGroup: "AB-", lastDonation: null, lat: 28.6930, lng: 77.1180, contact: "+91-9000012353" },
  { id: genId(), name: "Rohit Kapoor", bloodGroup: "O+", lastDonation: daysAgo(95), lat: 28.6990, lng: 77.1020, contact: "+91-9000012354" }
];

/* -------------------- Load / Save Helpers -------------------- */
function loadDonors() {
  const raw = localStorage.getItem(STORAGE.donors);
  if (!raw) { localStorage.setItem(STORAGE.donors, JSON.stringify(DEMO_DONORS)); return DEMO_DONORS.slice(); }
  return JSON.parse(raw);
}
function saveDonors(list) { localStorage.setItem(STORAGE.donors, JSON.stringify(list)); }

function loadRequests() { return JSON.parse(localStorage.getItem(STORAGE.requests) || '[]'); }
function saveRequests(arr) { localStorage.setItem(STORAGE.requests, JSON.stringify(arr)); }

function loadInventory() {
  const raw = localStorage.getItem(STORAGE.inventory);
  if (raw) return JSON.parse(raw);
  const defaultInv = { "A+": 10, "A-": 6, "B+": 8, "B-": 4, "AB+": 3, "AB-": 2, "O+": 12, "O-": 5 };
  localStorage.setItem(STORAGE.inventory, JSON.stringify(defaultInv));
  return defaultInv;
}
function saveInventory(inv) { localStorage.setItem(STORAGE.inventory, JSON.stringify(inv)); }

/* -------------------- App State -------------------- */
let donors = loadDonors();
let requests = loadRequests();
let inventory = loadInventory();

/* -------------------- Cached DOM Refs -------------------- */
const el = {
  donorTbody: document.querySelector('#donorTable tbody'),
  requestsContainer: document.getElementById('requestsContainer'),
  requestForm: document.getElementById('requestForm'),
  requestMsg: document.getElementById('requestMsg'),
  roleSelect: document.getElementById('roleSelect'),
  refreshBtn: document.getElementById('refreshBtn'),
  resetBtn: document.getElementById('resetBtn'),
  inventoryCanvas: document.getElementById('inventoryChart')
};

/* -------------------- Chart (Chart.js) -------------------- */
let inventoryChart = null;
let lastInventoryHash = null;

function buildInventoryHash(inv) {
  return Object.keys(inv).sort().map(k => `${k}:${inv[k]}`).join('|');
}

function initInventoryChart() {
  const ctx = el.inventoryCanvas.getContext('2d');
  inventoryChart = new Chart(ctx, {
    type: 'bar',
    data: { labels: Object.keys(inventory), datasets: [{ label: 'Units in stock', data: Object.values(inventory) }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });
  lastInventoryHash = buildInventoryHash(inventory);
}

function updateInventoryChartIfNeeded() {
  const h = buildInventoryHash(inventory);
  if (h === lastInventoryHash) return; // no change
  inventoryChart.data.labels = Object.keys(inventory);
  inventoryChart.data.datasets[0].data = Object.values(inventory);
  inventoryChart.update();
  lastInventoryHash = h;
}

/* -------------------- Renderers (batch DOM updates) -------------------- */
function renderDonors() {
  donors = loadDonors();
  if (!el.donorTbody) return;
  // build rows in a single string
  let html = '';
  for (const d of donors) {
    const eligible = isEligible(d.lastDonation);
    html += `<tr>
      <td>${escapeHtml(d.name)}</td>
      <td>${escapeHtml(d.bloodGroup)}</td>
      <td>${escapeHtml(toDateStr(d.lastDonation))}</td>
      <td>${d.lat.toFixed(4)}, ${d.lng.toFixed(4)}</td>
      <td>${escapeHtml(d.contact || '-')}</td>
      <td>${eligible ? '<span class="badge-eligible">Yes</span>' : '<span class="badge-ineligible">No</span>'}</td>
    </tr>`;
  }
  el.donorTbody.innerHTML = html;
}

function renderRequests() {
  requests = loadRequests();
  if (!el.requestsContainer) return;
  if (requests.length === 0) {
    el.requestsContainer.innerHTML = '<div class="alert alert-secondary">No active requests</div>';
    return;
  }

  let out = '';
  for (const r of requests) {
    const timeStr = new Date(r.createdAt).toLocaleString();
    const matchedHtml = (r.matchedDonors && r.matchedDonors.length) ? r.matchedDonors.map(md => {
      const resp = (r.responses && r.responses.find(rr => rr.donorId === md.id)) || { response: 'PENDING' };
      // show YES/NO buttons only when role is 'donor' and response is pending
      const showButtons = (el.roleSelect.value === 'donor' && resp.response === 'PENDING');
      const btns = showButtons ? ` <button class="btn btn-sm btn-success ms-2" data-request="${r.id}" data-donor="${md.id}" data-resp="YES">YES</button><button class="btn btn-sm btn-danger ms-1" data-request="${r.id}" data-donor="${md.id}" data-resp="NO">NO</button>` : '';
      return `<li>${escapeHtml(md.name)} (${escapeHtml(md.blood)}) — ${escapeHtml(md.contact || '-') } — <strong>${resp.response}</strong>${resp.respondedAt ? ' @ '+new Date(resp.respondedAt).toLocaleString() : ''}${btns}</li>`;
    }).join('') : '<li><em>No donors matched</em></li>';

    out += `<div class="card mb-2 p-2">
      <div class="d-flex justify-content-between">
        <div>
          <h6>Request ${escapeHtml(r.id.slice(0,6))} <small class="text-muted">(${timeStr})</small></h6>
          <div><strong>Hospital:</strong> ${escapeHtml(r.hospitalName || 'Demo Hospital')} &nbsp; <strong>Blood:</strong> ${escapeHtml(r.bloodGroup)} &nbsp; <strong>Units left:</strong> ${r.unitsNeeded} &nbsp; <strong>Status:</strong> ${r.status}</div>
        </div>
        <div><small class="text-muted">Radius: ${r.radius_km} km</small></div>
      </div>
      <div class="mt-2"><strong>Matched donors (${r.matchedDonors.length}):</strong><ul>${matchedHtml}</ul></div>
    </div>`;
  }

  el.requestsContainer.innerHTML = out;
}

/* -------------------- Matching & Actions -------------------- */
function matchDonorsForRequest(req) {
  // filter with simple loop (small dataset)
  const matched = [];
  for (const d of donors) {
    if (d.bloodGroup !== req.bloodGroup) continue;
    if (!isEligible(d.lastDonation)) continue;
    const dist = distanceKm(req.lat, req.lng, d.lat, d.lng);
    if (dist <= req.radius_km) matched.push({ id: d.id, name: d.name, blood: d.bloodGroup, contact: d.contact });
  }
  return matched;
}

function createRequestFromForm(e) {
  e.preventDefault();
  const blood = document.getElementById('req_bloodGroup').value;
  const units = Math.max(1, parseInt(document.getElementById('req_units').value || '1'));
  const radius = Math.max(1, parseFloat(document.getElementById('req_radius').value || '10'));
  const lat = parseFloat(document.getElementById('req_lat').value);
  const lng = parseFloat(document.getElementById('req_lng').value);

  if (!blood || Number.isNaN(lat) || Number.isNaN(lng)) {
    el.requestMsg.innerHTML = '<div class="text-danger">Please provide blood group and valid coordinates.</div>';
    return;
  }

  const req = {
    id: genId(),
    hospitalName: 'Demo Hospital',
    bloodGroup: blood,
    unitsNeeded: units,
    radius_km: radius,
    lat, lng,
    status: 'OPEN',
    createdAt: nowISO(),
    matchedDonors: [],
    responses: []
  };

  req.matchedDonors = matchDonorsForRequest(req);
  req.responses = req.matchedDonors.map(md => ({ donorId: md.id, response: 'PENDING' }));

  requests.push(req);
  saveRequests(requests);

  // Simulated notifications (non-blocking)
  simulateNotify(req);

  el.requestMsg.innerHTML = `<div class="text-success">Request created. Matched ${req.matchedDonors.length} donors.</div>`;
  // update UI once
  renderRequests();
  // inventory doesn't change on creation, so skip chart update
}

/* Event delegation to handle YES/NO buttons quickly */
function handleRequestClicks(e) {
  const btn = e.target.closest('button[data-request]');
  if (!btn) return;
  const rid = btn.getAttribute('data-request');
  const did = btn.getAttribute('data-donor');
  const resp = btn.getAttribute('data-resp'); // YES or NO
  handleDonorResponse(rid, did, resp);
}

function handleDonorResponse(requestId, donorId, response) {
  const rIndex = requests.findIndex(r => r.id === requestId);
  if (rIndex === -1) return;
  const req = requests[rIndex];
  const slot = req.responses.find(s => s.donorId === donorId);
  if (!slot) return;
  if (slot.response !== 'PENDING') {
    alert('Already responded.');
    return;
  }
  slot.response = response === 'YES' ? 'YES' : 'NO';
  slot.respondedAt = nowISO();

  if (slot.response === 'YES') {
    req.unitsNeeded = Math.max(0, req.unitsNeeded - 1);
    // reduce inventory
    inventory[req.bloodGroup] = Math.max(0, (inventory[req.bloodGroup] || 0) - 1);
    saveInventory(inventory);
  }

  if (req.unitsNeeded === 0) req.status = 'FULFILLED';

  saveRequests(requests);
  // re-render once
  renderRequests();
  renderDonors();
  updateInventoryChartIfNeeded();
  console.log(`Donor ${donorId} responded ${slot.response} for request ${requestId}`);
}

/* -------------------- Notifications -------------------- */
function simulateNotify(req) {
  if (!req.matchedDonors.length) {
    console.warn('No donors matched for request', req.id);
    return;
  }
  // Print concise info to console and show a single popup summary
  for (const md of req.matchedDonors) {
    console.info(`SIMULATED NOTIFY -> ${md.name} (${md.contact}) : Need ${req.bloodGroup} near ${req.hospitalName} (Req ${req.id.slice(0,6)})`);
  }
  // single popup summary (non-blocking)
  setTimeout(() => {
    alert(`Notified ${req.matchedDonors.length} donors for ${req.bloodGroup}. Check dashboard.`);
  }, 100);
}

/* -------------------- Reset demo -------------------- */
function resetDemo() {
  localStorage.removeItem(STORAGE.donors);
  localStorage.removeItem(STORAGE.requests);
  localStorage.removeItem(STORAGE.inventory);
  donors = loadDonors();
  requests = loadRequests();
  inventory = loadInventory();
  lastInventoryHash = buildInventoryHash(inventory);
  renderAll();
}

/* -------------------- Utility: escape HTML for safety -------------------- */
function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, function (m) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
  });
}

/* -------------------- Init & Event wiring -------------------- */
function attachHandlers() {
  if (el.requestForm) el.requestForm.addEventListener('submit', createRequestFromForm);
  if (el.requestsContainer) el.requestsContainer.addEventListener('click', handleRequestClicks); // delegation
  if (el.refreshBtn) el.refreshBtn.addEventListener('click', () => { renderRequests(); renderDonors(); updateInventoryChartIfNeeded(); });
  if (el.resetBtn) el.resetBtn.addEventListener('click', () => { if (confirm('Reset demo data?')) resetDemo(); });
  if (el.roleSelect) el.roleSelect.addEventListener('change', () => { renderRequests(); renderDonors(); });
}

function renderAll() {
  renderDonors();
  renderRequests();
  updateInventoryChartIfNeeded();
}

/* -------------------- Start -------------------- */
document.addEventListener('DOMContentLoaded', () => {
  donors = loadDonors();
  requests = loadRequests();
  inventory = loadInventory();
  initInventoryChart();
  attachHandlers();
  renderAll();
});
