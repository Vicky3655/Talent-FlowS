/* ═══════════════════════════════════════════════════════════
   TALENT FLOW — Instructor Assignments
   instructor-assignments.js
═══════════════════════════════════════════════════════════ */

function waitForDependencies(timeoutMs = 8000) {
    if (window.TalentFlowAuth && window.TalentFlowData) {
        return Promise.resolve({ auth: window.TalentFlowAuth, data: window.TalentFlowData });
    }
    return new Promise((resolve) => {
        const start = Date.now();
        const timer = setInterval(() => {
            if (window.TalentFlowAuth && window.TalentFlowData) {
                clearInterval(timer);
                resolve({ auth: window.TalentFlowAuth, data: window.TalentFlowData });
            } else if (Date.now() - start > timeoutMs) {
                clearInterval(timer);
                resolve(null);
            }
        }, 50);
    });
}

/* ── Profile bridge ─────────────────────────────────────────── */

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

/* ── QUICK FEEDBACK TEMPLATES ─────────────────────────────── */

const QUICK_FEEDBACK = [
    'Great work overall.',
    'Well structured submission.',
    'Needs more detail.',
    'Please revise and resubmit.',
    'Outstanding effort.',
    'Missing key requirements.',
    'Excellent research depth.',
    'Review the rubric criteria.',
];

/* ── STATE ───────────────────────────────────────────────── */

let assignments = [];
let enrolledStudents = [];
let courseOptions = [];
let currentInstructorId = null;
let currentFilter = 'all';
let currentSearch = '';
let sortField = 'title';
let sortAsc   = true;
let activeGradeAssignmentId = null;
let hasLoadError = false;

/* ── LOADING / ERROR VIEW HELPERS ────────────────────────── */

function renderTableSkeleton() {
    const body = document.getElementById('tableBody');
    const wrap = document.getElementById('tableWrap');
    const empty = document.getElementById('emptyState');
    if (wrap) wrap.style.display = '';
    if (empty) empty.style.display = 'none';
    if (!body) return;

    body.innerHTML = Array.from({ length: 4 }).map(() => `
        <div class="skeleton-row" aria-hidden="true">
            <div style="display:flex;flex-direction:column;gap:8px;">
                <div class="skel-block" style="width:65%;height:16px;"></div>
                <div class="skel-block" style="width:40%;height:12px;"></div>
            </div>
            <div class="skel-due skel-block" style="width:88px;height:16px;"></div>
            <div class="skel-sub skel-block" style="width:84px;height:24px;border-radius:9999px;"></div>
            <div class="skel-status skel-block" style="width:72px;height:24px;border-radius:9999px;"></div>
            <div style="display:flex;gap:8px;">
                <div class="skel-block" style="width:56px;height:28px;border-radius:6px;"></div>
                <div class="skel-block" style="width:48px;height:28px;border-radius:6px;"></div>
            </div>
        </div>
    `).join('');
}

/* ── INITIALIZATION ──────────────────────────────────────── */

async function init() {
    applyProfileToNav();
    renderTableSkeleton();

    const deps = await waitForDependencies();
    if (!deps) {
        hasLoadError = true;
        showToast('Could not connect. Please refresh the page.', 'error');
        render();
        return;
    }

    let user;
    try {
        user = await deps.auth.requireAuth();
    } catch (err) {
        console.error('Auth check failed:', err);
        return;
    }
    if (!user) return;
    currentInstructorId = user.uid;

    await fetchAndRender();
}

async function fetchAndRender() {
    hasLoadError = false;
    renderTableSkeleton();
    try {
        const [loadedAssignments, courses, students] = await Promise.all([
            TalentFlowData.getAssignments(currentInstructorId),
            TalentFlowData.getCourses(currentInstructorId),
            TalentFlowData.getStudentsForInstructor(currentInstructorId).catch((err) => {
                console.error('Could not load enrolled students:', err);
                return [];
            }),
        ]);
        assignments = loadedAssignments;
        courseOptions = courses.map(c => ({ id: c.id, title: c.title }));
        enrolledStudents = students;
    } catch (err) {
        console.error('Loading assignments failed:', err);
        hasLoadError = true;
        showToast('Could not load assignments. Check your connection.', 'error');
    }

    populateCourseSelect();
    render();
}

