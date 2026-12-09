import { setupMap } from './dashboard-map.js';

const element = id => document.getElementById(id);
const refreshButton = element('refresh');
const serverStatus = element('server-status');
const requestError = element('request-error');
const updatedAt = element('updated-at');
const autoRefresh = element('auto-refresh');
const workspace = element('workspace');
const pageTitle = element('page-title');
const storagePrefix = 'wheelchair.dashboard.' + JSON.stringify(document.body.dataset.username) + '.';
const timeFormat = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false });
const historyTimeFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium', hour12: false });
const historyPanel = element('command-history');
const historyMessage = element('command-history-message');
const historyTable = element('command-history-table');
const historyRows = element('command-history-rows');
const commandSources = { api: '控制 API', monitor: '监控接口', timeout: '超时停车' };
const intentNames = {
  S: '停止',
  F: '前进',
  B: '后退',
  L: '左转',
  R: '右转',
  '3': '左偏',
  '4': '右偏',
};

function setText(id, text) {
  const single = element(id);
  const nodes = single ? [single] : document.querySelectorAll(`[data-value="${id}"]`);
  for (const node of nodes) {
    if (node.textContent !== text) node.textContent = text;
  }
}

function loadPreference(name, fallback) {
  try {
    return JSON.parse(localStorage.getItem(storagePrefix + name)) ?? fallback;
  } catch {
    return fallback;
  }
}

