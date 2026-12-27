/* ═══════════════════════════════════════════
   TALENT FLOW — Performance
   performance.js
═══════════════════════════════════════════ */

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

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* ── Profile bridge ─── */
const PROFILE_KEY = 'tf_instructor_profile';

function getSavedProfile() {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY)) || {}; }
    catch { return {}; }
}

function applyProfileToNav() {
    const p = getSavedProfile();
    if (!Object.keys(p).length) return;
    if (p.avatar) {
        const navImg = document.querySelector('.avatar img');
        if (navImg) navImg.src = p.avatar;
    }
}

/* ── Metric config ───────────────────────── */
const METRICS = [
    {
        key:     'students',
        label:   'Total students',
        accent:  '#2563EB',
        accentL: 'var(--surface-info-subtle)',
        icon: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-info)" stroke-linecap="round" stroke-linejoin="round">
                 <path d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952
                      4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07
                      M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766
                      l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75
                      0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625
                      2.625 0 0 1 5.25 0Z"/>
               </svg>`,
    },
    {
        key:     'submissionRate',
        label:   'Submission rate',
        accent:  '#7C3AED',
        accentL: 'var(--surface-accent-subtle)',
        icon: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-accent)" stroke-linecap="round" stroke-linejoin="round">
                 <path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
               </svg>`,
    },
    {
        key:     'enrolments',
        label:   'Active enrolments',
        accent:  '#16A34A',
        accentL: 'var(--surface-success-subtle)',
        icon: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-success)" stroke-linecap="round" stroke-linejoin="round">
                 <path d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 3.741-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"/>
               </svg>`,
    },
    {
        key:     'assignments',
        label:   'Assignments submitted',
        accent:  '#EA580C',
        accentL: 'var(--surface-warning-subtle)',
        icon: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="var(--icon-warning)" stroke-linecap="round" stroke-linejoin="round">
                 <path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1
                      13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25M9 16.5v.75m3-3v3M15
                      12v5.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504
                      1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0
                      0-9-9Z"/>
               </svg>`,
    },
];

/* ── State ───────────────────────────────── */
let currentPeriod  = 'Last 7 days';
let currentInstructorId = null;
let hasLoadError = false;

let SNAPSHOT = {
    students: 0,
    submissionRate: 0,
    enrolments: 0,
    assignmentsSubmitted: 0,
    gradingCompletion: 0,
    avgGrade: 0,
    passRate: 0,
    topCourse: '—',
    courses: [],
};

const SPARK_COLORS = ['#2563EB', '#7C3AED', '#16A34A', '#EA580C'];
const COURSE_COLORS = ['#2563EB', '#7C3AED', '#16A34A', '#EA580C', '#1D4ED8', '#DC2626'];

/* ── Loading skeletons & error state ────── */
function renderLoadingStates() {
    const statCards = document.getElementById('statCards');
    if (statCards) {
        statCards.innerHTML = Array.from({ length: 4 }).map(() => `
            <div class="stat-card" aria-hidden="true">
                <div class="card-top">
                    <div class="skel-block" style="width:40px;height:40px;border-radius:8px;"></div>
                    <div class="skel-block" style="width:48px;height:20px;border-radius:9999px;"></div>
                </div>
                <div class="skel-block" style="width:72px;height:36px;margin-bottom:8px;"></div>
                <div class="skel-block" style="width:120px;height:16px;"></div>
            </div>
        `).join('');
    }
    const courseRows = document.getElementById('courseRows');
    if (courseRows) {
        courseRows.innerHTML = Array.from({ length: 3 }).map(() => `
            <div style="padding:12px 4px;display:flex;justify-content:space-between;align-items:center;gap:12px;" aria-hidden="true">
                <div class="skel-block" style="width:48%;height:16px;"></div>
                <div class="skel-block" style="width:28%;height:12px;"></div>
                <div class="skel-block" style="width:40px;height:16px;"></div>
            </div>
        `).join('');
    }
    const insightsList = document.getElementById('insightsList');
    if (insightsList) {
        insightsList.innerHTML = Array.from({ length: 4 }).map(() => `
            <div class="insight-item" aria-hidden="true">
                <div class="skel-block" style="width:40px;height:40px;border-radius:6px;"></div>
                <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
                    <div class="skel-block" style="width:40%;height:12px;"></div>
                    <div class="skel-block" style="width:65%;height:16px;"></div>
                </div>
            </div>
        `).join('');
    }
}

