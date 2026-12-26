/* ─── STATE ─── */
let STUDENTS = [];
let COURSES = [];
let currentInstructorId = null;
let hasLoadError = false;

/* ─── OFFICIAL GOOGLE MEET SVG ────────── */
const GMEET_SVG = `<svg class="gmeet-icon" viewBox="0 0 256 211" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M144.822 105.322l24.957 28.527 33.562 21.445 5.838-49.792-5.838-48.669-34.205 18.839z" fill="#00832D"/>
    <path d="M0 150.66v42.43c0 9.688 7.864 17.554 17.554 17.554h42.43l8.786-32.059-8.786-27.925-29.11-8.786z" fill="#0066DA"/>
    <path d="M59.984 0L0 59.984l30.876 8.765 29.108-8.765 8.626-27.545z" fill="#E94235"/>
    <rect x="0" y="59.983" width="59.984" height="90.696" fill="#2684FC"/>
    <path d="M241.659 25.398L203.341 56.834v98.459l38.477 31.559c5.76 4.512 14.186.4 14.186-6.922V32.179c0-7.403-8.626-11.495-14.345-6.781z" fill="#00AC47"/>
    <path d="M144.822 105.322v45.338H59.984v59.984h125.804c9.69 0 17.553-7.866 17.553-17.554v-37.796l-58.519-49.972z" fill="#00AC47"/>
    <path d="M185.788 0H59.984v59.984h84.838v45.338l58.52-48.49V17.555c0-9.69-7.864-17.554-17.554-17.554z" fill="#FFBA00"/>
</svg>`;

/* ─── AVATAR COLOUR PALETTE (>= 4.5:1 contrast with white initials) ───────────── */
const AVATAR_COLORS = [
    '#1D4ED8','#6D28D9','#15803D','#C2410C',
    '#0E7490','#BE185D','#B45309','#047857',
];

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function avatarColor(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function initials(name) {
    return String(name || '?').trim().split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';
}

/* ─── GRADE COLOUR ────────────────────── */
function gradeColor(g) {
    if (g >= 85) return 'var(--text-success)';
    if (g >= 70) return 'var(--text-info)';
    if (g >= 55) return 'var(--text-warning)';
    return 'var(--text-error)';
}

/* ─── TOAST ───────────────────────────── */
let toastTimer;
function showToast(msg) {
    const el = document.getElementById('toast');
    const msgEl = document.getElementById('toastMsg');
    if (!el || !msgEl) return;
    msgEl.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function waitForTalentFlowAuth(timeoutMs = 8000) {
    if (window.TalentFlowAuth) return Promise.resolve(window.TalentFlowAuth);
    return new Promise((resolve) => {
        const start = Date.now();
        const timer = setInterval(() => {
            if (window.TalentFlowAuth) {
                clearInterval(timer);
                resolve(window.TalentFlowAuth);
            } else if (Date.now() - start > timeoutMs) {
                clearInterval(timer);
                resolve(null);
            }
        }, 50);
    });
}

/* ─── STATE ───────────────────────────── */
let currentView   = 'table';
let searchQuery   = '';
let statusFilter  = 'all';
let courseFilter  = 'all';
let sortKey       = 'name';
let sortDir       = 1;
let currentPage   = 1;
const PER_PAGE    = 8;

/* ─── ELEMENTS ────────────────────────── */
const statCardsEl  = document.getElementById('statCards');
const tableBody    = document.getElementById('tableBody');
const gridWrap     = document.getElementById('gridWrap');
const tableWrap    = document.getElementById('tableWrap');
const emptyState   = document.getElementById('emptyState');
const pagination   = document.getElementById('pagination');
const searchInput  = document.getElementById('searchInput');
const statusSel    = document.getElementById('statusFilter');
const courseSel    = document.getElementById('courseFilter');
const viewTableBtn = document.getElementById('viewTable');
const viewGridBtn  = document.getElementById('viewGrid');

/* ─── LOADING SKELETONS ───────────────── */
function renderLoadingSkeleton() {
    statCardsEl.innerHTML = Array.from({ length: 4 }).map(() => `
        <div class="stat-card" aria-hidden="true">
            <div class="card-top">
                <div class="skel-block" style="width:40px;height:40px;border-radius:8px;"></div>
                <div class="skel-block" style="width:56px;height:20px;border-radius:9999px;"></div>
            </div>
            <div class="skel-block" style="width:64px;height:36px;margin-bottom:8px;"></div>
            <div class="skel-block" style="width:112px;height:16px;"></div>
        </div>
    `).join('');

    emptyState.classList.remove('visible');
    pagination.innerHTML = '';
    tableBody.innerHTML = Array.from({ length: 4 }).map(() => `
        <div class="skeleton-row" aria-hidden="true">
            <div style="display:flex;align-items:center;gap:12px;">
                <div class="skel-block" style="width:40px;height:40px;border-radius:9999px;flex-shrink:0;"></div>
                <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
                    <div class="skel-block" style="width:65%;height:14px;"></div>
                    <div class="skel-block" style="width:45%;height:12px;"></div>
                </div>
            </div>
            <div class="skel-courses skel-block" style="width:40px;height:16px;"></div>
            <div class="skel-grade skel-block" style="width:40px;height:16px;"></div>
            <div class="skel-status skel-block" style="width:72px;height:24px;border-radius:9999px;"></div>
            <div class="skel-last skel-block" style="width:72px;height:14px;"></div>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
                <div class="skel-block" style="width:32px;height:32px;border-radius:8px;"></div>
                <div class="skel-block" style="width:32px;height:32px;border-radius:9999px;"></div>
                <div class="skel-block" style="width:32px;height:32px;border-radius:8px;"></div>
            </div>
        </div>
    `).join('');
}

/* ─── STAT CARDS ──────────────────────── */
function renderStatCards() {
    const total    = STUDENTS.length;
    const active   = STUDENTS.filter(s => s.status === 'active').length;
    const graded   = STUDENTS.filter(s => s.grade !== null && s.grade !== undefined);
    const avgGrade = graded.length ? Math.round(graded.reduce((a, s) => a + s.grade, 0) / graded.length) : 0;
    const atRisk   = STUDENTS.filter(s => s.status === 'at-risk').length;

    const cards = [
        { label: 'Total students', value: total, badge: 'neutral', badgeText: 'All time', accentL: 'var(--surface-info-subtle)',
          icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-info)" stroke-linecap="round" stroke-linejoin="round"><path d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z"/></svg>` },
        { label: 'Active learners', value: active, badge: 'up', badgeText: total ? `${Math.round(active / total * 100)}%` : '—', accentL: 'var(--surface-success-subtle)',
          icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-success)" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>` },
        { label: 'Average grade', value: `${avgGrade}%`, badge: avgGrade >= 75 ? 'up' : 'warn', badgeText: avgGrade >= 75 ? 'Good' : 'Fair', accentL: 'var(--surface-accent-subtle)',
          icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-accent)" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z"/></svg>` },
        { label: 'At risk students', value: atRisk, badge: atRisk > 3 ? 'warn' : 'neutral', badgeText: 'Need help', accentL: 'var(--surface-warning-subtle)',
          icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-warning)" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/></svg>` },
    ];

    statCardsEl.innerHTML = cards.map((c, i) => `
        <div class="stat-card" style="animation-delay:${i * 50}ms">
            <div class="card-top">
                <div class="card-icon" style="background:${c.accentL}">${c.icon}</div>
                <span class="card-badge ${c.badge}">${c.badgeText}</span>
            </div>
            <div class="card-value">${c.value}</div>
            <div class="card-label">${c.label}</div>
        </div>
    `).join('');
}

