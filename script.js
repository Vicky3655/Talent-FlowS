const PENDING_INVITE_KEY = "tf_pending_invite";

function getInviteFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawInvite = params.get("invite");
    if (!rawInvite) return null;

    const token = rawInvite.startsWith("inv_") ? rawInvite.slice(4) : rawInvite;
    const email = (params.get("email") || "").trim();
    const courseIds = (params.get("courses") || "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    const instructorId = (params.get("instructor") || "").trim();

    return {
        rawInvite,
        token,
        email,
        courseIds,
        instructorId,
        savedAt: Date.now(),
    };
}

function savePendingInviteFromUrl() {
    const invite = getInviteFromUrl();
    if (!invite) return null;
    try {
        localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(invite));
    } catch (err) {
        console.warn("Could not save pending invite:", err);
    }
    return invite;
}

function getPendingInvite() {
    try {
        const raw = localStorage.getItem(PENDING_INVITE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

async function setupInviteBanner() {
    const invite = savePendingInviteFromUrl();
    if (!invite) return null;

    const emailInput = document.getElementById("Email");
    if (emailInput && invite.email && !emailInput.value) {
        emailInput.value = invite.email;
    }

    const banner = document.getElementById("inviteBanner");
    const bannerTitle = document.getElementById("inviteBannerTitle");
    const bannerText = document.getElementById("inviteBannerText");

    if (banner) {
        if (invite.courseIds.length > 0 && bannerText) {
            bannerText.textContent = `Create your account below to join and enroll in ${invite.courseIds.length} course${invite.courseIds.length > 1 ? "s" : ""}.`;
        }
        banner.hidden = false;
    }

    // If invites-store.js exposes a lookup method, fetch personal message / details
    if (window.TalentFlowInvites && typeof window.TalentFlowInvites.getInvite === "function") {
        try {
            const record = await window.TalentFlowInvites.getInvite(invite.token);
            if (record) {
                if (record.email && emailInput && !emailInput.value) {
                    emailInput.value = record.email;
                }
                if (record.message && bannerText) {
                    bannerText.textContent = record.message;
                }
                if (bannerTitle) {
                    bannerTitle.textContent = "You've been invited to join Talent Flow";
                }
            }
        } catch (err) {
            console.warn("Invite lookup skipped:", err);
        }
    }

    return invite;
}

async function tryClaimInvite(user, invite) {
    if (!invite) return;
    if (window.TalentFlowInvites && typeof window.TalentFlowInvites.acceptInvite === "function") {
        try {
            await window.TalentFlowInvites.acceptInvite(invite.token, user?.uid);
        } catch (err) {
            console.warn("Could not mark invite accepted immediately:", err);
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const auth = window.TalentFlowAuth;
    setupInviteBanner();

    const googleBtn = document.getElementById("googleSignInBtn");
    if (googleBtn) {
        googleBtn.addEventListener("click", () => {
            if (!auth) {
                alert("Still starting up — please try again in a moment.");
                return;
            }
            savePendingInviteFromUrl();
            auth.signInWithGoogle().catch((err) => {
                if (err && (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request")) return;
                alert(auth.friendlyError ? auth.friendlyError(err) : "Something went wrong — please try again.");
            });
        });
    }

    setupPasswordToggles();
    setupPasswordStrength();

    // 1. Splash Screen Transition (page.html)
    if (document.getElementById("loader")) {
        setTimeout(() => {
            window.location.href = "login.html";
        }, 2000);
    }

    // 2. Handling the "Create Account" button (register.html)
    const createAccountBtn = document.getElementById("createAccountBtn");
    if (createAccountBtn) {
        createAccountBtn.addEventListener("click", async (e) => {
            e.preventDefault();

            const name = document.getElementById("Name").value.trim();
            const email = document.getElementById("Email").value.trim();
            const password = document.getElementById("password").value;

            if (!name || !email || !password) {
                alert("Please fill in all fields.");
                return;
            }
            if (!isPasswordStrong(password)) {
                alert("Password needs at least 8 characters, including a letter, a number, and a symbol.");
                document.getElementById("password").focus();
                return;
            }
            if (!auth) {
                alert("Still starting up — please try again in a moment.");
                return;
            }

            const invite = savePendingInviteFromUrl() || getPendingInvite();

            createAccountBtn.disabled = true;
            try {
                const { user, role } = await auth.register(name, email, password, invite ? { role: "student", invite } : undefined);
                await tryClaimInvite(user, invite);
                auth.redirectToRoleProfile(role || (invite ? "student" : role), user);
            } catch (err) {
                createAccountBtn.disabled = false;
                alert(auth.friendlyError ? auth.friendlyError(err) : "Something went wrong — please try again.");
            }
        });
    }

    // 3. Handling the "Login" button (login.html)
    const loginBtn = document.getElementById("loginBtn");
    if (loginBtn) {
        loginBtn.addEventListener("click", async (e) => {
            e.preventDefault();

            const email = document.getElementById("Email").value.trim();
            const password = document.getElementById("password").value;

            if (!email || !password) {
                alert("Please enter your email and password");
                return;
            }
            if (!auth) {
                alert("Still starting up — please try again in a moment.");
                return;
            }

            loginBtn.disabled = true;
            try {
                const { user, role } = await auth.login(email, password);
                auth.redirectToRoleProfile(role, user);
            } catch (err) {
                loginBtn.disabled = false;

                const raw = ((err && (err.message || err.error_description)) || "").toLowerCase();
                if (raw.includes("email not confirmed")) {
                    auth.rememberPendingEmail(email);
                    window.location.href = "verify-email.html";
                    return;
                }

                alert(auth.friendlyError ? auth.friendlyError(err) : "Incorrect email or password.");
            }
        });
    }

    // 3b. Handling "Send Reset Link" (password.html)
    const sendResetBtn = document.getElementById("sendResetBtn");
    if (sendResetBtn) {
        const resultBox = document.getElementById("resetResult");
        const errorBox = document.getElementById("resetError");

        sendResetBtn.addEventListener("click", async () => {
            const email = document.getElementById("Email").value.trim();
            if (!email) {
                alert("Please enter your email first.");
                return;
            }
            if (!auth) {
                alert("Still starting up — please try again in a moment.");
                return;
            }

            sendResetBtn.disabled = true;
            try {
                await auth.sendResetLink(email);
                errorBox?.setAttribute("hidden", "");
                const emailSpan = document.getElementById("resetSentEmail");
                if (emailSpan) emailSpan.textContent = email;
                resultBox?.removeAttribute("hidden");
            } catch (err) {
                resultBox?.setAttribute("hidden", "");
                if (errorBox) {
                    errorBox.textContent = auth.friendlyError ? auth.friendlyError(err) : "Something went wrong — please try again.";
                    errorBox.removeAttribute("hidden");
                }
            } finally {
                sendResetBtn.disabled = false;
            }
        });
    }

    // 3c. Password recovery (password.html)
    const resetNewPass = document.getElementById("resetNewPass");
    if (resetNewPass) {
        const showNewPasswordForm = () => {
            document.querySelector(".welcome-text h1")?.setAttribute("hidden", "");
            document.querySelector(".welcome-text .subtitle")?.setAttribute("hidden", "");
            document.querySelector(".welcome-text form")?.setAttribute("hidden", "");
            sendResetBtn?.setAttribute("hidden", "");
            document.getElementById("resetResult")?.setAttribute("hidden", "");
            document.getElementById("resetError")?.setAttribute("hidden", "");
            resetNewPass.removeAttribute("hidden");
        };

        if (window.location.hash.includes("type=recovery")) showNewPasswordForm();
        window.addEventListener("tf-password-recovery", showNewPasswordForm);

        document.getElementById("confirmNewPasswordBtn")?.addEventListener("click", async () => {
            const input = document.getElementById("newPasswordInput");
            const warning = document.getElementById("newPasswordWarning");
            const password = input.value;

            if (!isPasswordStrong(password)) {
                warning.textContent = "Password needs at least 8 characters, including a letter, a number, and a symbol.";
                warning.hidden = false;
                return;
            }
            warning.hidden = true;

            const btn = document.getElementById("confirmNewPasswordBtn");
            btn.disabled = true;
            btn.textContent = "Saving…";
            try {
                await auth.confirmPasswordReset(password);
                alert("Password updated — please log in with your new password.");
                window.location.href = "login.html";
            } catch (err) {
                btn.disabled = false;
                btn.textContent = "Set New Password";
                alert(auth.friendlyError ? auth.friendlyError(err) : "Something went wrong — please try again.");
            }
        });
    }

    // 4. Path Selection Logic (courses.html)
    const pathButtons = document.querySelectorAll(".select-btn");
    pathButtons.forEach(button => {
        button.addEventListener("click", () => {
            alert("Path Selected: " + button.innerText);
        });
    });
});

// 6. Password strength warning (register.html)
function setupPasswordStrength() {
    const input   = document.getElementById('password');
    const warning = document.getElementById('passwordStrengthWarning');
    if (!input || !warning) return;

    function check() {
        const val = input.value;
        if (!val) { warning.hidden = true; return; }

        const hasLetter = /[A-Za-z]/.test(val);
        const hasNumber = /[0-9]/.test(val);
        const hasSymbol = /[^A-Za-z0-9]/.test(val);
        const longEnough = val.length >= 8;

        if (hasLetter && hasNumber && hasSymbol && longEnough) {
            warning.hidden = true;
            return;
        }

        const missing = [];
        if (!longEnough) missing.push('at least 8 characters');
        if (!hasLetter)  missing.push('a letter');
        if (!hasNumber)  missing.push('a number');
        if (!hasSymbol)  missing.push('a symbol (like ! ? # -)');

        warning.textContent = 'Password needs ' + missing.join(', ');
        warning.hidden = false;
    }

    input.addEventListener('input', check);
}

function isPasswordStrong(password) {
    return password.length >= 8
        && /[A-Za-z]/.test(password)
        && /[0-9]/.test(password)
        && /[^A-Za-z0-9]/.test(password);
}

// 5. Password show/hide toggle (login.html + register.html)
function setupPasswordToggles() {
    document.querySelectorAll(".toggle-password").forEach((btn) => {
        btn.addEventListener("click", () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input) return;

            const willShow = input.type === "password";
            input.type = willShow ? "text" : "password";
            btn.classList.toggle("is-visible", willShow);
            btn.setAttribute("aria-label", willShow ? "Hide password" : "Show password");
        });
    });
}
