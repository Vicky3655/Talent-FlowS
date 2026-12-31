/* ═══════════════════════════════════════════════════════
   TALENT FLOW — Shared Mobile Navigation Controller
   mobile-nav.js  ·  Loaded across all app pages
   ═══════════════════════════════════════════════════════ */
(function () {
    'use strict';

    function initMobileNav() {
        function getById(/* ...ids */) {
            for (var i = 0; i < arguments.length; i++) {
                var el = document.getElementById(arguments[i]);
                if (el) return el;
            }
            return null;
        }

        var hamburger = getById('hamburger-btn', 'hamburgerBtn');
        var sidebar   = getById('sidebar');
        var overlay   = getById('sidebar-overlay', 'sidebarOverlay');
        var closeBtn  = getById('sb-close-btn') || document.querySelector('.sb-close-btn');

        if (!hamburger || !sidebar) return;

        if (hamburger.dataset.navInitialized === 'true') return;
        hamburger.dataset.navInitialized = 'true';

        var closeTimer = null;
        var touchStartX = 0;
        var touchStartY = 0;

        function ensureFooterAvatarFallback() {
            var avatar = sidebar.querySelector('.sb-footer-avatar');
            if (!avatar) return;
            var currentSrc = avatar.getAttribute('src');
            if (!currentSrc || currentSrc.trim() === '') {
                var nameEl = sidebar.querySelector('.sb-footer-name');
                var label = (nameEl && nameEl.textContent ? nameEl.textContent.trim() : 'I') || 'I';
                var initial = label.charAt(0).toUpperCase();
                var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">'
                    + '<rect width="80" height="80" rx="40" fill="#2563EB"/>'
                    + '<text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" '
                    + 'font-family="Plus Jakarta Sans, sans-serif" font-size="34" fill="#FFFFFF" font-weight="700">'
                    + initial + '</text></svg>';
                avatar.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
            }
        }

        function syncAriaHidden() {
            var isMobile = window.innerWidth <= 768;
            if (isMobile) {
                sidebar.setAttribute('aria-hidden', sidebar.classList.contains('mobile-open') ? 'false' : 'true');
            } else {
                sidebar.removeAttribute('aria-hidden');
            }
        }

        function openNav() {
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
            ensureFooterAvatarFallback();
            hamburger.classList.add('open');
            hamburger.setAttribute('aria-expanded', 'true');
            hamburger.setAttribute('aria-label', 'Close navigation menu');
            sidebar.classList.add('mobile-open');
            document.body.classList.add('nav-open');
            syncAriaHidden();

            if (overlay) {
                overlay.style.display = 'block';
                void overlay.offsetHeight;
                overlay.classList.add('nav-overlay-visible');
            }
        }

        function closeNav(restoreFocus) {
            hamburger.classList.remove('open');
            hamburger.setAttribute('aria-expanded', 'false');
            hamburger.setAttribute('aria-label', 'Open navigation menu');
            sidebar.classList.remove('mobile-open');
            document.body.classList.remove('nav-open');
            syncAriaHidden();

            if (overlay) {
                overlay.classList.remove('nav-overlay-visible');
                if (closeTimer) clearTimeout(closeTimer);
                closeTimer = setTimeout(function () {
                    if (!sidebar.classList.contains('mobile-open')) {
                        overlay.style.display = 'none';
                    }
                    closeTimer = null;
                }, 320);
            }

            if (restoreFocus) {
                hamburger.focus();
            }
        }

        hamburger.addEventListener('click', function (e) {
            e.stopPropagation();
            if (sidebar.classList.contains('mobile-open')) {
                closeNav(false);
            } else {
                openNav();
            }
        });

        if (overlay) {
            overlay.addEventListener('click', function (e) {
                e.stopPropagation();
                closeNav(false);
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                closeNav(true);
            });
        }

        /* Swipe-left to dismiss drawer on Android/touch screens */
        sidebar.addEventListener('touchstart', function (e) {
            if (!sidebar.classList.contains('mobile-open') || !e.touches || e.touches.length !== 1) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        }, { passive: true });

        sidebar.addEventListener('touchend', function (e) {
            if (!sidebar.classList.contains('mobile-open') || !e.changedTouches || !e.changedTouches.length) return;
            var dx = e.changedTouches[0].clientX - touchStartX;
            var dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
            if (dx < -56 && dy < 48) {
                closeNav(false);
            }
        }, { passive: true });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && sidebar.classList.contains('mobile-open')) {
                closeNav(true);
            }
        });

        window.addEventListener('resize', function () {
            if (window.innerWidth > 768 && sidebar.classList.contains('mobile-open')) {
                closeNav(false);
            } else {
                syncAriaHidden();
            }
        });

        sidebar.querySelectorAll('.sidebar-link').forEach(function (link) {
            link.addEventListener('click', function () {
                setTimeout(function () { closeNav(false); }, 80);
            });
        });

        hamburger.setAttribute('aria-expanded', 'false');
        hamburger.setAttribute('aria-label', 'Open navigation menu');
        hamburger.setAttribute('aria-controls', 'sidebar');
        ensureFooterAvatarFallback();
        syncAriaHidden();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMobileNav);
    } else {
        initMobileNav();
    }
})();

