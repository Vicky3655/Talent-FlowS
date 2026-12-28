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

/* ── STATE ── */
let ASSIGNMENTS = [];
let currentStudentId = null;
let notifications = [];
let activeFilter  = 'all';
let activeSearch  = '';
let currentSubmitId = null;
let pendingSubmissionFile = null;
let hasLoadError = false;

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

/* ── Helpers ── */
function daysUntil(dateStr) {
    const now  = new Date();
    now.setHours(0, 0, 0, 0);
    const due  = new Date(dateStr);
    due.setHours(0, 0, 0, 0);
    return Math.round((due - now) / 86400000);
}

function formatDate(dateStr) {
    return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(isoStr) {
    return new Date(isoStr).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function gradeLabel(score) {
    if (score >= 90) return 'Outstanding';
    if (score >= 75) return 'Distinction';
    if (score >= 60) return 'Merit';
    if (score >= 50) return 'Pass';
    return 'Needs improvement';
}

function dueUrgency(days) {
    if (days < 0) return 'late';
    if (days <= 2) return 'urgent';
    if (days <= 5) return 'soon';
    return 'normal';
}

function toUiAssignment(a) {
    const sub = a.submission;
    const max = a.maxScore || 100;
    let status;
    if (sub && sub.score !== null && sub.score !== undefined) status = 'graded';
    else if (sub && sub.submittedAt) status = 'submitted';
    else if (a.dueDate && daysUntil(a.dueDate) < 0) status = 'late';
    else status = 'pending';

    return {
        id: a.id,
        instructorId: a.instructorId,
        title: a.title,
        course: a.course,
        dueDate: a.dueDate,
        status,
        grade: (sub && sub.score !== null && sub.score !== undefined) ? Math.round((sub.score / max) * 100) : null,
        feedback: sub?.feedback || null,
        submittedAt: sub?.submittedAt || null,
        gradedAt: sub?.gradedAt || null,
        submissionLink: sub?.submissionLink || '',
        submissionText: sub?.submissionText || '',
        maxScore: max,
    };
}

function renderLoadingSkeleton() {
    const grid  = document.getElementById('assignmentsGrid');
    const empty = document.getElementById('emptyState');
    if (empty) empty.style.display = 'none';
    if (!grid) return;

    grid.innerHTML = Array.from({ length: 3 }).map(() => `
        <div class="skeleton-card" aria-hidden="true">
            <div style="display:flex;justify-content:space-between;gap:12px;">
                <div class="skel-block" style="width:65%;height:20px;"></div>
                <div class="skel-block" style="width:72px;height:20px;border-radius:9999px;"></div>
            </div>
            <div style="display:flex;gap:12px;">
                <div class="skel-block" style="width:120px;height:14px;"></div>
                <div class="skel-block" style="width:88px;height:14px;"></div>
            </div>
            <div class="skel-block" style="width:100%;height:36px;border-radius:8px;"></div>
        </div>
    `).join('');
}

async function loadAssignments() {
    const raw = await TalentFlowData.getAssignmentsForStudent(currentStudentId);
    ASSIGNMENTS = raw.map(toUiAssignment);
}

async function fetchAndRender() {
    hasLoadError = false;
    renderLoadingSkeleton();
    try {
        await loadAssignments();
    } catch (err) {
        console.error('Loading assignments failed:', err);
        hasLoadError = true;
        showToast('Could not load your assignments. Check your connection.', 'error');
    }
    updateChips();
    renderCards();
}

/* ── Render assignment cards ── */
function renderCards() {
    const grid         = document.getElementById('assignmentsGrid');
    const empty        = document.getElementById('emptyState');
    const emptyIconBox = document.getElementById('emptyIconBox');
    const emptyHeading = document.getElementById('emptyHeading');
    const emptyDesc    = document.getElementById('emptyDesc');
    const emptyBtn     = document.getElementById('emptyActionBtn');

    if (hasLoadError) {
        grid.innerHTML = '';
        empty.style.display = 'flex';
        emptyIconBox?.classList.add('error');
        if (emptyHeading) emptyHeading.textContent = 'Unable to load assignments';
        if (emptyDesc)    emptyDesc.textContent    = 'Check your connection and try loading your assignments again.';
        if (emptyBtn) {
            emptyBtn.style.display = 'inline-flex';
            emptyBtn.textContent = 'Try again';
            emptyBtn.onclick = fetchAndRender;
        }
        return;
    }

    emptyIconBox?.classList.remove('error');

    const filtered = ASSIGNMENTS.filter(a => {
        const matchFilter = activeFilter === 'all' || a.status === activeFilter;
        const matchSearch = a.title.toLowerCase().includes(activeSearch.toLowerCase()) ||
                            a.course.toLowerCase().includes(activeSearch.toLowerCase());
        return matchFilter && matchSearch;
    });

    grid.innerHTML = '';

    if (filtered.length === 0) {
        empty.style.display = 'flex';
        if (ASSIGNMENTS.length > 0) {
            if (emptyHeading) emptyHeading.textContent = 'No matching assignments';
            if (emptyDesc)    emptyDesc.textContent    = 'No assignments match your current filter or search query.';
            if (emptyBtn) {
                emptyBtn.style.display = 'inline-flex';
                emptyBtn.textContent = 'Show all assignments';
                emptyBtn.onclick = () => {
                    activeSearch = '';
                    document.getElementById('searchInput').value = '';
                    setFilter('all');
                };
            }
        } else {
            if (emptyHeading) emptyHeading.textContent = 'No assignments yet';
            if (emptyDesc)    emptyDesc.textContent    = 'Assignments from your enrolled courses will appear here once published.';
            if (emptyBtn)     emptyBtn.style.display   = 'none';
        }
        return;
    }
    empty.style.display = 'none';

    filtered.forEach((a, idx) => {
        const card = buildCard(a, idx);
        grid.appendChild(card);
    });

    requestAnimationFrame(() => {
        document.querySelectorAll('.grade-bar-fill[data-pct]').forEach(el => {
            el.style.width = el.dataset.pct + '%';
        });
    });
}

function buildCard(a, idx) {
    const days = daysUntil(a.dueDate);
    const urgency = dueUrgency(days);

    const card = document.createElement('div');
    card.className = `asgn-card status-${a.status}`;
    card.style.animationDelay = `${idx * 45}ms`;

    const statusLabels = { pending: 'Pending', submitted: 'Submitted', graded: 'Graded', late: 'Late' };

    let topHTML = `
        <div class="card-top">
            <p class="card-title">${escapeHtml(a.title)}</p>
            <span class="status-badge ${a.status}">${statusLabels[a.status]}</span>
        </div>`;

    let dueText = '';
    if (a.status === 'pending' || a.status === 'late') {
        if (days < 0) dueText = `${Math.abs(days)}d overdue`;
        else if (days === 0) dueText = 'Due today';
        else if (days === 1) dueText = 'Due tomorrow';
        else dueText = `Due in ${days}d`;
    } else {
        dueText = `Due ${formatDate(a.dueDate)}`;
    }

    const urgencyClass = (a.status === 'pending' || a.status === 'late') ? ` ${urgency}` : '';

    topHTML += `
        <div class="card-meta">
            <div class="meta-item">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"/>
                </svg>
                <strong>${escapeHtml(a.course)}</strong>
            </div>
            <div class="meta-item${urgencyClass}">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
                </svg>
                <strong>${escapeHtml(dueText)}</strong>
            </div>
        </div>`;

    if (a.status === 'graded') {
        topHTML += `
            <div class="card-grade">
                <div class="grade-score">${a.grade}<span>/100</span></div>
                <div class="grade-bar-wrap">
                    <p class="grade-bar-label">${gradeLabel(a.grade)}</p>
                    <div class="grade-bar-bg">
                        <div class="grade-bar-fill" data-pct="${a.grade}" style="width:0"></div>
                    </div>
                </div>
            </div>`;
    } else if (a.status === 'submitted') {
        topHTML += `
            <div class="card-submitted">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
                </svg>
                <span>Submitted ${formatDateTime(a.submittedAt)} · awaiting grading</span>
            </div>`;
    }

    let footerHTML = '<div class="card-footer">';

    if (a.status === 'pending' || a.status === 'late') {
        footerHTML += `
            <button class="btn-submit" data-id="${a.id}">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"/>
                </svg>
                Submit
            </button>`;
    } else if (a.status === 'submitted') {
        footerHTML += `
            <button class="btn-resubmit" data-id="${a.id}">Resubmit</button>`;
    } else if (a.status === 'graded') {
        footerHTML += `
            <button class="btn-view-grade" data-id="${a.id}">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"/>
                </svg>
                View grade
            </button>`;
    }

    footerHTML += '</div>';

    card.innerHTML = topHTML + footerHTML;

    const submitBtn    = card.querySelector('.btn-submit');
    const resubmitBtn  = card.querySelector('.btn-resubmit');
    const viewGradeBtn = card.querySelector('.btn-view-grade');

    if (submitBtn)    submitBtn.addEventListener('click',    () => openSubmitModal(a.id));
    if (resubmitBtn)  resubmitBtn.addEventListener('click',  () => openSubmitModal(a.id));
    if (viewGradeBtn) viewGradeBtn.addEventListener('click', () => openGradeModal(a.id));

    return card;
}

/* ── Update summary chips ── */
function updateChips() {
    document.getElementById('chipPendingCount').textContent   = ASSIGNMENTS.filter(a => a.status === 'pending' || a.status === 'late').length;
    document.getElementById('chipSubmittedCount').textContent = ASSIGNMENTS.filter(a => a.status === 'submitted').length;
    document.getElementById('chipGradedCount').textContent    = ASSIGNMENTS.filter(a => a.status === 'graded').length;
}

/* ── File staging helpers ── */
function stageSubmissionFile(file) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
        showToast('File exceeds 50 MB limit. Upload a smaller file or paste a Google Drive link.', 'warning');
        return;
    }
    pendingSubmissionFile = file;
    document.getElementById('selectedFileName').textContent = file.name;
    document.getElementById('selectedFileSize').textContent = formatFileSize(file.size);
    document.getElementById('selectedFileChip').hidden = false;
}

