/* ============================================================
   TALENT FLOW  |  settings.js
   ============================================================ */

let auth = null;
let currentUser = null;
let pendingAvatarFile = null;

const INSTRUCTOR_BRIDGE_KEY = "tf_instructor_profile";

function readInstructorBridge() {
    try {
        const raw = localStorage.getItem(INSTRUCTOR_BRIDGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (err) {
        console.error("Could not read the shared profile bridge:", err);
        return null;
    }
}

function writeInstructorBridge(patch) {
    try {
        const merged = { ...(readInstructorBridge() || {}), ...patch };
        localStorage.setItem(INSTRUCTOR_BRIDGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent("tf-profile-updated", { detail: { key: INSTRUCTOR_BRIDGE_KEY } }));
    } catch (err) {
        console.error("Could not update the shared profile bridge:", err);
    }
}

const navAvatar = document.querySelector(".avatar img");
const navRole = document.getElementById("navRole");
const profileImg = document.getElementById("profileImg");
const editAvatarBtn = document.getElementById("editAvatarBtn");
const avatarInput = document.getElementById("avatarInput");
const profileDisplayName = document.getElementById("profileDisplayName");
const fieldName = document.getElementById("fieldName");
const fieldEmail = document.getElementById("fieldEmail");
const fieldBio = document.getElementById("fieldBio");
const fieldRole = document.getElementById("fieldRole");
const fieldUsername = document.getElementById("fieldUsername");
const fieldLanguage = document.getElementById("fieldLanguage");
const fieldTimezone = document.getElementById("fieldTimezone");
const notifyEmail = document.getElementById("notifyEmail");
const notifyAssignments = document.getElementById("notifyAssignments");
const notifyEnrollments = document.getElementById("notifyEnrollments");
const notifyPlatform = document.getElementById("notifyPlatform");
const twoFactorToggle = document.getElementById("twoFactorToggle");

const sbFooterAvatar = document.querySelector(".sb-footer-avatar");
const sbFooterName = document.querySelector(".sb-footer-name");
const sbFooterRole = document.querySelector(".sb-footer-role");

function currentProfile() {
    const bridged = readInstructorBridge();
    const stored = auth?.getStoredProfile();
    const base = { ...(bridged || {}), ...(stored || {}) };

    return {
        name: base.fullName || base.name || "",
        email: base.email || "",
        role: base.role || "",
        bio: base.bio || "",
        username: base.username || "",
        avatar: base.avatar || "",
    };
}

function updateSidebarMiniProfile(profile) {
    if (sbFooterAvatar && profile.avatar) sbFooterAvatar.src = profile.avatar;
    if (sbFooterName) sbFooterName.textContent = profile.name || "Instructor";
    if (sbFooterRole) sbFooterRole.textContent = profile.role || "Instructor";
}

function hydrateProfile() {
    const profile = currentProfile();

    profileDisplayName.textContent = profile.name || "Instructor";
    fieldName.value = profile.name;
    fieldEmail.value = profile.email;
    fieldBio.value = profile.bio || "";
    fieldRole.value = profile.role || "";
    fieldUsername.value = profile.username || profile.email?.split("@")[0] || "";

    if (profile.avatar) {
        profileImg.src = profile.avatar;
        if (navAvatar) navAvatar.src = profile.avatar;
    }
    if (navRole) navRole.textContent = profile.role || "";

    updateSidebarMiniProfile(profile);
}

function hydrateSettings() {
    const settings = auth?.getSettings?.() || {};
    const notifications = settings.notifications || {};

    fieldLanguage.value = settings.language || "English";
    fieldTimezone.value = settings.timezone || "Africa/Lagos (WAT)";
    notifyEmail.checked = notifications.email ?? true;
    notifyAssignments.checked = notifications.assignments ?? true;
    notifyEnrollments.checked = notifications.enrollments ?? false;
    notifyPlatform.checked = notifications.platform ?? false;
    twoFactorToggle.checked = settings.twoFactor ?? false;
}

window.addEventListener("storage", (e) => {
    if (e.key === INSTRUCTOR_BRIDGE_KEY) hydrateProfile();
});
window.addEventListener("tf-profile-updated", (e) => {
    if (!e.detail || e.detail.key === INSTRUCTOR_BRIDGE_KEY) hydrateProfile();
});

document.querySelectorAll(".settings-nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".settings-nav-btn").forEach(b => {
            b.classList.remove("active");
            b.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    });
});

editAvatarBtn.addEventListener("click", () => avatarInput.click());

avatarInput.addEventListener("change", () => {
    const file = avatarInput.files[0];
    if (!file) return;
    pendingAvatarFile = file;
    const reader = new FileReader();
    reader.onload = e => { profileImg.src = e.target.result; };
    reader.readAsDataURL(file);
});

[fieldName, fieldEmail].forEach(el => {
    el.addEventListener("input", () => el.classList.remove("input-error"));
});

document.getElementById("saveProfileBtn").addEventListener("click", async () => {
    const name = fieldName.value.trim();
    const email = fieldEmail.value.trim();

    fieldName.classList.toggle("input-error", !name);
    fieldEmail.classList.toggle("input-error", !email);

    if (!name || !email) {
        shakeSave();
        showToast("saveToast", "Please enter your name and email.", "var(--text-error)");
        return;
    }

    const bio = fieldBio.value.trim();
    const role = fieldRole.value.trim();
    const username = fieldUsername.value.trim() || email.split("@")[0];

    const saveBtn = document.getElementById("saveProfileBtn");
    const originalLabel = saveBtn.textContent;
    let avatar = currentProfile().avatar;

    if (pendingAvatarFile && auth && currentUser) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Uploading photo...";
        try {
            avatar = await auth.uploadAvatar(currentUser.uid, pendingAvatarFile);
            profileImg.src = avatar;
        } catch (err) {
            console.error("Avatar upload failed — keeping the previous photo:", err);
        }
        pendingAvatarFile = null;
        saveBtn.disabled = false;
        saveBtn.textContent = originalLabel;
    }

    const patch = { fullName: name, email, bio, role, username, avatar, profileCompleted: true };

    writeInstructorBridge(patch);
    hydrateProfile();
    showToast("saveToast", "Changes saved.", "var(--text-success)");

    try {
        await auth?.saveUserProfile(patch);
    } catch (err) {
        console.error("Firestore profile save failed (continuing anyway):", err);
    }
});