/* ─── COURSE FILTER DROPDOWN ──────────── */
function populateCourseFilter() {
    courseSel.innerHTML = '<option value="all">All courses</option>';
    COURSES.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.title;
        courseSel.appendChild(opt);
    });
}

/* ─── FILTERED + SORTED STUDENTS ─────── */
function filtered() {
    return STUDENTS
        .filter(s => {
            const q = searchQuery.toLowerCase();
            const matchQ = !q
                || (s.name || '').toLowerCase().includes(q)
                || (s.email || '').toLowerCase().includes(q)
                || (s.courseTitles || []).some(t => t.toLowerCase().includes(q));
            const matchS = statusFilter === 'all' || s.status === statusFilter;
            const matchC = courseFilter === 'all' || (s.courseIds || []).includes(courseFilter);
            return matchQ && matchS && matchC;
        })
        .sort((a, b) => {
            let av, bv;
            if (sortKey === 'name')    { av = (a.name || '').toLowerCase(); bv = (b.name || '').toLowerCase(); }
            if (sortKey === 'grade')   { av = a.grade ?? -1;                bv = b.grade ?? -1; }
            if (sortKey === 'courses') { av = (a.courseIds || []).length;   bv = (b.courseIds || []).length; }
            if (sortKey === 'status')  { av = a.status || '';               bv = b.status || ''; }
            if (sortKey === 'last')    { av = a.enrolledAt || '';           bv = b.enrolledAt || ''; }
            if (av < bv) return -1 * sortDir;
            if (av > bv) return 1 * sortDir;
            return 0;
        });
}

/* ─── AVATAR HTML ─────────────────────── */
function handleAvatarError(img) {
    const name = img.dataset.name || '?';
    const size = parseInt(img.dataset.size || '40', 10);
    img.replaceWith(initialsNode(name, size));
}
window.handleAvatarError = handleAvatarError;

function avatarHtml(s, size = 40) {
    const name = s.name || 'Student';
    if (s.avatar) {
        return `<img class="sr-avatar" src="${escapeHtml(s.avatar)}" width="${size}" height="${size}"
                     alt="${escapeHtml(name)}" data-name="${escapeHtml(name)}" data-size="${size}"
                     onerror="handleAvatarError(this)">`;
    }
    return `<div class="sr-avatar-initials" style="width:${size}px;height:${size}px;background:${avatarColor(name)}">${escapeHtml(initials(name))}</div>`;
}

function initialsNode(name, size) {
    const d = document.createElement('div');
    d.className = 'sr-avatar-initials';
    d.style.cssText = `width:${size}px;height:${size}px;background:${avatarColor(name)}`;
    d.textContent = initials(name);
    return d;
}