function populateCourseSelect() {
    const sel = document.getElementById('f-course');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">Select a course</option>' +
        courseOptions.map(c => `<option value="${escapeHtml(c.title)}">${escapeHtml(c.title)}</option>`).join('');
    if (current && courseOptions.some(c => c.title === current)) sel.value = current;
}

/* ── HELPERS ─────────────────────────────────────────────── */

function offsetDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
}

function formatDate(str) {
    if (!str) return '—';
    const raw = String(str);
    const d = raw.includes('T') ? new Date(raw) : new Date(raw + 'T12:00:00');
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeExternalUrl(url) {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : '';
    } catch {
        return '';
    }
}

function extractFileLabel(url) {
    try {
        const pathname = decodeURIComponent(new URL(url).pathname);
        const rawName = pathname.split('/').pop() || '';
        const clean = rawName.replace(/^\d{10,}_/, '');
        if (pathname.includes('/assignment-submissions/') && clean) return `Open file: ${clean}`;
    } catch { /* fallback below */ }
    return url.replace(/^https?:\/\//, '');
}

function getStudent(id) {
    return enrolledStudents.find(s => s.id === id) || { id, name: 'Unknown Student', avatar: '' };
}

function studentAvatarSrc(student) {
    if (student.avatar) return student.avatar;
    return window.TalentFlowAuth?.initialsAvatar ? window.TalentFlowAuth.initialsAvatar(student.name || '?') : '';
}

function isScoreGraded(sub) {
    return Boolean(
        sub &&
        sub.score !== null &&
        sub.score !== undefined &&
        sub.score !== '' &&
        !Number.isNaN(Number(sub.score))
    );
}

function getSubText(sub) {
    return sub?.submissionText || sub?.text || '';
}

function getSubLink(sub) {
    return sub?.submissionLink || sub?.link || '';
}

function pendingCount(a) {
    return (a.submissions || []).filter(s => s.submittedAt && !isScoreGraded(s)).length;
}

function gradedCount(a) {
    return (a.submissions || []).filter(s => isScoreGraded(s)).length;
}

/* ── RENDER: SUMMARY CARDS ───────────────────────────────── */

function renderSummaryCards() {
    const total   = assignments.length;
    const pending = assignments.reduce((n, a) => n + pendingCount(a), 0);
    const graded  = assignments.reduce((n, a) => n + gradedCount(a), 0);

    const allGraded = assignments.flatMap(a => (a.submissions || []).filter(s => isScoreGraded(s)));
    const avg = allGraded.length
        ? Math.round(allGraded.reduce((sum, s) => sum + Number(s.score), 0) / allGraded.length)
        : null;

    animateNumber('statTotal',   total);
    animateNumber('statPending', pending);
    animateNumber('statGraded',  graded);
    document.getElementById('statAvg').textContent = avg !== null ? avg + '%' : '—';
}

function animateNumber(id, target) {
    const el = document.getElementById(id);
    if (!el) return;
    const start = parseInt(el.textContent, 10) || 0;
    const dur = 500;
    const t0  = performance.now();
    const step = now => {
        const p = Math.min((now - t0) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(start + (target - start) * ease);
        if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

/* ── RENDER: ASSIGNMENT TABLE ────────────────────────────── */

function renderTable() {
    const body = document.getElementById('tableBody');
    const wrap = document.getElementById('tableWrap');
    const empty = document.getElementById('emptyState');
    const emptyIcon = document.getElementById('emptyIcon');
    const emptyHeading = document.getElementById('emptyHeading');
    const emptyDesc = document.getElementById('emptyDesc');
    const emptyBtn = document.getElementById('emptyCreateBtn');

    if (hasLoadError) {
        body.innerHTML = '';
        wrap.style.display = 'none';
        empty.style.display = 'flex';
        emptyIcon.classList.add('error');
        emptyHeading.textContent = 'Unable to load assignments';
        emptyDesc.textContent = 'Check your connection and try loading your assignments again.';
        emptyBtn.textContent = 'Try again';
        emptyBtn.onclick = fetchAndRender;
        return;
    }

    emptyIcon.classList.remove('error');

    let list = assignments.filter(a => {
        const matchFilter = currentFilter === 'all' || a.status === currentFilter;
        const q = currentSearch.toLowerCase();
        const matchSearch = !q ||
            a.title.toLowerCase().includes(q) ||
            a.course.toLowerCase().includes(q) ||
            a.status.toLowerCase().includes(q);
        return matchFilter && matchSearch;
    });

    list.sort((a, b) => {
        let va = a[sortField] || '', vb = b[sortField] || '';
        if (sortField === 'dueDate') { va = new Date(va); vb = new Date(vb); }
        if (va < vb) return sortAsc ? -1 : 1;
        if (va > vb) return sortAsc ?  1 : -1;
        return 0;
    });

    if (!list.length) {
        body.innerHTML = '';
        wrap.style.display = 'none';
        empty.style.display = 'flex';
        if (assignments.length > 0) {
            emptyHeading.textContent = 'No matching assignments';
            emptyDesc.textContent = 'No assignments matched your current filter or search query.';
            emptyBtn.textContent = 'Clear filters';
            emptyBtn.onclick = () => {
                currentFilter = 'all';
                currentSearch = '';
                document.getElementById('searchInput').value = '';
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
                render();
            };
        } else {
            emptyHeading.textContent = 'No assignments found';
            emptyDesc.textContent = 'Create your first assignment to start tracking student submissions and grades.';
            emptyBtn.textContent = 'Create assignment';
            emptyBtn.onclick = openCreateModal;
        }
        return;
    }

    wrap.style.display = '';
    empty.style.display = 'none';

    body.innerHTML = list.map((a, i) => {
        const pending = pendingCount(a);
        const graded  = gradedCount(a);
        const total   = (a.submissions || []).filter(s => s.submittedAt).length;

        let subClass = 'no-subs', subText = 'No submissions';
        if (total > 0 && pending > 0) {
            subClass = 'has-pending';
            subText = `${pending} pending`;
        } else if (graded > 0 && pending === 0) {
            subClass = 'all-graded';
            subText = `${graded} graded`;
        } else if (total > 0) {
            subClass = 'has-pending';
            subText = `${total} submitted`;
        }

        return `
        <div class="assignment-row" style="animation-delay:${i * 35}ms" data-id="${a.id}">
            <div>
                <div class="row-title">${escapeHtml(a.title)}</div>
                <div class="row-course">${escapeHtml(a.course)}</div>
            </div>
            <div class="row-due">${formatDate(a.dueDate)}</div>
            <div class="row-sub">
                <span class="sub-count ${subClass}">${subText}</span>
            </div>
            <div class="row-status"><span class="status-badge ${a.status}">${capitalize(a.status)}</span></div>
            <div class="row-actions">
                <button class="action-btn grade" onclick="openGradeModal('${a.id}')">Grade</button>
                <button class="action-btn edit"  onclick="openEditModal('${a.id}')">Edit</button>
                <button class="action-btn delete" onclick="deleteAssignment('${a.id}')">Delete</button>
            </div>
        </div>`;
    }).join('');
}

function render() {
    renderSummaryCards();
    renderTable();
}

/* ── MODAL HELPERS ───────────────────────────────────────── */

function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

document.addEventListener('click', e => {
    const closeId = e.target.dataset.close;
    if (closeId) closeModal(closeId);

    if (e.target.classList.contains('modal')) {
        e.target.classList.remove('open');
    }
});

/* ── CREATE / EDIT MODAL ─────────────────────────────────── */

let editingId = null;

function clearCreateErrors() {
    ['f-title', 'f-course', 'f-dueDate'].forEach(id => {
        document.getElementById(id)?.classList.remove('input-error');
    });
}

function openCreateModal() {
    editingId = null;
    clearCreateErrors();
    document.getElementById('createModalTitle').textContent = 'Create assignment';
    document.getElementById('createSubmitBtn').textContent = 'Create assignment';
    document.getElementById('createForm').reset();
    populateCourseSelect();
    openModal('createModal');
}

function openEditModal(id) {
    const a = assignments.find(x => x.id === id);
    if (!a) return;
    editingId = id;
    clearCreateErrors();

    document.getElementById('createModalTitle').textContent = 'Edit assignment';
    document.getElementById('createSubmitBtn').textContent  = 'Save changes';

    populateCourseSelect();
    document.getElementById('f-title').value        = a.title;
    document.getElementById('f-course').value       = a.course;
    document.getElementById('f-instructions').value = a.instructions || '';
    document.getElementById('f-dueDate').value      = a.dueDate;
    document.getElementById('f-maxScore').value     = a.maxScore || 100;
    document.getElementById('f-status').value       = a.status;

    const radio = document.querySelector(`input[name="assignTo"][value="${a.assignTo || 'all'}"]`);
    if (radio) radio.checked = true;

    openModal('createModal');
}

document.getElementById('createForm').addEventListener('submit', async e => {
    e.preventDefault();
    const titleEl = document.getElementById('f-title');
    const courseEl = document.getElementById('f-course');
    const dueDateEl = document.getElementById('f-dueDate');

    const title = titleEl.value.trim();
    const course = courseEl.value;
    const dueDate = dueDateEl.value;

    titleEl.classList.toggle('input-error', !title);
    courseEl.classList.toggle('input-error', !course);
    dueDateEl.classList.toggle('input-error', !dueDate);

    if (!title || !course || !dueDate) {
        showToast('Please fill in Title, Course, and Due Date.', 'warning');
        return;
    }

    const deps = await waitForDependencies();
    if (!deps) {
        showToast('Still connecting. Please wait a moment and try again.', 'error');
        return;
    }

    if (!currentInstructorId) {
        try {
            const user = await deps.auth.requireAuth();
            if (user) currentInstructorId = user.uid;
        } catch (err) {
            console.error('Could not verify instructor session:', err);
        }
    }

    if (!currentInstructorId) {
        showToast('Your session expired. Please refresh and sign in again.', 'error');
        return;
    }

    const fd = new FormData(e.target);

    const assignmentData = {
        title,
        course,
        instructions: fd.get('instructions') || '',
        dueDate,
        maxScore:     parseInt(fd.get('maxScore'), 10) || 100,
        assignTo:     fd.get('assignTo') || 'all',
        status:       fd.get('status') || 'draft',
    };

    const submitBtn = document.getElementById('createSubmitBtn');
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';

    try {
        if (editingId) {
            await deps.data.saveAssignment(currentInstructorId, assignmentData, editingId);
            const a = assignments.find(x => x.id === editingId);
            if (a) Object.assign(a, assignmentData);
            showToast('Assignment updated.', 'success');
        } else {
            const newId = await deps.data.saveAssignment(currentInstructorId, {
                ...assignmentData,
                submissions: [],
            });
            assignments.unshift({ id: newId, instructorId: currentInstructorId, ...assignmentData, submissions: [] });
            showToast('Assignment created.', 'success');
        }
        render();
        closeModal('createModal');
        e.target.reset();
    } catch (err) {
        console.error('Saving assignment failed:', err);
        const detail = err?.message ? ` (${err.message})` : '';
        showToast(`Could not save${detail}`, 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
    }
});

/* ── DELETE ──────────────────────────────────────────────── */

async function deleteAssignment(id) {
    const a = assignments.find(x => x.id === id);
    if (!a) return;
    if (!confirm(`Delete "${a.title}"? This cannot be undone.`)) return;

    try {
        await TalentFlowData.deleteAssignmentDoc(id);
        assignments = assignments.filter(x => x.id !== id);
        render();
        showToast('Assignment deleted.', 'info');
    } catch (err) {
        console.error('Deleting assignment failed:', err);
        showToast('Could not delete. Please try again.', 'error');
    }
}

/* ── GRADE MODAL (submission list) ──────────────────────── */

function openGradeModal(id) {
    const a = assignments.find(x => x.id === id);
    if (!a) return;
    activeGradeAssignmentId = id;

    document.getElementById('gradeModalTitle').textContent = a.title;
    document.getElementById('gradeModalSub').textContent   = a.course + ' · Max score: ' + (a.maxScore || 100);

    const submitted = (a.submissions || []).filter(s => s.submittedAt).length;
    const pending   = pendingCount(a);
    document.getElementById('gmSubmitted').textContent = submitted + ' submitted';
    document.getElementById('gmPending').textContent   = pending + ' pending';

    const list = document.getElementById('submissionsList');

    const submittedStudents = (a.submissions || []).filter(s => s.submittedAt);
    const notSubmitted = enrolledStudents.filter(
        st => !(a.submissions || []).some(s => s.studentId === st.id && s.submittedAt)
    );

    let html = '';

    if (submittedStudents.length) {
        html += `<p class="sub-group-label">Submitted</p>`;
        html += submittedStudents.map(sub => {
            const student = getStudent(sub.studentId);
            const isGraded = isScoreGraded(sub);
            const safeUrl = safeExternalUrl(getSubLink(sub));
            const fileBtn = safeUrl
                ? `<a class="sub-file-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">View file</a>`
                : '';
            const scoreLabel = isGraded
                ? `<span class="sub-grade-display graded">${Number(sub.score)}/${a.maxScore || 100}</span>`
                : `<span class="sub-grade-display pending">Pending</span>`;
            const btn = isGraded
                ? `<button class="grade-action-btn re-grade" onclick="openSingleGrade('${a.id}','${sub.studentId}')">Update</button>`
                : `<button class="grade-action-btn give-grade" onclick="openSingleGrade('${a.id}','${sub.studentId}')">Grade</button>`;
            return `
            <div class="sub-row">
                <div class="sub-student">
                    <img class="sub-avatar" src="${studentAvatarSrc(student)}" alt="${escapeHtml(student.name)}">
                    <div>
                        <div class="sub-name">${escapeHtml(student.name)}</div>
                        <div class="sub-date">Submitted ${formatDate(sub.submittedAt)}${isGraded ? ' · Graded' : ''}</div>
                    </div>
                </div>
                <div class="sub-row-end">
                    ${fileBtn}
                    ${scoreLabel}
                    ${btn}
                </div>
            </div>`;
        }).join('');
    }

    if (notSubmitted.length) {
        html += `<p class="sub-group-label">Not submitted</p>`;
        html += notSubmitted.map(st => `
            <div class="sub-row not-submitted">
                <div class="sub-student">
                    <img class="sub-avatar" src="${studentAvatarSrc(st)}" alt="${escapeHtml(st.name)}">
                    <div>
                        <div class="sub-name">${escapeHtml(st.name)}</div>
                        <div class="sub-date">No submission yet</div>
                    </div>
                </div>
                <div class="sub-row-end">
                    <span class="sub-grade-display pending">—</span>
                    <button class="grade-action-btn re-grade" onclick="addManualSubmission('${a.id}','${st.id}')">Add manually</button>
                </div>
            </div>`).join('');
    }

    if (!html) {
        html = `<div class="empty-state" style="border:none;padding:32px 16px;">
            <h2>No enrolled students</h2>
            <p style="margin-bottom:0;">No students are enrolled in this course yet.</p>
        </div>`;
    }

    list.innerHTML = html;
    openModal('gradeModal');
}

async function addManualSubmission(aId, sId) {
    const a = assignments.find(x => x.id === aId);
    if (!a) return;
    let sub = a.submissions.find(s => s.studentId === sId);
    if (!sub) {
        sub = { studentId: sId, submittedAt: new Date().toISOString().split('T')[0], score: null, feedback: '',
                submissionText: '', submissionLink: '' };
        a.submissions.push(sub);
        try {
            await TalentFlowData.updateSubmissions(aId, a.submissions);
        } catch (err) {
            console.error('Saving manual submission failed:', err);
            showToast('Could not save. Try again.', 'error');
        }
    }
    openGradeModal(aId);
    openSingleGrade(aId, sId);
}

/* ── SINGLE GRADE MODAL ──────────────────────────────────── */

function openSingleGrade(aId, sId) {
    const a = assignments.find(x => x.id === aId);
    if (!a) return;
    const sub     = a.submissions.find(s => s.studentId === sId);
    const student = getStudent(sId);

    document.getElementById('sg-assignmentId').value = aId;
    document.getElementById('sg-studentId').value    = sId;
    document.getElementById('sg-maxDisplay').textContent = a.maxScore || 100;

    const scoreInput = document.getElementById('sg-score');
    scoreInput.classList.remove('input-error');
    scoreInput.max   = a.maxScore || 100;
    scoreInput.value = isScoreGraded(sub) ? Number(sub.score) : '';

    document.getElementById('sg-feedback').value = sub?.feedback || '';

    document.getElementById('sgHeader').innerHTML = `
        <img class="sgh-avatar" src="${studentAvatarSrc(student)}" alt="${escapeHtml(student.name)}">
        <div>
            <div class="sgh-name">${escapeHtml(student.name)}</div>
            <div class="sgh-course">${escapeHtml(a.title)} · ${escapeHtml(a.course)}</div>
        </div>`;

    const contentEl = document.getElementById('sgSubmissionContent');
    const linkEl    = document.getElementById('sgSubmissionLink');
    const linkLabel = document.getElementById('sgSubmissionLinkLabel');
    const mediaBox  = document.getElementById('sgMediaPreview');
    const subText   = getSubText(sub);
    const safeUrl   = safeExternalUrl(getSubLink(sub));

    if (subText) {
        contentEl.textContent = subText;
        contentEl.classList.remove('sp-empty');
    } else if (safeUrl) {
        contentEl.textContent = 'File / link submitted below (no additional note).';
        contentEl.classList.add('sp-empty');
    } else if (sub) {
        contentEl.textContent = 'No written submission on file. This entry was added manually by the instructor.';
        contentEl.classList.add('sp-empty');
    } else {
        contentEl.textContent = 'This student has not submitted anything yet.';
        contentEl.classList.add('sp-empty');
    }

    if (safeUrl) {
        linkEl.href = safeUrl;
        linkLabel.textContent = extractFileLabel(safeUrl);
        linkEl.hidden = false;

        if (mediaBox) {
            const lower = safeUrl.split('?')[0].toLowerCase();
            if (/\.(png|jpe?g|gif|webp)$/.test(lower)) {
                mediaBox.innerHTML = `<img class="sp-media-img" src="${escapeHtml(safeUrl)}" alt="Submitted image">`;
                mediaBox.hidden = false;
            } else if (/\.pdf$/.test(lower)) {
                mediaBox.innerHTML = `<iframe class="sp-media-pdf" src="${escapeHtml(safeUrl)}" title="Submitted PDF"></iframe>`;
                mediaBox.hidden = false;
            } else {
                mediaBox.innerHTML = '';
                mediaBox.hidden = true;
            }
        }
    } else {
        linkEl.hidden = true;
        if (mediaBox) {
            mediaBox.innerHTML = '';
            mediaBox.hidden = true;
        }
    }

    updateScoreBar();

    const chips = document.getElementById('qfChips');
    chips.innerHTML = QUICK_FEEDBACK.map(t =>
        `<button type="button" class="qf-chip" data-text="${escapeHtml(t)}">${escapeHtml(t)}</button>`
    ).join('');

    openModal('singleGradeModal');
}

function appendFeedback(text) {
    const ta = document.getElementById('sg-feedback');
    ta.value = ta.value ? ta.value + ' ' + text : text;
    ta.focus();
}

document.getElementById('qfChips').addEventListener('click', e => {
    const chip = e.target.closest('.qf-chip');
    if (!chip) return;
    appendFeedback(chip.dataset.text);
});

function updateScoreBar() {
    const scoreInput = document.getElementById('sg-score');
    const maxEl      = document.getElementById('sg-maxDisplay');
    const fill       = document.getElementById('sg-barFill');
    const pct        = document.getElementById('sg-pctLabel');

    const max  = parseInt(maxEl.textContent, 10) || 100;
    const val  = parseInt(scoreInput.value, 10);

    if (isNaN(val)) {
        fill.style.width = '0%';
        fill.style.background = 'var(--border-secondary)';
        pct.textContent = '—';
        return;
    }

    const p = Math.min(100, Math.max(0, Math.round((val / max) * 100)));
    fill.style.width = p + '%';
    pct.textContent  = p + '%';
    fill.style.background =
        p >= 80 ? 'var(--surface-success)' :
        p >= 60 ? 'var(--surface-info)' :
        p >= 40 ? 'var(--surface-warning)' : 'var(--surface-error)';
}

document.getElementById('sg-score').addEventListener('input', () => {
    document.getElementById('sg-score').classList.remove('input-error');
    updateScoreBar();
});

document.getElementById('gradeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const aId     = document.getElementById('sg-assignmentId').value;
    const sId     = document.getElementById('sg-studentId').value;
    const scoreInput = document.getElementById('sg-score');
    const scoreRaw = parseInt(scoreInput.value, 10);
    const feedback = document.getElementById('sg-feedback').value.trim();

    const a = assignments.find(x => x.id === aId);
    if (!a) return;

    const max = a.maxScore || 100;
    if (isNaN(scoreRaw) || scoreRaw < 0 || scoreRaw > max) {
        scoreInput.classList.add('input-error');
        showToast(`Score must be between 0 and ${max}.`, 'warning');
        return;
    }
    scoreInput.classList.remove('input-error');

    let sub = a.submissions.find(s => s.studentId === sId);
    if (!sub) {
        sub = { studentId: sId, submittedAt: offsetDate(0), score: null, feedback: '' };
        a.submissions.push(sub);
    }

    sub.score    = scoreRaw;
    sub.feedback = feedback;
    sub.gradedAt = new Date().toISOString();

    const submitBtn = e.target.querySelector('.submit-btn');
    if (submitBtn) submitBtn.disabled = true;

    try {
        await TalentFlowData.updateSubmissions(aId, a.submissions);
        render();
        closeModal('singleGradeModal');

        if (activeGradeAssignmentId === aId) {
            openGradeModal(aId);
        }

        const student = getStudent(sId);
        showToast(`Grade saved for ${student.name}: ${scoreRaw}/${max}`, 'success');
    } catch (err) {
        console.error('Saving grade failed:', err);
        showToast('Could not save this grade. Please try again.', 'error');
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
});

/* ── FILTERS ─────────────────────────────────────────────── */

document.getElementById('filterBtns').addEventListener('click', e => {
    const btn = e.target.closest('.filter-btn');
    if (!btn) return;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    render();
});

/* ── SEARCH ──────────────────────────────────────────────── */

document.getElementById('searchInput').addEventListener('input', e => {
    currentSearch = e.target.value.toLowerCase().trim();
    render();
});

/* ── SORT ────────────────────────────────────────────────── */

const SORT_FIELDS = ['title', 'course', 'dueDate', 'status'];
let sortIdx = 0;

document.getElementById('sortBtn').addEventListener('click', () => {
    if (sortField === SORT_FIELDS[sortIdx]) {
        sortAsc = !sortAsc;
    } else {
        sortField = SORT_FIELDS[sortIdx];
        sortAsc   = true;
    }
    sortIdx = (sortIdx + 1) % SORT_FIELDS.length;

    const labels = { title: 'Title', course: 'Course', dueDate: 'Due date', status: 'Status' };
    document.getElementById('sortLabel').textContent = 'Sort: ' + labels[sortField];
    document.getElementById('sortIcon').style.transform = sortAsc ? 'rotate(0deg)' : 'rotate(180deg)';
    render();
});

/* ── OPEN MODAL BUTTONS ──────────────────────────────────── */

document.getElementById('openCreateModal').addEventListener('click', openCreateModal);
document.getElementById('emptyCreateBtn').addEventListener('click', openCreateModal);

/* ── TOAST ───────────────────────────────────────────────── */

let toastTimer = null;
function showToast(msg, type = 'info') {
    const t = document.getElementById('toast');
    const msgEl = document.getElementById('toastMsg');
    if (!t || !msgEl) return;

    t.className = `toast ${type} show`;
    msgEl.textContent = msg;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ── GLOBAL EXPOSE (for inline onclick) ──────────────────── */

window.openGradeModal       = openGradeModal;
window.openEditModal        = openEditModal;
window.openSingleGrade      = openSingleGrade;
window.deleteAssignment     = deleteAssignment;
window.appendFeedback       = appendFeedback;
window.addManualSubmission  = addManualSubmission;

/* ── INIT ────────────────────────────────────────────────── */

init();



