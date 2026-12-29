/* ============================================================
   TALENT FLOW  |  settings.js (Student Settings Workflow)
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

let auth = null;
let currentUser = null;
let pendingAvatarFile = null;

const STUDENT_BRIDGE_KEY = "tf_student_profile";
const NOTIF_PREFS_KEY = "tf_student_notif_prefs";

function readStudentBridge() {
    try {
        const raw = localStorage.getItem(STUDENT_BRIDGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (err) {
        console.error("Could not read student profile bridge:", err);
        return null;
    }
}

function writeStudentBridge(patch) {
    try {
        const merged = { ...(readStudentBridge() || {}), ...patch };
        localStorage.setItem(STUDENT_BRIDGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent("tf-profile-updated", { detail: { key: STUDENT_BRIDGE_KEY } }));
    } catch (err) {
        console.error("Could not write student profile bridge:", err);
    }
}

function readNotificationPrefsBridge() {
    try {
        const raw = localStorage.getItem(NOTIF_PREFS_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (err) {
        return null;
    }
}

function writeNotificationPrefsBridge(notifPrefs) {
    try {
        localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(notifPrefs));
        window.dispatchEvent(new CustomEvent("tf-settings-updated", { detail: { notifications: notifPrefs } }));
    } catch (err) {
        console.error("Could not write notification preferences bridge:", err);
    }
}

function currentProfile() {
    const bridged = readStudentBridge() || {};
    const stored = auth?.getStoredProfile?.() || {};
    const base = { ...bridged, ...stored };

    return {
        fullName: base.fullName || base.name || currentUser?.displayName || "",
        email: base.email || currentUser?.email || "",
        bio: base.bio || "",
        role: "Student",
        educationLevel: base.educationLevel || "",
        fieldOfStudy: base.fieldOfStudy || "",
        interests: base.interests || "",
        goals: base.goals || "",
        linkedin: base.linkedin || "",
        github: base.github || "",
        username: base.username || "",
        avatar: base.avatar || currentUser?.photoURL || "",
    };
}

function hydrateProfile() {
    const profile = currentProfile();

    const displayName = profile.fullName || (profile.email ? profile.email.split("@")[0] : "Student");
    const avatarUrl = profile.avatar || auth?.initialsAvatar?.(displayName) || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&q=80";

    const nameHeader = document.getElementById("profileDisplayName");
    if (nameHeader) nameHeader.textContent = displayName;

    const profileImg = document.getElementById("profileImg");
    if (profileImg) profileImg.src = avatarUrl;

    const navAvatarImg = document.getElementById("navAvatarImg");
    if (navAvatarImg) navAvatarImg.src = avatarUrl;

    setVal("fieldName", profile.fullName);
    setVal("fieldEmail", profile.email);
    setVal("fieldBio", profile.bio);
    setVal("fieldRole", "Student");
    setVal("fieldEducationLevel", profile.educationLevel);
    setVal("fieldFieldOfStudy", profile.fieldOfStudy);
    setVal("fieldInterests", profile.interests);
    setVal("fieldGoals", profile.goals);
    setVal("fieldLinkedin", profile.linkedin);
    setVal("fieldGithub", profile.github);
    setVal("fieldUsername", profile.username || profile.email.split("@")[0]);
}

function setVal(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val || "";
}

function hydrateSettings() {
    const settings = auth?.getSettings?.() || {};
    const bridgedNotifs = readNotificationPrefsBridge() || {};
    const notifications = { ...(settings.notifications || {}), ...bridgedNotifs };

    const langEl = document.getElementById("fieldLanguage");
    if (langEl) langEl.value = settings.language || "English";

    const tzEl = document.getElementById("fieldTimezone");
    if (tzEl) tzEl.value = settings.timezone || "Africa/Lagos (WAT)";

    setCheck("notifyEmail", notifications.email ?? true);
    setCheck("notifyAssignments", notifications.assignments ?? true);
    setCheck("notifyMeetings", notifications.meetings ?? true);
    setCheck("notifyCourses", notifications.courses ?? true);
    setCheck("notifyPlatform", notifications.platform ?? false);
    setCheck("twoFactorToggle", settings.twoFactor ?? false);
}

function setCheck(id, val) {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
}

/* ── DOM INITIALIZATION ── */
document.addEventListener("DOMContentLoaded", async () => {
    setupTabNavigation();
    setupAvatarUpload();

    ["fieldName", "fieldEmail"].forEach(id => {
        document.getElementById(id)?.addEventListener("input", function () {
            this.classList.remove("input-error");
        });
    });

    ["currentPwd", "newPwd", "confirmPwd"].forEach(id => {
        document.getElementById(id)?.addEventListener("input", function () {
            this.closest(".password-wrap")?.classList.remove("input-error");
        });
    });

    auth = await waitForTalentFlowAuth();
    if (!auth) {
        console.error("Auth module failed to load.");
        return;
    }

    try {
        currentUser = await auth.requireAuth();
        if (currentUser) {
            await auth.loadProfile(currentUser.uid).catch(() => {});
        }
    } catch (err) {
        console.error("Error loading user profile:", err);
    }

    hydrateProfile();
    hydrateSettings();

    document.getElementById("saveProfileBtn")?.addEventListener("click", handleSaveProfile);
    document.getElementById("saveAccountBtn")?.addEventListener("click", handleSaveAccount);
    document.getElementById("saveNotificationsBtn")?.addEventListener("click", handleSaveNotifications);
    document.getElementById("twoFactorToggle")?.addEventListener("change", handleTwoFactorToggle);
    document.getElementById("signOutBtn")?.addEventListener("click", () => auth?.logOut?.());
    document.getElementById("deleteAccountBtn")?.addEventListener("click", handleDeleteAccount);

    document.getElementById("newPwd")?.addEventListener("input", handlePasswordStrength);
});

