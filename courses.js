
// ═══════════════════════════════════════════
//  DATA & STATE (Instructor Courses)
// ═══════════════════════════════════════════
let courses = [];

let currentFilter = 'all';
let currentSearch = '';
let isSortedAsc = true;
let editingCourseId = null;
let drawerCourseId = null;
let currentInstructorId = null;
let hasLoadError = false;

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeFileUrl(url) {
    if (!url) return '';
    try {
        const u = new URL(url);
        return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
    } catch {
        return '';
    }
}

// ═══════════════════════════════════════════
//  LOADING SKELETONS & DATA FETCH
// ═══════════════════════════════════════════
function renderSkeletonGrid() {
    const grid = document.getElementById('course-grid');
    if (!grid) return;
    grid.innerHTML = Array.from({ length: 3 }).map(() => `
        <div class="skeleton-card" aria-hidden="true">
            <div class="skel-block" style="width:100%;height:160px;border-radius:0;"></div>
            <div style="padding:16px;display:flex;flex-direction:column;gap:8px;">
                <div class="skel-block" style="width:72%;height:20px;"></div>
                <div class="skel-block" style="width:92%;height:14px;"></div>
                <div class="skel-block" style="width:45%;height:14px;margin-top:4px;"></div>
            </div>
        </div>
    `).join('');
}

async function fetchCoursesAndRender() {
    hasLoadError = false;
    renderSkeletonGrid();
    try {
        courses = await TalentFlowData.getCourses(currentInstructorId);
    } catch (err) {
        console.error('Loading courses failed:', err);
        hasLoadError = true;
        showToast('Could not load courses', 'Check your connection and refresh.', 'error');
    }
    renderCourses();
}

