const CREW_ORDER = ["ANAN", "TAE", "COMMANDER", "WIN", "THANYAWALEE"];
const DISPLAY_NAMES = {
  ANAN: "อานันต์ วงศ์กาล",
  TAE: "เตชสิทธิ์ เก่งขุนทด",
  COMMANDER: "สกุลธรา จันทร์วิถี",
  WIN: "วินวัฒน์ นวเสถียร",
  THANYAWALEE: "ธัญวลี รังสิมาส",
};
const DEATH_DAYS = { WIN: 231, TAE: 237, COMMANDER: 237 };
const START_DAY = 227;
const BIOMARKERS = [
  { key: "glucose", label: "Glucose (fasting)", thai: "กลูโคส (อดอาหาร)", unit: "mg/dL", normal: [70, 99], referenceLabel: "ช่วงอ้างอิงขณะอดอาหาร", critical: [54, 250], simulationRange: [40, 300], digits: 0 },
  { key: "lactate", label: "Lactate", thai: "แลคเตต", unit: "mmol/L", normal: [0.5, 2.2], critical: [0.2, 4], simulationRange: [0, 6], digits: 1 },
  { key: "sodium", label: "Sodium", thai: "โซเดียม", unit: "mmol/L", normal: [135, 145], critical: [125, 155], simulationRange: [120, 160], digits: 0 },
  { key: "potassium", label: "Potassium", thai: "โพแทสเซียม", unit: "mmol/L", normal: [3.5, 5.0], critical: [3, 6], simulationRange: [2.5, 6.5], digits: 2, fromCase: true },
  { key: "chloride", label: "Chloride", thai: "คลอไรด์", unit: "mmol/L", normal: [96, 106], critical: [85, 115], simulationRange: [80, 120], digits: 0 },
  { key: "ph", label: "pH", thai: "pH", unit: "", normal: [7.35, 7.45], critical: [7.2, 7.6], simulationRange: [7, 7.8], digits: 2 },
  { key: "osmolality", label: "Osmolality", thai: "ออสโมลาลิตี", unit: "mOsm/kg", normal: [275, 295], simulationRange: [250, 320], digits: 0 },
];
const SIMULATED_START = {
  ANAN: { glucose: 103, lactate: 1.1, sodium: 141, potassium: 4.0, chloride: 103, ph: 7.40, osmolality: 286 },
  TAE: { glucose: 158, lactate: 2.8, sodium: 133, potassium: 3.3, chloride: 96, ph: 7.34, osmolality: 301 },
  COMMANDER: { glucose: 96, lactate: 1.4, sodium: 142, potassium: 4.2, chloride: 108, ph: 7.42, osmolality: 289 },
  WIN: { glucose: 58, lactate: 4.6, sodium: 150, potassium: 2.9, chloride: 112, ph: 7.28, osmolality: 307 },
  THANYAWALEE: { glucose: 128, lactate: 2.1, sodium: 137, potassium: 4.4, chloride: 102, ph: 7.38, osmolality: 291 },
};
const $ = (id) => document.getElementById(id);

let sourceRows = [];
let people = {};
let simulationDay = START_DAY;
let generatedLogs = [];

function markerStatus(marker, value) {
  if (!Number.isFinite(value)) return { band: "missing", label: "ไม่มีข้อมูล" };
  const [low, high] = marker.normal;
  if (marker.critical) {
    const [criticalLow, criticalHigh] = marker.critical;
    if (value < criticalLow) return { band: "critical", label: "ต่ำกว่าขอบวิกฤต" };
    if (value > criticalHigh) return { band: "critical", label: "สูงกว่าขอบวิกฤต" };
  }
  if (value < low) return { band: "warning", label: "ต่ำกว่าช่วงปกติ" };
  if (value > high) return { band: "warning", label: "สูงกว่าช่วงปกติ" };
  return { band: "normal", label: "อยู่ในช่วงปกติ" };
}

function markerPosition(marker, value) {
  if (!Number.isFinite(value)) return 0;
  const [min, max] = marker.simulationRange;
  return clamp((value - min) / (max - min) * 100, 0, 100);
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  const parseLine = (line) => {
    const cells = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (char === '"' && line[i + 1] === '"' && quoted) { cell += '"'; i += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) { cells.push(cell); cell = ""; }
      else cell += char;
    }
    cells.push(cell);
    return cells;
  };
  const headers = parseLine(lines[0]).map((x) => x.trim());
  return lines.slice(1).filter(Boolean).map((line) => {
    const values = parseLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()]));
  });
}

