// Apple-Style UI Controller for RS485 Node
class RS485NodeUI {
    constructor() {
        this.updateInterval = null;
        this.init();
    }

    async init() {
        this.setupEventListeners();
        this.startLiveUpdates();
        await this.loadInitialData();
    }

    setupEventListeners() {
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                closeModal();
            }
        });
    }

    async loadInitialData() {
        try {
            const status = await this.fetchAPI('/api/status');
            this.updateStatusBar(status);

            const data = await this.fetchAPI('/api/data');
            this.updateSensorSelector(data.sensor_type);
            this.updateSensors(data);

            const mqtt = await this.fetchAPI('/api/settings/mqtt');
            this.updateMQTTSettings(mqtt);
        } catch (error) {
            console.error('Failed to load initial data:', error);
            this.showError();
        }
    }

    startLiveUpdates() {
        if (this.updateInterval) clearInterval(this.updateInterval);

        this.updateInterval = setInterval(async () => {
            try {
                const [status, data] = await Promise.all([
                    this.fetchAPI('/api/status'),
                    this.fetchAPI('/api/data')
                ]);
                this.updateStatusBar(status);
                this.updateSensorSelector(data.sensor_type);
                this.updateSensors(data);
                tpUpdateRaw(data);
            } catch (error) {
                console.error('Live update failed:', error);
            }
        }, 2000);
    }

    async fetchAPI(endpoint) {
        const response = await fetch(endpoint);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    }

    updateStatusBar(status) {
        const wifiIndicator = document.getElementById('wifiIndicator');
        const mqttIndicator = document.getElementById('mqttIndicator');
        const ipAddress = document.getElementById('ipAddress');

        if (wifiIndicator) {
            wifiIndicator.classList.toggle('active', !!status?.wifi?.connected);
            wifiIndicator.style.color = status?.wifi?.connected ? '#34c759' : '#ff3b30';
        }

        if (mqttIndicator) {
            mqttIndicator.classList.toggle('active', !!status?.mqtt?.connected);
            mqttIndicator.style.color = status?.mqtt?.connected ? '#34c759' : '#ff9500';
        }

        if (ipAddress) {
            const ip = status?.wifi?.ip;
            if (ip && ip.length) ipAddress.textContent = ip;
        }

        const version = document.getElementById('fwVersion');
        if (version) version.textContent = status?.fw || '';
    }

    // Maps each sensor type to its card-grid element id — add a new
    // entry here (plus a <select> option and card grid in index.html)
    // when a new sensor type is added to the firmware.
    static SENSOR_CARD_IDS = { th: 'thCards', co2: 'co2Cards', ec: 'ecCards', ph: 'phCards', npk: 'npkCards', level: 'levelCards' };

    updateSensorSelector(type) {
        if (!type) return;
        currentSensorType = type;
        const select = document.getElementById('sensorSelect');
        if (select) select.value = type;
        for (const [t, cardId] of Object.entries(RS485NodeUI.SENSOR_CARD_IDS)) {
            const el = document.getElementById(cardId);
            if (el) el.style.display = (t === type) ? '' : 'none';
        }
    }

    setValueText(elId, value, decimals) {
        const el = document.getElementById(elId);
        if (!el) return;
        const ok = typeof value === 'number' && isFinite(value);
        el.textContent = ok ? value.toFixed(decimals) : (decimals === 0 ? '--' : '--.-');
    }

    setBadge(elId, ok) {
        const el = document.getElementById(elId);
        if (!el) return;
        el.textContent = ok ? '● Live' : '● No data';
        el.style.color = ok ? '#34c759' : '#ff9500';
    }

    updateSensors(data) {
        this.setValueText('tempValue', data?.temp_c, 1);
        this.setValueText('humValue', data?.humidity_percent, 1);
        this.setValueText('co2Value', data?.co2_ppm, 0);
        this.setValueText('co2TempValue', data?.co2_temp_c, 1);
        this.setValueText('co2HumValue', data?.co2_humidity_percent, 1);
        this.setValueText('ecValue', data?.ec_tds_value, 1);
        this.setValueText('phValue', data?.ph_value, 1);
        this.setValueText('phTempValue', data?.ph_temp_c, 1);
        this.setValueText('npkNValue', data?.npk_n, 0);
        this.setValueText('npkPValue', data?.npk_p, 0);
        this.setValueText('npkKValue', data?.npk_k, 0);
        this.setValueText('levelValue', data?.level_percent, 1);
        const levelDetail = document.getElementById('levelDetail');
        if (levelDetail) {
            levelDetail.textContent = (typeof data?.level_cm === 'number' && isFinite(data.level_cm))
                ? `${data.level_cm.toFixed(1)} cm of water`
                : (data?.sensor_type === 'level' && !data?.level_valid && data?.level_unit !== undefined)
                    ? `raw ${data.level_raw}, unit ${data.level_unit}, dec ${data.level_decimals}`
                    : 'Hydrostatic probe';
        }

        this.setBadge('thBadge', !!data?.th_valid);
        this.setBadge('co2Badge', !!data?.co2_valid);
        this.setBadge('ecBadge', !!data?.ec_valid);
        this.setBadge('phBadge', !!data?.ph_valid);
        this.setBadge('npkBadge', !!data?.npk_valid);
        this.setBadge('levelBadge', !!data?.level_valid);
        lastLevelCm = (typeof data?.level_cm === 'number' && isFinite(data.level_cm)) ? data.level_cm : null;
        const nowEl = document.getElementById('levelNowCm');
        if (nowEl) nowEl.textContent = lastLevelCm === null ? '--' : lastLevelCm.toFixed(1);
    }

    updateMQTTSettings(config) {
        const provStatus = document.getElementById('provStatus');
        const provForm = document.getElementById('provForm');
        const reproveBtn = document.getElementById('reproveBtn');
        const statusText = document.getElementById('statusText');
        const statusDot = document.querySelector('#mqttConnectionStatus .status-dot');

        if (config.provisioned) {
            if (provStatus) {
                provStatus.className = 'prov-status ok';
                provStatus.textContent = `✓ Provisioned — topic: ${config.base_topic}`;
            }
            if (provForm) provForm.style.display = 'none';
            if (reproveBtn) reproveBtn.style.display = '';

            if (config.enabled && statusText) {
                statusText.textContent = config.connected ? 'Connected to Platform' : 'Connecting...';
                if (statusDot) {
                    statusDot.classList.toggle('offline', !config.connected);
                    statusDot.style.color = config.connected ? '#34c759' : '#ff9500';
                }
            }
        } else {
            if (provStatus) provStatus.className = 'prov-status';
            if (provForm) provForm.style.display = '';
            if (reproveBtn) reproveBtn.style.display = 'none';
        }
    }

    showError() {
        const container = document.querySelector('.main-content');
        if (container) {
            const error = document.createElement('div');
            error.className = 'error-toast';
            error.textContent = 'Unable to connect to device';
            error.style.cssText = `
                position: fixed;
                bottom: 100px;
                left: 20px;
                right: 20px;
                background: rgba(255, 59, 48, 0.9);
                color: white;
                padding: 12px 20px;
                border-radius: 12px;
                text-align: center;
                font-size: 14px;
                backdrop-filter: blur(10px);
                animation: slideUp 0.3s ease;
                z-index: 1000;
            `;
            container.appendChild(error);
            setTimeout(() => error.remove(), 3000);
        }
    }
}