function clearStagedSubmissionFile() {
    pendingSubmissionFile = null;
    const input = document.getElementById('submitFileInput');
    if (input) input.value = '';
    const chip = document.getElementById('selectedFileChip');
    if (chip) chip.hidden = true;
}

function setupSubmissionFileDrop() {
    const drop  = document.getElementById('submitFileDrop');
    const input = document.getElementById('submitFileInput');
    const rmBtn = document.getElementById('removeSelectedFile');
    if (!drop || !input) return;

    drop.addEventListener('click', () => input.click());
    drop.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('drag-over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'));
    drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('drag-over');
        if (e.dataTransfer.files?.[0]) stageSubmissionFile(e.dataTransfer.files[0]);
    });
    input.addEventListener('change', () => {
        if (input.files?.[0]) stageSubmissionFile(input.files[0]);
    });
    if (rmBtn) rmBtn.addEventListener('click', clearStagedSubmissionFile);
}

/* ── Submit modal ── */
function openSubmitModal(id) {
    const a = ASSIGNMENTS.find(a => a.id === id);
    if (!a) return;
    currentSubmitId = id;
    clearStagedSubmissionFile();

    document.getElementById('submitModalTitle').textContent = a.title;
    document.getElementById('submitModalCourse').textContent = a.course;
    const days = daysUntil(a.dueDate);
    let dueText = `Due ${formatDate(a.dueDate)}`;
    if (days < 0) dueText += ` (${Math.abs(days)} day${Math.abs(days) !== 1 ? 's' : ''} overdue)`;
    else if (days === 0) dueText += ' (Due today)';
    document.getElementById('submitModalDue').textContent = dueText;

    document.getElementById('submitLink').value = a.submissionLink || '';
    document.getElementById('submitNote').value = a.submissionText || '';

    document.getElementById('submitModal').classList.add('open');
}