function formatDateShort(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function actionButtonsHtml(studentKey) {
    const safeKey = escapeHtml(studentKey);
    return `
        <button class="action-btn" data-action="view" data-student="${safeKey}" title="View profile" aria-label="View profile">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"/>
                <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/>
            </svg>
        </button>
        <button class="action-btn meet-btn" data-action="meet" data-student="${safeKey}" title="Schedule Google Meet" aria-label="Schedule Google Meet">
            ${GMEET_SVG}
        </button>
        <button class="action-btn" data-action="message" data-student="${safeKey}" title="Send message" aria-label="Send message">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                <path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"/>
            </svg>
        </button>
    `;
}

function getStudentKey(s, fallbackIdx) {
    return s.id || s.uid || s.email || s.name || String(fallbackIdx);
}

/* ─── TABLE ROW HTML ──────────────────── */
function rowHtml(s, delay, idx) {
    const courseNames = (s.courseTitles || []).join(', ');
    const statusLabel = s.status === 'at-risk' ? 'At risk' : s.status.charAt(0).toUpperCase() + s.status.slice(1);
    const key = getStudentKey(s, idx);
    return `
    <div class="student-row" style="animation-delay:${delay}ms">
        <div class="sr-student">
            ${avatarHtml(s)}
            <div>
                <div class="sr-name">${escapeHtml(s.name)}</div>
                <div class="sr-email">${escapeHtml(s.courseTitles[0] || 'Not enrolled in any course')}</div>
            </div>
        </div>
        <div class="sr-courses">
            ${s.courseIds.length}
            <span title="${escapeHtml(courseNames)}">${s.courseIds.length === 1 ? 'course' : 'courses'}</span>
        </div>
        <div class="sr-grade" style="color:${gradeColor(s.grade || 0)}">${s.grade !== null && s.grade !== undefined ? s.grade + '%' : '—'}</div>
        <div class="sr-status">
            <span class="status-pill ${escapeHtml(s.status)}">${escapeHtml(statusLabel)}</span>
        </div>
        <div class="sr-last">${formatDateShort(s.enrolledAt)}</div>
        <div class="sr-actions">
            ${actionButtonsHtml(key)}
        </div>
    </div>`;
}

/* ─── GRID CARD HTML ──────────────────── */
function cardHtml(s, idx) {
    const statusLabel = s.status === 'at-risk' ? 'At risk' : s.status.charAt(0).toUpperCase() + s.status.slice(1);
    const key = getStudentKey(s, idx);
    return `
    <div class="student-card">
        <div class="sc-top">
            ${avatarHtml(s, 44)}
            <div class="sc-info">
                <div class="sc-name">${escapeHtml(s.name)}</div>
                <div class="sc-email">${escapeHtml(s.courseTitles[0] || 'Not enrolled in any course')}</div>
            </div>
        </div>
        <div class="sc-stats">
            <div class="sc-stat">
                <div class="sc-stat-val" style="color:${gradeColor(s.grade || 0)}">${s.grade !== null && s.grade !== undefined ? s.grade + '%' : '—'}</div>
                <div class="sc-stat-lbl">Grade</div>
            </div>
            <div class="sc-stat">
                <div class="sc-stat-val">${s.courseIds.length}</div>
                <div class="sc-stat-lbl">Courses</div>
            </div>
            <div class="sc-stat">
                <div class="sc-stat-val" style="font-size:14px;color:var(--text-tertiary)">${formatDateShort(s.enrolledAt)}</div>
                <div class="sc-stat-lbl">Enrolled</div>
            </div>
        </div>
        <div class="sc-footer">
            <span class="status-pill ${escapeHtml(s.status)}">${escapeHtml(statusLabel)}</span>
            <div class="sr-actions">
                ${actionButtonsHtml(key)}
            </div>
        </div>
    </div>`;
}

/* ─── PAGINATION HTML ─────────────────── */
function renderPagination(total) {
    const pages = Math.ceil(total / PER_PAGE);
    if (pages <= 1) { pagination.innerHTML = ''; return; }

    const start = (currentPage - 1) * PER_PAGE + 1;
    const end   = Math.min(currentPage * PER_PAGE, total);

    let btns = `<button class="page-btn" id="prevBtn" ${currentPage === 1 ? 'disabled' : ''}>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15.75 19.5 8.25 12l7.5-7.5"/>
        </svg>
    </button>`;

    for (let p = 1; p <= pages; p++) {
        btns += `<button class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
    }

    btns += `<button class="page-btn" id="nextBtn" ${currentPage === pages ? 'disabled' : ''}>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
            <path d="m8.25 4.5 7.5 7.5-7.5 7.5"/>
        </svg>
    </button>`;

    pagination.innerHTML = `
        <span class="page-info">Showing ${start} to ${end} of ${total} students</span>
        <div class="page-btns">${btns}</div>`;

    pagination.querySelectorAll('[data-page]').forEach(btn => {
        btn.addEventListener('click', () => { currentPage = +btn.dataset.page; render(); });
    });
    const prev = pagination.querySelector('#prevBtn');
    const next = pagination.querySelector('#nextBtn');
    if (prev) prev.addEventListener('click', () => { currentPage--; render(); });
    if (next) next.addEventListener('click', () => { currentPage++; render(); });
}

/* ─── MAIN RENDER ─────────────────────── */
function render() {
    const emptyIconBox = document.getElementById('emptyIconBox');
    const emptyTitle   = document.getElementById('emptyTitle');
    const emptyDesc    = document.getElementById('emptyDesc');
    const emptyBtn     = document.getElementById('emptyActionBtn');

    if (hasLoadError) {
        tableWrap.style.display = '';
        gridWrap.classList.remove('visible');
        tableBody.innerHTML = '';
        pagination.innerHTML = '';
        emptyState.classList.add('visible');
        emptyIconBox?.classList.add('error');
        if (emptyTitle) emptyTitle.textContent = 'Unable to load students';
        if (emptyDesc)  emptyDesc.textContent  = 'Check your internet connection and try loading your student roster again.';
        if (emptyBtn) {
            emptyBtn.textContent = 'Try again';
            emptyBtn.onclick = loadStudentsAndRender;
        }
        return;
    }

    emptyIconBox?.classList.remove('error');

    const list = filtered();
    const isEmpty = list.length === 0;
    const totalPages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;

    emptyState.classList.toggle('visible', isEmpty);

    if (isEmpty) {
        if (STUDENTS.length > 0) {
            if (emptyTitle) emptyTitle.textContent = 'No matching students';
            if (emptyDesc)  emptyDesc.textContent  = 'Try adjusting your search query or status and course filters.';
            if (emptyBtn) {
                emptyBtn.textContent = 'Clear filters';
                emptyBtn.onclick = () => {
                    searchQuery = '';
                    statusFilter = 'all';
                    courseFilter = 'all';
                    searchInput.value = '';
                    statusSel.value = 'all';
                    courseSel.value = 'all';
                    currentPage = 1;
                    render();
                };
            }
        } else {
            if (emptyTitle) emptyTitle.textContent = 'No students enrolled yet';
            if (emptyDesc)  emptyDesc.textContent  = 'Invite students by email or share an invite link to grow your cohort.';
            if (emptyBtn) {
                emptyBtn.textContent = 'Invite student';
                emptyBtn.onclick = () => document.getElementById('inviteBtn')?.click();
            }
        }
    }

    if (currentView === 'table') {
        tableWrap.style.display = '';
        gridWrap.classList.remove('visible');

        if (!isEmpty) {
            const start = (currentPage - 1) * PER_PAGE;
            const page  = list.slice(start, start + PER_PAGE);
            tableBody.innerHTML = page.map((s, i) => rowHtml(s, i * 35, start + i)).join('');
        } else {
            tableBody.innerHTML = '';
        }
        renderPagination(list.length);
    } else {
        tableWrap.style.display = isEmpty ? '' : 'none';
        gridWrap.classList.add('visible');
        gridWrap.innerHTML = isEmpty ? '' : list.map((s, i) => cardHtml(s, i)).join('');
        pagination.innerHTML = '';
    }
}

/* ─── SORT CLICK ──────────────────────── */
document.querySelectorAll('.th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (sortKey === key) sortDir *= -1;
        else { sortKey = key; sortDir = 1; }
        currentPage = 1;
        render();
    });
});

/* ─── SEARCH ──────────────────────────── */
searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    currentPage = 1;
    render();
});

/* ─── FILTERS ─────────────────────────── */
statusSel.addEventListener('change', () => { statusFilter = statusSel.value; currentPage = 1; render(); });
courseSel.addEventListener('change', () => { courseFilter = courseSel.value; currentPage = 1; render(); });

/* ─── VIEW TOGGLE ─────────────────────── */
viewTableBtn.addEventListener('click', () => {
    currentView = 'table';
    viewTableBtn.classList.add('active');
    viewGridBtn.classList.remove('active');
    render();
});
viewGridBtn.addEventListener('click', () => {
    currentView = 'grid';
    viewGridBtn.classList.add('active');
    viewTableBtn.classList.remove('active');
    render();
});

/* ─── GOOGLE MEET SCHEDULER & PROFILE ACTIONS ────────────── */
const meetOverlay       = document.getElementById('meetOverlay');
const meetForm          = document.getElementById('meetForm');
const meetTitleEl       = document.getElementById('meetTitle');
const meetStudentSelect = document.getElementById('meetStudentSelect');
const meetCourseSelect  = document.getElementById('meetCourseSelect');
const meetDateEl        = document.getElementById('meetDate');
const meetTimeEl        = document.getElementById('meetTime');
const meetDurationEl    = document.getElementById('meetDuration');
const meetAgendaEl      = document.getElementById('meetAgenda');

const profileOverlay    = document.getElementById('profileOverlay');
const profileBody       = document.getElementById('profileBody');

function toGoogleCalendarUtc(dateObj) {
    return dateObj.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function openMeetModal(student = null) {
    meetStudentSelect.innerHTML = '<option value="">General / all students</option>';
    STUDENTS.forEach((s, idx) => {
        const opt = document.createElement('option');
        opt.value = getStudentKey(s, idx);
        opt.textContent = s.name;
        meetStudentSelect.appendChild(opt);
    });

    meetCourseSelect.innerHTML = '<option value="">No specific course</option>';
    COURSES.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.title;
        meetCourseSelect.appendChild(opt);
    });

    if (student) {
        const key = getStudentKey(student, STUDENTS.indexOf(student));
        meetStudentSelect.value = key;
        if (student.courseIds?.length) {
            meetCourseSelect.value = student.courseIds[0];
        }
        meetTitleEl.value = `Session with ${student.name}`;
    } else {
        meetTitleEl.value = 'Instructor office hours';
    }

    const now = new Date();
    const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
    nextHour.setMinutes(0, 0, 0);
    const yyyy = nextHour.getFullYear();
    const mm = String(nextHour.getMonth() + 1).padStart(2, '0');
    const dd = String(nextHour.getDate()).padStart(2, '0');
    const hh = String(nextHour.getHours()).padStart(2, '0');

    meetDateEl.value = `${yyyy}-${mm}-${dd}`;
    meetTimeEl.value = `${hh}:00`;
    meetDurationEl.value = '30';
    meetAgendaEl.value = '';

    meetOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => meetTitleEl.focus(), 100);
}

function closeMeetModal() {
    meetOverlay.classList.remove('open');
    document.body.style.overflow = '';
}

document.getElementById('scheduleMeetBtn').addEventListener('click', () => openMeetModal(null));
document.getElementById('meetModalClose').addEventListener('click', closeMeetModal);
document.getElementById('meetModalCancel').addEventListener('click', closeMeetModal);
meetOverlay.addEventListener('click', e => { if (e.target === meetOverlay) closeMeetModal(); });

meetStudentSelect.addEventListener('change', () => {
    const selectedKey = meetStudentSelect.value;
    const student = STUDENTS.find((s, i) => getStudentKey(s, i) === selectedKey);
    if (student) {
        if (!meetTitleEl.value || meetTitleEl.value === 'Instructor office hours' || meetTitleEl.value.startsWith('Session with ')) {
            meetTitleEl.value = `Session with ${student.name}`;
        }
        if (student.courseIds?.length) {
            meetCourseSelect.value = student.courseIds[0];
        }
    } else if (meetTitleEl.value.startsWith('Session with ')) {
        meetTitleEl.value = 'Instructor office hours';
    }
});

meetForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = meetTitleEl.value.trim() || 'Talent Flow Google Meet';
    const dateVal = meetDateEl.value;
    const timeVal = meetTimeEl.value;
    const durationMin = parseInt(meetDurationEl.value, 10) || 30;

    if (!dateVal || !timeVal) {
        showToast('Please select a valid date and time.');
        return;
    }

    const start = new Date(`${dateVal}T${timeVal}:00`);
    const end   = new Date(start.getTime() + durationMin * 60 * 1000);

    const selectedKey = meetStudentSelect.value;
    const student = STUDENTS.find((s, i) => getStudentKey(s, i) === selectedKey);
    const course  = COURSES.find(c => c.id === meetCourseSelect.value);

    const detailsParts = [];
    if (student) detailsParts.push(`Student: ${student.name}`);
    if (course)  detailsParts.push(`Course: ${course.title}`);
    if (meetAgendaEl.value.trim()) detailsParts.push(`\nAgenda:\n${meetAgendaEl.value.trim()}`);
    detailsParts.push('\nScheduled via Talent Flow. Click "Add Google Meet video conferencing" in Google Calendar.');

    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: title,
        dates: `${toGoogleCalendarUtc(start)}/${toGoogleCalendarUtc(end)}`,
        details: detailsParts.join('\n'),
        crm: 'AVAILABLE',
    });
    if (student?.email) {
        params.set('add', student.email);
    }

    const calUrl = `https://calendar.google.com/calendar/render?${params.toString()}`;
    window.open(calUrl, '_blank', 'noopener,noreferrer');
    closeMeetModal();
    showToast(`Google Calendar opened to schedule "${title}"`);
});

function openProfileModal(student) {
    const statusLabel = student.status === 'at-risk'
        ? 'At risk'
        : student.status.charAt(0).toUpperCase() + student.status.slice(1);
    const coursesHtml = (student.courseTitles || []).length
        ? student.courseTitles.map(t => `<span class="profile-course-tag">${escapeHtml(t)}</span>`).join('')
        : '<span style="font-size:14px;color:var(--text-tertiary)">Not enrolled in any course</span>';

    profileBody.innerHTML = `
        <div class="profile-top">
            ${avatarHtml(student, 48)}
            <div style="min-width:0;flex:1">
                <div class="profile-name">${escapeHtml(student.name)}</div>
                <div class="profile-meta">${escapeHtml(student.email || 'Enrolled learner')}</div>
                <div style="margin-top:8px"><span class="status-pill ${escapeHtml(student.status)}">${escapeHtml(statusLabel)}</span></div>
            </div>
        </div>
        <div class="profile-stats">
            <div class="profile-stat-box">
                <div class="profile-stat-val" style="color:${gradeColor(student.grade || 0)}">${student.grade !== null && student.grade !== undefined ? student.grade + '%' : '—'}</div>
                <div class="profile-stat-lbl">Average grade</div>
            </div>
            <div class="profile-stat-box">
                <div class="profile-stat-val">${(student.courseIds || []).length}</div>
                <div class="profile-stat-lbl">Courses</div>
            </div>
            <div class="profile-stat-box">
                <div class="profile-stat-val" style="font-size:14px;line-height:28px;color:var(--text-tertiary)">${formatDateShort(student.enrolledAt)}</div>
                <div class="profile-stat-lbl">Enrolled</div>
            </div>
        </div>
        <div class="field-label">Enrolled courses</div>
        <div class="profile-courses-list">${coursesHtml}</div>
        <div class="profile-actions">
            <button type="button" class="btn-modal-cancel" id="profileCloseAction">Close</button>
            <button type="button" class="btn-meet" id="profileMeetAction">
                ${GMEET_SVG}
                <span>Schedule Meet</span>
            </button>
        </div>
    `;

    profileBody.querySelector('#profileCloseAction').addEventListener('click', closeProfileModal);
    profileBody.querySelector('#profileMeetAction').addEventListener('click', () => {
        closeProfileModal();
        openMeetModal(student);
    });

    profileOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
}

function closeProfileModal() {
    profileOverlay.classList.remove('open');
    document.body.style.overflow = '';
}

document.getElementById('profileModalClose').addEventListener('click', closeProfileModal);
profileOverlay.addEventListener('click', e => { if (e.target === profileOverlay) closeProfileModal(); });

document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        if (meetOverlay.classList.contains('open')) closeMeetModal();
        if (profileOverlay.classList.contains('open')) closeProfileModal();
    }
});