let currentSensorType = 'th';
let lastLevelCm = null;   // latest probe reading in cm, for "Use current"

function useCurrentLevel(inputId) {
    const msgEl = document.getElementById('offsetMsg');
    if (lastLevelCm === null) {
        msgEl.textContent = 'No reading from the probe yet.';
        msgEl.className = 'wizard-msg err';
        return;
    }
    document.getElementById(inputId).value = lastLevelCm.toFixed(1);
    msgEl.textContent = 'Captured — tap Save to keep it.';
    msgEl.className = 'wizard-msg ok';
}

// Maps each sensor type to its offset-group element id and the input
// fields it owns — mirrors RS485NodeUI.SENSOR_CARD_IDS. Add an entry here
// (plus the matching offset-group markup in index.html and offset struct
// field in main.cpp) when a new sensor type is added.
const OFFSET_GROUPS = {
    th:  { groupId: 'offTh',  fields: { temp_c: 'offTempC', humidity_percent: 'offHumidity' } },
    co2: { groupId: 'offCo2', fields: { co2_ppm: 'offCo2Ppm', co2_temp_c: 'offCo2TempC', co2_humidity_percent: 'offCo2Humidity' } },
    ec:  { groupId: 'offEc',  fields: { ec_tds_value: 'offEcTds' } },
    ph:  { groupId: 'offPh',  fields: { ph_value: 'offPhValue', ph_temp_c: 'offPhTempC' } },
    npk: { groupId: 'offNpk', fields: { npk_n: 'offNpkN', npk_p: 'offNpkP', npk_k: 'offNpkK' } },
    level: { groupId: 'offLevel', fields: { level_empty_cm: 'offLevelEmptyCm', level_full_cm: 'offLevelFullCm' } },
};

async function selectSensor(type) {
    ui.updateSensorSelector(type);
    try {
        const r = await fetch('/api/sensor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type })
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.err || 'failed');
        const data = await ui.fetchAPI('/api/data');
        ui.updateSensors(data);
    } catch (e) {
        console.error('Failed to switch sensor:', e);
    }
}

