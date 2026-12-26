/* ============================================================
   TALENT FLOW  |  profile.js
   ------------------------------------------------------------
   Shared by instructor-profile.html and student-profile.html.
   ============================================================ */

const CONFIG = {
  instructor: {
    tagClass: 'tag-chip',
    linkClass: '',
    storageKey: 'tf_instructor_profile',
    roleLabel: 'Instructor',
    fields: ['fullName', 'title', 'bio', 'expertise', 'experience', 'education', 'linkedin', 'website'],
    toView(p) {
      return {
        name: p.fullName || '',
        title: p.title || '',
        bio: p.bio || '',
        metaValue: p.experience ? `${p.experience} yr${String(p.experience) === '1' ? '' : 's'}` : '—',
        tags: p.expertise || '',
        educationText: p.education || '',
        links: [
          p.linkedin ? { label: 'LinkedIn', url: p.linkedin } : null,
          p.website  ? { label: 'Website',  url: p.website  } : null,
        ].filter(Boolean),
      };
    },
  },
  student: {
    tagClass: 'profile-tag',
    linkClass: 'profile-link',
    storageKey: 'tf_student_profile',
    roleLabel: 'Student',
    fields: ['fullName', 'email', 'educationLevel', 'fieldOfStudy', 'bio', 'interests', 'goals', 'linkedin', 'github'],
    toView(p) {
      return {
        name: p.fullName || '',
        title: p.educationLevel || '',
        bio: p.bio || '',
        metaValue: p.fieldOfStudy || '—',
        tags: p.interests || '',
        educationText: p.goals || '',
        links: [
          p.linkedin ? { label: 'LinkedIn', url: p.linkedin } : null,
          p.github   ? { label: 'GitHub',   url: p.github   } : null,
        ].filter(Boolean),
      };
    },
  },
};

function renderTags(container, text, tagClass) {
  if (!container) return;
  container.innerHTML = '';
  (text || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((tag) => {
    const span = document.createElement('span');
    span.className = tagClass;
    span.textContent = tag;
    container.appendChild(span);
  });
}

function renderLinks(container, links, linkClass) {
  if (!container) return;
  container.innerHTML = '';
  links.forEach(({ label, url }) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (linkClass) a.className = linkClass;
    a.textContent = label;
    container.appendChild(a);
  });
}

function readProfileBridge(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error('Could not read the shared profile bridge:', err);
    return null;
  }
}

