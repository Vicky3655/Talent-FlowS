/* ══════════════════════════════════════════
   assignment.js
   Talent Flow – Student Assignment Page
══════════════════════════════════════════ */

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
let activeFilter  = 'all';
let activeSearch  = '';
let currentSubmitId = null;
let selectedFile = null;
let hasLoadError = false;

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const CARD_RING_CIRCUMFERENCE  = 2 * Math.PI * 21;
const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * 50;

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

function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function extractAttachmentLabel(url) {
    try {
        const pathname = decodeURIComponent(new URL(url).pathname);
        const rawName = pathname.split('/').pop() || '';
        const clean = rawName.replace(/^\d{10,}_/, '');
        if (pathname.includes('/assignment-submissions/') && clean) return clean;
    } catch { /* fallback */ }
    return url.replace(/^https?:\/\//, '');
}

function gradeLabel(score) {
    if (score >= 90) return 'Outstanding';
    if (score >= 75) return 'Distinction';
    if (score >= 60) return 'Merit';
    if (score >= 50) return 'Pass';
    return 'Needs improvement';
}

function gradeTier(score) {
    if (score >= 90) return 'high';
    if (score > 40)  return 'mid';
    return 'low';
}

function nextTierHint(pct) {
    if (pct >= 90) return 'Top performance band';
    if (pct >= 75) return `${90 - pct}% to Outstanding`;
    if (pct >= 60) return `${75 - pct}% to Distinction`;
    if (pct >= 50) return `${60 - pct}% to Merit`;
    return `${50 - pct}% to Pass`;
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
    const hasScore = sub && sub.score !== null && sub.score !== undefined && !Number.isNaN(Number(sub.score));

    let status;
    if (hasScore) status = 'graded';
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
        rawScore: hasScore ? Number(sub.score) : null,
        grade: hasScore ? Math.min(100, Math.max(0, Math.round((Number(sub.score) / max) * 100))) : null,
        feedback: sub?.feedback || null,
        submittedAt: sub?.submittedAt || null,
        submissionLink: sub?.submissionLink || sub?.link || '',
        gradedAt: sub?.gradedAt || null,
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
        document.querySelectorAll('.card-ring-fill[data-pct]').forEach(el => {
            const pct = Number(el.dataset.pct) || 0;
            el.style.strokeDashoffset = String(CARD_RING_CIRCUMFERENCE * (1 - pct / 100));
        });
    });
}

