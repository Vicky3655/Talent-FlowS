/* ============================================================
   TALENT FLOW  |  student-notifications-ui.js
   ------------------------------------------------------------
   Student notification bell + blue sidebar unread red dots,
   synced with Settings -> Notification preferences.
   Include (after auth.js and student-notifications-store.js)
   on every student page: student-dashboard.html, assignment.html,
   courses.html, settings.html.
   ============================================================ */
(function () {
    'use strict';

    const CFG = Object.assign(
        {
            pollMs: 20000,
            staleMs: 60000,
            toastMs: 8000,
            debounceMs: 250,
            graceMinutes: 15,
            assignmentsUrl: 'assignment.html',
        },
        window.TalentFlowLiveConfig || {}
    );

    const SIDEBAR_TYPE_MAP = [
        { suffixes: ['student-dashboard.html'], type: 'meeting_scheduled' },
        { suffixes: ['assignment.html', 'student-assignment.html'], type: 'assignment_created' },
        { suffixes: ['courses.html'], type: 'enrolled_by_instructor' },
    ];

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

    function formatWhen(iso, minutes) {
        if (!iso) return '';
        const str = String(iso).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
            const [y, m, d] = str.split('-').map(Number);
            const dateOnly = new Date(y, m - 1, d);
            return dateOnly.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
        }
        const d = new Date(str);
        if (isNaN(d)) return '';
        const when = d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        return minutes ? `${when} · ${minutes} min` : when;
    }

    function isMeetingLink(url) {
        return /^https:\/\/([a-z0-9-]+\.)?(zoom\.us|meet\.google\.com)\/\S+$/i.test(String(url || ''));
    }

    function meetingProviderLabel(url) {
        return /zoom\.us/i.test(String(url || '')) ? 'Join Zoom' : 'Join Google Meet';
    }

    function meetingHasEnded(n) {
        if (!n.scheduledAt) return false;
        const end = new Date(n.scheduledAt).getTime() + ((n.durationMinutes || 30) + CFG.graceMinutes) * 60000;
        return Date.now() > end;
    }

    const ICON = {
        video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5 19.5 7.5v9l-3.75-3M4.5 6.75h9A1.5 1.5 0 0 1 15 8.25v7.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 15.75v-7.5a1.5 1.5 0 0 1 1.5-1.5Z"/></svg>',
        assignment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75h6M9 15.75h4.5M8.25 4.5h7.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-9a1.5 1.5 0 0 1-1.5-1.5V9m4.5-4.5L9 4.5m0 0v3a.75.75 0 0 0 .75.75h3a.75.75 0 0 0 .75-.75v-3m-4.5 0h4.5"/></svg>',
        book:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"/></svg>',
    };

    function injectStyles() {
        if (document.getElementById('tf-sn-styles')) return;
        const style = document.createElement('style');
        style.id = 'tf-sn-styles';
        style.textContent = `
.sidebar-link { position: relative; }
.tf-sn-dot {
    position: absolute; top: 6px; right: 6px;
    width: 10px; height: 10px; border-radius: 50%;
    background: #EF4444; border: 2px solid #2563EB;
    box-shadow: 0 0 0 1px rgba(255,255,255,.35);
    display: none; pointer-events: none;
}
.sidebar-link.tf-has-dot .tf-sn-dot { display: block; animation: tfSnPop .35s ease; }
@media (max-width: 768px) { .tf-sn-dot { top: 4px; right: 14px; } }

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
    border-radius: 8px;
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
.tf-sn-pending-link {
    display: inline-block; margin-top: 6px;
    font-size: 11.5px; font-weight: 600; color: #C2410C;
    background: #FFF7ED; border: 1px solid #FFEDD5;
    padding: 3px 8px; border-radius: 6px;
}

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
@media (max-width: 768px) {
    #tf-sn-toasts { right: 12px; left: 12px; bottom: 76px; }
    .tf-sn-toast { width: 100%; max-width: none; }
}
@media (prefers-reduced-motion: reduce) {
    .tf-sn-toast, .tf-sn-badge.tf-sn-pop, .sidebar-link.tf-has-dot .tf-sn-dot { animation: none; }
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

    function applySidebarDots(items) {
        const unreadTypes = new Set(
            (items || []).filter((n) => !n.read).map((n) => n.type)
        );
        document.querySelectorAll('.sidebar-link[href]').forEach((link) => {
            const href = (link.getAttribute('href') || '').toLowerCase();
            const mapping = SIDEBAR_TYPE_MAP.find((m) =>
                m.suffixes.some((s) => href.endsWith(s))
            );
            if (!mapping) return;

            if (!link.querySelector(':scope > .tf-sn-dot')) {
                const dot = document.createElement('span');
                dot.className = 'tf-sn-dot';
                link.appendChild(dot);
            }
            link.classList.toggle('tf-has-dot', unreadTypes.has(mapping.type));
        });
    }

    function iconFor(n) {
        if (n.instructorAvatar) return `<img src="${escapeHtml(n.instructorAvatar)}" alt="">`;
        if (n.type === 'meeting_scheduled') return ICON.video;
        if (n.type === 'assignment_created') return ICON.assignment;
        return ICON.book;
    }
   function renderItem(n, highlight) {
        const isMeeting = n.type === 'meeting_scheduled';
        const isAssignment = n.type === 'assignment_created';
        const onAssignmentsPage = (window.location.pathname || '').toLowerCase().endsWith('assignment.html');

        let subline = '';
        if (isMeeting && n.scheduledAt) {
            subline = `<p class="tf-sn-when">${ICON.video}${escapeHtml(formatWhen(n.scheduledAt, n.durationMinutes))}</p>`;
        } else if (isAssignment && n.dueDate) {
            subline = `<p class="tf-sn-when">${ICON.assignment}Due ${escapeHtml(formatWhen(n.dueDate))}</p>`;
        }

        let action = '';
        if (isMeeting) {
            if (meetingHasEnded(n)) {
                action = '<span class="tf-sn-ended">This meeting has ended</span>';
            } else if (isMeetingLink(n.meetLink)) {
                action = `<a class="tf-sn-join" href="${escapeHtml(n.meetLink)}" target="_blank" rel="noopener noreferrer">${ICON.video} ${meetingProviderLabel(n.meetLink)}</a>`;
            } else {
                action = '<span class="tf-sn-pending-link">Scheduled · Waiting for host link</span>';
            }
        } else if (isAssignment && CFG.assignmentsUrl && !onAssignmentsPage) {
            action = `<a class="tf-sn-join" href="${escapeHtml(CFG.assignmentsUrl)}">${ICON.assignment} View assignment</a>`;
        }

        return `
            <div class="tf-sn-item${highlight ? ' unread' : ''}" data-id="${escapeHtml(n.id)}">
                <div class="tf-sn-icon">${iconFor(n)}</div>
                <div class="tf-sn-body">
                    <p class="tf-sn-msg">${escapeHtml(n.message)}</p>
                    ${subline}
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
        const heading = n.type === 'meeting_scheduled'
            ? 'New meeting'
            : n.type === 'assignment_created'
                ? 'New assignment'
                : 'New course';

        let when = '';
        if (n.type === 'meeting_scheduled' && n.scheduledAt) {
            when = `<em>${escapeHtml(formatWhen(n.scheduledAt, n.durationMinutes))}</em>`;
        } else if (n.type === 'assignment_created' && n.dueDate) {
            when = `<em>Due ${escapeHtml(formatWhen(n.dueDate))}</em>`;
        }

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
        const panel = bell ? ensurePanelDom() : null;
        const profilePopup = document.getElementById('profilePopup');
        const baseTitle = document.title.replace(/^\(\d+\+?\)\s*/, '');

        let items = [];
        let unreadCount = 0;
        const knownIds = new Set();
        let initialized = false;
        const highlightIds = new Set();
        let realtimeOk = false;
        let lastRefreshAt = 0;
        let refreshing = false, again = false, debounceTimer = null;

        const isOpen = () => Boolean(panel && panel.panel.classList.contains('open'));

        function render() {
            applySidebarDots(items);
            if (!panel || !panel.list) return;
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
            if (bell) {
                bell.badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
                bell.badge.setAttribute('data-count', String(unreadCount));
                bell.badge.classList.toggle('hidden', !show);
                bell.badge.style.display = show ? 'flex' : 'none';
                if (show && unreadCount > prevCount) {
                    bell.badge.classList.remove('tf-sn-pop');
                    void bell.badge.offsetWidth;
                    bell.badge.classList.add('tf-sn-pop');
                }
            }
            document.title = (show ? `(${unreadCount > 9 ? '9+' : unreadCount}) ` : '') + baseTitle;
        }

        function open() {
            if (!panel) return;
            if (profilePopup) profilePopup.classList.remove('open');
            items.filter((n) => !n.read).forEach((n) => highlightIds.add(n.id));
            panel.panel.classList.add('open');
            panel.backdrop?.classList.add('open');
            render();
            if (unreadCount > 0) {
                const prev = unreadCount;
                unreadCount = 0;
                items = items.map((n) => ({ ...n, read: true }));
                render();
                renderBadge(prev);
                store.markAllRead(user.uid);
            }
        }

        function close() {
            if (!panel) return;
            panel.panel.classList.remove('open');
            panel.backdrop?.classList.remove('open');
            highlightIds.clear();
            render();
        }
       function arrivalKey(n) {
            return `${n.id}:${n.meetLink ? 'linked' : 'pending'}`;
        }

        function announceArrivals(latest) {
            const fresh = latest.filter((n) => !n.read && !knownIds.has(arrivalKey(n)));
            latest.forEach((n) => knownIds.add(arrivalKey(n)));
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

            window.dispatchEvent(new CustomEvent('tf:student-notification', {
                detail: { items: latest },
            }));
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

        if (bell && panel) {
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
            document.addEventListener('click', (e) => {
                if (!isOpen()) return;
                if (panel.panel.contains(e.target) || bell.btn.contains(e.target)) return;
                close();
            });
            document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
        }

        // Sync immediately when student toggles notification preferences in Settings
        window.addEventListener('tf-settings-updated', scheduleRefresh);
        window.addEventListener('storage', (e) => {
            if (e.key === 'tf_student_notif_prefs' || e.key === 'talentFlowSettings') {
                scheduleRefresh();
            }
        });

        store.subscribe(
            user.uid,
            () => scheduleRefresh(),
            (status) => {
                realtimeOk = status === 'SUBSCRIBED';
                scheduleRefresh();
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
