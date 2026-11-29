// Версия для слабовидящих: размер шрифта, цветовая схема, интервал, изображения.
// Подключается в <head> синхронно, чтобы сохранённые настройки применялись до первой
// отрисовки (без «мигания»). Настройки хранятся в localStorage (если он доступен).
(function () {
    var KEY = 'anodpo_a11y';
    var root = document.documentElement;
    var DEFAULTS = { size: 0, scheme: 'normal', spacing: 0, images: 'on' };
    var SCHEMES = ['normal', 'bw', 'wb', 'blue'];
    var state = load();

    function load() {
        try {
            var raw = window.localStorage.getItem(KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                return {
                    size: clamp(parsed.size, 0, 2),
                    scheme: SCHEMES.indexOf(parsed.scheme) >= 0 ? parsed.scheme : 'normal',
                    spacing: clamp(parsed.spacing, 0, 2),
                    images: parsed.images === 'off' ? 'off' : 'on'
                };
            }
        } catch (e) { /* localStorage недоступен — работаем без сохранения */ }
        return { size: DEFAULTS.size, scheme: DEFAULTS.scheme, spacing: DEFAULTS.spacing, images: DEFAULTS.images };
    }

    function clamp(value, min, max) {
        value = parseInt(value, 10);
        if (isNaN(value)) { return min; }
        return Math.max(min, Math.min(max, value));
    }

    function save() {
        try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    }

    function apply() {
        var cls = root.className.split(/\s+/).filter(function (c) { return c && c.indexOf('a11y-') !== 0; });
        if (state.size > 0) { cls.push('a11y-size-' + state.size); }
        if (state.scheme !== 'normal') { cls.push('a11y-scheme-' + state.scheme); }
        if (state.spacing > 0) { cls.push('a11y-spacing-' + state.spacing); }
        if (state.images === 'off') { cls.push('a11y-no-images'); }
        if (isActive()) { cls.push('a11y-on'); }
        root.className = cls.join(' ');
    }

    function isActive() {
        return state.size > 0 || state.scheme !== 'normal' || state.spacing > 0 || state.images === 'off';
    }

    apply();

    document.addEventListener('DOMContentLoaded', function () {
        var panel = document.getElementById('a11yPanel');
        if (!panel) { return; }
        var toggles = document.querySelectorAll('[data-a11y-toggle]');

        function setOpen(open) {
            panel.hidden = !open;
            toggles.forEach(function (t) { t.setAttribute('aria-expanded', open ? 'true' : 'false'); });
            if (open) {
                var first = panel.querySelector('button');
                if (first) { first.focus(); }
            }
        }

        function refresh() {
            panel.querySelectorAll('[data-a11y]').forEach(function (btn) {
                var group = btn.getAttribute('data-a11y');
                var value = btn.getAttribute('data-value');
                var current = String(state[group]);
                btn.setAttribute('aria-pressed', current === value ? 'true' : 'false');
            });
        }

        toggles.forEach(function (t) {
            t.addEventListener('click', function () { setOpen(panel.hidden); });
        });

        panel.addEventListener('click', function (event) {
            var btn = event.target.closest('button');
            if (!btn) { return; }
            if (btn.hasAttribute('data-a11y-close')) {
                setOpen(false);
                if (toggles[0]) { toggles[0].focus(); }
                return;
            }
            if (btn.hasAttribute('data-a11y-reset')) {
                state = { size: 0, scheme: 'normal', spacing: 0, images: 'on' };
            } else if (btn.hasAttribute('data-a11y')) {
                var group = btn.getAttribute('data-a11y');
                var value = btn.getAttribute('data-value');
                state[group] = (group === 'scheme' || group === 'images') ? value : parseInt(value, 10);
            } else {
                return;
            }
            save();
            apply();
            refresh();
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && !panel.hidden) {
                setOpen(false);
                if (toggles[0]) { toggles[0].focus(); }
            }
        });

        // ===== Форма «Сообщить о недоступности элементов сайта» =====
        var reportToggle = panel.querySelector('[data-a11y-report-toggle]');
        var reportForm = document.getElementById('a11yReportForm');
        if (reportToggle && reportForm) {
            var status = reportForm.querySelector('.a11y-status');
            var consentRow = reportForm.querySelector('[data-a11y-consent]');
            var contactInput = reportForm.querySelector('[name="Contact"]');
            var consentInput = reportForm.querySelector('[name="Consent"]');
            var submitBtn = reportForm.querySelector('.a11y-submit');

            reportToggle.addEventListener('click', function () {
                var open = reportForm.hidden;
                reportForm.hidden = !open;
                reportToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) {
                    reportForm.querySelector('[name="PageUrl"]').value = window.location.href;
                    reportForm.querySelector('[name="Message"]').focus();
                    panel.scrollTop = panel.scrollHeight;
                }
            });

            // Согласие нужно только если человек оставил контакт
            contactInput.addEventListener('input', function () {
                var has = contactInput.value.trim().length > 0;
                consentRow.hidden = !has;
                if (!has) { consentInput.checked = false; }
            });

            reportForm.addEventListener('submit', function (event) {
                event.preventDefault();
                if (contactInput.value.trim() && !consentInput.checked) {
                    status.textContent = 'Отметьте согласие на обработку данных или удалите контакт.';
                    return;
                }
                submitBtn.disabled = true;
                status.textContent = 'Отправляем…';

                fetch('/AccessibilityReport', {
                    method: 'POST',
                    body: new FormData(reportForm),
                    credentials: 'same-origin',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' }
                })
                    .then(function (response) {
                        return response.json().catch(function () { return {}; }).then(function (data) {
                            return { ok: response.ok, data: data };
                        });
                    })
                    .then(function (result) {
                        if (result.ok) {
                            status.textContent = 'Спасибо! Сообщение отправлено.';
                            reportForm.reset();
                            consentRow.hidden = true;
                        } else {
                            status.textContent = (result.data && result.data.message) || 'Не удалось отправить. Позвоните нам: 8 (8512) 42-98-70.';
                        }
                    })
                    .catch(function () {
                        status.textContent = 'Не удалось отправить. Проверьте соединение или позвоните: 8 (8512) 42-98-70.';
                    })
                    .then(function () { submitBtn.disabled = false; });
            });
        }

        refresh();
    });
})();