function closeSubmitModal() {
    document.getElementById('submitModal').classList.remove('open');
    clearStagedSubmissionFile();
    currentSubmitId = null;
}

function notifyInstructorOfSubmission(assignment) {
    if (!window.TalentFlowNotifications || !assignment.instructorId) return;
    const student = TalentFlowNotifications.resolveStudentIdentity();
    TalentFlowNotifications.notifySubmission({
        instructorId: assignment.instructorId,
        studentId: student.id,
        studentName: student.name,
        studentAvatar: student.avatar,
        courseTitle: assignment.course,
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
    });
}

/* ── Confirm submission ── */
async function handleSubmit() {
    let link   = document.getElementById('submitLink').value.trim();
    const note = document.getElementById('submitNote').value.trim();

    if (!pendingSubmissionFile && !link && !note) {
        showToast('Upload a file, add a link, or write a note before submitting.', 'warning');
        return;
    }

    const a = ASSIGNMENTS.find(a => a.id === currentSubmitId);
    if (!a) return;

    const confirmBtn = document.getElementById('confirmSubmit');
    const originalHtml = confirmBtn.innerHTML;
    confirmBtn.disabled = true;

    try {
        if (pendingSubmissionFile) {
            confirmBtn.textContent = 'Uploading file...';
            link = await TalentFlowData.uploadAssignmentFile(a.id, currentStudentId, pendingSubmissionFile);
            document.getElementById('submitLink').value = link;
        }

        confirmBtn.textContent = 'Submitting...';
        await TalentFlowData.submitStudentAssignment(a.id, currentStudentId, { text: note, link });
        await loadAssignments();
        closeSubmitModal();
        updateChips();
        renderCards();
        showToast(`"${a.title}" submitted successfully.`, 'success');

        addNotification({
            type: 'submit',
            title: 'Assignment submitted',
            text: `"${a.title}" is now waiting on your instructor to grade it.`,
            time: 'Just now',
        });

        notifyInstructorOfSubmission(a);
    } catch (err) {
        console.error('Submitting assignment failed:', err);
        showToast('Could not upload or submit. Please try again.', 'error');
    } finally {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = originalHtml;
    }
}