function buildCard(a, idx) {
    const days = daysUntil(a.dueDate);
    const urgency = dueUrgency(days);
    const tierClass = a.status === 'graded' ? `grade-${gradeTier(a.grade)}` : '';

    const card = document.createElement('div');
    card.className = `asgn-card status-${a.status}${tierClass ? ` ${tierClass}` : ''}`;
    card.style.animationDelay = `${idx * 45}ms`;

    const statusLabels = { pending: 'Pending', submitted: 'Submitted', graded: 'Graded', late: 'Late' };

    let topHTML = `
        <div class="card-top">
            <p class="card-title">${escapeHtml(a.title)}</p>
            <span class="status-badge ${a.status}${tierClass ? ` ${tierClass}` : ''}">${statusLabels[a.status]}</span>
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
        const circ = CARD_RING_CIRCUMFERENCE.toFixed(2);
        topHTML += `
            <div class="card-grade ${tierClass}">
                <div class="card-ring-wrap" aria-hidden="true">
                    <svg class="card-ring-svg" viewBox="0 0 52 52" width="52" height="52">
                        <circle class="card-ring-track" cx="26" cy="26" r="21"></circle>
                        <circle class="card-ring-fill" cx="26" cy="26" r="21"
                                stroke-dasharray="${circ}" stroke-dashoffset="${circ}" data-pct="${a.grade}"></circle>
                    </svg>
                    <span class="card-ring-pct">${a.grade}%</span>
                </div>
                <div class="grade-bar-wrap">
                    <div class="grade-bar-top">
                        <p class="grade-bar-label">${gradeLabel(a.grade)}</p>
                        <span class="grade-bar-pts">${a.rawScore}/${a.maxScore}</span>
                    </div>
                    <div class="grade-bar-bg">
                        <div class="grade-bar-fill" data-pct="${a.grade}" style="width:0"></div>
                    </div>
                </div>
            </div>`;
    } else if (a.status === 'submitted') {
        const safeUrl = safeExternalUrl(a.submissionLink);
        const fileStrip = safeUrl
            ? `<a class="card-submitted-file" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
                   <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m18.375 12.739-7.693 7.693a4.5 4.5 0 0 1-6.364-6.364l10.94-10.94A3 3 0 1 1 19.5 7.372L8.552 18.32m.009-.01-.01.01m5.699-9.941-7.81 7.81a1.5 1.5 0 0 0 2.112 2.13"/></svg>
                   <span>${escapeHtml(extractAttachmentLabel(safeUrl))}</span>
               </a>`
            : '';

        topHTML += `
            <div class="card-submitted">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
                </svg>
                <span>Submitted ${formatDateTime(a.submittedAt)} · awaiting grading</span>
            </div>
            ${fileStrip}`;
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
            <button class="btn-view-grade ${tierClass}" data-id="${a.id}">
                <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z"/>
                </svg>
                View score card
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

/* ── Local File Picker & Dropzone ── */
function setSelectedFile(file) {
    const fileInput = document.getElementById('submitFile');
    const dropzone  = document.getElementById('fileDropzone');
    const chip      = document.getElementById('fileChip');
    const nameEl    = document.getElementById('fileChipName');
    const sizeEl    = document.getElementById('fileChipSize');

    if (!file) {
        selectedFile = null;
        if (fileInput) fileInput.value = '';
        if (chip) chip.hidden = true;
        if (dropzone) dropzone.hidden = false;
        return;
    }

    if (file.size > MAX_FILE_BYTES) {
        showToast('File exceeds the 15 MB limit. Please choose a smaller file.', 'warning');
        if (fileInput) fileInput.value = '';
        return;
    }

    selectedFile = file;
    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) sizeEl.textContent = formatBytes(file.size);
    if (chip) chip.hidden = false;
    if (dropzone) dropzone.hidden = true;
}

function setupFileUploadControls() {
    const dropzone  = document.getElementById('fileDropzone');
    const fileInput = document.getElementById('submitFile');
    const clearBtn  = document.getElementById('clearSubmitFile');

    if (!dropzone || !fileInput) return;

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInput.click();
        }
    });

    fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (file) setSelectedFile(file);
    });

    ['dragenter', 'dragover'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add('drag-over');
        });
    });

    ['dragleave', 'drop'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove('drag-over');
        });
    });

    dropzone.addEventListener('drop', (e) => {
        const file = e.dataTransfer?.files && e.dataTransfer.files[0];
        if (file) setSelectedFile(file);
    });

    clearBtn?.addEventListener('click', () => setSelectedFile(null));
}

/* ── Submit modal ── */
function openSubmitModal(id) {
    const a = ASSIGNMENTS.find(a => a.id === id);
    if (!a) return;
    currentSubmitId = id;

    document.getElementById('submitModalTitle').textContent = a.title;
    document.getElementById('submitModalCourse').textContent = a.course;
    const days = daysUntil(a.dueDate);
    let dueText = `Due ${formatDate(a.dueDate)}`;
    if (days < 0) dueText += ` (${Math.abs(days)} day${Math.abs(days) !== 1 ? 's' : ''} overdue)`;
    else if (days === 0) dueText += ' (Due today)';
    document.getElementById('submitModalDue').textContent = dueText;

    setSelectedFile(null);
    document.getElementById('submitLink').value = '';
    document.getElementById('submitNote').value = '';

    document.getElementById('submitModal').classList.add('open');
}

function closeSubmitModal() {
    document.getElementById('submitModal').classList.remove('open');
    setSelectedFile(null);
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
    const rawLink = document.getElementById('submitLink').value.trim();
    const rawNote = document.getElementById('submitNote').value.trim();

    if (!selectedFile && !rawLink && !rawNote) {
        showToast('Upload a file, add a link, or write a note before submitting.', 'warning');
        return;
    }

    const a = ASSIGNMENTS.find(a => a.id === currentSubmitId);
    if (!a) return;

    const confirmBtn = document.getElementById('confirmSubmit');
    const confirmLbl = document.getElementById('confirmSubmitLabel');
    confirmBtn.disabled = true;

    try {
        let finalLink = rawLink;
        let finalNote = rawNote;

        if (selectedFile) {
            if (confirmLbl) confirmLbl.textContent = 'Uploading file...';
            const uploadedUrl = await TalentFlowData.uploadAssignmentFile(a.id, currentStudentId, selectedFile);
            finalLink = uploadedUrl;

            // Preserve an optional external link inside the note if the student provided both
            if (rawLink) {
                finalNote = finalNote
                    ? `${finalNote}\n\nAdditional link: ${rawLink}`
                    : `Additional link: ${rawLink}`;
            }
        }

        if (confirmLbl) confirmLbl.textContent = 'Submitting...';
        await TalentFlowData.submitStudentAssignment(a.id, currentStudentId, { text: finalNote, link: finalLink });
        await loadAssignments();
        closeSubmitModal();
        updateChips();
        renderCards();
        showToast(`"${a.title}" submitted successfully.`, 'success');

        notifyInstructorOfSubmission(a);
    } catch (err) {
        console.error('Submitting assignment failed:', err);
        const detail = err?.message ? ` (${err.message})` : '';
        showToast(`Could not submit${detail}. Please try again.`, 'error');
    } finally {
        confirmBtn.disabled = false;
        if (confirmLbl) confirmLbl.textContent = 'Submit assignment';
    }
}

/* ── Grade modal (Score Card with SVG Gauge & Spectrum Chart) ── */
function openGradeModal(id) {
    const a = ASSIGNMENTS.find(a => a.id === id);
    if (!a || a.status !== 'graded') return;

    const pct       = a.grade;
    const tierClass = `grade-${gradeTier(pct)}`;
    const tierLabel = gradeLabel(pct);

    document.getElementById('gradeModalTitle').textContent  = a.title;
    document.getElementById('gradeModalCourse').textContent = a.course;
    document.getElementById('gradeScore').textContent       = `${pct}%`;
    document.getElementById('gradeRawMini').textContent     = `${a.rawScore}/${a.maxScore}`;
    document.getElementById('gradeLabel').textContent       = tierLabel;
    document.getElementById('gradeDate').textContent        = a.gradedAt ? `Graded ${formatDateTime(a.gradedAt)}` : 'Graded';
    document.getElementById('gradePointsVal').textContent   = `${a.rawScore} / ${a.maxScore}`;
    document.getElementById('gradeStandingVal').textContent = pct >= 50 ? 'Passed' : 'Review';
    document.getElementById('spectrumNext').textContent     = nextTierHint(pct);
    document.getElementById('spectrumMarkerTag').textContent = `${pct}%`;
    document.getElementById('feedbackText').textContent     = a.feedback || 'No feedback provided.';

    const gradeDisplay = document.getElementById('gradeDisplay');
    if (gradeDisplay) {
        gradeDisplay.classList.remove('grade-low', 'grade-mid', 'grade-high');
        gradeDisplay.classList.add(tierClass);
    }

    const gradeIcon = document.querySelector('#gradeModal .grade-icon');
    if (gradeIcon) {
        gradeIcon.classList.remove('grade-low', 'grade-mid', 'grade-high');
        gradeIcon.classList.add(tierClass);
    }

    const ringFill = document.getElementById('gradeRingFill');
    const marker   = document.getElementById('spectrumMarker');
    if (ringFill) ringFill.style.strokeDashoffset = String(MODAL_RING_CIRCUMFERENCE);
    if (marker)   marker.style.left = '0%';

    document.getElementById('gradeModal').classList.add('open');

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            if (ringFill) {
                ringFill.style.strokeDashoffset = String(MODAL_RING_CIRCUMFERENCE * (1 - pct / 100));
            }
            if (marker) {
                const clampedLeft = Math.min(96, Math.max(4, pct));
                marker.style.left = `${clampedLeft}%`;
            }
        });
    });
}

function closeGradeModal() {
    document.getElementById('gradeModal').classList.remove('open');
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

/* ── Profile pop-up (notification bell is owned by student-notifications-ui.js) ── */
function setupNavPopups() {
    const avatarBtn    = document.getElementById('avatarBtn');
    const profilePopup = document.getElementById('profilePopup');

    if (avatarBtn && profilePopup) {
        avatarBtn.addEventListener('click', e => {
            e.stopPropagation();
            profilePopup.classList.toggle('open');
        });
    }

    document.addEventListener('click', () => {
        profilePopup?.classList.remove('open');
    });
}

/* ── DOMContentLoaded ── */
document.addEventListener('DOMContentLoaded', async () => {
    setupNavPopups();
    setupFileUploadControls();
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

    window.addEventListener('tf:student-notification', (e) => {
        const latest = (e.detail && e.detail.items) || [];
        if (latest.some(n => n.type === 'assignment_created') && currentStudentId) {
            loadAssignments().then(() => {
                updateChips();
                renderCards();
            }).catch(err => console.error('Live assignment reload failed:', err));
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