function savePreference(name, value) {
  try {
    localStorage.setItem(storagePrefix + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function getJson(path, signal) {
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(path + ' returned ' + response.status);
  return response.json();
}

function renderDevice(status) {
  const online = status?.success;
  const simulated = online && status.simulated;
  const connected = online && status.connected_to_arduino;
  const serial = !online ? '—' : connected ? '已连接' : '未连接';
  const mode = !online ? '—' : simulated ? '模拟模式' : status.mode || '串口模式';
  const state = !online ? '状态未知' : simulated ? '模拟运行' : serial;
  setText('device-state', state);
  setText('device-note', online && status.last_error ? status.last_error : '串口' + (online ? serial : '状态不可用'));
  setText('current-intent', online ? intentNames[status.intent] || (status.intent || '待命') : '—');
  setText('mode-badge', mode);
  setText('serial-state', serial);
  setText('battery-protection', !online ? '—' : status.low_battery ? '已触发' : '未触发');
  setText('firmware-message', online && status.firmware_message ? status.firmware_message : '—');
}

function renderBattery(battery) {
  const reading = battery?.batteryInfo;
  const voltage = Number.isFinite(reading?.voltage) ? reading.voltage.toFixed(2) + ' V' : '—';
  setText('battery-level', Number.isFinite(reading?.percentage) ? reading.percentage + '%' : '—');
  setText('battery-note', battery?.success ? (reading ? '电池电压 ' + voltage : '尚无电池回报') : '电池状态不可用');
  setText('battery-voltage', voltage);
}

function renderLocation(location) {
  if (location?.success) {
    setText('location-state', '定位已启用');
    setText('location-note', '当前地图展示示例位置');
  } else {
    setText('location-state', location ? 'GPS 未启用' : '状态未知');
    setText('location-note', location?.message || '定位状态不可用');
  }
}

let loadingHistory = false;
function renderHistory(commands) {
  const rows = commands.map(command => {
    const row = document.createElement('tr');
    const date = new Date(command.timestamp);
    const time = document.createElement('time');
    time.dateTime = command.timestamp;
    time.textContent = historyTimeFormat.format(date);
    row.insertCell().append(time);
    row.insertCell().textContent = intentNames[command.intent] ?? command.intent;
    row.insertCell().textContent = commandSources[command.source] ?? command.source;
    row.insertCell().textContent = command.simulated ? '模拟' : '串口';
    return row;
  });
  historyRows.replaceChildren(...rows);
  historyTable.hidden = rows.length === 0;
  historyMessage.hidden = rows.length > 0;
  historyMessage.textContent = '暂无指令记录。';
}

async function refreshHistory() {
  if (historyPanel.hidden || loadingHistory) return;
  loadingHistory = true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const history = await getJson('/api/command-history', controller.signal);
    renderHistory(history.commands);
  } catch {
    historyTable.hidden = true;
    historyMessage.hidden = false;
    historyMessage.textContent = '暂时无法读取指令记录，请刷新或重新登录。';
  } finally {
    window.clearTimeout(timer);
    loadingHistory = false;
  }
}

async function refresh() {
  refreshHistory();
  if (refreshButton.disabled) return;
  refreshButton.disabled = true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const endpoints = ['/ping', '/api/status', '/api/battery', '/api/location'];
    const results = await Promise.allSettled(endpoints.map(path => getJson(path, controller.signal)));
    const [ping, status, battery, location] = results.map(result => result.status === 'fulfilled' ? result.value : null);
    const reachable = results.some(result => result.status === 'fulfilled');
    const allAvailable = Boolean(ping?.success && status?.success && battery?.success && location);

    serverStatus.dataset.state = allAvailable ? 'online' : reachable ? 'degraded' : 'offline';
    setText('server-status', allAvailable ? '服务在线' : reachable ? '部分接口异常' : '服务离线');
    requestError.hidden = allAvailable;
    setText('request-error', reachable ? '部分查询未返回数据，可以点击刷新重试。' : '无法连接 Flask 服务，请检查服务是否运行。');

    const timestamp = status?.timestamp || ping?.timestamp;
    const updated = timestamp ? new Date(timestamp) : null;
    if (updated && !Number.isNaN(updated.valueOf())) {
      updatedAt.dateTime = timestamp;
      updatedAt.textContent = timeFormat.format(updated);
    }
    renderDevice(status);
    renderBattery(battery);
    renderLocation(location);
  } finally {
    window.clearTimeout(timer);
    refreshButton.disabled = false;
  }
}

const navigation = document.querySelectorAll('.navigation a');
const pages = new Map([...document.querySelectorAll('[data-page]')].map(page => ['#' + page.id, page]));
function updateNavigation(event) {
  if (event && window.location.hash === '#workspace') return;
  const current = pages.get(window.location.hash) ?? pages.get('#overview');
  for (const page of pages.values()) page.hidden = page !== current;
  for (const link of navigation) {
    if (link.hash === '#' + current.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  pageTitle.textContent = current.dataset.page;
  document.title = current.dataset.page + ' · 轮椅助手';
  refreshHistory();
  if (event) {
    workspace.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

const contactList = element('contact-list');
const contactForm = element('contact-form');
const contactMessage = element('contact-message');
const phonePattern = /^\+?\d{3,18}$/;
const storedContacts = loadPreference('contacts', []);
let contacts = Array.isArray(storedContacts)
  ? storedContacts.filter(contact => typeof contact?.name === 'string'
    && typeof contact.phone === 'string' && phonePattern.test(contact.phone))
  : [];

function updateContacts(next, message) {
  if (!savePreference('contacts', next)) {
    contactMessage.textContent = '无法写入浏览器存储，请检查浏览器设置。';
    return false;
  }
  contacts = next;
  renderContacts();
  contactMessage.textContent = message;
  return true;
}

function renderContacts() {
  element('contacts-empty').hidden = contacts.length > 0;
  const items = contacts.map((contact, index) => {
    const row = document.createElement('li');
    const info = document.createElement('div');
    const name = document.createElement('strong');
    const phone = document.createElement('span');
    name.textContent = contact.name;
    phone.textContent = contact.phone;
    info.append(name, phone);

    const dial = document.createElement('a');
    dial.className = 'inline-action';
    dial.href = 'tel:' + contact.phone;
    dial.textContent = '拨号';
    dial.setAttribute('aria-label', '拨号给' + contact.name);

    const remove = document.createElement('button');
    remove.className = 'inline-action';
    remove.type = 'button';
    remove.textContent = '移除';
    remove.setAttribute('aria-label', '移除' + contact.name);
    remove.addEventListener('click', () => {
      if (updateContacts(contacts.filter((_, position) => position !== index), '已移除联系人。')) {
        element('contact-name').focus();
      }
    });
    row.append(info, dial, remove);
    return row;
  });
  contactList.replaceChildren(...items);
}

contactForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = element('contact-name').value.trim();
  const phone = element('contact-phone').value.replace(/[\s()-]/g, '');
  if (!name || !phonePattern.test(phone)) {
    contactMessage.textContent = '请填写联系人姓名和有效的联系电话。';
  } else if (contacts.some(contact => contact.phone === phone)) {
    contactMessage.textContent = '这个号码已在联系人列表中。';
  } else if (updateContacts([...contacts, { name, phone }], '已保存联系人。')) {
    contactForm.reset();
  }
});

const fence = element('fence-visible');
const radius = element('fence-radius');
const fencePreference = loadPreference('fence', {});
if (typeof fencePreference.visible === 'boolean') fence.checked = fencePreference.visible;
if (Number.isFinite(fencePreference.radius)) radius.value = fencePreference.radius;
for (const field of [fence, radius]) {
  field.addEventListener('change', () => savePreference('fence', {
    visible: fence.checked,
    radius: Number(radius.value),
  }));
}

autoRefresh.checked = loadPreference('autoRefresh', true) !== false;
autoRefresh.addEventListener('change', () => {
  savePreference('autoRefresh', autoRefresh.checked);
  if (autoRefresh.checked) refresh();
});
setText('server-origin', window.location.host);
window.addEventListener('hashchange', updateNavigation);
refreshButton.addEventListener('click', refresh);
window.setInterval(() => { if (autoRefresh.checked && !document.hidden) refresh(); }, 5000);
updateNavigation();
renderContacts();
setupMap();
refresh();