// ═══════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════
function waitForInstructorBackend(timeoutMs = 10000) {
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

document.addEventListener('DOMContentLoaded', async () => {
    renderSkeletonGrid();
    initMobileMenu();

    const backend = await waitForInstructorBackend();
    if (!backend) {
        hasLoadError = true;
        renderCourses();
        showToast('Connection failed', 'Could not connect to backend services. Please refresh.', 'error');
        return;
    }

    const user = await backend.auth.requireAuth();
    if (!user) return;
    currentInstructorId = user.uid;

    initFilters();
    initSearch();
    initSort();
    initModal();
    initDrawer();

    await fetchCoursesAndRender();
});

// ═══════════════════════════════════════════
//  RENDER COURSES
// ═══════════════════════════════════════════
function renderCourses() {
    const grid = document.getElementById('course-grid');
    if (!grid) return;

    if (hasLoadError) {
        grid.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon-box error" aria-hidden="true">
                    <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/>
                    </svg>
                </div>
                <h3>Unable to load courses</h3>
                <p>Check your internet connection and try loading your courses again.</p>
                <button class="btn-primary-inline" type="button" onclick="fetchCoursesAndRender()">Try again</button>
            </div>`;
        return;
    }

    let list = courses.filter(c => {
        const matchFilter = currentFilter === 'all' || c.status === currentFilter;
        const matchSearch = (c.title || '').toLowerCase().includes(currentSearch);
        return matchFilter && matchSearch;
    });

    list.sort((a, b) => {
        const cmp = (a.title || '').localeCompare(b.title || '');
        return isSortedAsc ? cmp : -cmp;
    });

    if (!list.length) {
        if (courses.length > 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon-box" aria-hidden="true">
                        <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                            <path d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>
                        </svg>
                    </div>
                    <h3>No matching courses</h3>
                    <p>No courses match your active filter or search query.</p>
                    <button class="btn-primary-inline" type="button" onclick="resetCourseFilters()">Clear filters</button>
                </div>`;
        } else {
            grid.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon-box" aria-hidden="true">
                        <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M6 20.25h12m-7.5-3v3m3-3v3m-10.125-3h17.25c.621 0 1.125-.504 1.125-1.125V4.875c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125Z" />
                        </svg>
                    </div>
                    <h3>No courses created yet</h3>
                    <p>Create your first course to upload materials and enroll students.</p>
                    <button class="btn-primary-inline" type="button" onclick="openAddModal()">Create course</button>
                </div>`;
        }
        return;
    }

    grid.innerHTML = list.map((c, i) => `
        <div class="course-card" style="animation-delay:${i * 50}ms" data-id="${c.id}">
            <div class="course-thumb">
                <img src="${escapeHtml(c.thumb)}" alt="${escapeHtml(c.alt || c.title)}" onerror="this.src='https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=400&q=80'">
                ${c.materials.length ? `
                <span class="mat-chip">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" /></svg>
                    ${c.materials.length} file${c.materials.length > 1 ? 's' : ''}
                </span>` : ''}
            </div>
            <div class="course-info">
                <p class="course-title">${escapeHtml(c.title)}</p>
                ${c.desc ? `<p class="course-desc">${escapeHtml(c.desc)}</p>` : ''}
                <div class="course-meta">
                    <span class="dot ${c.status}" aria-hidden="true"></span>
                    <span>${capitalize(c.status)} · ${c.lessons} lesson${c.lessons !== 1 ? 's' : ''}</span>
                </div>
            </div>
            <div class="card-actions">
                <button class="card-action-btn" onclick="openDrawer('${c.id}')">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" /></svg>
                    Materials
                </button>
                <button class="card-action-btn primary" onclick="openEditModal('${c.id}')">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" /></svg>
                    Edit
                </button>
                <button class="card-action-btn danger" onclick="deleteCourse('${c.id}')" title="Delete course" aria-label="Delete ${escapeHtml(c.title)}">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
                </button>
            </div>
        </div>
    `).join('');
}

async function deleteCourse(id) {
    const course = courses.find(c => c.id === id);
    if (!course) return;
    if (!confirm(`Delete "${course.title}"? This will remove the course and its uploaded files.`)) return;

    try {
        await TalentFlowData.deleteCourse(id, course.materials || []);
        courses = courses.filter(c => c.id !== id);
        if (drawerCourseId === id) closeDrawer();
        renderCourses();
        showToast('Course deleted', `"${course.title}" has been removed.`, 'info');
    } catch (err) {
        console.error('Deleting course failed:', err);
        showToast('Delete failed', err?.message || 'Could not delete the course.', 'error');
    }
}

function resetCourseFilters() {
    currentFilter = 'all';
    currentSearch = '';
    const searchEl = document.querySelector('.search-wrap input');
    if (searchEl) searchEl.value = '';
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
    renderCourses();
}

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

// ═══════════════════════════════════════════
//  FILTERS / SEARCH / SORT
// ═══════════════════════════════════════════
function initFilters() {
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderCourses();
        });
    });
}

function initSearch() {
    document.querySelector('.search-wrap input').addEventListener('input', e => {
        currentSearch = e.target.value.toLowerCase().trim();
        renderCourses();
    });
}

function initSort() {
    const btn = document.getElementById('sort-btn');
    const lbl = document.getElementById('sort-label');
    btn.addEventListener('click', () => {
        isSortedAsc = !isSortedAsc;
        btn.classList.toggle('desc', !isSortedAsc);
        if (lbl) lbl.textContent = isSortedAsc ? 'Sort A to Z' : 'Sort Z to A';
        renderCourses();
    });
}

// ═══════════════════════════════════════════
//  MODAL — ADD / EDIT COURSE
// ═══════════════════════════════════════════
let pendingMaterials = [];
let pendingThumbFile = null;

function initModal() {
    const modal = document.getElementById('course-modal');
    document.getElementById('open-add-modal').addEventListener('click', () => openAddModal());
    document.getElementById('modal-close').addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

    document.querySelectorAll('.modal-tab').forEach(tab => {
        tab.addEventListener('click', () => goToStep(parseInt(tab.dataset.step, 10)));
    });
    document.querySelectorAll('.next-btn').forEach(btn => {
        btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.next, 10)));
    });
    document.querySelectorAll('.back-btn').forEach(btn => {
        btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.back, 10)));
    });

    const thumbDrop = document.getElementById('thumb-drop');
    const thumbFileInput = document.getElementById('f-thumb-file');
    const thumbUrlInput = document.getElementById('f-thumb-url');

    thumbDrop.addEventListener('click', () => thumbFileInput.click());
    thumbDrop.addEventListener('dragover', e => { e.preventDefault(); thumbDrop.classList.add('drag-over'); });
    thumbDrop.addEventListener('dragleave', () => thumbDrop.classList.remove('drag-over'));
    thumbDrop.addEventListener('drop', e => {
        e.preventDefault(); thumbDrop.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) stageThumbFile(file);
    });
    thumbFileInput.addEventListener('change', () => {
        if (thumbFileInput.files[0]) stageThumbFile(thumbFileInput.files[0]);
        thumbFileInput.value = '';
    });
    thumbUrlInput.addEventListener('input', () => {
        const url = thumbUrlInput.value.trim();
        if (url) {
            pendingThumbFile = null;
            showThumbPreview(url);
        }
    });

    const dropZone = document.getElementById('file-drop-zone');
    const matInput = document.getElementById('f-materials');
    document.getElementById('browse-files-btn').addEventListener('click', e => { e.stopPropagation(); matInput.click(); });
    dropZone.addEventListener('click', () => matInput.click());
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', e => {
        e.preventDefault(); dropZone.classList.remove('drag-over');
        addPendingFiles(e.dataTransfer.files);
    });
    matInput.addEventListener('change', () => { addPendingFiles(matInput.files); matInput.value = ''; });

    document.getElementById('f-notify').addEventListener('change', e => {
        document.getElementById('notify-label').textContent = e.target.checked ? 'Notifications on' : 'Notifications off';
    });

    document.getElementById('course-submit').addEventListener('click', submitCourse);
}

function openAddModal() {
    editingCourseId = null;
    pendingMaterials = [];
    pendingThumbFile = null;
    resetModalForm();
    document.getElementById('modal-title').textContent = 'Add new course';
    document.getElementById('course-submit').textContent = 'Create course';
    goToStep(1);
    document.getElementById('course-modal').classList.add('open');
}

function openEditModal(id) {
    const course = courses.find(c => c.id === id);
    if (!course) return;
    editingCourseId = id;
    pendingMaterials = [...course.materials];
    pendingThumbFile = null;
    resetModalForm();
    document.getElementById('modal-title').textContent = 'Edit course';
    document.getElementById('course-submit').textContent = 'Save changes';

    document.getElementById('f-title').value = course.title;
    document.getElementById('f-desc').value = course.desc || '';
    document.getElementById('f-thumb-url').value = course.thumb;
    showThumbPreview(course.thumb);
    document.getElementById('f-lessons').value = course.lessons;
    document.getElementById('f-status').value = course.status;
    document.getElementById('f-notify').checked = course.notify;
    document.getElementById('notify-label').textContent = course.notify ? 'Notifications on' : 'Notifications off';

    renderPendingFiles();
    goToStep(1);
    document.getElementById('course-modal').classList.add('open');
}

function closeModal() {
    document.getElementById('course-modal').classList.remove('open');
    pendingMaterials = [];
    pendingThumbFile = null;
}

function resetModalForm() {
    const titleEl = document.getElementById('f-title');
    titleEl.classList.remove('input-error');
    titleEl.value = '';
    document.getElementById('f-desc').value = '';
    document.getElementById('f-thumb-url').value = '';
    document.getElementById('f-lessons').value = 1;
    document.getElementById('f-status').value = 'draft';
    document.getElementById('f-notify').checked = true;
    document.getElementById('notify-label').textContent = 'Notifications on';
    document.getElementById('thumb-preview').style.display = 'none';
    document.getElementById('thumb-preview-placeholder').style.display = 'block';
    document.getElementById('uploaded-files-list').innerHTML = '';
}

function goToStep(step) {
    document.querySelectorAll('.modal-tab').forEach(t => t.classList.toggle('active', parseInt(t.dataset.step, 10) === step));
    document.querySelectorAll('.modal-step').forEach(s => s.classList.toggle('active', parseInt(s.dataset.step, 10) === step));
}

function stageThumbFile(file) {
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
        showToast('Image too large', 'Please choose an image under 5 MB.', 'warn');
        return;
    }
    pendingThumbFile = file;
    const reader = new FileReader();
    reader.onload = e => showThumbPreview(e.target.result);
    reader.readAsDataURL(file);
}

function showThumbPreview(src) {
    const img = document.getElementById('thumb-preview');
    const placeholder = document.getElementById('thumb-preview-placeholder');
    img.src = src;
    img.style.display = 'block';
    placeholder.style.display = 'none';
}

function addPendingFiles(fileList) {
    const MAX_MAT_SIZE = 200 * 1024 * 1024;
    Array.from(fileList).forEach(f => {
        if (f.size > MAX_MAT_SIZE) {
            showToast('File too large', `"${f.name}" exceeds the 200 MB limit.`, 'warn');
            return;
        }
        pendingMaterials.push({
            name: f.name,
            size: formatSize(f.size),
            type: fileType(f.name),
            mimeType: f.type || '',
            _file: f
        });
    });
    renderPendingFiles();
}

function renderPendingFiles() {
    const list = document.getElementById('uploaded-files-list');
    list.innerHTML = pendingMaterials.map((m, i) => `
        <div class="file-item" style="animation-delay:${i * 40}ms">
            <span class="file-icon ${escapeHtml(m.type)}">${escapeHtml((m.type || 'file').toUpperCase())}</span>
            <span class="file-name">${escapeHtml(m.name)}</span>
            <span class="file-size">${escapeHtml(m.size)}</span>
            <button class="file-remove" type="button" aria-label="Remove file" onclick="removePendingFile(${i})">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12"/></svg>
            </button>
        </div>
    `).join('');
}

function removePendingFile(i) {
    pendingMaterials.splice(i, 1);
    renderPendingFiles();
}

async function submitCourse() {
    const titleEl = document.getElementById('f-title');
    const title = titleEl.value.trim();
    if (!title) {
        titleEl.classList.add('input-error');
        goToStep(1);
        titleEl.focus();
        showToast('Missing title', 'Please enter a course title.', 'warn');
        return;
    }
    titleEl.classList.remove('input-error');

    const submitBtn = document.getElementById('course-submit');
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;

    const thumbUrlInput = document.getElementById('f-thumb-url');
    let thumbUrl = thumbUrlInput.value.trim() ||
        'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=400&q=80';

    if (pendingThumbFile) {
        submitBtn.textContent = 'Uploading image...';
        try {
            thumbUrl = await TalentFlowData.uploadCourseThumbnail(currentInstructorId, pendingThumbFile);
            thumbUrlInput.value = thumbUrl;
            pendingThumbFile = null;
        } catch (err) {
            console.error('Thumbnail upload failed:', err);
            showToast('Image upload failed', 'Saved with the URL or default image instead.', 'warn');
        }
    }

    // Upload any newly staged material files to Supabase Storage
    const toUpload = pendingMaterials.filter(m => m._file);
    const uploadedMaterials = [];
    const folderKey = editingCourseId || 'draft';

    try {
        let idx = 0;
        for (const m of pendingMaterials) {
            if (m._file) {
                idx++;
                submitBtn.textContent = `Uploading file ${idx}/${toUpload.length}...`;
                const uploaded = await TalentFlowData.uploadCourseMaterial(currentInstructorId, folderKey, m._file);
                uploadedMaterials.push({
                    name: m.name,
                    size: m.size,
                    type: m.type,
                    url: uploaded.url,
                    path: uploaded.path,
                    mimeType: uploaded.mimeType,
                });
            } else {
                const { _file, ...rest } = m;
                uploadedMaterials.push(rest);
            }
        }
    } catch (err) {
        console.error('Uploading course materials failed:', err);
        showToast('Upload failed', err?.message || 'Could not upload material files. Check storage bucket.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
        return;
    }

    const courseData = {
        title,
        desc: document.getElementById('f-desc').value.trim(),
        thumb: thumbUrl,
        alt: title.split(' ')[0],
        lessons: parseInt(document.getElementById('f-lessons').value, 10) || 1,
        status: document.getElementById('f-status').value,
        notify: document.getElementById('f-notify').checked,
        materials: uploadedMaterials,
    };

    submitBtn.textContent = 'Saving...';

    try {
        if (editingCourseId !== null) {
            await TalentFlowData.saveCourse(currentInstructorId, courseData, editingCourseId);
            const idx = courses.findIndex(c => c.id === editingCourseId);
            courses[idx] = { ...courses[idx], ...courseData };
            showToast('Course updated', `"${title}" has been saved.`, 'success');
        } else {
            const newId = await TalentFlowData.saveCourse(currentInstructorId, courseData);
            courses.unshift({ id: newId, ...courseData });
            showToast('Course created', `"${title}" added to your courses.`, 'success');
        }
        renderCourses();
        closeModal();
    } catch (err) {
        console.error('Saving course failed:', err);
        showToast('Save failed', 'Could not save the course. Please try again.', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
    }
}

// ═══════════════════════════════════════════
//  DRAWER — MATERIALS + ACTIVITY
// ═══════════════════════════════════════════
function initDrawer() {
    document.getElementById('drawer-close').addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);

    document.querySelectorAll('.drawer-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.drawer-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const pane = tab.dataset.dtab;
            document.querySelectorAll('.drawer-tab-pane').forEach(p => p.classList.toggle('active', p.id === `dtab-${pane}`));
        });
    });

    const drawerInput = document.getElementById('drawer-file-input');
    const uploadBtn = document.getElementById('drawer-upload-btn');
    uploadBtn.addEventListener('click', () => drawerInput.click());

    drawerInput.addEventListener('change', async () => {
        if (!drawerCourseId) return;
        const course = courses.find(c => c.id === drawerCourseId);
        if (!course) return;

        const files = Array.from(drawerInput.files || []);
        drawerInput.value = '';
        if (!files.length) return;

        const originalHtml = uploadBtn.innerHTML;
        uploadBtn.disabled = true;

        try {
            let uploadedCount = 0;
            for (let i = 0; i < files.length; i++) {
                const f = files[i];
                if (f.size > 200 * 1024 * 1024) {
                    showToast('File too large', `"${f.name}" exceeds 200 MB.`, 'warn');
                    continue;
                }
                uploadBtn.textContent = `Uploading ${i + 1}/${files.length}...`;
                const uploaded = await TalentFlowData.uploadCourseMaterial(currentInstructorId, course.id, f);
                course.materials.push({
                    name: f.name,
                    size: formatSize(f.size),
                    type: fileType(f.name),
                    url: uploaded.url,
                    path: uploaded.path,
                    mimeType: uploaded.mimeType,
                });
                uploadedCount++;
            }

            if (uploadedCount > 0) {
                await TalentFlowData.updateCourseMaterials(course.id, course.materials);
                renderDrawerFiles(course);
                document.getElementById('drawer-subtitle').textContent =
                    `${course.materials.length} material${course.materials.length !== 1 ? 's' : ''} · ${capitalize(course.status)}`;
                renderCourses();
                showToast('Files uploaded', `${uploadedCount} file(s) added to "${course.title}".`, 'success');
            }
        } catch (err) {
            console.error('Uploading drawer materials failed:', err);
            showToast('Upload failed', err?.message || 'Could not upload file. Check storage bucket.', 'error');
        } finally {
            uploadBtn.disabled = false;
            uploadBtn.innerHTML = originalHtml;
        }
    });
}

function openDrawer(id) {
    drawerCourseId = id;
    const course = courses.find(c => c.id === id);
    if (!course) return;

    document.getElementById('drawer-title').textContent = course.title;
    document.getElementById('drawer-subtitle').textContent = `${course.materials.length} material${course.materials.length !== 1 ? 's' : ''} · ${capitalize(course.status)}`;

    document.querySelectorAll('.drawer-tab').forEach((t, i) => t.classList.toggle('active', i === 0));
    document.querySelectorAll('.drawer-tab-pane').forEach((p, i) => p.classList.toggle('active', i === 0));

    renderDrawerFiles(course);
    renderDrawerActivity(id);

    document.getElementById('materials-drawer').classList.add('open');
    document.getElementById('drawer-backdrop').classList.add('open');
}

function closeDrawer() {
    document.getElementById('materials-drawer').classList.remove('open');
    document.getElementById('drawer-backdrop').classList.remove('open');
    drawerCourseId = null;
}

function renderDrawerFiles(course) {
    const container = document.getElementById('drawer-files');
    if (!course.materials.length) {
        container.innerHTML = '<p class="activity-empty">No materials uploaded yet.</p>';
        return;
    }
    container.innerHTML = course.materials.map((m, i) => {
        const url = safeFileUrl(m.url);
        return `
        <div class="file-item" style="animation-delay:${i * 40}ms">
            <span class="file-icon ${escapeHtml(m.type)}">${escapeHtml((m.type || 'file').toUpperCase())}</span>
            <span class="file-name">${escapeHtml(m.name)}</span>
            <span class="file-size">${escapeHtml(m.size)}</span>
            ${url ? `<a class="file-open-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open</a>` : ''}
            <button class="file-remove" type="button" aria-label="Remove file" onclick="removeDrawerFile('${course.id}',${i})">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12"/></svg>
            </button>
        </div>`;
    }).join('');
}

async function removeDrawerFile(courseId, idx) {
    const course = courses.find(c => c.id === courseId);
    if (!course) return;
    const [removed] = course.materials.splice(idx, 1);
    renderDrawerFiles(course);
    document.getElementById('drawer-subtitle').textContent = `${course.materials.length} material${course.materials.length !== 1 ? 's' : ''} · ${capitalize(course.status)}`;
    renderCourses();

    try {
        await TalentFlowData.updateCourseMaterials(course.id, course.materials);
        if (removed?.path) {
            await TalentFlowData.removeCourseMaterialFile(removed.path);
        }
    } catch (err) {
        console.error('Removing material failed to sync:', err);
        showToast('Sync failed', 'Removed here but may not have saved. Try refreshing.', 'warn');
    }
}

function renderDrawerActivity(courseId) {
    const container = document.getElementById('drawer-activity-list');
    if (!container) return;
    container.innerHTML = '<div class="activity-empty">Loading...</div>';

    if (!window.TalentFlowNotifications || !currentInstructorId) {
        container.innerHTML = '<div class="activity-empty">No student activity yet for this course.</div>';
        return;
    }

    TalentFlowNotifications.getForCourse(currentInstructorId, courseId)
        .then((activity) => {
            if (drawerCourseId !== courseId) return;

            if (!activity.length) {
                container.innerHTML = '<div class="activity-empty">No student activity yet for this course.</div>';
                return;
            }

            container.innerHTML = activity.map(a => {
                const avatar = a.studentAvatar || (window.TalentFlowAuth?.initialsAvatar ? TalentFlowAuth.initialsAvatar(a.studentName) : '');
                return `
                <div class="activity-item">
                    <img src="${avatar}" alt="${escapeHtml(a.studentName)}">
                    <div class="activity-body">
                        <strong>${escapeHtml(a.studentName)}</strong>
                        <p>${escapeHtml(a.message)}</p>
                        <span class="at">${relativeTime(a.createdAt)}</span>
                    </div>
                </div>`;
            }).join('');
        })
        .catch((err) => {
            console.error('Loading course activity failed:', err);
            if (drawerCourseId === courseId) {
                container.innerHTML = '<div class="activity-empty">Could not load activity. Try again.</div>';
            }
        });
}

function relativeTime(iso) {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.round(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`;
    const days = Math.round(hrs / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ═══════════════════════════════════════════
//  TOAST
// ═══════════════════════════════════════════
function showToast(title, msg, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const el = document.createElement('div');
    el.className = 'toast';

    const icons = {
        success: '<path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
        warn:    '<path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/>',
        error:   '<path d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
        info:    '<path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/>'
    };

    el.innerHTML = `
        <div class="toast-icon ${type}">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${icons[type] || icons.info}</svg>
        </div>
        <div>
            <div class="toast-title">${escapeHtml(title)}</div>
            <div class="toast-msg">${escapeHtml(msg)}</div>
        </div>
    `;
    container.appendChild(el);

    const dismiss = () => {
        el.classList.add('exit');
        setTimeout(() => el.remove(), 300);
    };
    el.addEventListener('click', dismiss);
    setTimeout(dismiss, 4500);
}

// ═══════════════════════════════════════════
//  MOBILE MENU (<= 768px only)
// ═══════════════════════════════════════════
function initMobileMenu() {
    let hamburger = document.getElementById('hamburger-btn');
    let overlay = document.getElementById('sidebar-overlay');
    let closeBtn = document.getElementById('sb-close-btn');
    const sidebar = document.getElementById('sidebar');
    if (!hamburger || !sidebar) return;

    const hbClone = hamburger.cloneNode(true);
    hamburger.replaceWith(hbClone);
    hamburger = hbClone;

    if (closeBtn) {
        const closeClone = closeBtn.cloneNode(true);
        closeBtn.replaceWith(closeClone);
        closeBtn = closeClone;
    }

    if (overlay) {
        const overlayClone = overlay.cloneNode(true);
        overlay.replaceWith(overlayClone);
        overlay = overlayClone;
    }

    const mobileMq = window.matchMedia('(max-width: 768px)');

    function setMenuState(open, restoreFocus = false) {
        const shouldOpen = Boolean(open && mobileMq.matches);
        sidebar.classList.toggle('mobile-open', shouldOpen);
        if (overlay) overlay.classList.toggle('open', shouldOpen);
        hamburger.classList.toggle('open', shouldOpen);
        hamburger.setAttribute('aria-expanded', String(shouldOpen));
        hamburger.setAttribute('aria-label', shouldOpen ? 'Close navigation menu' : 'Open navigation menu');
        document.body.style.overflow = shouldOpen ? 'hidden' : '';

        if (shouldOpen) {
            const notifPanel = document.getElementById('notif-panel');
            const notifBackdrop = document.getElementById('notif-backdrop');
            if (notifPanel) notifPanel.classList.remove('open');
            if (notifBackdrop) notifBackdrop.classList.remove('open');
        } else if (restoreFocus && mobileMq.matches) {
            hamburger.focus();
        }
    }

    hamburger.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        if (!mobileMq.matches) return;
        const isOpen = sidebar.classList.contains('mobile-open');
        setMenuState(!isOpen, isOpen);
    });

    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopImmediatePropagation();
            setMenuState(false, true);
        });
    }

    if (overlay) {
        overlay.addEventListener('click', (e) => {
            e.stopImmediatePropagation();
            setMenuState(false, true);
        });
    }

    sidebar.querySelectorAll('.sidebar-link').forEach(link => {
        link.addEventListener('click', () => {
            if (mobileMq.matches && sidebar.classList.contains('mobile-open')) {
                setMenuState(false);
            }
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebar.classList.contains('mobile-open')) {
            setMenuState(false, true);
        }
    });

    const handleViewportChange = (e) => {
        if (!e.matches && sidebar.classList.contains('mobile-open')) {
            setMenuState(false);
        }
    };

    if (mobileMq.addEventListener) {
        mobileMq.addEventListener('change', handleViewportChange);
    } else if (mobileMq.addListener) {
        mobileMq.addListener(handleViewportChange);
    }
}

// ═══════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════
function fileType(name) {
    const ext = (name || '').split('.').pop().toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (['doc', 'docx', 'xls', 'xlsx', 'txt', 'csv'].includes(ext)) return 'doc';
    if (['ppt', 'pptx'].includes(ext)) return 'ppt';
    if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return 'vid';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'img';
    if (['zip', 'rar'].includes(ext)) return 'zip';
    return 'other';
}

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

window.fetchCoursesAndRender = fetchCoursesAndRender;
window.resetCourseFilters = resetCourseFilters;
window.openAddModal = openAddModal;
window.openEditModal = openEditModal;
window.deleteCourse = deleteCourse;
window.openDrawer = openDrawer;
window.removePendingFile = removePendingFile;
window.removeDrawerFile = removeDrawerFile;