document.getElementById("saveAccountBtn").addEventListener("click", async () => {
    const username = fieldUsername.value.trim();
    writeInstructorBridge({ username });

    try {
        await auth?.saveUserProfile({ username });
        await auth?.saveSettings({
            language: fieldLanguage.value,
            timezone: fieldTimezone.value,
        });
        showToast("accountToast", "Account settings saved.", "var(--text-success)");
    } catch (err) {
        console.error("Saving account settings failed:", err);
        showToast("accountToast", "Could not save. Try again.", "var(--text-error)");
    }
});

document.getElementById("saveNotificationsBtn").addEventListener("click", async () => {
    try {
        await auth?.saveSettings({
            notifications: {
                email: notifyEmail.checked,
                assignments: notifyAssignments.checked,
                enrollments: notifyEnrollments.checked,
                platform: notifyPlatform.checked,
            },
        });
        showToast("notificationsToast", "Preferences saved.", "var(--text-success)");
    } catch (err) {
        console.error("Saving notification preferences failed:", err);
        showToast("notificationsToast", "Could not save. Try again.", "var(--text-error)");
    }
});

twoFactorToggle.addEventListener("change", () => {
    auth?.saveSettings({ twoFactor: twoFactorToggle.checked }).catch((err) => {
        console.error("Saving two-factor setting failed:", err);
    });
});

document.getElementById("signOutBtn").addEventListener("click", () => {
    auth?.signOutUser();
});

document.getElementById("deleteAccountBtn").addEventListener("click", () => {
    const confirmed = confirm("Delete this local Talent Flow account data?");
    if (!confirmed) return;

    localStorage.removeItem("talentFlowAuth");
    localStorage.removeItem("userProfile");
    localStorage.removeItem("talentFlowSettings");
    localStorage.removeItem(INSTRUCTOR_BRIDGE_KEY);
    window.location.href = "register.html";
});

document.getElementById("newPwd").addEventListener("input", function () {
    const val = this.value;
    const fill = document.getElementById("strengthFill");
    const lbl = document.getElementById("strengthLabel");

    let score = 0;
    if (val.length >= 8) score++;
    if (/[A-Z]/.test(val)) score++;
    if (/[0-9]/.test(val)) score++;
    if (/[^A-Za-z0-9]/.test(val)) score++;

    const map = [
        { w: "0%",   c: "transparent",          tc: "var(--text-tertiary)", t: "" },
        { w: "25%",  c: "var(--surface-error)", tc: "var(--text-error)",    t: "Weak" },
        { w: "50%",  c: "var(--surface-warning)", tc: "var(--text-warning)", t: "Fair" },
        { w: "75%",  c: "var(--surface-info)",  tc: "var(--text-info)",     t: "Good" },
        { w: "100%", c: "var(--surface-success)", tc: "var(--text-success)", t: "Strong" },
    ];

    fill.style.width = map[score].w;
    fill.style.background = map[score].c;
    lbl.textContent = map[score].t;
    lbl.style.color = map[score].tc;
});

["currentPwd", "newPwd", "confirmPwd"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", function () {
        this.closest(".password-wrap")?.classList.remove("input-error");
    });
});

window.handlePasswordChange = function () {
    const currEl = document.getElementById("currentPwd");
    const newEl = document.getElementById("newPwd");
    const confEl = document.getElementById("confirmPwd");

    const curr = currEl.value.trim();
    const newP = newEl.value.trim();
    const confirmPwd = confEl.value.trim();

    currEl.closest(".password-wrap")?.classList.toggle("input-error", !curr);
    newEl.closest(".password-wrap")?.classList.toggle("input-error", !newP);
    confEl.closest(".password-wrap")?.classList.toggle("input-error", !confirmPwd);

    if (!curr || !newP || !confirmPwd) {
        showToast("pwdToast", "Please fill all fields.", "var(--text-error)");
        return;
    }
    if (newP !== confirmPwd) {
        confEl.closest(".password-wrap")?.classList.add("input-error");
        showToast("pwdToast", "Passwords do not match.", "var(--text-error)");
        return;
    }
    if (newP.length < 8) {
        newEl.closest(".password-wrap")?.classList.add("input-error");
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
    const isText = input.type === "text";
    input.type = isText ? "password" : "text";
    btn.style.color = isText ? "var(--icon-subtle)" : "var(--icon-info)";
};

function showToast(id, msg, color) {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.style.color = color;
    el.classList.add("show");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove("show"), 3000);
}

function shakeSave() {
    const btn = document.getElementById("saveProfileBtn");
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

/* ── INIT ─────────────────────────────────────────────────── */
async function init() {
    auth = window.TalentFlowAuth;
    if (!auth) {
        console.error('Auth module did not load — check that auth.js is included as <script type="module">.');
        hydrateProfile();
        hydrateSettings();
        return;
    }

    currentUser = await auth.requireAuth();

    try {
        await auth.loadProfile(currentUser.uid);
    } catch (err) {
        console.error("Firestore profile read failed — showing local/cached data instead:", err);
    }

    hydrateProfile();
    hydrateSettings();
}

document.addEventListener("DOMContentLoaded", init);