/* ── Load real snapshot data ─────────────── */
async function loadSnapshot() {
    const [courses, assignments, students] = await Promise.all([
        window.TalentFlowData.getCourses(currentInstructorId),
        window.TalentFlowData.getAssignments(currentInstructorId),
        window.TalentFlowData.getStudentsForInstructor(currentInstructorId).catch(() => []),
    ]);

    const enrollCountByCourse = {};
    (students || []).forEach((s) => {
        (s.courseIds || []).forEach((cid) => { enrollCountByCourse[cid] = (enrollCountByCourse[cid] || 0) + 1; });
    });

    let submittedTotal = 0, gradedTotal = 0, passCount = 0, scoreSum = 0, scoreCount = 0;
    const byCourseTitle = {};
    (courses || []).forEach((c) => { byCourseTitle[c.title] = { sum: 0, count: 0, submitted: 0, graded: 0 }; });

    (assignments || []).forEach((a) => {
        const max = a.maxScore || 100;
        const bucket = byCourseTitle[a.course] || (byCourseTitle[a.course] = { sum: 0, count: 0, submitted: 0, graded: 0 });
        (a.submissions || []).forEach((s) => {
            if (!s.submittedAt) return;
            submittedTotal++;
            bucket.submitted++;
            if (s.score !== null && s.score !== undefined) {
                const pct = (s.score / max) * 100;
                gradedTotal++;
                scoreSum += pct;
                scoreCount++;
                if (pct >= 60) passCount++;
                bucket.sum += pct;
                bucket.count++;
                bucket.graded++;
            }
        });
    });

    const totalPossible = (assignments || []).reduce((sum, a) => sum + (a.status !== 'draft' ? (students || []).length : 0), 0);

    const courseRows = (courses || []).map((c, i) => {
        const b = byCourseTitle[c.title] || { sum: 0, count: 0 };
        return {
            name: c.title,
            enrolled: enrollCountByCourse[c.id] || 0,
            grade: b.count ? Math.round(b.sum / b.count) : 0,
            color: COURSE_COLORS[i % COURSE_COLORS.length],
        };
    }).sort((a, b) => b.enrolled - a.enrolled);

    SNAPSHOT = {
        students: (students || []).length,
        submissionRate: totalPossible ? Math.round((submittedTotal / totalPossible) * 100) : 0,
        enrolments: (students || []).reduce((sum, s) => sum + (s.courseIds || []).length, 0),
        assignmentsSubmitted: submittedTotal,
        gradingCompletion: submittedTotal ? Math.round((gradedTotal / submittedTotal) * 100) : 0,
        avgGrade: scoreCount ? Math.round(scoreSum / scoreCount) : 0,
        passRate: gradedTotal ? Math.round((passCount / gradedTotal) * 100) : 0,
        topCourse: courseRows[0]?.name || '—',
        courses: courseRows,
    };
}

/* ── Sparklines (Flat crisp line, no gradient fade) ─────────────────────────── */
function drawSparkline(canvas, value, color) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W   = canvas.offsetWidth  || canvas.width || 120;
    const H   = canvas.offsetHeight || canvas.height || 40;
    canvas.width  = W;
    canvas.height = H;
    ctx.clearRect(0, 0, W, H);

    const y = H / 2;
    ctx.beginPath();
    ctx.moveTo(2, y);
    ctx.lineTo(W - 2, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
}

