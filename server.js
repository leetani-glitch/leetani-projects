const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data', 'db.json');

// تأكد من وجود مجلد data
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}

// قراءة قاعدة البيانات
function readDB() {
  try {
    if (!fs.existsSync(DB_FILE)) return { projects: [] };
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    return { projects: [] };
  }
}

// حفظ قاعدة البيانات
function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data), 'utf8');
}

// قراءة الملف الرئيسي وحقن السكريبت
function buildHTML() {
  let html = fs.readFileSync(path.join(__dirname, 'projects.html'), 'utf8');

  const syncScript = `
<script>
// ══ مزامنة السيرفر - المشاريع ══
var _syncTimer = null;
var _lastSync = 0;

async function loadFromServer() {
  try {
    const r = await fetch('/api/data');
    const d = await r.json();
    if (d.projects !== undefined) localStorage.setItem('pm_projects', JSON.stringify(d.projects));
    if (d.users !== undefined) localStorage.setItem('pm_users', JSON.stringify(d.users));
  } catch(e) { console.warn('تعذر تحميل البيانات من السيرفر'); }
}

async function saveToServer() {
  try {
    const payload = {
      projects: JSON.parse(localStorage.getItem('pm_projects') || '[]'),
      users: JSON.parse(localStorage.getItem('pm_users') || '[]'),
    };
    await fetch('/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch(e) { console.warn('تعذر الحفظ على السيرفر'); }
}

async function syncLoop() {
  try {
    const r = await fetch('/api/data');
    const d = await r.json();
    if (d._ts && d._ts !== _lastSync) {
      _lastSync = d._ts;
      const local = JSON.parse(localStorage.getItem('pm_projects') || '[]');
      if (JSON.stringify(local) !== JSON.stringify(d.projects)) {
        if (d.projects !== undefined) localStorage.setItem('pm_projects', JSON.stringify(d.projects));
        if (d.users !== undefined) localStorage.setItem('pm_users', JSON.stringify(d.users));
        location.reload();
      }
    }
  } catch(e) {}
  setTimeout(syncLoop, 5000);
}

document.addEventListener('DOMContentLoaded', async function() {
  await loadFromServer();

  setTimeout(syncLoop, 5000);

  // مراقبة التغييرات على localStorage وحفظها على السيرفر
  var _origSetItem = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function(key, value) {
    _origSetItem(key, value);
    if (key === 'pm_projects' || key === 'pm_users') {
      clearTimeout(_syncTimer);
      _syncTimer = setTimeout(saveToServer, 800);
    }
  };
});
</script>
`;

  html = html.replace('</head>', syncScript + '</head>');
  return html;
}

// السيرفر الرئيسي
const server = http.createServer((req, res) => {
  const u = url.parse(req.url, true);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204); res.end(); return;
  }

  // الصفحة الرئيسية
  if (u.pathname === '/' || u.pathname === '/index.html') {
    try {
      const html = buildHTML();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch(e) {
      res.writeHead(500); res.end('خطأ: ' + e.message);
    }
    return;
  }

  // API: قراءة البيانات
  if (u.pathname === '/api/data' && req.method === 'GET') {
    const db = readDB();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(db));
    return;
  }

  // API: حفظ البيانات
  if (u.pathname === '/api/data' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        data._ts = Date.now();
        writeDB(data);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch(e) {
        res.writeHead(400); res.end('خطأ في البيانات');
      }
    });
    return;
  }

  // API: نسخة احتياطية
  if (u.pathname === '/api/backup' && req.method === 'GET') {
    const db = readDB();
    const date = new Date().toISOString().slice(0,10);
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="projects-backup-${date}.json"`
    });
    res.end(JSON.stringify(db, null, 2));
    return;
  }

  res.writeHead(404); res.end('not found');
});

server.listen(PORT, () => {
  console.log(`✅ سيرفر المشاريع يعمل على المنفذ ${PORT}`);
});