/* ── TAB SWITCHING ── */
function setupTabNavigation() {
    document.querySelectorAll(".settings-nav-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".settings-nav-btn").forEach(b => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            document.getElementById("tab-" + btn.dataset.tab)?.classList.add("active");
        });
    });
}

/* ── AVATAR UPLOAD ── */
function setupAvatarUpload() {
    const editBtn = document.getElementById("editAvatarBtn");
    const avatarInput = document.getElementById("avatarInput");
    const profileImg = document.getElementById("profileImg");

    editBtn?.addEventListener("click", () => avatarInput?.click());

    avatarInput?.addEventListener("change", () => {
        const file = avatarInput.files[0];
        if (!file) return;
        pendingAvatarFile = file;

        const reader = new FileReader();
        reader.onload = e => {
            if (profileImg) profileImg.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

/* ── SAVE PROFILE ACTION ── */
async function handleSaveProfile() {
    const nameEl = document.getElementById("fieldName");
    const emailEl = document.getElementById("fieldEmail");
    const name = nameEl?.value.trim();
    const email = emailEl?.value.trim();

    nameEl?.classList.toggle("input-error", !name);
    emailEl?.classList.toggle("input-error", !email);

    if (!name || !email) {
        shakeSave();
        showToast("saveToast", "Name and email are required.", "var(--text-error)");
        return;
    }

    const saveBtn = document.getElementById("saveProfileBtn");
    const originalText = saveBtn.textContent;
    let avatar = currentProfile().avatar;

    if (pendingAvatarFile && auth && currentUser) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Uploading photo...";
        try {
            avatar = await auth.uploadAvatar(currentUser.uid, pendingAvatarFile);
        } catch (err) {
            console.error("Avatar upload failed:", err);
        }
        pendingAvatarFile = null;
        saveBtn.disabled = false;
        saveBtn.textContent = originalText;
    }

    const patch = {
        fullName: name,
        email: email,
        bio: document.getElementById("fieldBio")?.value.trim() || "",
        role: "Student",
        educationLevel: document.getElementById("fieldEducationLevel")?.value || "",
        fieldOfStudy: document.getElementById("fieldFieldOfStudy")?.value.trim() || "",
        interests: document.getElementById("fieldInterests")?.value.trim() || "",
        goals: document.getElementById("fieldGoals")?.value.trim() || "",
        linkedin: document.getElementById("fieldLinkedin")?.value.trim() || "",
        github: document.getElementById("fieldGithub")?.value.trim() || "",
        avatar: avatar,
        profileCompleted: true
    };

    writeStudentBridge(patch);
    hydrateProfile();
    showToast("saveToast", "Profile saved successfully.", "var(--text-success)");

    try {
        if (auth && currentUser) {
            await auth.saveProfile(currentUser.uid, patch);
        }
    } catch (err) {
        console.error("Firestore save failed:", err);
    }
}

/* ── SAVE ACCOUNT ACTION ── */
async function handleSaveAccount() {
    const username = document.getElementById("fieldUsername")?.value.trim();
    const language = document.getElementById("fieldLanguage")?.value;
    const timezone = document.getElementById("fieldTimezone")?.value;

    writeStudentBridge({ username });

    try {
        if (auth && currentUser) {
            await auth.saveProfile(currentUser.uid, { username });
            await auth.saveSettings?.({ language, timezone });
        }
        showToast("accountToast", "Account settings saved.", "var(--text-success)");
    } catch (err) {
        console.error("Account settings save error:", err);
        showToast("accountToast", "Could not save settings.", "var(--text-error)");
    }
}

/* ── SAVE NOTIFICATIONS ── */
async function handleSaveNotifications() {
    const notifPrefs = {
        email: document.getElementById("notifyEmail")?.checked ?? true,
        assignments: document.getElementById("notifyAssignments")?.checked ?? true,
        meetings: document.getElementById("notifyMeetings")?.checked ?? true,
        courses: document.getElementById("notifyCourses")?.checked ?? true,
        platform: document.getElementById("notifyPlatform")?.checked ?? false,
    };

    writeNotificationPrefsBridge(notifPrefs);

    try {
        await auth?.saveSettings?.({ notifications: notifPrefs });
        showToast("notificationsToast", "Preferences saved.", "var(--text-success)");
    } catch (err) {
        console.error("Save notifications error:", err);
        showToast("notificationsToast", "Could not save preferences.", "var(--text-error)");
    }
}

function handleTwoFactorToggle(e) {
    auth?.saveSettings?.({ twoFactor: e.target.checked }).catch(err => console.error(err));
}

/* ── PASSWORD STRENGTH & CHANGE ── */
function handlePasswordStrength(e) {
    const val = e.target.value;
    const fill = document.getElementById("strengthFill");
    const lbl = document.getElementById("strengthLabel");
    if (!fill || !lbl) return;

    let score = 0;
    if (val.length >= 8) score++;
    if (/[A-Z]/.test(val)) score++;
    if (/[0-9]/.test(val)) score++;
    if (/[^A-Za-z0-9]/.test(val)) score++;

    const map = [
        { w: "0%",   c: "transparent",            tc: "var(--text-tertiary)", t: "" },
        { w: "25%",  c: "var(--surface-error)",   tc: "var(--text-error)",    t: "Weak" },
        { w: "50%",  c: "var(--surface-warning)", tc: "var(--text-warning)",  t: "Fair" },
        { w: "75%",  c: "var(--surface-info)",    tc: "var(--text-info)",     t: "Good" },
        { w: "100%", c: "var(--surface-success)", tc: "var(--text-success)",  t: "Strong" },
    ];

    fill.style.width = map[score].w;
    fill.style.background = map[score].c;
    lbl.textContent = map[score].t;
    lbl.style.color = map[score].tc;
}

window.handlePasswordChange = function () {
    const currEl = document.getElementById("currentPwd");
    const newEl = document.getElementById("newPwd");
    const confEl = document.getElementById("confirmPwd");

    const curr = currEl?.value.trim();
    const newP = newEl?.value.trim();
    const confirmP = confEl?.value.trim();

    currEl?.closest(".password-wrap")?.classList.toggle("input-error", !curr);
    newEl?.closest(".password-wrap")?.classList.toggle("input-error", !newP);
    confEl?.closest(".password-wrap")?.classList.toggle("input-error", !confirmP);

    if (!curr || !newP || !confirmP) {
        showToast("pwdToast", "Please fill in all password fields.", "var(--text-error)");
        return;
    }
    if (newP !== confirmP) {
        confEl?.closest(".password-wrap")?.classList.add("input-error");
        showToast("pwdToast", "New passwords do not match.", "var(--text-error)");
        return;
    }
    if (newP.length < 8) {
        newEl?.closest(".password-wrap")?.classList.add("input-error");
        showToast("pwdToast", "Password must be at least 8 characters.", "var(--text-error)");
        return;
    }

    currEl.value = "";
    newEl.value = "";
    confEl.value = "";
    document.getElementById("strengthFill").style.width = "0%";
    document.getElementById("strengthLabel").textContent = "";

    showToast("pwdToast", "Password updated successfully.", "var(--text-success)");
};

window.togglePwd = function (inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isText = input.type === "text";
    input.type = isText ? "password" : "text";
    btn.style.color = isText ? "var(--icon-subtle)" : "var(--icon-info)";
};

/* ── DELETE ACCOUNT ── */
function handleDeleteAccount() {
    const confirmed = confirm("Delete local Talent Flow student account data?");
    if (!confirmed) return;

    localStorage.removeItem("talentFlowAuth");
    localStorage.removeItem("userProfile");
    localStorage.removeItem("talentFlowSettings");
    localStorage.removeItem(STUDENT_BRIDGE_KEY);
    localStorage.removeItem(NOTIF_PREFS_KEY);
    window.location.href = "login.html";
}

/* ── UTILITY FUNCTIONS ── */
function showToast(id, msg, color) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.style.color = color;
    el.classList.add("show");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove("show"), 3000);
}

function shakeSave() {
    const btn = document.getElementById("saveProfileBtn");
    if (!btn) return;
    btn.style.animation = "none";
    btn.offsetHeight;
    btn.style.animation = "shake 0.35s ease";
}

const shakeStyle = document.createElement("style");
shakeStyle.textContent = `
@keyframes shake {
    0%,100% { transform: translateX(0); }
    20% { transform: translateX(-7px); }
    40% { transform: translateX(7px); }
    60% { transform: translateX(-4px); }
    80% { transform: translateX(4px); }
}`;
document.head.appendChild(shakeStyle);