/* ─── ROW / CARD ACTION DELEGATION ────── */
function handleStudentActionClick(e) {
    const btn = e.target.closest('.action-btn[data-action]');
    if (!btn) return;
    const key = btn.dataset.student;
    const action = btn.dataset.action;
    const student = STUDENTS.find((s, i) => getStudentKey(s, i) === key);
    if (!student) return;

    if (action === 'view') {
        openProfileModal(student);
    } else if (action === 'meet') {
        openMeetModal(student);
    } else if (action === 'message') {
        if (student.email) {
            window.location.href = `mailto:${encodeURIComponent(student.email)}?subject=${encodeURIComponent('Talent Flow check in')}`;
        } else {
            showToast(`Direct messaging for ${student.name}: schedule a Google Meet or use email.`);
        }
    }
}

tableBody.addEventListener('click', handleStudentActionClick);
gridWrap.addEventListener('click', handleStudentActionClick);

const EJS_KEY      = 'YRtV6OjHqgCt9kEUR';
const EJS_SERVICE  = 'service_f4dl4md';
const EJS_TEMPLATE = 'template_t02zlfa';
const SENDER_NAME  = 'CHIME VICTOR CHINAGOROM';
const SENDER_EMAIL = 'victrends365@gmail.com';

const BASE_LINK = new URL('register.html', window.location.href).href;