/* ── Grade modal ── */
function openGradeModal(id) {
    const a = ASSIGNMENTS.find(a => a.id === id);
    if (!a || a.status !== 'graded') return;

    document.getElementById('gradeModalTitle').textContent   = a.title;
    document.getElementById('gradeModalCourse').textContent  = a.course;
    document.getElementById('gradeScore').textContent        = a.grade;
    document.getElementById('gradeLabel').textContent        = gradeLabel(a.grade);
    document.getElementById('gradeDate').textContent         = a.gradedAt ? `Graded ${formatDateTime(a.gradedAt)}` : '';
    document.getElementById('feedbackText').textContent      = a.feedback || 'No feedback provided.';

    const circle = document.getElementById('gradeCircle');
    if (a.grade >= 75)      circle.style.borderColor = 'var(--border-success)';
    else if (a.grade >= 60) circle.style.borderColor = 'var(--border-warning)';
    else                    circle.style.borderColor = 'var(--border-error)';

    document.getElementById('gradeModal').classList.add('open');
}

function closeGradeModal() {
    document.getElementById('gradeModal').classList.remove('open');
}

/* ── Notifications ── */
function addNotification(n) {
    notifications.unshift({ ...n, id: Date.now(), unread: true });
    renderNotifications();
}

function renderNotifications() {
    const list  = document.getElementById('notifList');
    const badge = document.getElementById('notifBadge');
    const unread = notifications.filter(n => n.unread).length;

    badge.textContent = unread;
    badge.setAttribute('data-count', unread);

    if (notifications.length === 0) {
        list.innerHTML = '<p class="np-empty">No notifications yet</p>';
        return;
    }

    list.innerHTML = notifications.map(n => `
        <div class="np-item ${n.unread ? 'unread' : ''}">
            <div class="np-dot ${n.type}" aria-hidden="true"></div>
            <div class="np-body">
                <p class="np-title">${escapeHtml(n.title)}</p>
                <p class="np-text">${escapeHtml(n.text)}</p>
                <p class="np-time">${escapeHtml(n.time)}</p>
            </div>
        </div>
    `).join('');
}

