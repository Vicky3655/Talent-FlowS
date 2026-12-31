/* --- START OF FILE student-dashboard.js --- */

/* ═══════════════════════════════════════════
   TALENT FLOW — Student Dashboard
   student-dashboard.js
═══════════════════════════════════════════ */

function waitForBackend(timeoutMs = 10000) {
    if (window.TalentFlowAuth && window.TalentFlowData) {
        return Promise.resolve({
            auth: window.TalentFlowAuth,
            data: window.TalentFlowData,
        });
    }
    return new Promise((resolve) => {
        const start = Date.now();
        const timer = setInterval(() => {
            if (window.TalentFlowAuth && window.TalentFlowData) {
                clearInterval(timer);
                resolve({
                    auth: window.TalentFlowAuth,
                    data: window.TalentFlowData,
                });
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

const STUDENT = {
    streak: 0,
};

let COURSES = [];
let currentStudentId = null;

const ASSIGNMENTS = {
    pending:   [],
    submitted: [],
    graded:    [],
};

const DEADLINES = [];

// ── LOADING SKELETONS & ERROR STATES ──────

function renderSkeletonList(container, rows = 3) {
    if (!container) return;
    container.innerHTML = Array.from({ length: rows }).map(() => `
        <div class="skeleton-row" aria-hidden="true">
            <div class="skel-block" style="width:40px;height:40px;border-radius:8px;flex-shrink:0;"></div>
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
                <div class="skel-block" style="width:62%;height:16px;"></div>
                <div class="skel-block" style="width:40%;height:12px;"></div>
            </div>
        </div>
    `).join('');
}

function renderLoadingStates() {
    renderSkeletonList(document.getElementById('coursesList'), 3);
    renderSkeletonList(document.getElementById('assignList'), 3);
    renderSkeletonList(document.getElementById('deadlineList'), 2);
}

function renderErrorState(container, title, desc) {
    if (!container) return;
    container.innerHTML = `
        <div class="empty-state">
            <div class="empty-icon-box error" aria-hidden="true">
                <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/>
                </svg>
            </div>
            <p class="empty-title">${escapeHtml(title)}</p>
            <p>${escapeHtml(desc)}</p>
            <button class="empty-link" type="button" onclick="window.bootStudentDashboard()">Try again</button>
        </div>
    `;
}

// ── HELPERS ───────────────────────────────

function animateNumber(el, target, suffix = '', duration = 500) {
    const start = performance.now();
    const step  = (now) => {
        const t    = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        el.textContent = Math.round(target * ease) + suffix;
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function drawSparkline(canvas, points, color = '#2563EB') {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (points.length < 2) return;

    const min   = Math.min(...points), max = Math.max(...points);
    const range = max - min || 1;
    const pad   = 4;
    const xs    = points.map((_, i) => pad + (i / (points.length - 1)) * (W - pad * 2));
    const ys    = points.map(v => H - pad - ((v - min) / range) * (H - pad * 2));

    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length; i++) {
        const cx = (xs[i - 1] + xs[i]) / 2;
        ctx.bezierCurveTo(cx, ys[i - 1], cx, ys[i], xs[i], ys[i]);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2;
    ctx.stroke();
}

function daysUntil(dateStr) {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const due = new Date(dateStr); due.setHours(0, 0, 0, 0);
    return Math.round((due - now) / 86400000);
}

// ── GOOGLE MEET / ZOOM DASHBOARD BANNER & SCHEDULE CARD ───

function isValidMeetingUrl(url) {
    return /^https:\/\/([a-z0-9-]+\.)?(zoom\.us|meet\.google\.com)\/\S+$/i.test(String(url || ''));
}

function isMeetingActive(n) {
    if (!n.scheduledAt) return true;
    const end = new Date(n.scheduledAt).getTime() + ((n.durationMinutes || 60) + 15) * 60000;
    return Date.now() <= end;
}

function formatCountdown(iso) {
    if (!iso) return 'Scheduled';
    const diffMs = new Date(iso).getTime() - Date.now();
    const mins = Math.round(diffMs / 60000);
    if (mins <= 0 && mins > -90) return 'Live / Starting';
    if (mins < 60) return `In ${Math.max(1, mins)}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `In ${hrs}h ${mins % 60}m`;
    const days = Math.round(hrs / 24);
    return days === 1 ? 'Tomorrow' : `In ${days} days`;
}

function renderMeetAlertTab(notifications) {
    const tab     = document.getElementById('meetAlertTab');
    const title   = document.getElementById('meetTabTitle');
    const meta    = document.getElementById('meetTabMeta');
    const join    = document.getElementById('meetTabJoin');
    const waiting = document.getElementById('meetTabWaiting');
    const redDot  = document.getElementById('meetRedDot');

    const schedList  = document.getElementById('meetScheduleList');
    const schedBadge = document.getElementById('meetScheduleCount');

    const prefs = window.TalentFlowStudentNotifications?.getNotificationPrefs?.();
    if (prefs && prefs.meetings === false) {
        if (tab) tab.style.display = 'none';
        if (schedBadge) schedBadge.textContent = '0';
        if (schedList) {
            schedList.innerHTML = '<div class="empty-state"><p class="empty-title">Meeting alerts turned off</p><p>Enable live meeting alerts in Settings to see sessions here.</p></div>';
        }
        return;
    }

    const upcoming = (notifications || [])
        .filter(n => n.type === 'meeting_scheduled' && isMeetingActive(n))
        .sort((a, b) => new Date(a.scheduledAt || a.createdAt) - new Date(b.scheduledAt || b.createdAt));

    if (schedBadge) schedBadge.textContent = String(upcoming.length);
    if (schedList) {
        if (!upcoming.length) {
            schedList.innerHTML = `
                <div class="empty-state">
                    <p class="empty-title">No scheduled meetings</p>
                    <p>When your instructor schedules a Google Meet, it will appear here before it starts.</p>
                </div>`;
        } else {
            schedList.innerHTML = upcoming.map(n => {
                const hasLink = isValidMeetingUrl(n.meetLink);
                const isZoom  = /zoom\.us/i.test(n.meetLink);
                const when    = n.scheduledAt
                    ? new Date(n.scheduledAt).toLocaleString(undefined, {
                        weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
                    })
                    : 'Scheduled';
                const countdown = formatCountdown(n.scheduledAt);
                const isLive    = countdown.startsWith('Live');

                return `
                <div class="ms-item${!n.read ? ' is-unread' : ''}">
                    <div class="ms-top">
                        <p class="ms-title">${escapeHtml(n.meetingTitle || n.message || 'Google Meet session')}</p>
                        <span class="ms-countdown${isLive ? ' live' : ''}">${escapeHtml(countdown)}</span>
                    </div>
                    <p class="ms-meta">${escapeHtml(n.courseTitle ? `${n.courseTitle} · ` : '')}${escapeHtml(when)}${n.durationMinutes ? ` · ${n.durationMinutes} min` : ''}</p>
                    ${n.meetingAgenda ? `<p class="ms-agenda">${escapeHtml(n.meetingAgenda)}</p>` : ''}
                    <div class="ms-footer">
                        <span class="ms-meta">Host: ${escapeHtml(n.instructorName || 'Instructor')}</span>
                        ${hasLink
                            ? `<a class="ms-join" href="${escapeHtml(n.meetLink)}" target="_blank" rel="noopener noreferrer">${isZoom ? 'Join Zoom' : 'Join Meet'}</a>`
                            : `<span class="ms-pending">Waiting for host link</span>`}
                    </div>
                </div>`;
            }).join('');
        }
    }

    if (!tab) return;
    if (!upcoming.length) {
        tab.style.display = 'none';
        return;
    }

    const next = upcoming[0];
    const hasLink = isValidMeetingUrl(next.meetLink);
    const isZoom = /zoom\.us/i.test(next.meetLink);
    const when = next.scheduledAt
        ? new Date(next.scheduledAt).toLocaleString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })
        : 'Starting soon';
    const countdown = formatCountdown(next.scheduledAt);
    const extra = upcoming.length > 1 ? ` · +${upcoming.length - 1} more` : '';

    title.textContent = next.meetingTitle || next.message || `Live session · ${next.courseTitle || 'Course'}`;
    meta.textContent  = `${next.courseTitle ? `${next.courseTitle} · ` : ''}${when}${next.durationMinutes ? ` · ${next.durationMinutes} min` : ''} · ${countdown}${extra}`;

    if (hasLink) {
        join.href = next.meetLink;
        join.textContent = isZoom ? 'Join Zoom' : 'Join Google Meet';
        join.hidden = false;
        if (waiting) waiting.hidden = true;
    } else {
        join.hidden = true;
        if (waiting) {
            waiting.textContent = 'Scheduled · Waiting for host link';
            waiting.hidden = false;
        }
    }

    if (redDot) {
        redDot.classList.toggle('is-read', Boolean(next.read));
    }

    join.onclick = () => {
        if (window.TalentFlowStudentNotifications && currentStudentId && !next.read) {
            window.TalentFlowStudentNotifications.markOneRead(currentStudentId, next.id);
            redDot?.classList.add('is-read');
        }
    };

    tab.style.display = 'flex';
}

async function refreshMeetAlertTab() {
    if (!window.TalentFlowStudentNotifications || !currentStudentId) return;
    try {
        const list = await window.TalentFlowStudentNotifications.getMyNotifications(currentStudentId, 20);
        renderMeetAlertTab(list);
    } catch (err) {
        console.error('Could not load scheduled meetings:', err);
    }
}

// ── LOAD REAL DATA ────────────────────────

async function loadAssignmentsAndDeadlines(dataApi) {
    const raw = await dataApi.getAssignmentsForStudent(currentStudentId);

    ASSIGNMENTS.pending = [];
    ASSIGNMENTS.submitted = [];
    ASSIGNMENTS.graded = [];
    DEADLINES.length = 0;

    let gradeSum = 0, gradeCount = 0;

    raw.forEach((a) => {
        const sub = a.submission;
        const max = a.maxScore || 100;
        const days = a.dueDate ? daysUntil(a.dueDate) : null;

        if (sub && sub.score !== null && sub.score !== undefined) {
            gradeSum += (sub.score / max) * 100;
            gradeCount++;
            ASSIGNMENTS.graded.push({
                title: a.title, course: a.course,
                grade: Math.round((sub.score / max) * 100) + '%',
                urgency: 'done', dueLabel: 'Graded',
            });
        } else if (sub && sub.submittedAt) {
            ASSIGNMENTS.submitted.push({
                title: a.title, course: a.course,
                urgency: 'done', dueLabel: 'Awaiting grading',
            });
        } else {
            const urgency = days === null ? 'normal' : days < 0 ? 'urgent' : days <= 2 ? 'urgent' : days <= 5 ? 'soon' : 'normal';
            const dueLabel = days === null ? 'No due date'
                : days < 0 ? `${Math.abs(days)}d overdue`
                : days === 0 ? 'Due today'
                : days === 1 ? 'Due tomorrow'
                : `Due in ${days}d`;
            ASSIGNMENTS.pending.push({ title: a.title, course: a.course, urgency, dueLabel });

            if (a.dueDate) {
                DEADLINES.push({ title: a.title, course: a.course, date: new Date(a.dueDate + 'T12:00:00') });
            }
        }
    });

    DEADLINES.sort((a, b) => a.date - b.date);

    return {
        avgGrade: gradeCount ? Math.round(gradeSum / gradeCount) : 0,
        gradedCount: ASSIGNMENTS.graded.length,
    };
}

let cachedBackend = null;

async function bootStudentDashboard() {
    renderLoadingStates();

    if (!cachedBackend) {
        cachedBackend = await waitForBackend();
    }
    if (!cachedBackend) {
        document.querySelectorAll('.qs-value').forEach(el => { el.textContent = '—'; });
        renderErrorState(document.getElementById('coursesList'), 'Unable to connect', 'Please refresh the page.');
        renderErrorState(document.getElementById('assignList'), 'Unable to connect', 'Please refresh the page.');
        renderErrorState(document.getElementById('deadlineList'), 'Unable to connect', 'Please refresh the page.');
        return;
    }

    const { auth, data } = cachedBackend;

    let user = null;
    let profile = {};
    try {
        user = await auth.requireAuth();
        try { profile = (await auth.loadProfile(user.uid)) || {}; }
        catch (err) { console.error('Profile read failed (using basic account info):', err); }

        const displayName = profile.fullName || user.displayName
            || (user.email ? user.email.split('@')[0] : 'Student');
        const wbName = document.querySelector('.wb-name');
        if (wbName) wbName.textContent = displayName;
    } catch (err) {
        console.error('Could not resolve signed-in user for welcome banner:', err);
        return;
    }
    if (!user) return;
    currentStudentId = user.uid;

    refreshMeetAlertTab();

    let coursesError = false;
    try {
        const enrollments = await auth.listMyEnrollments();
        COURSES = enrollments.map((e) => ({
            title:      e.courseTitle,
            thumb:      e.thumb,
            progress:   e.progress || 0,
            lessons:    e.lessons || 0,
            completed:  e.completedLessons || 0,
            instructor: e.instructorName || '',
        }));
    } catch (err) {
        console.error('Could not load enrollments:', err);
        coursesError = true;
    }
    setStat('Enrolled courses', COURSES.length);

    let avgGrade = 0, gradedCount = 0, assignError = false;
    try {
        const result = await loadAssignmentsAndDeadlines(data);
        avgGrade = result.avgGrade;
        gradedCount = result.gradedCount;
    } catch (err) {
        console.error('Could not load assignments:', err);
        assignError = true;
    }
    setStat('Assignments done', gradedCount);
    setStat('Assignments pending', ASSIGNMENTS.pending.length);
    setStat('Average grade', avgGrade, '%');

    animateStreak();
    initQuickStats();

    if (coursesError) {
        renderErrorState(document.getElementById('coursesList'), 'Unable to load courses', 'Check your connection and try again.');
    } else {
        renderCourses();
    }

    if (assignError) {
        renderErrorState(document.getElementById('assignList'), 'Unable to load assignments', 'Check your connection and try again.');
        renderErrorState(document.getElementById('deadlineList'), 'Unable to load deadlines', 'Check your connection and try again.');
    } else {
        renderAssignments(currentTab);
        renderDeadlines();
    }
}

window.bootStudentDashboard = bootStudentDashboard;

// ── INIT ──────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
    setGreeting();
    initAssignTabs();
    initCourseNavigation();
    initModal();
    initNav();
    initWelcomeDismiss();

    window.addEventListener('tf:student-notification', async (e) => {
        const items = (e.detail && e.detail.items) || [];
        renderMeetAlertTab(items);

        if (currentStudentId && cachedBackend && items.some(n => n.type === 'assignment_created')) {
            try {
                const result = await loadAssignmentsAndDeadlines(cachedBackend.data);
                setStat('Assignments done', result.gradedCount);
                setStat('Assignments pending', ASSIGNMENTS.pending.length);
                setStat('Average grade', result.avgGrade, '%');
                initQuickStats();
                renderAssignments(currentTab);
                renderDeadlines();
            } catch (err) {
                console.error('Live assignment update failed:', err);
            }
        }
    });

    window.addEventListener('tf-settings-updated', refreshMeetAlertTab);
    window.addEventListener('storage', (e) => {
        if (e.key === 'tf_student_notif_prefs' || e.key === 'talentFlowSettings') {
            refreshMeetAlertTab();
        }
    });

    await bootStudentDashboard();
});

function setStat(label, value, suffix = '') {
    document.querySelectorAll('.qs-card').forEach((card) => {
        const lbl = card.querySelector('.qs-label');
        if (lbl && lbl.textContent.trim() === label) {
            const valEl = card.querySelector('.qs-value');
            if (valEl) {
                valEl.dataset.target = String(value);
                if (suffix) valEl.dataset.suffix = suffix;
            }
        }
    });
}

// ── GREETING ──────────────────────────────

function setGreeting() {
    const h  = new Date().getHours();
    const el = document.getElementById('greeting');
    if (!el) return;
    if (h < 12) el.textContent = 'Good morning';
    else if (h < 17) el.textContent = 'Good afternoon';
    else el.textContent = 'Good evening';
}

// ── STREAK ────────────────────────────────

function animateStreak() {
    const el = document.getElementById('streakCount');
    if (!el) return;
    animateNumber(el, STUDENT.streak, '', 500);
}

// ── QUICK STATS ───────────────────────────

function initQuickStats() {
    document.querySelectorAll('.qs-card').forEach(card => {
        const valEl  = card.querySelector('.qs-value');
        const target = parseInt(valEl.dataset.target, 10) || 0;
        const suffix = valEl.dataset.suffix || '';
        animateNumber(valEl, target, suffix, 500);

        const canvas = card.querySelector('.qs-spark');
        if (canvas) {
            drawSparkline(canvas, Array(5).fill(target || 0.1), '#2563EB');
        }
    });
}

// ── COURSES ───────────────────────────────

function renderCourses() {
    const list = document.getElementById('coursesList');
    if (!list) return;

    if (COURSES.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon-box" aria-hidden="true">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"/>
                    </svg>
                </div>
                <p class="empty-title">No active courses yet</p>
                <p>Browse available courses to begin learning.</p>
                <a class="empty-link" href="courses.html">Browse courses</a>
            </div>`;
        return;
    }

    list.innerHTML = COURSES.map((c, i) => `
        <div class="course-row" role="link" tabindex="0" data-course-title="${escapeHtml(c.title)}" style="animation-delay:${i * 45}ms">
            <img class="cr-thumb" src="${escapeHtml(c.thumb)}" alt="${escapeHtml(c.title)}">
            <div class="cr-info">
                <div class="cr-top">
                    <p class="cr-title">${escapeHtml(c.title)}</p>
                    <span class="cr-pct">${c.progress}%</span>
                </div>
                <p class="cr-meta">${escapeHtml(c.instructor || 'Instructor')} · ${c.completed}/${c.lessons} lessons</p>
                <div class="cr-progress-bar">
                    <div class="cr-progress-fill" data-progress="${c.progress}"></div>
                </div>
            </div>
        </div>
    `).join('');

    requestAnimationFrame(() => {
        setTimeout(() => {
            document.querySelectorAll('.cr-progress-fill').forEach(bar => {
                bar.style.width = bar.dataset.progress + '%';
            });
        }, 120);
    });
}

function initCourseNavigation() {
    const list = document.getElementById('coursesList');
    if (!list) return;

    const goToCourse = (row) => {
        if (!row) return;
        window.location.href = 'courses.html';
    };

    list.addEventListener('click', (e) => {
        const row = e.target.closest('.course-row');
        if (row) goToCourse(row);
    });

    list.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const row = e.target.closest('.course-row');
        if (row) {
            e.preventDefault();
            goToCourse(row);
        }
    });
}

// ── ASSIGNMENTS ───────────────────────────

let currentTab = 'pending';

function renderAssignments(tab) {
    const list  = document.getElementById('assignList');
    if (!list) return;
    const items = ASSIGNMENTS[tab];

    if (!items || items.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon-box" aria-hidden="true">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
                    </svg>
                </div>
                <p class="empty-title">Nothing here</p>
                <p>You are all caught up in this view.</p>
            </div>`;
        return;
    }

    list.innerHTML = items.map((a, i) => {
        const actionBtn = tab === 'pending'
            ? `<button class="ai-action-btn" type="button" data-title="${escapeHtml(a.title)}" data-course="${escapeHtml(a.course)}">Submit</button>`
            : '';
        const gradeTag = a.grade ? `<span class="ai-grade">${escapeHtml(a.grade)}</span>` : '';
        return `
            <div class="assign-item" style="animation-delay:${i * 40}ms">
                <div class="ai-status-dot ${tab === 'pending' ? 'pending' : tab === 'submitted' ? 'submitted' : 'graded'}" aria-hidden="true"></div>
                <div class="ai-body">
                    <p class="ai-title">${escapeHtml(a.title)}</p>
                    <p class="ai-course">${escapeHtml(a.course)}</p>
                    <div class="ai-footer">
                        <span class="ai-due ${a.urgency}">${escapeHtml(a.dueLabel)}</span>
                        ${gradeTag}
                        ${actionBtn}
                    </div>
                </div>
            </div>`;
    }).join('');
}

function initAssignTabs() {
    const tabs = document.querySelectorAll('.tab-pill');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentTab = tab.dataset.tab;
            renderAssignments(currentTab);
        });
    });

    const assignList = document.getElementById('assignList');
    assignList?.addEventListener('click', (e) => {
        const btn = e.target.closest('.ai-action-btn');
        if (!btn) return;
        openSubmitModal(btn.dataset.title, btn.dataset.course);
    });
}

// ── DEADLINES ─────────────────────────────

function renderDeadlines() {
    const list  = document.getElementById('deadlineList');
    const badge = document.getElementById('deadlineCount');
    if (!list) return;
    const now   = new Date();

    if (badge) badge.textContent = DEADLINES.length;

    if (!DEADLINES.length) {
        list.innerHTML = `
            <div class="empty-state">
                <p class="empty-title">No upcoming deadlines</p>
                <p>New assignment due dates will appear here.</p>
            </div>`;
        return;
    }

    const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    list.innerHTML = DEADLINES.map((d, i) => {
        const daysLeft = Math.ceil((d.date - now) / 86400000);
        const urgency  = daysLeft <= 3 ? 'urgent' : daysLeft <= 7 ? 'soon' : 'normal';
        const label    = daysLeft === 1 ? 'Tomorrow' : daysLeft <= 0 ? 'Overdue' : `${daysLeft}d left`;
        return `
            <div class="dl-item" style="animation-delay:${i * 45}ms">
                <div class="dl-date-box ${urgency}">
                    <span class="dl-day">${d.date.getDate()}</span>
                    <span class="dl-month">${MONTHS[d.date.getMonth()]}</span>
                </div>
                <div class="dl-info">
                    <p class="dl-title">${escapeHtml(d.title)}</p>
                    <p class="dl-course">${escapeHtml(d.course)}</p>
                </div>
                <span class="dl-days-left ${urgency}">${label}</span>
            </div>`;
    }).join('');
}

// ── MODAL ─────────────────────────────────

let currentAssignment = null;

function openSubmitModal(title, course) {
    currentAssignment = { title, course };
    document.getElementById('modalTitle').textContent  = 'Submit: ' + title;
    document.getElementById('modalCourse').textContent = course;
    document.getElementById('submitLink').value = '';
    document.getElementById('submitNote').value = '';
    document.getElementById('submitModal').classList.add('open');
}
window.openSubmitModal = openSubmitModal;

function initModal() {
    const modal      = document.getElementById('submitModal');
    const closeBtn   = document.getElementById('closeModal');
    const confirmBtn = document.getElementById('confirmSubmit');

    closeBtn.addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && modal.classList.contains('open')) modal.classList.remove('open');
    });

    confirmBtn.addEventListener('click', async () => {
        if (!currentAssignment) return;
        modal.classList.remove('open');
        showToast('Opening your assignments so you can attach your work.');
        setTimeout(() => { window.location.href = 'assignment.html'; }, 700);
    });
}

// ── TOAST ─────────────────────────────────

function showToast(msg) {
    const t = document.createElement('div');
    t.className = 'dash-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => {
        t.style.opacity = '0';
        setTimeout(() => t.remove(), 300);
    }, 3000);
}

// ── NAV ───────────────────────────────────

function initNav() {
    const avatarBtn = document.getElementById('avatarBtn');
    const popup     = document.getElementById('profilePopup');
    if (avatarBtn && popup) {
        avatarBtn.addEventListener('click', e => {
            e.stopPropagation();
            popup.classList.toggle('open');
        });
        avatarBtn.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                popup.classList.toggle('open');
            }
        });
        document.addEventListener('click', () => popup.classList.remove('open'));
    }

    const hamburger = document.getElementById('hamburgerBtn');
    const sidebar   = document.getElementById('sidebar');
    const overlay   = document.getElementById('sidebarOverlay');

    if (hamburger && sidebar && overlay) {
        hamburger.addEventListener('click', () => {
            sidebar.classList.add('mobile-open');
            overlay.style.display = 'block';
        });
        overlay.addEventListener('click', () => {
            sidebar.classList.remove('mobile-open');
            overlay.style.display = 'none';
        });
    }
}

// ── WELCOME BANNER DISMISS ────────────────

function initWelcomeDismiss() {
    const btn    = document.getElementById('dismissBanner');
    const banner = document.getElementById('welcomeBanner');
    if (!btn || !banner) return;
    btn.addEventListener('click', () => {
        banner.style.transition    = 'opacity 300ms cubic-bezier(0.22, 1, 0.36, 1), transform 300ms cubic-bezier(0.22, 1, 0.36, 1)';
        banner.style.opacity       = '0';
        banner.style.transform     = 'translateY(-8px)';
        setTimeout(() => banner.remove(), 320);
    });
}