function writeProfileBridge(key, patch) {
  try {
    const merged = { ...(readProfileBridge(key) || {}), ...patch };
    localStorage.setItem(key, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent('tf-profile-updated', { detail: { key } }));
  } catch (err) {
    console.error('Could not update the shared profile bridge:', err);
  }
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

document.addEventListener('DOMContentLoaded', () => {
  const pageType = document.body.dataset.profilePage;
  const cfg = CONFIG[pageType];
  if (!cfg) return;

  const loadingEl   = document.getElementById('profileLoading');
  const errorEl     = document.getElementById('profileError');
  const errorTextEl = document.getElementById('profileErrorText');
  const retryBtn    = document.getElementById('profileRetryBtn');
  const viewSection = document.getElementById('profileView');
  const formSection = document.getElementById('profileFormSection');

  function setStage(stage, message) {
    if (loadingEl) loadingEl.hidden = stage !== 'loading';
    if (errorEl)   errorEl.hidden   = stage !== 'error';
    if (stage === 'error' && errorTextEl && message) errorTextEl.textContent = message;
    if (stage === 'loading' || stage === 'error') {
      if (viewSection) viewSection.hidden = true;
      if (formSection) formSection.hidden = true;
    }
  }

  async function boot() {
    setStage('loading');

    const auth = await waitForTalentFlowAuth();
    if (!auth) {
      setStage('error', 'Could not reach the sign in service. Check your connection and try again.');
      return;
    }

    let user;
    try {
      user = await auth.requireAuth();
    } catch (err) {
      console.error('Could not verify sign in:', err);
      setStage('error', 'Could not verify your account session. Please try again.');
      return;
    }
    if (!user) return;

    let profile = {};
    try {
      profile = (await auth.loadProfile(user.uid)) || {};
    } catch (err) {
      console.error('Profile read failed — showing the blank form instead:', err);
    }

    const form          = document.getElementById('profileForm');
    const avatarPreview = document.getElementById('avatarPreview');
    const avatarInput   = document.getElementById('avatarInput');
    const logoutBtn     = document.getElementById('logoutBtn');
    const editBtn       = document.getElementById('editProfileBtn');
    const topbarAvatar  = document.getElementById('nav-avatar-img');
    const submitBtn     = form ? form.querySelector('button[type="submit"]') : null;

    const fallbackAvatarUrl = user.photoURL || auth.initialsAvatar(profile.fullName || user.displayName || user.email);
    let pendingAvatarFile = null;

    function fillForm(p) {
      cfg.fields.forEach((id) => {
        const el = document.getElementById(id);
        if (el && p[id] !== undefined) el.value = p[id];
      });
      const nameEl = document.getElementById('fullName');
      if (nameEl && !nameEl.value) nameEl.value = user.displayName || '';
      const emailEl = document.getElementById('email');
      if (emailEl && !emailEl.value) emailEl.value = user.email || '';
      if (avatarPreview) avatarPreview.src = p.avatar || fallbackAvatarUrl;
    }

    function showForm() {
      setStage('ready');
      pendingAvatarFile = null;
      fillForm(profile);
      if (viewSection) viewSection.hidden = true;
      if (formSection) formSection.hidden = false;
    }

    function showView(p) {
      setStage('ready');
      const v = cfg.toView(p);
      document.getElementById('viewAvatar').src = p.avatar || fallbackAvatarUrl;
      document.getElementById('viewName').textContent = v.name || user.displayName || 'Talent Flow User';
      document.getElementById('viewTitle').textContent = v.title;
      document.getElementById('viewBio').textContent = v.bio;
      document.getElementById('viewExperience').textContent = v.metaValue;
      document.getElementById('viewEmail').textContent = p.email || user.email || '';
      renderTags(document.getElementById('viewExpertise'), v.tags, cfg.tagClass);
      document.getElementById('viewEducation').textContent = v.educationText;
      renderLinks(document.getElementById('viewLinks'), v.links, cfg.linkClass);

      if (formSection) formSection.hidden = true;
      if (viewSection) viewSection.hidden = false;
    }

    if (topbarAvatar && profile.avatar) topbarAvatar.src = profile.avatar;
    if (cfg.storageKey && profile.profileCompleted) {
      writeProfileBridge(cfg.storageKey, {
        fullName: profile.fullName || '',
        email: profile.email || user.email || '',
        bio: profile.bio || '',
        avatar: profile.avatar || '',
        role: cfg.roleLabel || '',
        profileCompleted: true,
      });
    }

    if (profile.profileCompleted) showView(profile);
    else showForm();

    editBtn?.addEventListener('click', showForm);

    avatarInput?.addEventListener('change', () => {
      const file = avatarInput.files && avatarInput.files[0];
      if (!file) return;
      pendingAvatarFile = file;
      const reader = new FileReader();
      reader.onload = () => { if (avatarPreview) avatarPreview.src = reader.result; };
      reader.readAsDataURL(file);
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const isFirstCompletion = !profile.profileCompleted;
      const data = { profileCompleted: true };
      cfg.fields.forEach((id) => {
        const el = document.getElementById(id);
        if (el) data[id] = el.value.trim();
      });

      const originalLabel = submitBtn ? submitBtn.textContent : '';

      if (pendingAvatarFile) {
        const fileToUpload = pendingAvatarFile;
        pendingAvatarFile = null;
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Uploading photo...'; }
        try {
          data.avatar = await auth.uploadAvatar(user.uid, fileToUpload);
        } catch (err) {
          console.error('Avatar upload failed — keeping the previous photo:', err);
          if (profile.avatar) data.avatar = profile.avatar;
        }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
      } else if (profile.avatar) {
        data.avatar = profile.avatar;
      }

      Object.assign(profile, data);

      try {
        await auth.saveProfile(user.uid, data);
      } catch (err) {
        console.error('Profile save failed:', err);
        if (submitBtn) submitBtn.textContent = originalLabel;
        alert(auth.friendlyError ? auth.friendlyError(err) : 'Could not save your profile. Please try again.');
        return;
      }

      if (cfg.storageKey) {
        writeProfileBridge(cfg.storageKey, {
          ...data,
          email: profile.email || user.email || '',
          role: cfg.roleLabel || '',
        });
      }

      if (topbarAvatar && profile.avatar) topbarAvatar.src = profile.avatar;

      if (isFirstCompletion) {
        auth.redirectToRoleProfile(cfg.roleLabel, user, true);
      } else {
        showView(profile);
      }
    });

    logoutBtn?.addEventListener('click', () => auth.logOut());
  }

  retryBtn?.addEventListener('click', boot);
  boot();
});