async function loadCSV(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`โหลดไฟล์ข้อมูลไม่สำเร็จ: ${path} (รหัส ${response.status})`);
  return parseCSV(await response.text());
}

function numberAt(row, field) { return Number(row[field]); }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function randomNormal() {
  const a = Math.max(Math.random(), 1e-9);
  const b = Math.random();
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
}
function formatDay(day) { return `วันภารกิจ D${day.toFixed(1)}`; }
function fmt(value, digits = 2) { return Number.isFinite(value) ? value.toFixed(digits) : "—"; }

function setupPeople() {
  people = {};
  for (const code of CREW_ORDER) {
    const rows = sourceRows.filter((row) => row.crew === code).sort((a, b) => numberAt(a, "mission_day") - numberAt(b, "mission_day"));
    const baseline = [...rows].reverse().find((row) => numberAt(row, "mission_day") <= START_DAY);
    const exists = Boolean(baseline);
    people[code] = {
      code,
      name: DISPLAY_NAMES[code],
      baselineDay: exists ? numberAt(baseline, "mission_day") : null,
      hasCaseBaseline: exists,
      caseVitals: exists ? {
        bodyMassKg: numberAt(baseline, "body_mass_kg"),
        restingHrBpm: numberAt(baseline, "resting_hr_bpm"),
      } : null,
      biomarkers: {
        ...(SIMULATED_START[code] ?? SIMULATED_START.ANAN),
        potassium: exists ? numberAt(baseline, "potassium_mmol_L") : (SIMULATED_START[code] ?? SIMULATED_START.ANAN).potassium,
      },
      logs: [],
      dead: false,
      missingSource: !exists,
    };
  }
}

function renderCrew() {
  const grid = $("crew-grid");
  grid.innerHTML = CREW_ORDER.map((code) => {
    const person = people[code];
    const badge = person.missingSource
        ? '<span class="status-pill sim">ไม่มีข้อมูลตั้งต้น</span>'
        : person.logs.length
          ? '<span class="status-pill sim">บันทึกจำลอง</span>'
          : '<span class="status-pill">Potassium จากคดี</span>';
    const metrics = [
      ["Glucose · fasting", `${fmt(person.biomarkers.glucose, 0)} <small class="metric-unit">mg/dL</small>`],
      ["Lactate", `${fmt(person.biomarkers.lactate, 1)} <small class="metric-unit">mmol/L</small>`],
      ["Sodium", `${fmt(person.biomarkers.sodium, 0)} <small class="metric-unit">mmol/L</small>`],
      ["Osmolality", `${fmt(person.biomarkers.osmolality, 0)}<small class="metric-unit">mOsm/kg</small>`],
    ];
    const bars = BIOMARKERS.map((marker) => {
      const value = person.biomarkers[marker.key];
      const status = markerStatus(marker, value);
      const range = `${marker.normal[0]}–${marker.normal[1]}`;
      const color = { normal: "#58ce96", warning: "#efc14e", critical: "#f16d68", missing: "#7f8c8d" }[status.band];
      const rangeLabel = marker.referenceLabel || (marker.isIndex ? "เป้าหมายดัชนี" : "ช่วงอ้างอิง");
      const [scaleMin, scaleMax] = marker.simulationRange;
      const normalStart = markerPosition(marker, marker.normal[0]);
      const normalEnd = markerPosition(marker, marker.normal[1]);
      const fillWidth = markerPosition(marker, value);
      return `<div class="biomarker-row ${status.band}" title="สี: ${status.label} · ${rangeLabel} ${range}"><span class="biomarker-name">${marker.thai}<small>${marker.label}</small></span><div class="bar-track" role="img" aria-label="${marker.label} ${fmt(value, marker.digits)} ${marker.unit}; ช่วงปกติ ${range}; สเกล ${scaleMin} ถึง ${scaleMax}"><div class="bar-fill" style="width:${fillWidth}%;background:${color}"></div><div class="normal-zone" style="left:${normalStart}%;width:${normalEnd - normalStart}%" aria-hidden="true"></div></div><span class="bar-value"><span>${fmt(value, marker.digits)}${marker.unit ? ` <small>${marker.unit}</small>` : ""}</span><small class="bar-status">${status.label} · ${rangeLabel} ${range}</small></span></div>`;
    }).join("");
    const caseVitals = person.caseVitals
      ? `<div class="case-vitals" aria-label="ข้อมูลประกอบจาก CSV ที่ D${person.baselineDay}">
          <span><small>น้ำหนัก · D${person.baselineDay}</small><strong>${fmt(person.caseVitals.bodyMassKg, 1)} กก.</strong></span>
          <span><small>ชีพจรขณะพัก · D${person.baselineDay}</small><strong>${fmt(person.caseVitals.restingHrBpm, 1)} bpm</strong></span>
        </div>`
      : "";
    const cardClass = person.missingSource ? "crew-card no-source" : "crew-card";
    return `<div class="crew-row"><article class="${cardClass}">
      <div class="crew-header"><div><h3 class="crew-name">${person.name}</h3><p class="crew-sub">${code}${person.missingSource ? " · ไม่พบแถวข้อมูล" : " · Utopia 13"}</p></div>${badge}</div>
      <div class="metric-grid">${metrics.map(([label, value]) => `<div class="metric"><span class="metric-label">${label}</span><span class="metric-value">${value}</span></div>`).join("")}</div>
      ${caseVitals}
      <div class="nutrient-head"><span>ตัวชี้วัดสรีรวิทยา · ค่าล่าสุด</span><span>สี=สถานะ · ดูช่วงอ้างอิงข้างค่า</span></div>
      <div class="biomarker-list">${bars}</div>
    </article><aside class="ai-panel" aria-label="สรุปข้อมูลจาก AI">
      <div class="ai-title"><span class="ai-mark">AI</span><div><h3>สรุปและคำแนะนำ</h3><p>ค่าผิดช่วง · การติดตาม · อาหารที่เกี่ยวข้อง</p></div></div>
      <div class="ai-copy" id="ai-copy-${code}" aria-live="polite">กดปุ่มเพื่อสรุปข้อมูล</div>
      <button class="ai-button" type="button" data-ai-code="${code}">ขอสรุปข้อมูล</button>
    </aside></div>`;
  }).join("");
  grid.querySelectorAll("[data-ai-code]").forEach((button) => button.addEventListener("click", () => requestSuggestion(button.dataset.aiCode)));
}