/* ── Toast ── */
function showToast(msg, type = 'success') {
    const icons = {
        success: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.75 6 6 9-13.5"/></svg>`,
        info:    `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/></svg>`,
        warning: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/></svg>`,
        error:   `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/></svg>`,
    };

    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `${icons[type] || ''}<span>${escapeHtml(msg)}</span>`;
    document.getElementById('toastContainer').appendChild(t);

    setTimeout(() => {
        t.style.animation = 'toastOut 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards';
        t.addEventListener('animationend', () => t.remove());
    }, 4000);
}

/* ── Filter & search ── */
function setFilter(f) {
    activeFilter = f;
    document.querySelectorAll('.tab-pill').forEach(p => {
        p.classList.toggle('active', p.dataset.filter === f);
    });
    renderCards();
}

/* ── Nav pop-ups ── */
function setupNavPopups() {
    const avatarBtn    = document.getElementById('avatarBtn');
    const profilePopup = document.getElementById('profilePopup');
    const notifBtn     = document.getElementById('notifBtn');
    const notifPanel   = document.getElementById('notifPanel');

    avatarBtn.addEventListener('click', e => {
        e.stopPropagation();
        profilePopup.classList.toggle('open');
        notifPanel.classList.remove('open');
    });

    notifBtn.addEventListener('click', e => {
        e.stopPropagation();
        notifPanel.classList.toggle('open');
        profilePopup.classList.remove('open');
        notifications.forEach(n => { n.unread = false; });
        renderNotifications();
    });

    document.addEventListener('click', () => {
        profilePopup.classList.remove('open');
        notifPanel.classList.remove('open');
    });

    document.getElementById('clearNotifs').addEventListener('click', () => {
        notifications = [];
        renderNotifications();
    });
}

/* ── DOMContentLoaded ── */
document.addEventListener('DOMContentLoaded', async () => {
    setupNavPopups();
    setupSubmissionFileDrop();
    renderLoadingSkeleton();

    document.getElementById('filterTabs').addEventListener('click', e => {
        const pill = e.target.closest('.tab-pill');
        if (pill) setFilter(pill.dataset.filter);
    });

    document.getElementById('searchInput').addEventListener('input', e => {
        activeSearch = e.target.value;
        renderCards();
    });

    document.getElementById('submitModalClose').addEventListener('click', closeSubmitModal);
    document.getElementById('submitModal').addEventListener('click', e => {
        if (e.target === document.getElementById('submitModal')) closeSubmitModal();
    });

    document.getElementById('gradeModalClose').addEventListener('click', closeGradeModal);
    document.getElementById('closeGradeBtn').addEventListener('click', closeGradeModal);
    document.getElementById('gradeModal').addEventListener('click', e => {
        if (e.target === document.getElementById('gradeModal')) closeGradeModal();
    });

    document.getElementById('confirmSubmit').addEventListener('click', handleSubmit);

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            closeSubmitModal();
            closeGradeModal();
        }
    });

    const auth = await waitForTalentFlowAuth();
    if (!auth) {
        hasLoadError = true;
        renderCards();
        showToast('Could not connect. Please refresh the page.', 'error');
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
    currentStudentId = user.uid;

    await fetchAndRender();
});
