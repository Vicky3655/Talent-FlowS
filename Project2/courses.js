/* ============================================================
   TALENT FLOW  |  courses.js  (Student Course Catalog)
   ============================================================ */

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

function safeHttpUrl(url) {
    if (!url || url === '#') return '';
    try {
        const parsed = new URL(url);
        return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : '';
    } catch {
        return '';
    }
}

function normalizeExternalUrl(url) {
    const s = String(url || '').trim();
    if (!s || s === '#') return '';
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    try {
        const parsed = new URL(withProto);
        return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : '';
    } catch {
        return '';
    }
}

function formatExperienceText(exp) {
    if (exp === null || exp === undefined || String(exp).trim() === '') return '';
    const s = String(exp).trim();
    return /^\d+$/.test(s) ? `${s} yr${s === '1' ? '' : 's'}` : s;
}

function getFileExtension(name, url) {
    const fromName = String(name || '').split('?')[0].split('.').pop().toLowerCase();
    if (fromName && fromName.length <= 6 && fromName !== String(name || '').toLowerCase()) return fromName;
    const fromUrl = String(url || '').split('?')[0].split('.').pop().toLowerCase();
    return fromUrl && fromUrl.length <= 6 ? fromUrl : '';
}

function classifyMaterial(file) {
    const ext = getFileExtension(file.name, file.url);
    const t = String(file.type || '').toLowerCase();
    if (ext === 'pdf' || t === 'pdf') return 'pdf';
    if (['mp4', 'webm', 'mov', 'ogg', 'm4v', 'mkv'].includes(ext) || t === 'vid') return 'vid';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext) || t === 'img') return 'img';
    if (['txt', 'csv', 'md', 'json'].includes(ext)) return 'text';
    if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext) || ['doc', 'ppt'].includes(t)) return 'office';
    return 'other';
}

function buildDownloadUrl(fileUrl, fileName) {
    const safe = safeHttpUrl(fileUrl);
    if (!safe) return '';
    try {
        const u = new URL(safe);
        if (u.pathname.includes('/storage/v1/object/public/')) {
            u.searchParams.set('download', fileName || '');
        }
        return u.href;
    } catch {
        return safe;
    }
}

/* ── STATE ── */
let allCourses = [];
let myEnrollments = new Set();
let searchTerm = '';
let activeFilter = 'all';
let hasLoadError = false;
let cachedBackend = null;

const notifiedMaterialAccess = new Set();

function renderSkeletonGrid() {
    const grid = document.getElementById('courseGrid') || document.getElementById('course-grid');
    const empty = document.getElementById('emptyState');
    if (empty) empty.style.display = 'none';
    if (!grid) return;

    grid.innerHTML = Array.from({ length: 3 }).map(() => `
        <div class="skeleton-card" aria-hidden="true">
            <div class="skel-block" style="width:100%;height:160px;border-radius:0;"></div>
            <div style="padding:16px;display:flex;flex-direction:column;gap:10px;">
                <div class="skel-block" style="width:72%;height:20px;"></div>
                <div class="skel-block" style="width:94%;height:14px;"></div>
                <div class="skel-block" style="width:52%;height:14px;"></div>
                <div class="skel-block" style="width:100%;height:40px;border-radius:8px;margin-top:6px;"></div>
            </div>
        </div>
    `).join('');
}

async function fetchCatalogAndRender() {
    hasLoadError = false;
    renderSkeletonGrid();

    if (!cachedBackend) {
        cachedBackend = await waitForBackend();
    }
    if (!cachedBackend) {
        hasLoadError = true;
        render();
        showToast('Could not connect to backend services. Refresh the page.', 'error');
        return;
    }

    const { auth, data } = cachedBackend;

    try {
        await auth.requireAuth();
    } catch (err) {
        console.error('Auth verification failed:', err);
        return;
    }

    try {
        const [courses, enrollments] = await Promise.all([
            data.getPublishedCourses(),
            auth.listMyEnrollments().catch(() => []),
        ]);
        allCourses = courses || [];
        myEnrollments = new Set((enrollments || []).map(e => e.courseId));
    } catch (err) {
        console.error('Loading course catalog failed:', err);
        hasLoadError = true;
        showToast('Could not load courses. Check your connection.', 'error');
    }

    updateSummaryChips();
    render();

    document.getElementById('logoutBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        auth.logOut();
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    setupNavPopups();
    initFiltersAndSearch();
    setupModalListeners();
    await fetchCatalogAndRender();
});