async function requestSuggestion(code) {
  const person = people[code];
  const button = document.querySelector(`[data-ai-code="${code}"]`);
  const output = $(`ai-copy-${code}`);
  button.disabled = true;
  output.textContent = "กำลังขอคำแนะนำ…";
  try {
    const response = await fetch("/api/suggestion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        biomarkers: BIOMARKERS.map((marker) => ({
          name: marker.label,
          thai_name: marker.thai,
          value: person.biomarkers[marker.key],
          unit: marker.unit,
          reference_range: marker.normal,
          status: markerStatus(marker, person.biomarkers[marker.key]).label,
        })),
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "ขอคำแนะนำไม่สำเร็จ");
    renderBiomarkerSuggestion(output, result.suggestion);
  } catch (error) {
    output.textContent = error.message || "เกิดข้อผิดพลาดขณะติดต่อ AI";
  } finally {
    button.disabled = false;
  }
}

function renderBiomarkerSuggestion(container, suggestion) {
  const headings = [
    "กลูโคส สูง", "กลูโคส ต่ำ", "แลคเตต สูง", "แลคเตต ต่ำ",
    "โซเดียม สูง", "โซเดียม ต่ำ", "โพแทสเซียม สูง", "โพแทสเซียม ต่ำ",
    "คลอไรด์ สูง", "คลอไรด์ ต่ำ", "pH สูง", "pH ต่ำ",
    "ออสโมลาลิตี สูง", "ออสโมลาลิตี ต่ำ", "ทุกค่าอยู่ในช่วงปกติ",
    "ติดตาม", "อาหารแนะนำ",
  ];
  const sections = [];
  let current = null;
  for (const line of suggestion.split(/\r?\n/)) {
    const clean = line.trim().replace(/^[•*#\-\s]+/, "").replace(/\*\*/g, "");
    if (!clean) continue;
    const title = headings.find((candidate) => clean.startsWith(`${candidate}:`) || clean.startsWith(`${candidate}：`));
    // Food recommendations can mention a biomarker ("กลูโคส สูง: ...").
    // Keep those lines inside the food section instead of reclassifying them
    // as another biomarker finding.
    if (current?.title === "อาหารแนะนำ" && title !== "ติดตาม" && title !== "การติดตาม") {
      current.detail = [current.detail, clean].filter(Boolean).join("\n");
      continue;
    }
    if (title) {
      current = sections.find((section) => section.title === title) ?? { title, detail: "" };
      if (!sections.includes(current)) sections.push(current);
      const detail = clean.slice(title.length + 1).trim();
      if (detail) current.detail = [current.detail, detail].filter(Boolean).join("\n");
    } else if (current) {
      current.detail = [current.detail, clean].filter(Boolean).join("\n");
    }
  }
  const visibleSections = sections.filter((section) => section.detail);

  if (!visibleSections.length) {
    container.textContent = suggestion;
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const section of visibleSections) {
    const block = document.createElement("section");
    const biomarkerHeading = headings.slice(0, 15).includes(section.title);
    block.className = `ai-result-section ${section.title === "อาหารแนะนำ" ? "food-section" : ""} ${biomarkerHeading && !section.title.startsWith("ทุกค่า") ? "biomarker-section" : ""}`;
    const heading = document.createElement("h4");
    heading.textContent = section.title;
    const detail = document.createElement("p");
    detail.textContent = section.detail;
    block.append(heading, detail);
    fragment.append(block);
  }
  container.replaceChildren(fragment);
}

function renderLogs() {
  const table = $("log-table");
  if (!generatedLogs.length) {
    table.innerHTML = '<tr><td colspan="9" class="empty-cell">กดสร้างบันทึกเพื่อเริ่มการจำลอง</td></tr>';
    return;
  }
  table.innerHTML = [...generatedLogs].reverse().slice(0, 30).map((log) => `<tr>
    <td>${formatDay(log.day)}</td><td>${log.name}</td>
    <td>${fmt(log.biomarkers.glucose, 0)}</td><td>${fmt(log.biomarkers.lactate, 1)}</td>
    <td>${fmt(log.biomarkers.sodium, 0)} / ${fmt(log.biomarkers.potassium, 2)}</td>
    <td>${fmt(log.biomarkers.chloride, 0)}</td><td>${fmt(log.biomarkers.ph, 2)}</td>
    <td>${fmt(log.biomarkers.osmolality, 0)} mOsm/kg</td><td><span class="log-type">${log.type}</span></td>
  </tr>`).join("");
}

function updateHeader() {
  $("sim-time").textContent = formatDay(simulationDay);
  $("sample-count").textContent = `สร้างบันทึกแล้ว ${generatedLogs.length} รายการ`;
}

function generateNextLog() {
  simulationDay = Math.round((simulationDay + 0.5) * 10) / 10;
  for (const code of CREW_ORDER) {
    const person = people[code];
    if (DEATH_DAYS[code] && simulationDay >= DEATH_DAYS[code]) {
      person.dead = true;
      continue;
    }
    const changes = { glucose: 8, lactate: 0.35, sodium: 1.8, potassium: 0.08, chloride: 1.5, ph: 0.025, osmolality: 2.5 };
    for (const marker of BIOMARKERS) {
      const scale = changes[marker.key];
      const trend = code === "WIN"
        ? marker.key === "osmolality" ? 0.45 * scale
          : ["sodium", "lactate"].includes(marker.key) ? 0.45 * scale
            : 0
        : 0;
      person.biomarkers[marker.key] = clamp(person.biomarkers[marker.key] + trend + randomNormal() * scale * 0.55, marker.simulationRange[0], marker.simulationRange[1]);
      person.biomarkers[marker.key] = Number(person.biomarkers[marker.key].toFixed(marker.digits));
    }
    const log = { day: simulationDay, code, name: person.name, biomarkers: { ...person.biomarkers }, type: person.missingSource ? "จำลอง · ไม่มีข้อมูล K ตั้งต้น" : "จำลอง 12 ชั่วโมง" };
    person.logs.push(log);
    generatedLogs.push(log);
  }
  updateHeader();
  renderCrew();
  renderLogs();
}

function resetSimulation() {
  simulationDay = START_DAY;
  generatedLogs = [];
  setupPeople();
  updateHeader();
  renderCrew();
  renderLogs();
}

async function start() {
  try {
    const health = await loadCSV("../before%20case/10_CREW_HEALTH_TREND_C2.csv");
    sourceRows = health;
    setupPeople();
    updateHeader();
    renderCrew();
    renderLogs();
    $("generate-btn").disabled = false;
    $("reset-btn").disabled = false;
    $("generate-btn").addEventListener("click", generateNextLog);
    $("reset-btn").addEventListener("click", resetSimulation);
  } catch (error) {
    const banner = $("error-banner");
    banner.hidden = false;
    banner.textContent = `${error.message} · เปิดเซิร์ฟเวอร์ในเครื่องด้วยคำสั่ง: python nutrient_dashboard/server.py`;
    $("sim-time").textContent = "โหลดข้อมูลไม่ได้";
  }
}

start();
