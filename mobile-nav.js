/* --- START OF FILE mobile-nav.js --- */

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
        var links = Array.prototype.slice.call(sidebar.querySelectorAll('.sidebar-link'));

        /* B7: Step each link 60ms in reading order, capping total sequence at 400ms */
        function applyLinkStaggerDelays() {
            var count = links.length;
            if (!count) return;

            var maxSequenceMs = 400;
            var stepMs = 60;
            var lastIndex = count - 1;
            var naturalTotal = lastIndex * stepMs;

            links.forEach(function (link, index) {
                var delay = naturalTotal <= maxSequenceMs
                    ? index * stepMs
                    : Math.round((index / lastIndex) * maxSequenceMs);
                link.style.setProperty('--sb-item-delay', delay + 'ms');
            });
        }

        /* B9: Ensure current navigation item is programmatically indicated */
        function syncCurrentNavIndicator() {
            links.forEach(function (link) {
                if (link.classList.contains('active') && !link.hasAttribute('aria-current')) {
                    link.setAttribute('aria-current', 'page');
                }
            });
        }

        /* B1 & B10: Approved font fallback (Manrope / Geist) & meaningful alt text */
        function ensureFooterAvatarFallback() {
            var avatar = sidebar.querySelector('.sb-footer-avatar');
            if (!avatar) return;

            var nameEl = sidebar.querySelector('.sb-footer-name');
            var label = (nameEl && nameEl.textContent ? nameEl.textContent.trim() : 'User') || 'User';

            if (!avatar.getAttribute('alt') || avatar.getAttribute('alt').trim() === '') {
                avatar.setAttribute('alt', label + ' profile avatar');
            }

            var currentSrc = avatar.getAttribute('src');
            if (!currentSrc || currentSrc.trim() === '') {
                var initial = label.charAt(0).toUpperCase();
                var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">'
                    + '<rect width="80" height="80" rx="40" fill="#2563EB"/>'
                    + '<text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" '
                    + 'font-family="Manrope, Geist, sans-serif" font-size="32" fill="#FFFFFF" font-weight="600">'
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
            applyLinkStaggerDelays();
            syncCurrentNavIndicator();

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

            if (closeBtn) {
                setTimeout(function () {
                    if (sidebar.classList.contains('mobile-open')) {
                        closeBtn.focus();
                    }
                }, 80);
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
                }, 500);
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
                closeNav(true);
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                closeNav(true);
            });
        }

        /* Swipe-left to dismiss drawer on touch screens */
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

        links.forEach(function (link) {
            link.addEventListener('click', function () {
                setTimeout(function () { closeNav(false); }, 80);
            });
        });

        hamburger.setAttribute('aria-expanded', 'false');
        hamburger.setAttribute('aria-label', 'Open navigation menu');
        hamburger.setAttribute('aria-controls', 'sidebar');
        applyLinkStaggerDelays();
        syncCurrentNavIndicator();
        ensureFooterAvatarFallback();
        syncAriaHidden();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMobileNav);
    } else {
        initMobileNav();
    }
})();

