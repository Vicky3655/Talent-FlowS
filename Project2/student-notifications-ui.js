/* ============================================================
   TALENT FLOW  |  student-notifications-ui.js
   ------------------------------------------------------------
   The student's notification bell. Include it (after auth.js and
   student-notifications-store.js) on every student page: the course
   catalog, assignments, and dashboard.

   What shows up here: a Google Meet your instructor scheduled
   (with a Join button and the time in YOUR timezone), or being
   added to a course.

   It progressively enhances the bell these pages already have
   (#notifBtn / #notifBadge / #notifPanel / #notifList / #clearNotifs)
   and builds a panel from scratch on pages that only had a bare
   icon (the dashboard). It OWNS the bell: courses.js / assignment.js
   no longer attach their own handlers to it.

   LIVE UPDATES — how an alert reaches an open page with no reload:
     1. WebSocket (Supabase Realtime): the instant the schedule_meeting()
        database function writes the student's row, the server pushes it.
     2. Polling safety net: if the socket isn't connected it re-checks
        every few seconds instead; while the socket is healthy it only
        does a slow "did we miss anything" check.
     3. Catch-up on focus: returning to the tab, or regaining network,
        refreshes immediately.
   All three funnel into one debounced refresh(), and refresh() alone
   decides what's NEW — so an alert is announced exactly once however
   many paths delivered it.
   ============================================================ */