/* ── NAV & POPUPS ── */
function setupNavPopups() {
    const avatarBtn = document.getElementById('avatarBtn');
    const profilePopup = document.getElementById('profilePopup');

    avatarBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        profilePopup?.classList.toggle('open');
    });

    document.addEventListener('click', () => {
        profilePopup?.classList.remove('open');
    });
}

/* ── FILTERS & SEARCH ── */
function initFiltersAndSearch() {
    const input = document.getElementById('courseSearch');
    input?.addEventListener('input', (e) => {
        searchTerm = e.target.value.toLowerCase().trim();
        render();
    });

    const filterTabs = document.getElementById('filterTabs');
    filterTabs?.addEventListener('click', (e) => {
        const pill = e.target.closest('.tab-pill');
        if (!pill) return;

        filterTabs.querySelectorAll('.tab-pill').forEach(btn => btn.classList.remove('active'));
        pill.classList.add('active');

        activeFilter = pill.dataset.filter || 'all';
        render();
    });
}

/* ── SUMMARY CHIPS ── */
function updateSummaryChips() {
    const totalEl = document.getElementById('chipTotalCount');
    const enrolledEl = document.getElementById('chipEnrolledCount');
    const availableEl = document.getElementById('chipAvailableCount');

    const total = allCourses.length;
    const enrolled = allCourses.filter(c => myEnrollments.has(c.id)).length;
    const available = total - enrolled;

    if (totalEl) totalEl.textContent = total;
    if (enrolledEl) enrolledEl.textContent = enrolled;
    if (availableEl) availableEl.textContent = Math.max(0, available);
}