function navigateTo(view) {
    if (view === 'settings') {
        document.getElementById('settingsModal').classList.add('active');
    } else if (view === 'mqtt') {
        closeModal();
        document.getElementById('mqttModal').classList.add('active');
    } else if (view === 'offset') {
        closeModal();
        loadOffsets();
        document.getElementById('offsetModal').classList.add('active');
    }
}

function closeModal() {
    document.querySelectorAll('.modal').forEach(modal => modal.classList.remove('active'));
}

async function loadOffsets() {
    const msgEl = document.getElementById('offsetMsg');
    msgEl.textContent = '';
    msgEl.className = 'wizard-msg';
    try {
        const cfg = await ui.fetchAPI('/api/settings/offsets');
        Object.values(OFFSET_GROUPS).forEach(g => {
            document.getElementById(g.groupId).style.display = 'none';
        });
        const group = OFFSET_GROUPS[currentSensorType] || OFFSET_GROUPS.th;
        document.getElementById(group.groupId).style.display = '';
        for (const [key, elId] of Object.entries(group.fields)) {
            const el = document.getElementById(elId);
            if (el) el.value = cfg[key] ?? 0;
        }
        tpBuild(cfg);
    } catch (e) {
        msgEl.textContent = 'Failed to load offsets: ' + e.message;
        msgEl.className = 'wizard-msg err';
    }
}

// ---- Two-solution calibration (EC and pH) ----
// Reading = raw * gain + offset. raw is the sensor value before calibration
// (ec_raw / ph_raw from /api/data). Capture raw in two solutions of known
// value; gain and offset follow from the two points.
const TP = {
    ec: { box: 'tpEc', raw: 'ec_raw', gain: 'ec_gain', off: 'ec_tds_value', offInput: 'offEcTds',
          title: 'EC calibration (two solutions)', what: 'solution', ex1: 'e.g. 1413', ex2: 'e.g. 12880' },
    ph: { box: 'tpPh', raw: 'ph_raw', gain: 'ph_gain', off: 'ph_value', offInput: 'offPhValue',
          title: 'pH calibration (two buffers)', what: 'buffer', ex1: 'e.g. 7.00', ex2: 'e.g. 4.00' },
};
const tpRaw = { ec: null, ph: null };

function tpBuild(cfg) {
    for (const [kind, t] of Object.entries(TP)) {
        const box = document.getElementById(t.box);
        if (!box) continue;
        const sol = n => `
            <div class="setting-row"><label>${t.what[0].toUpperCase() + t.what.slice(1)} ${n}: known value</label>
              <input type="number" step="any" id="tp_${kind}_k${n}" placeholder="${n === 1 ? t.ex1 : t.ex2}"></div>
            <div class="setting-row"><label>Captured reading: <b id="tp_${kind}_m${n}">--</b></label>
              <button type="button" class="use-current" onclick="tpCapture('${kind}', ${n})">Capture</button></div>`;
        box.innerHTML = `
            <h3 style="font-size:15px; margin:18px 0 6px;">${t.title}</h3>
            <p style="font-size:12px; color:#86868b; margin:0 0 10px;">Put the probe in ${t.what} 1, wait until the reading is steady, enter its value and tap Capture. Rinse, then do the same with ${t.what} 2. Use two ${t.what}s far apart.</p>
            <p style="font-size:12px; color:#86868b; margin:0 0 10px;">Uncalibrated reading now: <b id="tp_${kind}_raw">--</b><br>
              Current calibration: gain <b>${(+(cfg[t.gain] ?? 1)).toFixed(4)}</b>, offset <b>${(+(cfg[t.off] ?? 0)).toFixed(4)}</b></p>
            ${sol(1)}${sol(2)}
            <button class="save-button" onclick="tpSave('${kind}')">Save two-${t.what} calibration</button>
            <button class="save-button" style="background:#e5e5ea; color:#1d1d1f; margin-top:8px;" onclick="tpReset('${kind}')">Reset calibration</button>`;
    }
}

function tpUpdateRaw(data) {
    for (const [kind, t] of Object.entries(TP)) {
        const v = data[t.raw];
        tpRaw[kind] = (typeof v === 'number' && isFinite(v)) ? v : null;
        const el = document.getElementById(`tp_${kind}_raw`);
        if (el) el.textContent = tpRaw[kind] === null ? '--' : tpRaw[kind].toFixed(2);
    }
}

function tpMsg(text, ok) {
    const msgEl = document.getElementById('offsetMsg');
    msgEl.textContent = text;
    msgEl.className = 'wizard-msg ' + (ok ? 'ok' : 'err');
}

function tpCapture(kind, n) {
    if (tpRaw[kind] === null) { tpMsg('No reading from the sensor yet.', false); return; }
    document.getElementById(`tp_${kind}_m${n}`).textContent = tpRaw[kind].toFixed(2);
    tpMsg(`Captured reading ${n}.`, true);
}