(function () {
    'use strict';

    // Override before this script loads with window.TalentFlowLiveConfig = { pollMs: … }
    const CFG = Object.assign(
        { pollMs: 20000, staleMs: 60000, toastMs: 8000, debounceMs: 250, graceMinutes: 15 },
        window.TalentFlowLiveConfig || {}
    );

    function waitFor(getter, timeoutMs = 8000) {
        if (getter()) return Promise.resolve(getter());
        return new Promise((resolve) => {
            const start = Date.now();
            const timer = setInterval(() => {
                const v = getter();
                if (v) { clearInterval(timer); resolve(v); }
                else if (Date.now() - start > timeoutMs) { clearInterval(timer); resolve(null); }
            }, 50);
        });
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function timeAgo(iso) {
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

    // Rendered in the VIEWER's timezone — the server only ever stores the
    // instant (timestamptz), which is exactly why the notification text
    // doesn't bake a clock time into the message.
    function formatWhen(iso, minutes) {
        const d = new Date(iso);
        if (isNaN(d)) return '';
        const when = d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        return minutes ? `${when} · ${minutes} min` : when;
    }

    // Defence in depth: the database already refuses anything that isn't a
    // Meet link, but never put a stored URL in an href without checking.
    function isMeetLink(url) {
        return /^https:\/\/meet\.google\.com\/\S+$/i.test(String(url || ''));
    }

    function meetingHasEnded(n) {
        if (!n.scheduledAt) return false;
        const end = new Date(n.scheduledAt).getTime() + ((n.durationMinutes || 30) + CFG.graceMinutes) * 60000;
        return Date.now() > end;
    }

    const ICON = {
        video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5 19.5 7.5v9l-3.75-3M4.5 6.75h9A1.5 1.5 0 0 1 15 8.25v7.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 15.75v-7.5a1.5 1.5 0 0 1 1.5-1.5Z"/></svg>',
        book:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"/></svg>',
    };

    function injectStyles() {
        if (document.getElementById('tf-sn-styles')) return;
        const style = document.createElement('style');
        style.id = 'tf-sn-styles';
        style.textContent = `
.tf-sn-badge {
    position: absolute; top: -4px; right: -4px;
    background: #EF4444; color: #fff;
    font-size: 10px; font-weight: 700; line-height: 1;
    min-width: 16px; height: 16px; padding: 0 3px;
    border-radius: 99px; border: 2px solid #fff;
    display: none; align-items: center; justify-content: center;
}
.tf-sn-badge.tf-sn-pop { animation: tfSnPop .35s ease; }
@keyframes tfSnPop { 0% { transform: scale(.4); } 70% { transform: scale(1.3); } 100% { transform: scale(1); } }

.tf-sn-panel {
    position: fixed; top: 68px; right: 16px;
    width: 340px; max-width: calc(100vw - 24px);
    background: #fff; border: 1px solid #E2E8F0; border-radius: 16px;
    box-shadow: 0 20px 60px rgba(0,0,0,.16);
    z-index: 1200; overflow: hidden;
    display: none; flex-direction: column; max-height: 480px;
    font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
}
.tf-sn-panel.open { display: flex; }
.tf-sn-panel-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 16px 18px 12px; border-bottom: 1px solid #F1F5F9;
    font-weight: 700; font-size: 14px; color: #0F172A; flex-shrink: 0;
}
.tf-sn-clear { font-size: 12px; color: #2563EB; background: none; border: none; cursor: pointer; font-weight: 600; font-family: inherit; }

.tf-sn-list { overflow-y: auto; flex: 1; max-height: 400px; }
.tf-sn-item {
    display: flex; gap: 12px; padding: 13px 16px;
    border-bottom: 1px solid #F1F5F9; align-items: flex-start;
}
.tf-sn-item:last-child { border-bottom: none; }
.tf-sn-item.unread { background: #EFF6FF; }
.tf-sn-icon {
    width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: #DBEAFE; color: #2563EB;
}
.tf-sn-icon img { width: 100%; height: 100%; object-fit: cover; }
.tf-sn-icon svg { width: 17px; height: 17px; }
.tf-sn-body { flex: 1; min-width: 0; font-family: 'Plus Jakarta Sans', 'Inter', sans-serif; }
.tf-sn-msg { font-size: 13px; font-weight: 600; color: #0F172A; line-height: 1.4; margin: 0; }
.tf-sn-when { font-size: 12px; color: #334155; margin: 4px 0 0; display: flex; align-items: center; gap: 5px; }
.tf-sn-when svg { width: 13px; height: 13px; color: #2563EB; flex-shrink: 0; }
.tf-sn-ended { font-size: 11.5px; color: #94A3B8; font-weight: 600; margin-top: 6px; display: inline-block; }
.tf-sn-join {
    display: inline-flex; align-items: center; gap: 6px; margin-top: 8px;
    background: #2563EB; color: #fff !important; text-decoration: none;
    font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 8px;
}
.tf-sn-join:hover { background: #1D4ED8; }
.tf-sn-join svg { width: 14px; height: 14px; }
.tf-sn-time { font-size: 11px; color: #94A3B8; margin: 6px 0 0; display: block; }
.tf-sn-empty { padding: 32px 18px; text-align: center; color: #94A3B8; font-size: 13px; }
.tf-sn-backdrop { display: none; position: fixed; inset: 0; z-index: 1100; }
.tf-sn-backdrop.open { display: block; }

/* live toast — the "your instructor just did something" alert */
#tf-sn-toasts {
    position: fixed; right: 16px; bottom: 16px; z-index: 2500;
    display: flex; flex-direction: column; gap: 10px; pointer-events: none;
}
.tf-sn-toast {
    pointer-events: auto; display: flex; gap: 12px; align-items: flex-start;
    width: 340px; max-width: calc(100vw - 32px); text-align: left;
    background: #0F172A; color: #fff; border: none; border-radius: 14px;
    padding: 12px 14px; cursor: pointer; font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
    box-shadow: 0 12px 32px rgba(0,0,0,.28); animation: tfSnToastIn .28s ease;
}
.tf-sn-toast.leaving { animation: tfSnToastOut .22s ease forwards; }
.tf-sn-toast-icon {
    width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: #1E293B; color: #93C5FD;
}
.tf-sn-toast-icon img { width: 100%; height: 100%; object-fit: cover; }
.tf-sn-toast-icon svg { width: 17px; height: 17px; }
.tf-sn-toast-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tf-sn-toast-body strong { font-size: 11.5px; font-weight: 700; color: #93C5FD; text-transform: uppercase; letter-spacing: .05em; }
.tf-sn-toast-body span { font-size: 13px; line-height: 1.4; color: #F1F5F9; }
.tf-sn-toast-body em { font-style: normal; font-size: 12px; color: #94A3B8; }
@keyframes tfSnToastIn  { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes tfSnToastOut { to { opacity: 0; transform: translateX(24px); } }
/* sit above the bottom nav bar the student pages use on phones */
@media (max-width: 768px) {
    #tf-sn-toasts { right: 12px; left: 12px; bottom: 76px; }
    .tf-sn-toast { width: 100%; max-width: none; }
}
@media (prefers-reduced-motion: reduce) {
    .tf-sn-toast, .tf-sn-badge.tf-sn-pop { animation: none; }
}
        `;
        document.head.appendChild(style);
    }

    function ensureBellDom() {
        const btn = document.getElementById('notifBtn')
            || document.querySelector('.nav-icon-btn[aria-label="Notifications"], .notif-btn');
        if (!btn) return null;
        btn.id = 'notifBtn';
        if (!btn.style.position) btn.style.position = 'relative';

        let badge = document.getElementById('notifBadge') || btn.querySelector('.notif-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'tf-sn-badge';
            btn.appendChild(badge);
        }
        badge.id = 'notifBadge';
        return { btn, badge };
    }

    function ensurePanelDom() {
        let panel = document.getElementById('notifPanel');
        let created = false;
        if (!panel) {
            created = true;
            panel = document.createElement('div');
            panel.id = 'notifPanel';
            panel.className = 'tf-sn-panel';
            panel.innerHTML = `
                <div class="tf-sn-panel-header">
                    <span>Notifications</span>
                    <button type="button" class="tf-sn-clear" id="clearNotifs">Mark all read</button>
                </div>
                <div class="tf-sn-list" id="notifList"></div>`;
            document.body.appendChild(panel);
        }
        const list = document.getElementById('notifList');
        const clearBtn = document.getElementById('clearNotifs');

        let backdrop = null;
        if (created) {
            backdrop = document.createElement('div');
            backdrop.className = 'tf-sn-backdrop';
            document.body.appendChild(backdrop);
        }
        return { panel, list, clearBtn, backdrop, created };
    }

    function iconFor(n) {
        if (n.instructorAvatar) return `<img src="${escapeHtml(n.instructorAvatar)}" alt="">`;
        return n.type === 'meeting_scheduled' ? ICON.video : ICON.book;
    }

    function renderItem(n, highlight) {
        const isMeeting = n.type === 'meeting_scheduled';
        const when = isMeeting && n.scheduledAt
            ? `<p class="tf-sn-when">${ICON.video}${escapeHtml(formatWhen(n.scheduledAt, n.durationMinutes))}</p>` : '';
        let action = '';
        if (isMeeting && isMeetLink(n.meetLink)) {
            action = meetingHasEnded(n)
                ? '<span class="tf-sn-ended">This meeting has ended</span>'
                : `<a class="tf-sn-join" href="${escapeHtml(n.meetLink)}" target="_blank" rel="noopener noreferrer">${ICON.video} Join meeting</a>`;
        }
        return `
            <div class="tf-sn-item${highlight ? ' unread' : ''}" data-id="${escapeHtml(n.id)}">
                <div class="tf-sn-icon">${iconFor(n)}</div>
                <div class="tf-sn-body">
                    <p class="tf-sn-msg">${escapeHtml(n.message)}</p>
                    ${when}
                    ${action}
                    <span class="tf-sn-time">${timeAgo(n.createdAt)}</span>
                </div>
            </div>`;
    }

    function showLiveToast(n, onClick) {
        let host = document.getElementById('tf-sn-toasts');
        if (!host) {
            host = document.createElement('div');
            host.id = 'tf-sn-toasts';
            host.setAttribute('role', 'status');
            host.setAttribute('aria-live', 'polite');
            document.body.appendChild(host);
        }
        const heading = n.type === 'meeting_scheduled' ? 'New meeting' : 'New course';
        const when = n.type === 'meeting_scheduled' && n.scheduledAt
            ? `<em>${escapeHtml(formatWhen(n.scheduledAt, n.durationMinutes))}</em>` : '';
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'tf-sn-toast';
        el.innerHTML = `
            <span class="tf-sn-toast-icon">${iconFor(n)}</span>
            <span class="tf-sn-toast-body">
                <strong>${heading}</strong>
                <span>${escapeHtml(n.message)}</span>
                ${when}
            </span>`;
        const dismiss = () => {
            if (!el.isConnected) return;
            el.classList.add('leaving');
            setTimeout(() => el.remove(), 220);
        };
        el.addEventListener('click', () => { dismiss(); if (onClick) onClick(); });
        host.appendChild(el);
        setTimeout(dismiss, CFG.toastMs);
    }

    async function boot() {
        injectStyles();

        const auth = await waitFor(() => window.TalentFlowAuth);
        const store = await waitFor(() => window.TalentFlowStudentNotifications);
        if (!auth || !store) return;

        let user;
        try { user = await auth.requireAuth(); } catch (err) { return; }
        if (!user) return;

        const bell = ensureBellDom();
        if (!bell) return;
        const panel = ensurePanelDom();
        const profilePopup = document.getElementById('profilePopup');
        const baseTitle = document.title.replace(/^\(\d+\+?\)\s*/, '');

        let items = [];                  // latest notifications, newest first
        let unreadCount = 0;
        const knownIds = new Set();      // every id we've already seen
        let initialized = false;         // first load only seeds knownIds
        const highlightIds = new Set();  // unread-when-opened items stay highlighted until the panel closes
        let realtimeOk = false;
        let lastRefreshAt = 0;
        let refreshing = false, again = false, debounceTimer = null;

        const isOpen = () => panel.panel.classList.contains('open');

        function render() {
            if (!panel.list) return;
            if (!items.length) {
                panel.list.innerHTML = '<p class="tf-sn-empty np-empty">No notifications yet</p>';
                return;
            }
            panel.list.innerHTML = items
                .map((n) => renderItem(n, !n.read || highlightIds.has(n.id)))
                .join('');
        }

        function renderBadge(prevCount) {
            const show = unreadCount > 0;
            bell.badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
            bell.badge.setAttribute('data-count', String(unreadCount));
            bell.badge.classList.toggle('hidden', !show);
            bell.badge.style.display = show ? 'flex' : 'none';
            if (show && unreadCount > prevCount) {
                bell.badge.classList.remove('tf-sn-pop');
                void bell.badge.offsetWidth; // restart the pop animation
                bell.badge.classList.add('tf-sn-pop');
            }
            document.title = (show ? `(${unreadCount > 9 ? '9+' : unreadCount}) ` : '') + baseTitle;
        }

        function open() {
            if (profilePopup) profilePopup.classList.remove('open');
            items.filter((n) => !n.read).forEach((n) => highlightIds.add(n.id));
            panel.panel.classList.add('open');
            panel.backdrop?.classList.add('open');
            render();
            // Opening the bell = "I've seen these": clear the badge now, but
            // keep this batch highlighted until the panel closes.
            if (unreadCount > 0) {
                const prev = unreadCount;
                unreadCount = 0;
                items = items.map((n) => ({ ...n, read: true }));
                renderBadge(prev);
                store.markAllRead(user.uid);
            }
        }

        function close() {
            panel.panel.classList.remove('open');
            panel.backdrop?.classList.remove('open');
            highlightIds.clear();
            render();
        }

        function announceArrivals(latest) {
            const fresh = latest.filter((n) => !n.read && !knownIds.has(n.id));
            latest.forEach((n) => knownIds.add(n.id));
            if (!initialized) { initialized = true; return; }
            fresh.slice(0, 2).forEach((n) => showLiveToast(n, open));
        }

        async function doRefresh() {
            const [latest, count] = await Promise.all([
                store.getMyNotifications(user.uid, 30),
                store.getMyUnreadCount(user.uid),
            ]);
            lastRefreshAt = Date.now();
            const prev = unreadCount;

            // If they're looking at the panel right now, anything that arrives
            // is seen immediately — don't leave a badge ticking behind it.
            if (isOpen()) {
                latest.filter((n) => !n.read).forEach((n) => highlightIds.add(n.id));
                items = latest.map((n) => ({ ...n, read: true }));
                unreadCount = 0;
                if (count > 0) store.markAllRead(user.uid);
            } else {
                items = latest;
                unreadCount = count;
            }

            render();
            renderBadge(prev);
            announceArrivals(latest);
        }

        async function refresh() {
            if (refreshing) { again = true; return; }
            refreshing = true;
            try { await doRefresh(); }
            catch (err) { console.error('Notification refresh failed:', err); }
            finally {
                refreshing = false;
                if (again) { again = false; refresh(); }
            }
        }

        function scheduleRefresh() {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(refresh, CFG.debounceMs);
        }

        await refresh();

        // This script owns the bell. The capture-phase listener runs before —
        // and, via stopImmediatePropagation, instead of — any older click
        // handler a page may still attach to it (the dashboard used to pop a
        // "No new notifications" toast here).
        bell.btn.addEventListener('click', (e) => {
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (isOpen()) close(); else open();
        }, true);

        panel.backdrop?.addEventListener('click', close);
        panel.clearBtn?.addEventListener('click', async () => {
            highlightIds.clear();
            const prev = unreadCount;
            unreadCount = 0;
            items = items.map((n) => ({ ...n, read: true }));
            render(); renderBadge(prev);
            await store.markAllRead(user.uid);
        });
        // Pages whose panel is built in their own HTML have no backdrop —
        // clicking anywhere outside closes it.
        document.addEventListener('click', (e) => {
            if (!isOpen()) return;
            if (panel.panel.contains(e.target) || bell.btn.contains(e.target)) return;
            close();
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

        // ── Live: WebSocket first, polling as the safety net ──────────
        store.subscribe(
            user.uid,
            () => scheduleRefresh(),
            (status) => {
                realtimeOk = status === 'SUBSCRIBED';
                scheduleRefresh(); // (re)connected or dropped — either way, catch up
            }
        );

        setInterval(() => {
            if (document.hidden) return;
            const stale = Date.now() - lastRefreshAt > CFG.staleMs;
            if (!realtimeOk || stale) scheduleRefresh();
        }, CFG.pollMs);

        document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRefresh(); });
        window.addEventListener('focus', scheduleRefresh);
        window.addEventListener('online', scheduleRefresh);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