function buildInviteLink(courseIds, email) {
    const token  = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const params = new URLSearchParams({ invite: `inv_${token}` });
    if (email)               params.set('email', email);
    if (courseIds?.length)   params.set('courses', courseIds.join(','));
    if (currentInstructorId) params.set('instructor', currentInstructorId);
    return { token, link: `${BASE_LINK}?${params.toString()}` };
}

function persistInvite(token, email, courseIds, message) {
    if (!window.TalentFlowInvites) return;
    TalentFlowInvites.createInvite({
        token, instructorId: currentInstructorId, email, courseIds, message,
    }).catch(err => console.error('[invite] not persisted to Supabase:', err));
}

/* ─── INVITE MODAL ────────────────────── */
(function () {
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    const overlay        = document.getElementById('inviteOverlay');
    const btnOpen        = document.getElementById('inviteBtn');
    const btnClose       = document.getElementById('modalClose');
    const btnCancel      = document.getElementById('modalCancel');
    const btnSend        = document.getElementById('sendInviteBtn');
    const sendBtnText    = document.getElementById('sendBtnText');
    const tabs           = document.querySelectorAll('.modal-tab');
    const panelEmail     = document.getElementById('panelEmail');
    const panelLink      = document.getElementById('panelLink');
    const progressPanel  = document.getElementById('progressPanel');
    const progressTitle  = document.getElementById('progressTitle');
    const progressNote   = document.getElementById('progressNote');
    const progressList   = document.getElementById('progressList');
    const sendSpinner    = document.getElementById('sendSpinner');
    const progressCheck  = document.getElementById('progressCheck');
    const demoNotice     = document.getElementById('demoNotice');
    const chipInput      = document.getElementById('chipInput');
    const emailTyping    = document.getElementById('emailTypingInput');
    const emailChecks    = document.getElementById('emailCourseChecks');
    const linkChecks     = document.getElementById('linkCourseChecks');
    const copyLinkBtn    = document.getElementById('copyLinkBtn');
    const copyBtnText    = document.getElementById('copyBtnText');
    const footerWrap     = document.getElementById('modalFooterWrap');
    const successPanel   = document.getElementById('modalSuccess');
    const btnDone        = document.getElementById('btnDone');
    const modalTabsEl    = document.querySelector('.modal-tabs');

    let chips               = [];
    let activeTab           = 'email';
    let emailCourseSelected = [];
    let linkCourseSelected  = [];
    let isSending           = false;

    function openModal() {
        resetModal();
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
        setTimeout(() => emailTyping.focus(), 120);
    }

    function closeModal() {
        if (isSending) return;
        overlay.classList.remove('open');
        document.body.style.overflow = '';
    }

    btnOpen.addEventListener('click', openModal);
    btnClose.addEventListener('click', closeModal);
    btnCancel.addEventListener('click', closeModal);
    btnDone.addEventListener('click', closeModal);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal();
    });

    function resetModal() {
        chips = []; activeTab = 'email';
        emailCourseSelected = []; linkCourseSelected = [];
        isSending = false;
        emailTyping.value = '';
        document.getElementById('personalMsg').value = '';
        chipInput.querySelectorAll('.chip').forEach(c => c.remove());
        chipInput.classList.add('empty');

        progressPanel.classList.add('hidden');
        successPanel.classList.remove('visible');
        panelEmail.classList.remove('hidden');
        panelLink.classList.add('hidden');
        modalTabsEl.style.display = '';
        footerWrap.style.display  = '';
        btnSend.style.display     = '';
        btnCancel.textContent     = 'Cancel';

        sendSpinner.style.display = '';
        progressCheck.classList.add('hidden');
        progressCheck.classList.remove('error-state');
        progressList.innerHTML = '';
        demoNotice.classList.add('hidden');

        buildCourseChecks(emailChecks, emailCourseSelected);
        buildCourseChecks(linkChecks,  linkCourseSelected);
        document.getElementById('inviteLink').textContent = buildInviteLink([]).link;
        copyBtnText.textContent = 'Copy';
        copyLinkBtn.classList.remove('copied');
        switchTab('email');
        updateSendBtn();
    }

    tabs.forEach(tab => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));

    function switchTab(name) {
        activeTab = name;
        tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));
        panelEmail.classList.toggle('hidden', name !== 'email');
        panelLink.classList.toggle('hidden',  name !== 'link');
        updateSendBtn();
    }

    function isValidEmail(v) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
    }

    function normalizeEmail(raw) {
        return raw.trim().replace(/,+$/, '');
    }

    function addChip(raw) {
        const email = normalizeEmail(raw);
        if (!email) return;
        if (!isValidEmail(email)) { shakeChipInput(); return; }
        if (chips.includes(email)) { emailTyping.value = ''; return; }
        chips.push(email);
        renderChips();
        emailTyping.value = '';
        chipInput.classList.remove('empty');
        updateSendBtn();
    }

    function getDraftEmails() {
        return emailTyping.value
            .split(/[\s,;]+/)
            .map(normalizeEmail)
            .filter(Boolean);
    }

    function commitDraftEmails() {
        const draftEmails = getDraftEmails();
        if (!draftEmails.length) return 0;
        emailTyping.value = '';
        draftEmails.forEach(addChip);
        return draftEmails.length;
    }

    function removeChip(email) {
        chips = chips.filter(c => c !== email);
        renderChips();
        chipInput.classList.toggle('empty', chips.length === 0);
        updateSendBtn();
        emailTyping.focus();
    }

    function renderChips() {
        chipInput.querySelectorAll('.chip').forEach(c => c.remove());
        chips.forEach(email => {
            const div = document.createElement('div');
            div.className = 'chip';
            div.innerHTML = `${escapeHtml(email)}<button class="chip-x" type="button" aria-label="Remove ${escapeHtml(email)}">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M6 18L18 6M6 6l12 12"/>
                </svg></button>`;
            div.querySelector('.chip-x').addEventListener('click', () => removeChip(email));
            chipInput.insertBefore(div, emailTyping);
        });
    }

    function shakeChipInput() {
        chipInput.style.borderColor = 'var(--border-error)';
        chipInput.animate(
            [{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' },
             { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' },
             { transform: 'translateX(0)' }],
            { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        setTimeout(() => { chipInput.style.borderColor = ''; }, 700);
    }

    emailTyping.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commitDraftEmails(); }
        if (e.key === 'Backspace' && !emailTyping.value && chips.length) removeChip(chips[chips.length - 1]);
    });
    emailTyping.addEventListener('paste', () => {
        setTimeout(() => { emailTyping.value.split(/[\s,;]+/).forEach(addChip); emailTyping.value = ''; }, 0);
    });
    emailTyping.addEventListener('input', updateSendBtn);
    chipInput.addEventListener('click', () => emailTyping.focus());

    function buildCourseChecks(container, selectedArr) {
        if (!COURSES.length) {
            container.innerHTML = `<p style="grid-column:1/-1;font-size:12px;color:var(--text-tertiary);padding:4px 0">You do not have any courses yet.</p>`;
            return;
        }
        container.innerHTML = COURSES.map((c, i) => `
            <label class="course-check-item${selectedArr.includes(i) ? ' checked' : ''}" data-idx="${i}">
                <input type="checkbox" ${selectedArr.includes(i) ? 'checked' : ''}>
                <div class="check-box">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                        <path d="m4.5 12.75 6 6 9-13.5"/>
                    </svg>
                </div>
                <div class="check-name">${escapeHtml(c.title)}</div>
            </label>`).join('');

        container.querySelectorAll('.course-check-item').forEach(item => {
            item.addEventListener('click', () => {
                const idx = +item.dataset.idx;
                item.classList.toggle('checked');
                item.querySelector('input').checked = item.classList.contains('checked');
                if (item.classList.contains('checked')) {
                    if (!selectedArr.includes(idx)) selectedArr.push(idx);
                } else {
                    const pos = selectedArr.indexOf(idx);
                    if (pos > -1) selectedArr.splice(pos, 1);
                }
            });
        });
    }

    function updateSendBtn() {
        if (activeTab === 'email') {
            const draftEmails = new Set(
                getDraftEmails().filter(email => isValidEmail(email) && !chips.includes(email))
            );
            const n = chips.length + draftEmails.size;
            btnSend.disabled = n === 0 || isSending;
            sendBtnText.textContent = n === 0 ? 'Send invite'
                : n === 1 ? 'Send 1 invite'
                : `Send ${n} invites`;
        } else {
            btnSend.disabled = isSending;
            sendBtnText.textContent = 'Regenerate link';
        }
    }

    function buildProgressList(emailList) {
        progressList.innerHTML = emailList.map(email => `
            <div class="pi-row" data-email="${escapeHtml(email)}">
                <div class="pi-icon">
                    <div class="pi-spin" style="display:none"></div>
                    <svg class="pi-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="9" stroke="var(--border-secondary)" stroke-width="1.75"/>
                    </svg>
                </div>
                <div class="pi-email">${escapeHtml(email)}</div>
                <span class="pi-badge pending">Pending</span>
            </div>`).join('');
    }

    function setItemStatus(email, status) {
        const rows = progressList.querySelectorAll('.pi-row');
        const row = Array.from(rows).find(r => r.dataset.email === email);
        if (!row) return;
        const spinner = row.querySelector('.pi-spin');
        const svg     = row.querySelector('.pi-svg');
        const badge   = row.querySelector('.pi-badge');
        badge.className = `pi-badge ${status}`;

        if (status === 'sending') {
            spinner.style.display = '';
            svg.style.display = 'none';
            badge.textContent = 'Sending...';
        } else if (status === 'sent') {
            spinner.style.display = 'none';
            svg.style.display = '';
            svg.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" fill="none" stroke="var(--icon-success)" stroke-width="1.75"/>`;
            badge.textContent = 'Sent';
        } else if (status === 'failed') {
            spinner.style.display = 'none';
            svg.style.display = '';
            svg.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" fill="none" stroke="var(--icon-error)" stroke-width="1.75"/>`;
            badge.textContent = 'Failed';
        }
    }

    function setProgressHead(title, note, icon) {
        progressTitle.textContent = title;
        progressNote.textContent  = note;
        if (icon === 'spinner') {
            sendSpinner.style.display = '';
            progressCheck.classList.add('hidden');
        } else {
            sendSpinner.style.display = 'none';
            progressCheck.classList.remove('hidden');
            progressCheck.classList.toggle('error-state', icon === 'error');
            progressCheck.innerHTML = icon === 'error'
                ? `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12"/></svg>`
                : `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.75 6 6 9-13.5"/></svg>`;
        }
    }

    async function doSendEmails() {
        commitDraftEmails();
        if (chips.length === 0) return;

        isSending = true;
        const emailList   = [...chips];
        const courseIds   = emailCourseSelected.map(i => COURSES[i]?.id).filter(Boolean);
        const courseNames = emailCourseSelected.map(i => COURSES[i]?.title).filter(Boolean);
        const message     = document.getElementById('personalMsg').value.trim();
        const isDemo      = /^YOUR_/.test(EJS_KEY) || /^YOUR_/.test(EJS_TEMPLATE);

        panelEmail.classList.add('hidden');
        modalTabsEl.style.display = 'none';
        progressPanel.classList.remove('hidden');
        footerWrap.style.display  = 'none';

        buildProgressList(emailList);
        setProgressHead(
            `Sending ${emailList.length} invite${emailList.length > 1 ? 's' : ''}...`,
            'Please keep this window open',
            'spinner'
        );

        if (isDemo) demoNotice.classList.remove('hidden');
        else if (window.emailjs) emailjs.init({ publicKey: EJS_KEY });

        let sentCount = 0, failCount = 0;

        for (let i = 0; i < emailList.length; i++) {
            const email = emailList[i];
            const { token, link: inviteLink } = buildInviteLink(courseIds, email);
            setProgressHead(`Sending ${i + 1} of ${emailList.length}...`, 'Please keep this window open', 'spinner');
            setItemStatus(email, 'sending');
            await persistInvite(token, email, courseIds, message);

            try {
                if (isDemo) {
                    await sleep(800 + Math.random() * 600);
                } else {
                    await emailjs.send(EJS_SERVICE, EJS_TEMPLATE, {
                        to_name:          email.split('@')[0],
                        to_email:         email,
                        from_name:        SENDER_NAME,
                        reply_to:         SENDER_EMAIL,
                        courses:          courseNames.length
                                            ? courseNames.join(', ')
                                            : 'your enrolled courses',
                        personal_message: message || 'You have been invited to join Talent Flow.',
                        invite_link:      inviteLink,
                    });
                }
                setItemStatus(email, 'sent');
                sentCount++;
            } catch (err) {
                console.error('EmailJS error for', email, err);
                setItemStatus(email, 'failed');
                failCount++;
            }
        }

        isSending = false;
        if (failCount === 0) {
            setProgressHead(
                sentCount === 1 ? 'Invite sent' : `${sentCount} invites sent`,
                isDemo
                    ? 'Demo mode: add your EmailJS credentials to send real emails.'
                    : 'Students will receive their invitation shortly.',
                'check'
            );
        } else if (sentCount === 0) {
            setProgressHead('Failed to send', 'Check your EmailJS credentials and try again.', 'error');
        } else {
            setProgressHead(`${sentCount} sent, ${failCount} failed`, 'Some invites could not be delivered.', 'check');
        }

        footerWrap.style.display = '';
        btnSend.style.display    = 'none';
        btnCancel.textContent    = 'Close';
    }

    btnSend.addEventListener('click', async () => {
        if (activeTab === 'email') {
            await doSendEmails();
        } else {
            const courseIds = linkCourseSelected.map(i => COURSES[i]?.id).filter(Boolean);
            const { token, link } = buildInviteLink(courseIds);
            persistInvite(token, null, courseIds, null);
            document.getElementById('inviteLink').textContent = link;
            copyBtnText.textContent = 'Copy';
            copyLinkBtn.classList.remove('copied');
        }
    });

    copyLinkBtn.addEventListener('click', () => {
        const link = document.getElementById('inviteLink').textContent;
        navigator.clipboard.writeText(link).catch(() => {});
        copyBtnText.textContent = 'Copied';
        copyLinkBtn.classList.add('copied');
        setTimeout(() => { copyBtnText.textContent = 'Copy'; copyLinkBtn.classList.remove('copied'); }, 2000);
    });
})();

/* ─── DATA LOADER ─────────────────────── */
async function loadStudentsAndRender() {
    hasLoadError = false;
    renderLoadingSkeleton();

    try {
        const [courses, students] = await Promise.all([
            TalentFlowData.getCourses(currentInstructorId),
            TalentFlowData.getStudentsForInstructor(currentInstructorId),
        ]);
        COURSES = courses.map(c => ({ id: c.id, title: c.title }));
        STUDENTS = students;
    } catch (err) {
        console.error('Loading students failed:', err);
        hasLoadError = true;
    }

    renderStatCards();
    populateCourseFilter();
    render();
}

/* ─── INIT ────────────────────────────── */
document.addEventListener('DOMContentLoaded', async () => {
    renderLoadingSkeleton();

    const auth = await waitForTalentFlowAuth();
    if (!auth) {
        hasLoadError = true;
        renderStatCards();
        render();
        return;
    }

    let user;
    try {
        user = await auth.requireAuth();
    } catch (err) {
        console.error('Auth check failed:', err);
        return;
    }
    if (!user) return;
    currentInstructorId = user.uid;

    await loadStudentsAndRender();
});
