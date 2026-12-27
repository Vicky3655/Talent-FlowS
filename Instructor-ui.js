const { JSDOM } = require('jsdom');
const fs = require('fs');

const script = fs.readFileSync('/mnt/user-data/outputs/notifications-ui.js', 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0, failed = 0;
const ok = (c, name, extra) => { if (c) { passed++; console.log('  ✓', name); } else { failed++; console.log('  ✗ FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } };

const PAGE = (path) => `<!DOCTYPE html><html><head><title>Talent Flow – Students</title></head><body>
  <nav><button class="nav-icon-btn" aria-label="Notifications"><svg></svg></button></nav>
  <aside class="sidebar">
    <a href="instructor-dashboard.html" class="sidebar-link">D</a>
    <a href="courses.html" class="sidebar-link">C</a>
    <a href="instructor-assignments.html" class="sidebar-link">A</a>
    <a href="students.html" class="sidebar-link">S</a>
    <a href="performance.html" class="sidebar-link">P</a>
  </aside></body></html>`;

function makeStore(seed = []) {
  const db = seed.map((n, i) => ({ id: 's' + i, studentName: 'X', studentAvatar: '', categories: ['course'], read: false, createdAt: new Date().toISOString(), ...n }));
  const subs = {};
  const calls = { markCategoryRead: [], markAllRead: 0, getRecent: 0 };
  return {
    db, subs, calls,
    getRecent: async () => { calls.getRecent++; return db.map((x) => ({ ...x })); },
    getUnreadSummary: async () => {
      const s = { total: 0, course: 0, assignment: 0, student: 0 };
      db.filter((n) => !n.read).forEach((n) => { s.total++; n.categories.forEach((c) => { if (s[c] !== undefined) s[c]++; }); });
      return s;
    },
    markAllRead: async () => { calls.markAllRead++; db.forEach((n) => (n.read = true)); },
    markCategoryRead: async (_id, cat) => { calls.markCategoryRead.push(cat); db.forEach((n) => { if (n.categories.includes(cat)) n.read = true; }); },
    subscribeToInstructor: (_id, onInsert, onStatus) => { subs.onInsert = onInsert; subs.onStatus = onStatus; setTimeout(() => onStatus && onStatus('SUBSCRIBED'), 5); return () => {}; },
    add(n) { db.unshift({ id: 'n' + Math.random().toString(36).slice(2), studentName: 'X', studentAvatar: '', categories: ['course'], read: false, createdAt: new Date().toISOString(), ...n }); return db[0]; },
  };
}

async function mount(path, store) {
  const dom = new JSDOM(PAGE(path), { url: 'http://localhost' + path, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.TalentFlowLiveConfig = { pollMs: 60, staleMs: 150, toastMs: 500, debounceMs: 10 };
  w.TalentFlowAuth = { requireAuth: async () => ({ uid: 'ins1' }) };
  w.TalentFlowNotifications = store;
  w.eval(script);
  await sleep(120);
  return w;
}

const toasts = (w) => [...w.document.querySelectorAll('.tf-live-toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim());
const badge = (w) => w.document.getElementById('notif-badge');
const dot = (w, href) => w.document.querySelector(`.sidebar-link[href="${href}"]`).classList.contains('tf-has-dot');

(async () => {
  console.log('\n1. Boots on a page with a decorative bell, builds a working panel + badge');
  let store = makeStore();
  let w = await mount('/instructor-dashboard.html', store);
  ok(!!w.document.getElementById('notif-panel'), 'panel created');
  ok(badge(w) && badge(w).style.display === 'none', 'badge hidden at zero', badge(w) && badge(w).style.display);
  ok(w.document.getElementById('notif-list').textContent.includes('No student activity yet'), 'empty state shown');
  ok(w.document.title === 'Talent Flow – Students', 'title untouched at zero');

  console.log('\n2. WebSocket push: a student enrolls → instant, visible alert (no reload)');
  const row = store.add({ message: 'Ada Obi enrolled in Python 101', categories: ['course', 'student'] });
  store.subs.onInsert(row);                       // what Supabase Realtime does
  await sleep(120);
  ok(badge(w).textContent === '1' && badge(w).style.display === 'flex', 'bell badge shows 1', badge(w).textContent);
  ok(dot(w, 'courses.html') && dot(w, 'students.html'), 'Courses + Students icons get the red dot');
  ok(!dot(w, 'instructor-assignments.html') && !dot(w, 'performance.html'), 'Assignments / Performance do not');
  ok(toasts(w).length === 1 && toasts(w)[0].includes('Ada Obi enrolled in Python 101'), 'toast announces it', toasts(w));
  ok(w.document.title === '(1) Talent Flow – Students', 'tab title shows the count for background tabs', w.document.title);
  ok(w.document.getElementById('notif-list').textContent.includes('Ada Obi enrolled in Python 101'), 'panel list updated live');
  ok(w.document.querySelector('.tf-notif-item.unread'), 'item highlighted as unread');

  console.log('\n3. Same notification delivered by BOTH socket and poll → announced once');
  store.subs.onInsert(row); store.subs.onInsert(row);
  await sleep(300);
  ok(toasts(w).length <= 1 && w.document.querySelectorAll('.tf-live-toast').length <= 1, 'no duplicate toast', toasts(w));

  console.log('\n4. Socket DROPS → polling fallback still delivers it');
  store.subs.onStatus('CHANNEL_ERROR');
  await sleep(30);
  await sleep(700);                                // let the first toast expire
  ok(toasts(w).length === 0, 'first toast auto-dismissed');
  const before = store.calls.getRecent;
  store.add({ message: 'Tunde B submitted "Quiz 1"', categories: ['assignment'] });   // NO realtime event fired
  await sleep(250);
  ok(badge(w).textContent === '2', 'badge reached 2 via polling alone', badge(w).textContent);
  ok(dot(w, 'instructor-assignments.html'), 'Assignments dot appeared via polling');
  ok(toasts(w).some((t) => t.includes('Tunde B submitted')), 'toast fired from the poll', toasts(w));
  ok(store.calls.getRecent > before, 'polling actually ran');

  console.log('\n5. While the socket is healthy, polling backs off to a slow stale-check');
  store.subs.onStatus('SUBSCRIBED');
  await sleep(40);
  const c1 = store.calls.getRecent;
  await sleep(100);                                // < staleMs(150) since last refresh, several poll ticks
  ok(store.calls.getRecent - c1 <= 1, 'not hammering the DB while realtime is up', store.calls.getRecent - c1);

  console.log('\n6. Bell opens/closes the panel; "Mark all read" clears everything');
  w.document.querySelector('#notif-btn').click();
  ok(w.document.getElementById('notif-panel').classList.contains('open'), 'bell opens panel');
  w.document.getElementById('notif-backdrop').click();
  ok(!w.document.getElementById('notif-panel').classList.contains('open'), 'backdrop closes it');
  w.document.getElementById('notif-clear-all').click();
  await sleep(100);
  ok(badge(w).style.display === 'none', 'badge hidden');
  ok(!dot(w, 'courses.html') && !dot(w, 'students.html') && !dot(w, 'instructor-assignments.html'), 'all dots cleared');
  ok(w.document.title === 'Talent Flow – Students', 'title restored', w.document.title);
  w.close();

  console.log('\n7. Opening the page with an existing backlog: badge yes, toast flood no');
  store = makeStore([{ message: 'old 1' }, { message: 'old 2', categories: ['assignment'] }]);
  w = await mount('/instructor-dashboard.html', store);
  ok(badge(w).textContent === '2', 'backlog counted on the badge', badge(w).textContent);
  ok(toasts(w).length === 0, 'but no toasts for stale items', toasts(w));
  w.close();

  console.log('\n8. Visiting a section clears just that section\'s dot (existing behaviour kept)');
  store = makeStore([{ message: 'enrolled', categories: ['course', 'student'] }, { message: 'submitted', categories: ['assignment'] }]);
  w = await mount('/students.html', store);
  ok(store.calls.markCategoryRead.includes('student'), 'students.html marks "student" read');
  ok(!dot(w, 'students.html'), 'Students dot cleared on its own page');
  ok(dot(w, 'instructor-assignments.html'), 'Assignments dot still lit', null);
  w.close();

  console.log('\n9. Page with NO bell (settings): dots still work, nothing explodes');
  store = makeStore([{ message: 'x', categories: ['course'] }]);
  const dom = new JSDOM(`<body><aside class="sidebar"><a href="courses.html" class="sidebar-link">C</a></aside></body>`, { url: 'http://localhost/settings.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.TalentFlowLiveConfig = { pollMs: 60, staleMs: 150, toastMs: 300, debounceMs: 10 };
  dom.window.TalentFlowAuth = { requireAuth: async () => ({ uid: 'ins1' }) };
  dom.window.TalentFlowNotifications = store;
  dom.window.eval(script); await sleep(120);
  ok(dom.window.document.querySelector('.sidebar-link').classList.contains('tf-has-dot'), 'dot shown without a bell');
  ok(!dom.window.document.getElementById('notif-panel'), 'no stray panel injected');
  dom.window.close();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