/* ── Counter animation ───────────────────── */
function animateCounter(el, end, suffix = '', delay = 0) {
    if (!el) return;
    const dur = 500;
    setTimeout(() => {
        const t0 = performance.now();
        function step(now) {
            const p    = Math.min((now - t0) / dur, 1);
            const ease = 1 - Math.pow(1 - p, 3);
            let cur  = Math.round(end * ease);
            let txt  = cur >= 1000 ? cur.toLocaleString('en-US') : String(cur);
            if (suffix) txt += suffix;
            el.textContent = txt;
            if (p < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }, delay);
}

/* ── Stat cards ──────────────────────────── */
function metricValue(key) {
    switch (key) {
        case 'students':       return { value: SNAPSHOT.students, suffix: '' };
        case 'submissionRate': return { value: SNAPSHOT.submissionRate, suffix: '%' };
        case 'enrolments':     return { value: SNAPSHOT.enrolments, suffix: '' };
        case 'assignments':    return { value: SNAPSHOT.assignmentsSubmitted, suffix: '' };
        default:               return { value: 0, suffix: '' };
    }
}

function renderStatCards() {
    const container = document.getElementById('statCards');
    if (!container) return;

    container.innerHTML = METRICS.map((m, i) => `
        <div class="stat-card" style="--accent:${m.accent};--accent-l:${m.accentL};animation-delay:${i * 50}ms">
            <div class="card-top">
                <div class="card-icon">${m.icon}</div>
                <span class="card-badge neutral">Live</span>
            </div>
            <div class="card-value" id="cv-${m.key}">0</div>
            <div class="card-label">${m.label}</div>
            <div class="card-spark"><canvas id="cs-${m.key}" height="40"></canvas></div>
        </div>`).join('');

    METRICS.forEach((m, i) => {
        const { value, suffix } = metricValue(m.key);
        animateCounter(document.getElementById('cv-' + m.key), value, suffix, i * 50);
        setTimeout(() => {
            const canvas = document.getElementById('cs-' + m.key);
            if (canvas) drawSparkline(canvas, value, m.accent);
        }, 120 + i * 50);
    });
}

/* ── Trend chart ─────────────────────────── */
function renderTrendChart() {
    const canvas = document.getElementById('trendCanvas');
    if (!canvas || !canvas.parentElement) return;

    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr  = window.devicePixelRatio || 1;
    canvas.width  = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const W = rect.width, H = rect.height;

    const seriesLabels = ['Students', 'Submission rate', 'Enrolments', 'Assignments'];
    const seriesKeys   = ['students', 'submissionRate', 'enrolments', 'assignments'];

    const legend = document.getElementById('chartLegend');
    if (legend) {
        legend.innerHTML = seriesKeys.map((k, i) => `
            <div class="legend-item">
                <div class="legend-dot" style="background:${SPARK_COLORS[i]}"></div>
                ${seriesLabels[i]}
            </div>`).join('');
    }

    const isMobile = window.innerWidth <= 768;
    const padL = isMobile ? 20 : 30;
    const padR = isMobile ? 20 : 20;
    const padT = 14;
    const padB = isMobile ? 34 : 28;
    const cW = W - padL - padR, cH = H - padT - padB;

    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    [0, 0.25, 0.5, 0.75, 1].forEach((frac) => {
        const y = padT + frac * cH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(W - padR, y);
        ctx.stroke();
    });

    ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.fillText('Live metrics snapshot across courses', W / 2, H - 6);

    const maxVal = Math.max(1, ...seriesKeys.map((k) => metricValue(k).value));
    seriesKeys.forEach((k, i) => {
        const { value } = metricValue(k);
        const y = padT + cH - (value / maxVal) * cH;
        const x = padL + (i / (seriesKeys.length - 1)) * cW;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = SPARK_COLORS[i];
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
    });
}

/* ── Course performance table ────────────── */
function renderCourseTable() {
    const rows = SNAPSHOT.courses;
    const el   = document.getElementById('courseRows');
    if (!el) return;

    if (hasLoadError) {
        el.innerHTML = `
            <div class="state-box">
                <div class="state-icon error" aria-hidden="true">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/>
                    </svg>
                </div>
                <p class="state-title">Unable to load performance data</p>
                <p class="state-desc">Check your connection and retry to view course metrics.</p>
                <button class="btn-retry" type="button" onclick="bootPerformance()">Try again</button>
            </div>
        `;
        return;
    }

    if (!rows.length) {
        el.innerHTML = `
            <div class="state-box">
                <div class="state-icon" aria-hidden="true">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M6 20.25h12m-7.5-3v3m3-3v3m-10.125-3h17.25c.621 0 1.125-.504 1.125-1.125V4.875c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125Z"/>
                    </svg>
                </div>
                <p class="state-title">No course metrics yet</p>
                <p class="state-desc">Create and publish courses to track student enrollment and average grades.</p>
            </div>
        `;
        return;
    }

    el.innerHTML = rows.map((c, i) => `
        <div class="course-row" style="animation-delay:${i * 40}ms">
            <div style="min-width:0;">
                <div class="cr-name" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</div>
            </div>
            <div class="cr-enrolled">
                <strong>${c.enrolled.toLocaleString()}</strong>
                <span>enrolled</span>
            </div>
            <div class="cr-bar-wrap">
                <div class="cr-bar-bg">
                    <div class="cr-bar-fill"
                         data-pct="${c.grade}"
                         style="background:${c.color}"></div>
                </div>
                <span class="cr-pct">${c.grade}% avg</span>
            </div>
            <div class="cr-grade" style="color:${gradeColor(c.grade)}">${c.grade}%</div>
        </div>`).join('');

    requestAnimationFrame(() => {
        setTimeout(() => {
            el.querySelectorAll('.cr-bar-fill').forEach(bar => {
                bar.style.width = bar.dataset.pct + '%';
            });
        }, 80);
    });
}

function gradeColor(g) {
    if (g >= 85) return 'var(--text-success)';
    if (g >= 75) return 'var(--text-info)';
    if (g >= 65) return 'var(--text-warning)';
    return 'var(--text-error)';
}

/* ── Quick insights ──────────────────────── */
function renderInsights() {
    const items = [
        {
            iconBg: 'var(--surface-info-subtle)',
            iconColor: 'var(--icon-info)',
            svg: '<path d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0"/>',
            label: 'Top course',
            value: escapeHtml(SNAPSHOT.topCourse),
            sub: `${SNAPSHOT.courses[0]?.enrolled || 0} students enrolled`
        },
        {
            iconBg: 'var(--surface-accent-subtle)',
            iconColor: 'var(--icon-accent)',
            svg: '<path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"/>',
            label: 'Submission rate',
            value: `${SNAPSHOT.submissionRate}%`,
            sub: 'Of assigned work turned in'
        },
        {
            iconBg: 'var(--surface-success-subtle)',
            iconColor: 'var(--icon-success)',
            svg: '<path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
            label: 'Pass rate',
            value: `${SNAPSHOT.passRate}%`,
            sub: 'Work scoring 60% or higher'
        },
        {
            iconBg: 'var(--surface-warning-subtle)',
            iconColor: 'var(--icon-warning)',
            svg: '<path d="M16.862 4.487 18.549 2.8a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z"/>',
            label: 'Grading progress',
            value: `${SNAPSHOT.gradingCompletion}%`,
            sub: 'Submissions graded so far'
        },
    ];
    const list = document.getElementById('insightsList');
    if (!list) return;

    list.innerHTML = items.map((item, i) => `
        <div class="insight-item" style="animation-delay:${i * 40}ms">
            <div class="insight-icon" style="background:${item.iconBg};color:${item.iconColor}" aria-hidden="true">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${item.svg}</svg>
            </div>
            <div class="insight-body">
                <div class="insight-label">${item.label}</div>
                <div class="insight-value">${item.value}</div>
                <div class="insight-sub">${item.sub}</div>
            </div>
        </div>`).join('');
}

/* ── Engagement ring (flat color, no gradient) ───────────────── */
function renderEngagementRing() {
    const pct    = SNAPSHOT.gradingCompletion || 0;
    const canvas = document.getElementById('engagementRing');
    const pctEl  = document.getElementById('ringPct');
    if (!canvas || !pctEl) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width  = 128 * dpr;
    canvas.height = 128 * dpr;
    ctx.scale(dpr, dpr);

    const cx = 64, cy = 64, r = 46, lw = 10;
    const startAngle = -Math.PI / 2;
    const dur = 500;
    const t0  = performance.now();

    function draw(now) {
        const p = Math.min((now - t0) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        const endAngle = startAngle + (Math.PI * 2 * (pct / 100) * ease);

        ctx.clearRect(0, 0, 128, 128);

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth   = lw;
        ctx.stroke();

        if (pct > 0) {
            ctx.beginPath();
            ctx.arc(cx, cy, r, startAngle, endAngle);
            ctx.strokeStyle = '#2563EB';
            ctx.lineWidth   = lw;
            ctx.lineCap     = 'round';
            ctx.stroke();
        }

        pctEl.textContent = Math.round(pct * ease) + '%';

        if (p < 1) requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
}

function updatePeriodLabel(period) {
    const el = document.getElementById('trendPeriodLabel');
    if (el) el.textContent = period;
}

function updateAll(period) {
    renderStatCards();
    renderTrendChart();
    renderCourseTable();
    renderInsights();
    renderEngagementRing();
    updatePeriodLabel(period);
}

function initPeriodPills() {
    const pills = document.querySelectorAll('.period-pill');
    pills.forEach(pill => {
        pill.addEventListener('click', () => {
            if (pill.dataset.value === currentPeriod) return;
            pills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            currentPeriod = pill.dataset.value;
            updateAll(currentPeriod);
        });
    });
}

let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderTrendChart(), 200);
});

async function bootPerformance() {
    hasLoadError = false;
    renderLoadingStates();
    try {
        await loadSnapshot();
    } catch (err) {
        console.error('Loading performance data failed:', err);
        hasLoadError = true;
    }
    updateAll(currentPeriod);
}

window.bootPerformance = bootPerformance;

/* ── Boot ── */
document.addEventListener('DOMContentLoaded', async () => {
    applyProfileToNav();
    initPeriodPills();
    renderLoadingStates();

    const auth = await waitForTalentFlowAuth();
    if (!auth) return;

    let user;
    try {
        user = await auth.requireAuth();
    } catch (err) {
        console.error('Auth check failed:', err);
        return;
    }
    if (!user) return;
    currentInstructorId = user.uid;

    await bootPerformance();
});
