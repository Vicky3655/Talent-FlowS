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

        function openNav() {
            hamburger.classList.add('open');
            hamburger.setAttribute('aria-expanded', 'true');
            hamburger.setAttribute('aria-label', 'Close navigation menu');
            sidebar.classList.add('mobile-open');
            document.body.classList.add('nav-open');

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

            if (overlay) {
                overlay.classList.remove('nav-overlay-visible');
                setTimeout(function () {
                    if (!sidebar.classList.contains('mobile-open')) {
                        overlay.style.display = 'none';
                    }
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
                closeNav(false);
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                closeNav(true);
            });
        }

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && sidebar.classList.contains('mobile-open')) {
                closeNav(true);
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
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMobileNav);
    } else {
        initMobileNav();
    }
})();
