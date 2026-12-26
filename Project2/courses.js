/* ============================================================
   TALENT FLOW  |  courses.js
   ------------------------------------------------------------
   Student Course Catalog logic.
   ============================================================ */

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
let allCourses = [];
let myEnrollments = new Set();
let searchTerm = '';
let activeFilter = 'all';
let hasLoadError = false;
let cachedAuth = null;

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

    if (!cachedAuth) {
        cachedAuth = await waitForTalentFlowAuth();
    }
    if (!cachedAuth) {
        hasLoadError = true;
        render();
        showToast('Could not load auth provider.', 'error');
        return;
    }

    try {
        await cachedAuth.requireAuth();
    } catch (err) {
        console.error('Auth verification failed:', err);
        return;
    }

    try {
        const [courses, enrollments] = await Promise.all([
            window.TalentFlowData.getPublishedCourses(),
            cachedAuth.listMyEnrollments().catch(() => []),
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
        cachedAuth.logOut();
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
    const notifBtn = document.getElementById('notifBtn');
    const notifPanel = document.getElementById('notifPanel');

    avatarBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        profilePopup?.classList.toggle('open');
        notifPanel?.classList.remove('open');
    });

    notifBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        notifPanel?.classList.toggle('open');
        profilePopup?.classList.remove('open');
    });

    document.addEventListener('click', () => {
        profilePopup?.classList.remove('open');
        notifPanel?.classList.remove('open');
    });

    document.getElementById('clearNotifs')?.addEventListener('click', () => {
        const notifList = document.getElementById('notifList');
        const badge = document.getElementById('notifBadge');
        if (notifList) notifList.innerHTML = '<p class="np-empty">No notifications yet</p>';
        if (badge) {
            badge.textContent = '0';
            badge.setAttribute('data-count', '0');
        }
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
                    <span>${c.lessons || 0} lesson${c.lessons !== 1 ? 's' : ''}</span>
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
        const isEnrolled = myEnrollments.has(courseId);

        btn.addEventListener('click', () => {
            if (isEnrolled) {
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
    const auth = window.TalentFlowAuth;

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
    showToast(`Downloading "${fileName}"...`, 'info');

    if (fileUrl && fileUrl !== '#' && !fileUrl.startsWith('javascript:')) {
        const a = document.createElement('a');
        a.href = fileUrl;
        a.download = fileName;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        a.remove();
    } else {
        const sampleText = `TALENT FLOW COURSE MATERIAL\n` +
                           `============================\n` +
                           `Document: ${fileName}\n` +
                           `Downloaded by Student\n` +
                           `Date: ${new Date().toLocaleDateString()}\n\n` +
                           `Welcome to your course materials on Talent Flow.`;

        const blob = new Blob([sampleText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);

        const downloadLink = document.createElement('a');
        downloadLink.href = url;
        downloadLink.download = fileName.includes('.') ? fileName : `${fileName}.txt`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();

        setTimeout(() => URL.revokeObjectURL(url), 8000);
    }
};

/* ── INSTRUCTOR FILES & MATERIALS MODAL ── */
function openCourseMaterialsModal(courseId) {
    const course = allCourses.find(c => c.id === courseId);
    if (!course) return;

    document.getElementById('modalCourseTitle').textContent = course.title;
    document.getElementById('modalCourseInstructor').textContent = `Taught by ${course.instructorName || 'Instructor'}`;
    document.getElementById('modalInstructorNotes').textContent =
        course.instructorNotes || course.desc || 'Welcome to the course. Below you will find all downloadable files, syllabus slides, and reference links provided for your study.';

    const filesContainer = document.getElementById('modalFilesList');
    const files = course.files || course.materials || [
        { name: `${course.title} Syllabus.pdf`, type: 'PDF Document', size: '2.4 MB', url: '#' },
        { name: 'Lecture Slides and Resources.pdf', type: 'PDF Document', size: '4.1 MB', url: '#' },
        { name: 'Starter Code and Examples.zip', type: 'Zip Archive', size: '8.7 MB', url: '#' }
    ];

    filesContainer.innerHTML = files.map(file => {
        const fName = escapeHtml(file.name);
        const fUrl = escapeHtml(file.url || '#');
        const fType = escapeHtml(file.type || 'Resource file');
        const fSize = escapeHtml(file.size || 'Download');

        return `
        <div class="resource-item">
            <div class="resource-left">
                <div class="resource-icon">
                    <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                        <path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25M9 16.5v.75m3-3v3M15 12v5.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>
                    </svg>
                </div>
                <div style="min-width:0">
                    <p class="resource-title">${fName}</p>
                    <p class="resource-sub">${fType} · ${fSize}</p>
                </div>
            </div>
            <button type="button" class="btn-open-file" data-file-name="${fName}" data-file-url="${fUrl}">
                <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                    <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M12 12.75l-4.5-4.5m4.5 4.5 4.5-4.5M12 12.75V3"/>
                </svg>
                Download
            </button>
        </div>`;
    }).join('');

    document.getElementById('materialsModal').classList.add('open');
    document.body.style.overflow = 'hidden';

    if (!notifiedMaterialAccess.has(courseId)) {
        notifiedMaterialAccess.add(courseId);
        notifyInstructorOfMaterialAccess(course);
    }
}

function closeCourseMaterialsModal() {
    document.getElementById('materialsModal').classList.remove('open');
    document.body.style.overflow = '';
}

/* ── PUBLIC INSTRUCTOR PROFILE MODAL ── */
async function openInstructorProfileModal(courseId) {
    const course = allCourses.find(c => c.id === courseId);
    if (!course) return;

    let profile = {};
    if (course.instructorId && window.TalentFlowData?.getPublicProfile) {
        try {
            profile = await window.TalentFlowData.getPublicProfile(course.instructorId) || {};
        } catch (err) {
            console.error('Could not fetch instructor public profile:', err);
        }
    }

    const name = profile.fullName || course.instructorName || 'TalentFlow Instructor';
    const avatar = profile.avatar || course.instructorAvatar || fallbackAvatar(name);
    const title = profile.title || course.instructorTitle || 'Senior instructor';
    const bio = profile.bio || course.instructorBio || 'Committed educator sharing industry knowledge and helping students achieve their career goals.';
    const education = profile.education || profile.experience
        ? `${profile.experience ? profile.experience + ' years experience · ' : ''}${profile.education || 'Expert educator'}`
        : 'Qualified educator and industry expert';

    document.getElementById('instName').textContent = name;
    document.getElementById('instTitle').textContent = title;
    document.getElementById('instBio').textContent = bio;
    document.getElementById('instEducation').textContent = education;

    const instAvatarEl = document.getElementById('instAvatar');
    instAvatarEl.src = avatar;
    instAvatarEl.onerror = function () { this.onerror = null; this.src = fallbackAvatar(name); };

    const expertiseContainer = document.getElementById('instExpertisePills');
    const tags = profile.expertise ? profile.expertise.split(',').map(t => t.trim()) : ['Instruction', 'Mentorship', 'Curriculum design'];
    expertiseContainer.innerHTML = tags.map(t => `<span class="inst-tag">${escapeHtml(t)}</span>`).join('');

    const socialContainer = document.getElementById('instSocialLinks');
    let linksHtml = '';
    if (profile.website) {
        linksHtml += `<a href="${escapeHtml(profile.website)}" target="_blank" rel="noopener noreferrer" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            Website
        </a>`;
    }
    if (profile.linkedin) {
        linksHtml += `<a href="${escapeHtml(profile.linkedin)}" target="_blank" rel="noopener noreferrer" class="inst-social-btn">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            LinkedIn
        </a>`;
    }
    if (!linksHtml) linksHtml = `<span style="font-size:12px;color:var(--text-tertiary);">Instructor verified on Talent Flow.</span>`;
    socialContainer.innerHTML = linksHtml;

    const instCoursesList = document.getElementById('instCoursesList');
    const instructorCourses = allCourses.filter(c =>
        (c.instructorId && c.instructorId === course.instructorId) ||
        (c.instructorName && c.instructorName === course.instructorName)
    );

    instCoursesList.innerHTML = instructorCourses.map(ic => `
        <div class="inst-course-item" data-course-id="${escapeHtml(ic.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(ic.title)}">
            <img src="${escapeHtml(ic.thumb || 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=100&q=80')}" alt="${escapeHtml(ic.title)}" class="inst-course-thumb" onerror="this.src='https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=100&q=80'">
            <span class="inst-course-title">${escapeHtml(ic.title)}</span>
            <span class="inst-course-lessons">${ic.lessons || 0} lessons</span>
            <svg class="inst-course-chevron" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="m8.25 4.5 7.5 7.5-7.5 7.5"/></svg>
        </div>
    `).join('');

    instCoursesList.querySelectorAll('.inst-course-item').forEach(item => {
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

    document.getElementById('instructorProfileModal').classList.add('open');
    document.body.style.overflow = 'hidden';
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
        const btn = e.target.closest('.btn-open-file');
        if (!btn) return;
        window.downloadCourseFile(btn.dataset.fileName, btn.dataset.fileUrl);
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