async function tpPost(kind, gain, offset) {
    const t = TP[kind];
    try {
        const r = await fetch('/api/settings/offsets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [t.gain]: gain, [t.off]: offset })
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.err || 'failed');
        tpMsg('✓ Calibration saved', true);
        loadOffsets();
    } catch (e) {
        tpMsg('Error: ' + e.message, false);
    }
}

function tpSave(kind) {
    const k1 = parseFloat(document.getElementById(`tp_${kind}_k1`).value);
    const k2 = parseFloat(document.getElementById(`tp_${kind}_k2`).value);
    const m1 = parseFloat(document.getElementById(`tp_${kind}_m1`).textContent);
    const m2 = parseFloat(document.getElementById(`tp_${kind}_m2`).textContent);
    if (![k1, k2].every(isFinite)) { tpMsg('Enter the known value of both solutions.', false); return; }
    if (![m1, m2].every(isFinite)) { tpMsg('Capture a reading in both solutions.', false); return; }
    if (Math.abs(m2 - m1) < 0.05 || Math.abs(k2 - k1) < 0.05) { tpMsg('The two solutions are too close. Use two far apart.', false); return; }
    const gain = (k2 - k1) / (m2 - m1);
    const offset = k1 - gain * m1;
    if (!(gain >= 0.01 && gain <= 100)) { tpMsg('Gain ' + gain.toFixed(3) + ' is out of range. Check the readings.', false); return; }
    tpPost(kind, +gain.toFixed(6), +offset.toFixed(6));
}

function tpReset(kind) { tpPost(kind, 1, 0); }

async function saveOffsets() {
    const group = OFFSET_GROUPS[currentSensorType] || OFFSET_GROUPS.th;
    const msgEl = document.getElementById('offsetMsg');
    const btn = document.getElementById('offsetSaveBtn');
    const body = {};
    for (const [key, elId] of Object.entries(group.fields)) {
        const v = parseFloat(document.getElementById(elId).value);
        body[key] = isFinite(v) ? v : 0;
    }

    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
        const r = await fetch('/api/settings/offsets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.err || 'failed');
        msgEl.textContent = '✓ Offset saved';
        msgEl.className = 'wizard-msg ok';
    } catch (e) {
        msgEl.textContent = 'Error: ' + e.message;
        msgEl.className = 'wizard-msg err';
    } finally {
        btn.disabled = false;
        btn.textContent = 'Save Offset';
    }
}

async function connectToPlatform() {
    const topic  = document.getElementById('provTopic').value.trim();
    const apiKey = document.getElementById('provApiKey').value.trim();
    const btn    = document.getElementById('provBtn');
    const msgEl  = document.getElementById('provMsg');

    if (!topic || !apiKey) {
        msgEl.textContent = 'Topic and API key are required.';
        msgEl.className = 'wizard-msg err';
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Provisioning…';
    msgEl.textContent = '';
    msgEl.className = 'wizard-msg';

    try {
        const fd = new FormData();
        fd.append('topic', topic);
        fd.append('api_key', apiKey);

        const r = await fetch('/api/provision', { method: 'POST', body: fd });
        const j = await r.json();

        if (!j.ok) throw new Error(j.err || 'unknown error');

        msgEl.textContent = 'Provisioned! Connecting to platform…';
        msgEl.className = 'wizard-msg ok';

        let connected = false;
        for (let i = 0; i < 20; i++) {
            await new Promise(r => setTimeout(r, 500));
            try {
                const cfg = await ui.fetchAPI('/api/settings/mqtt');
                if (cfg.enabled && cfg.connected) {
                    connected = true;
                    break;
                }
            } catch(e) {}
        }

        if (connected) {
            msgEl.textContent = '✓ Connected to platform!';
            msgEl.className = 'wizard-msg ok';
            setTimeout(() => closeModal(), 2000);
        } else {
            msgEl.textContent = 'Provisioned but still connecting (may take a moment)';
            msgEl.className = 'wizard-msg ok';
        }

        ui.fetchAPI('/api/settings/mqtt').then(cfg => ui.updateMQTTSettings(cfg)).catch(() => {});
    } catch(e) {
        msgEl.textContent = 'Error: ' + e.message;
        msgEl.className = 'wizard-msg err';
        btn.disabled = false;
        btn.textContent = 'Connect';
    }
}

async function clearAndReprovision() {
    if (!confirm('Clear provisioning settings?')) return;
    try {
        const r = await fetch('/api/clear-provision', { method: 'POST' });
        const j = await r.json();
        if (j.ok) {
            location.reload();
        } else {
            alert('Failed: ' + (j.err || 'unknown error'));
        }
    } catch(e) {
        alert('Error: ' + e.message);
    }
}

const ui = new RS485NodeUI();