/* ── RENDER COURSES ── */
function render() {
    const grid = document.getElementById('courseGrid') || document.getElementById('course-grid');
    const empty = document.getElementById('emptyState');
    const emptyIconBox = document.getElementById('emptyIconBox');
    const emptyHeading = document.getElementById('emptyStateHeading');
    const emptyText = document.getElementById('emptyStateText');
    const emptyBtn = document.getElementById('emptyActionBtn');
    if (!grid) return;

    if (hasLoadError) {
        grid.innerHTML = '';
        if (empty) empty.style.display = 'flex';
        emptyIconBox?.classList.add('error');
        if (emptyHeading) emptyHeading.textContent = 'Unable to load courses';
        if (emptyText) emptyText.textContent = 'Check your connection and try loading the catalog again.';
        if (emptyBtn) {
            emptyBtn.style.display = 'inline-flex';
            emptyBtn.textContent = 'Try again';
            emptyBtn.onclick = fetchCatalogAndRender;
        }
        return;
    }

    emptyIconBox?.classList.remove('error');

    const list = allCourses.filter(c => {
        const isEnrolled = myEnrollments.has(c.id);
        const matchesSearch = !searchTerm ||
            (c.title || '').toLowerCase().includes(searchTerm) ||
            (c.instructorName || '').toLowerCase().includes(searchTerm) ||
            (c.desc || '').toLowerCase().includes(searchTerm);

        let matchesFilter = true;
        if (activeFilter === 'enrolled') matchesFilter = isEnrolled;
        if (activeFilter === 'available') matchesFilter = !isEnrolled;

        return matchesSearch && matchesFilter;
    });

    if (!list.length) {
        grid.innerHTML = '';
        if (empty) empty.style.display = 'flex';
        if (allCourses.length) {
            if (emptyHeading) emptyHeading.textContent = 'No matching courses';
            if (emptyText) emptyText.textContent = 'No courses match your search or selected filter.';
            if (emptyBtn) {
                emptyBtn.style.display = 'inline-flex';
                emptyBtn.textContent = 'Show all courses';
                emptyBtn.onclick = () => {
                    searchTerm = '';
                    activeFilter = 'all';
                    const input = document.getElementById('courseSearch');
                    if (input) input.value = '';
                    document.querySelectorAll('#filterTabs .tab-pill').forEach(btn => {
                        btn.classList.toggle('active', btn.dataset.filter === 'all');
                    });
                    render();
                };
            }
        } else {
            if (emptyHeading) emptyHeading.textContent = 'No published courses yet';
            if (emptyText) emptyText.textContent = 'Published courses from instructors will appear here soon.';
            if (emptyBtn) emptyBtn.style.display = 'none';
        }
        return;
    }

    if (empty) empty.style.display = 'none';

    grid.innerHTML = list.map((c, i) => {
        const enrolled = myEnrollments.has(c.id);
        const avatar = c.instructorAvatar || fallbackAvatar(c.instructorName);
        const thumbUrl = c.thumb || 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&q=80';
        const matCount = (c.materials || []).length;

        return `
        <div class="course-card" style="animation-delay:${i * 40}ms">
            <div class="course-thumb">
                <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(c.alt || c.title)}" onerror="this.src='https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&q=80'">
                <span class="course-badge ${enrolled ? 'is-enrolled' : ''}">${enrolled ? 'Enrolled' : 'Course'}</span>
            </div>
            <div class="course-body">
                <p class="course-title">${escapeHtml(c.title)}</p>
                ${c.desc ? `<p class="course-desc">${escapeHtml(c.desc)}</p>` : ''}
                <div class="course-meta">
                    <svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"/>
                    </svg>
                    <span>${c.lessons || 0} lesson${c.lessons !== 1 ? 's' : ''}${matCount ? ` · ${matCount} file${matCount !== 1 ? 's' : ''}` : ''}</span>
                </div>

                <div class="course-instructor" data-instructor-id="${escapeHtml(c.instructorId || '')}" data-course-id="${escapeHtml(c.id)}" title="View instructor profile" role="button" tabindex="0">
                    <img src="${escapeHtml(avatar)}" alt="${escapeHtml(c.instructorName || 'Instructor')}">
                    <div class="course-instructor-info">
                        <span>Instructor</span>
                        <strong>${escapeHtml(c.instructorName || 'TalentFlow Instructor')}</strong>
                    </div>
                    <span class="inst-view-badge">View profile</span>
                </div>

                <button class="course-btn ${enrolled ? 'is-enrolled' : ''}" data-id="${escapeHtml(c.id)}">
                    ${enrolled ? `
                        <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                            <path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25M9 16.5v.75m3-3v3M15 12v5.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>
                        </svg> Access course files
                    ` : 'Enroll now'}
                </button>
            </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('.course-btn').forEach(btn => {
        const courseId = btn.dataset.id;
        btn.addEventListener('click', () => {
            if (myEnrollments.has(courseId)) {
                openCourseMaterialsModal(courseId);
            } else {
                enroll(courseId, btn);
            }
        });
    });

    grid.querySelectorAll('.course-instructor').forEach(row => {
        const openInst = (e) => {
            e.stopPropagation();
            openInstructorProfileModal(row.dataset.courseId);
        };
        row.addEventListener('click', openInst);
        row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openInst(e);
            }
        });
    });
}

function fallbackAvatar(name) {
    const auth = window.TalentFlowAuth;
    if (auth?.initialsAvatar) return auth.initialsAvatar(name || 'T');
    return 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&q=80';
}

/* ── INSTRUCTOR NOTIFICATIONS ── */
function notifyInstructorOfEnrollment(course) {
    if (!window.TalentFlowNotifications || !course.instructorId) return;
    const student = TalentFlowNotifications.resolveStudentIdentity();
    TalentFlowNotifications.notifyEnrollment({
        instructorId: course.instructorId,
        studentId: student.id,
        studentName: student.name,
        studentAvatar: student.avatar,
        courseId: course.id,
        courseTitle: course.title,
    });
}

function notifyInstructorOfMaterialAccess(course) {
    if (!window.TalentFlowNotifications || !course.instructorId) return;
    const student = TalentFlowNotifications.resolveStudentIdentity();
    TalentFlowNotifications.notifyMaterialAccess({
        instructorId: course.instructorId,
        studentId: student.id,
        studentName: student.name,
        studentAvatar: student.avatar,
        courseId: course.id,
        courseTitle: course.title,
    });
}

/* ── ENROLL ACTION ── */
async function enroll(courseId, btn) {
    const course = allCourses.find(c => c.id === courseId);
    if (!course) return;
    const auth = cachedBackend?.auth || window.TalentFlowAuth;
    if (!auth) return;

    btn.disabled = true;
    btn.textContent = 'Enrolling...';

    try {
        await auth.enrollInCourse(course);
        myEnrollments.add(courseId);
        notifyInstructorOfEnrollment(course);

        btn.disabled = false;
        btn.classList.add('is-enrolled');
        btn.innerHTML = `
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25M9 16.5v.75m3-3v3M15 12v5.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>
            </svg> Access course files`;

        updateSummaryChips();
        showToast(`Enrolled in "${course.title}". Opening course files.`, 'success');

        openCourseMaterialsModal(courseId);
    } catch (err) {
        console.error('Enrolling failed:', err);
        btn.disabled = false;
        btn.textContent = 'Enroll now';
        showToast('Could not enroll. Please try again.', 'error');
    }
}

/* ── DOWNLOAD FILE HANDLER ── */
window.downloadCourseFile = function(fileName, fileUrl) {
    const dlUrl = buildDownloadUrl(fileUrl, fileName);
    if (!dlUrl) {
        showToast(`"${fileName}" does not have a downloadable file attached yet.`, 'warning');
        return;
    }

    showToast(`Downloading "${fileName}"...`, 'info');
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName || 'download';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
};

/* ── IN-APP PDF READER / VIDEO PLAYER / DOCUMENT VIEWER ── */
function openInAppViewer(file) {
    const modal = document.getElementById('mediaViewerModal');
    const stage = document.getElementById('viewerStage');
    const badge = document.getElementById('viewerTypeBadge');
    const titleEl = document.getElementById('viewerFileName');
    const metaEl = document.getElementById('viewerFileMeta');
    const dlBtn = document.getElementById('viewerDownloadBtn');
    const newTabBtn = document.getElementById('viewerNewTabBtn');

    const safeUrl = safeHttpUrl(file.url);
    if (!safeUrl) {
        showToast(`"${file.name}" was uploaded without a file URL. Ask your instructor to re-upload it.`, 'warning');
        return;
    }

    const kind = classifyMaterial(file);
    const ext = getFileExtension(file.name, safeUrl);

    badge.textContent = ext ? ext.toUpperCase() : kind.toUpperCase();
    titleEl.textContent = file.name || 'Course material';
    metaEl.textContent = [file.type ? String(file.type).toUpperCase() : '', file.size || ''].filter(Boolean).join(' · ');

    dlBtn.onclick = () => window.downloadCourseFile(file.name, safeUrl);
    newTabBtn.href = safeUrl;

    stage.innerHTML = '';

    if (kind === 'pdf') {
        stage.innerHTML = `<iframe class="tv-pdf-frame" src="${escapeHtml(safeUrl)}#toolbar=1&navpanes=0" title="${escapeHtml(file.name)}"></iframe>`;
    } else if (kind === 'vid') {
        stage.innerHTML = `
            <video class="tv-video-player" controls autoplay playsinline preload="metadata">
                <source src="${escapeHtml(safeUrl)}"${file.mimeType ? ` type="${escapeHtml(file.mimeType)}"` : ''}>
                Your browser cannot play this video inline. Use the Download button above.
            </video>`;
    } else if (kind === 'img') {
        stage.innerHTML = `<img class="tv-img-viewer" src="${escapeHtml(safeUrl)}" alt="${escapeHtml(file.name)}">`;
    } else if (kind === 'office') {
        const gviewUrl = `https://docs.google.com/gview?url=${encodeURIComponent(safeUrl)}&embedded=true`;
        stage.innerHTML = `<iframe class="tv-pdf-frame" src="${escapeHtml(gviewUrl)}" title="${escapeHtml(file.name)}"></iframe>`;
    } else if (kind === 'text') {
        stage.innerHTML = `<div class="tv-fallback"><p>Loading preview...</p></div>`;
        fetch(safeUrl)
            .then(r => { if (!r.ok) throw new Error('Load failed'); return r.text(); })
            .then(txt => {
                const pre = document.createElement('pre');
                pre.className = 'tv-text-viewer';
                pre.textContent = txt.slice(0, 200000);
                stage.innerHTML = '';
                stage.appendChild(pre);
            })
            .catch(() => {
                stage.innerHTML = `
                    <div class="tv-fallback">
                        <h3>Preview unavailable</h3>
                        <p>Click Download above to open "${escapeHtml(file.name)}" on your device.</p>
                    </div>`;
            });
    } else {
        stage.innerHTML = `
            <div class="tv-fallback">
                <h3>${escapeHtml(file.name)}</h3>
                <p>This file format cannot be previewed inside the browser. Click Download above to save and open it.</p>
            </div>`;
    }

    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
}

function closeInAppViewer() {
    const modal = document.getElementById('mediaViewerModal');
    const stage = document.getElementById('viewerStage');
    if (stage) stage.innerHTML = '';
    modal?.classList.remove('open');
    if (!document.getElementById('materialsModal')?.classList.contains('open')) {
        document.body.style.overflow = '';
    }
}

/* ── INSTRUCTOR FILES & MATERIALS MODAL ── */
function openCourseMaterialsModal(courseId) {
    const course = allCourses.find(c => c.id === courseId);
    if (!course) return;

    document.getElementById('modalCourseTitle').textContent = course.title;
    document.getElementById('modalCourseInstructor').textContent = `Taught by ${course.instructorName || 'Instructor'}`;
    document.getElementById('modalInstructorNotes').textContent =
        course.instructorNotes || course.desc || 'Welcome to the course. Open PDFs and videos directly in Talent Flow or download files below.';

    const filesContainer = document.getElementById('modalFilesList');
    const files = (Array.isArray(course.materials) && course.materials.length)
        ? course.materials
        : (Array.isArray(course.files) ? course.files : []);

    if (!files.length) {
        filesContainer.innerHTML = `<div class="resources-empty">No course files have been uploaded by the instructor yet.</div>`;
    } else {
        filesContainer.innerHTML = files.map((file, idx) => {
            const fName = escapeHtml(file.name);
            const fType = escapeHtml((file.type || 'Resource').toUpperCase());
            const fSize = escapeHtml(file.size || 'File');
            const kind = classifyMaterial(file);
            const canPreview = Boolean(safeHttpUrl(file.url)) && ['pdf', 'vid', 'img', 'office', 'text'].includes(kind);
            const openLabel = kind === 'vid' ? 'Watch' : kind === 'pdf' ? 'Read PDF' : 'Open';

            return `
            <div class="resource-item">
                <div class="resource-left">
                    <div class="resource-icon">
                        ${kind === 'vid'
                            ? `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z"/></svg>`
                            : `<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25M9 16.5v.75m3-3v3M15 12v5.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/></svg>`}
                    </div>
                    <div style="min-width:0">
                        <p class="resource-title">${fName}</p>
                        <p class="resource-sub">${fType} · ${fSize}</p>
                    </div>
                </div>
                <div class="resource-actions">
                    ${canPreview ? `
                    <button type="button" class="btn-open-viewer" data-file-idx="${idx}" data-course-id="${escapeHtml(courseId)}">
                        ${openLabel}
                    </button>` : ''}
                    <button type="button" class="btn-open-file" data-file-name="${fName}" data-file-url="${escapeHtml(file.url || '')}">
                        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                            <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M12 12.75l-4.5-4.5m4.5 4.5 4.5-4.5M12 12.75V3"/>
                        </svg>
                        Download
                    </button>
                </div>
            </div>`;
        }).join('');
    }

    document.getElementById('materialsModal').classList.add('open');
    document.body.style.overflow = 'hidden';

    if (!notifiedMaterialAccess.has(courseId)) {
        notifiedMaterialAccess.add(courseId);
        notifyInstructorOfMaterialAccess(course);
    }
}

function closeCourseMaterialsModal() {
    document.getElementById('materialsModal').classList.remove('open');
    if (!document.getElementById('mediaViewerModal')?.classList.contains('open')) {
        document.body.style.overflow = '';
    }
}

/* ── PUBLIC INSTRUCTOR PROFILE MODAL (DATABASE-SYNCED) ── */
async function openInstructorProfileModal(courseId) {
    const course = allCourses.find(c => c.id === courseId);
    if (!course) return;

    const modal       = document.getElementById('instructorProfileModal');
    const nameEl      = document.getElementById('instName');
    const titleEl     = document.getElementById('instTitle');
    const locEl       = document.getElementById('instLocation');
    const avatarEl    = document.getElementById('instAvatar');
    const bioEl       = document.getElementById('instBio');
    const eduEl       = document.getElementById('instEducation');
    const expBadgeEl  = document.getElementById('instExpBadge');
    const coursesCnt  = document.getElementById('instCoursesCount');
    const lessonsCnt  = document.getElementById('instLessonsCount');
    const expPillsEl  = document.getElementById('instExpertisePills');
    const linksEl     = document.getElementById('instSocialLinks');
    const coursesList = document.getElementById('instCoursesList');

    const instructorCourses = allCourses.filter(c =>
        (course.instructorId && c.instructorId === course.instructorId) ||
        (!course.instructorId && c.instructorName && c.instructorName === course.instructorName)
    );
    const totalLessons = instructorCourses.reduce((sum, ic) => sum + (Number(ic.lessons) || 0), 0);

    const initialName = course.instructorName || 'Talent Flow Instructor';
    nameEl.textContent     = initialName;
    titleEl.textContent    = 'Loading profile...';
    if (locEl) locEl.hidden = true;
    avatarEl.src           = course.instructorAvatar || fallbackAvatar(initialName);
    avatarEl.onerror       = function () { this.onerror = null; this.src = fallbackAvatar(initialName); };
    bioEl.textContent      = 'Loading instructor bio...';
    bioEl.classList.add('is-empty');
    eduEl.textContent      = 'Loading...';
    eduEl.classList.add('is-empty');
    expPillsEl.innerHTML   = '<span class="inst-tag">Loading...</span>';
    linksEl.innerHTML      = '';
    coursesCnt.textContent = String(instructorCourses.length);
    lessonsCnt.textContent = String(totalLessons);
    expBadgeEl.textContent = '—';

    coursesList.innerHTML = instructorCourses.map(ic => {
        const enrolled = myEnrollments.has(ic.id);
        return `
        <div class="inst-course-item" data-course-id="${escapeHtml(ic.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(ic.title)}">
            <img src="${escapeHtml(ic.thumb || 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=100&q=80')}" alt="${escapeHtml(ic.title)}" class="inst-course-thumb" onerror="this.src='https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=100&q=80'">
            <div class="inst-course-info">
                <span class="inst-course-title">${escapeHtml(ic.title)}</span>
                <span class="inst-course-lessons">${ic.lessons || 0} lesson${ic.lessons !== 1 ? 's' : ''}</span>
            </div>
            <span class="inst-course-badge ${enrolled ? 'enrolled' : ''}">${enrolled ? 'Enrolled' : 'View'}</span>
            <svg class="inst-course-chevron" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="m8.25 4.5 7.5 7.5-7.5 7.5"/></svg>
        </div>`;
    }).join('');

    coursesList.querySelectorAll('.inst-course-item').forEach(item => {
        const goToCourse = () => {
            const targetId = item.dataset.courseId;
            closeInstructorProfileModal();
            if (myEnrollments.has(targetId)) {
                openCourseMaterialsModal(targetId);
            } else {
                highlightCourseCard(targetId);
            }
        };
        item.addEventListener('click', goToCourse);
        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                goToCourse();
            }
        });
    });

    modal.classList.add('open');
    document.body.style.overflow = 'hidden';

    let profile = null;
    const dataApi = cachedBackend?.data || window.TalentFlowData;
    if (course.instructorId && dataApi?.getPublicProfile) {
        try {
            profile = await dataApi.getPublicProfile(course.instructorId);
        } catch (err) {
            console.error('Could not fetch instructor public profile:', err);
        }
    }

    if (!modal.classList.contains('open')) return;

    const p = profile || {};
    const name   = p.fullName || course.instructorName || 'Talent Flow Instructor';
    const avatar = p.avatar || course.instructorAvatar || fallbackAvatar(name);
    const title  = p.title || 'Course Instructor';
    const expStr = formatExperienceText(p.experience);

    nameEl.textContent  = name;
    titleEl.textContent = title;
    avatarEl.src        = avatar;
    avatarEl.onerror    = function () { this.onerror = null; this.src = fallbackAvatar(name); };

    if (locEl) {
        if (p.location) {
            locEl.textContent = p.location;
            locEl.hidden = false;
        } else {
            locEl.hidden = true;
        }
    }

    expBadgeEl.textContent = expStr || 'Verified';

    if (p.bio) {
        bioEl.textContent = p.bio;
        bioEl.classList.remove('is-empty');
    } else {
        bioEl.textContent = 'This instructor has not added a bio yet.';
        bioEl.classList.add('is-empty');
    }

    const eduParts = [p.education, expStr ? `${expStr} teaching experience` : ''].filter(Boolean);
    if (eduParts.length) {
        eduEl.textContent = eduParts.join(' · ');
        eduEl.classList.remove('is-empty');
    } else {
        eduEl.textContent = 'Not specified';
        eduEl.classList.add('is-empty');
    }

    const tags = Array.isArray(p.expertise)
        ? p.expertise.map(t => String(t).trim()).filter(Boolean)
        : String(p.expertise || '').split(',').map(t => t.trim()).filter(Boolean);

    if (tags.length) {
        expPillsEl.innerHTML = tags.map(t => `<span class="inst-tag">${escapeHtml(t)}</span>`).join('');
    } else {
        expPillsEl.innerHTML = '<span class="inst-detail-val is-empty">Not specified</span>';
    }

    const websiteUrl  = normalizeExternalUrl(p.website);
    const linkedinUrl = normalizeExternalUrl(p.linkedin);
    const githubUrl   = normalizeExternalUrl(p.github);
    let linksHtml = '';

    if (websiteUrl) {
        linksHtml += `<a href="${escapeHtml(websiteUrl)}" target="_blank" rel="noopener noreferrer" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            Website
        </a>`;
    }
    if (linkedinUrl) {
        linksHtml += `<a href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noopener noreferrer" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            LinkedIn
        </a>`;
    }
    if (githubUrl) {
        linksHtml += `<a href="${escapeHtml(githubUrl)}" target="_blank" rel="noopener noreferrer" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            GitHub
        </a>`;
    }
    if (p.email) {
        linksHtml += `<a href="mailto:${escapeHtml(p.email)}" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/></svg>
            Email
        </a>`;
    }
    linksEl.innerHTML = linksHtml;
}

function closeInstructorProfileModal() {
    document.getElementById('instructorProfileModal').classList.remove('open');
    document.body.style.overflow = '';
}

function highlightCourseCard(courseId) {
    const btn = document.querySelector(`.course-btn[data-id="${courseId}"]`);
    const card = btn ? btn.closest('.course-card') : null;
    if (!card) {
        showToast('That course is hidden by your current filter or search. Try All courses.', 'info');
        return;
    }
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('course-card-highlight');
    setTimeout(() => card.classList.remove('course-card-highlight'), 1600);
}

/* ── MODAL EVENT LISTENERS ── */
function setupModalListeners() {
    document.getElementById('modalFilesList')?.addEventListener('click', (e) => {
        const viewerBtn = e.target.closest('.btn-open-viewer');
        if (viewerBtn) {
            const course = allCourses.find(c => c.id === viewerBtn.dataset.courseId);
            const files = (course && (course.materials?.length ? course.materials : course.files)) || [];
            const file = files[Number(viewerBtn.dataset.fileIdx)];
            if (file) openInAppViewer(file);
            return;
        }

        const dlBtn = e.target.closest('.btn-open-file');
        if (dlBtn) {
            window.downloadCourseFile(dlBtn.dataset.fileName, dlBtn.dataset.fileUrl);
        }
    });

    document.getElementById('viewerCloseBtn')?.addEventListener('click', closeInAppViewer);
    document.getElementById('mediaViewerModal')?.addEventListener('click', (e) => {
        if (e.target === document.getElementById('mediaViewerModal')) closeInAppViewer();
    });

    document.getElementById('materialsModalClose')?.addEventListener('click', closeCourseMaterialsModal);
    document.getElementById('closeMaterialsBtn')?.addEventListener('click', closeCourseMaterialsModal);
    document.getElementById('materialsModal')?.addEventListener('click', (e) => {
        if (e.target === document.getElementById('materialsModal')) closeCourseMaterialsModal();
    });

    document.getElementById('instModalClose')?.addEventListener('click', closeInstructorProfileModal);
    document.getElementById('closeInstModalBtn')?.addEventListener('click', closeInstructorProfileModal);
    document.getElementById('instructorProfileModal')?.addEventListener('click', (e) => {
        if (e.target === document.getElementById('instructorProfileModal')) closeInstructorProfileModal();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (document.getElementById('mediaViewerModal')?.classList.contains('open')) {
                closeInAppViewer();
                return;
            }
            closeCourseMaterialsModal();
            closeInstructorProfileModal();
        }
    });
}

/* ── TOAST MESSAGES ── */
function showToast(msg, type = 'success') {
    const icons = {
        success: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.75 6 6 9-13.5"/></svg>`,
        info:    `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/></svg>`,
        warning: `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/></svg>`,
        error:   `<svg fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/></svg>`,
    };

    const container = document.getElementById('toastContainer') || document.getElementById('toast-container');
    if (!container) return;

    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `${icons[type] || ''}<span>${escapeHtml(msg)}</span>`;
    container.appendChild(t);

    setTimeout(() => {
        t.style.animation = 'toastOut 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards';
        t.addEventListener('animationend', () => t.remove());
    }, 3800);
}
