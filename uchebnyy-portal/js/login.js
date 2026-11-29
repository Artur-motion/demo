/* Вход в учебный портал, восстановление пароля, согласие на обработку персональных данных при первом входе слушателя. */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc;
    var ROLE_HOME = { student: 'слушатель', examiner: 'экзаменатор', teacher: 'преподаватель', admin: 'администратор' };
    var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5c-5 0-9.3 3.1-11 7 1.7 3.9 6 7 11 7s9.3-3.1 11-7c-1.7-3.9-6-7-11-7zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>';

    /* Логин — почта или телефон (у записанных без почты, ТЗ разд. 14, вопрос 4). Телефон сравнивается по цифрам: 8 и +7 — одно и то же */
    L.normLogin = function (login) {
        var v = String(login || '').trim().toLowerCase();
        if (v.indexOf('@') < 0) {
            var d = v.replace(/\D/g, '');
            if (d.length === 11 && d.charAt(0) === '7') { d = '8' + d.slice(1); }
            if (d.length === 10) { d = '8' + d; }
            if (d.length >= 10) { return d; }
        }
        return v;
    };

    function findAccount(login) {
        var v = L.normLogin(login);
        for (var i = 0; i < L.DATA.accounts.length; i++) { if (L.normLogin(L.DATA.accounts[i].login) === v) { return L.DATA.accounts[i]; } }
        return null;
    }

    L.findAccount = findAccount;

    function demoAccount(role) {
        for (var i = 0; i < L.DATA.accounts.length; i++) { if (L.DATA.accounts[i].demo === role) { return L.DATA.accounts[i]; } }
        return null;
    }

    function signIn(acc) {
        L.state.loggedIn = true;
        L.state.role = acc.role;
        L.state.staffId = acc.staffId || null;
        if (acc.role === 'student') { L.state.studentId = acc.studentId; }
        L.addLog('Вход в систему', null, null, { cat: 'auth' });
        L.save();
        L.go(L.startHash());
    }

    L.logout = function () {
        if (L.state.loggedIn) { L.addLog('Выход из системы', null, null, { cat: 'auth' }); }
        L.state.loggedIn = false;
        L.save();
        L.closeModal(true);
        L.go('#/login');
    };

    /* ------------------------------------------------------------------ страница входа */

    L.routes.public.login = function () {
        L.setTitle('Вход в учебный портал');
        app.innerHTML = L.hero('Учебный портал') +
            '<section class="page-body page-body--portal"><div class="container"><div class="login-shell">' +
            '<form class="form-card login" id="loginForm" novalidate>' +
            '<h2>Вход</h2>' +
            '<div class="login__field"><label for="loginEmail">Логин — электронная почта или телефон</label>' +
            '<input type="text" id="loginEmail" name="username" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" aria-describedby="loginEmailError" autofocus>' +
            '<p class="login__error" id="loginEmailError" role="alert" hidden></p></div>' +
            '<div class="login__field"><label for="loginPassword">Пароль</label>' +
            '<div class="login__pass"><input type="password" id="loginPassword" name="password" autocomplete="current-password" aria-describedby="loginPasswordError loginLockNote">' +
            '<button type="button" class="login__eye" data-login="toggle" aria-pressed="false" aria-label="Показать пароль">' + EYE + '<span>Показать</span></button></div>' +
            '<p class="login__error" id="loginPasswordError" role="alert" hidden></p></div>' +
            '<button type="submit" class="btn btn-primary login__submit">Войти</button>' +
            '<p class="login__links"><button type="button" class="login__link" data-login="forgot">Забыли пароль?</button></p>' +
            '<p class="field-hint" id="loginLockNote">После нескольких неверных попыток вход временно блокируется.</p>' +
            '</form>' +
            '<aside class="aside-card login-demo" aria-label="Демо-доступ">' +
            '<h2>Демо-доступ</h2>' +
            '<p>Учётные записи тестового стенда. Все данные вымышленные.</p>' +
            '<div class="login-demo__buttons">' +
            demoButton('guest', 'Войти как гость', 'слушатель на всех демо-курсах, экзамен открыт сразу') +
            demoButton('student', 'Войти как новый слушатель', 'первый вход: согласие на обработку данных, экзамен откроется после лекции 4') +
            demoButton('examiner', 'Войти как экзаменатор', 'экзамены, протоколы, реестр') +
            demoButton('teacher', 'Войти как преподаватель', 'курсы, банк вопросов, статистика') +
            demoButton('admin', 'Войти как администратор', 'все права: слушатели, записи, сотрудники, настройки, журнал') +
            '</div></aside>' +
            '</div></div></section>';
        var first = document.getElementById('loginEmail');
        if (first && !L.modalOpen()) { first.focus({ preventScroll: true }); }
    };

    function demoButton(role, text, note) {
        return '<button type="button" class="btn btn-secondary login-demo__btn" data-login="demo" data-demo="' + role + '">' +
            '<span class="login-demo__name">' + text + '</span><span class="login-demo__note">' + note + '</span></button>';
    }

    function setError(id, text) {
        var el = document.getElementById(id), input = document.getElementById(id.replace('Error', ''));
        el.textContent = text || '';
        el.hidden = !text;
        if (input) { if (text) { input.setAttribute('aria-invalid', 'true'); } else { input.removeAttribute('aria-invalid'); } }
    }

    function submitLogin() {
        var email = document.getElementById('loginEmail'), pass = document.getElementById('loginPassword');
        setError('loginEmailError', ''); setError('loginPasswordError', '');
        if (!email.value.trim()) { setError('loginEmailError', 'Введите логин — адрес электронной почты или телефон.'); email.focus(); return; }
        if (!pass.value) { setError('loginPasswordError', 'Введите пароль.'); pass.focus(); return; }
        var left = (L.state.loginLockUntil || 0) - Date.now();
        if (left > 0) {
            setError('loginPasswordError', 'Слишком много неверных попыток. Вход временно заблокирован — попробуйте через ' + Math.ceil(left / 1000) + ' с.');
            return;
        }
        var acc = findAccount(email.value);
        if (!acc || acc.password !== pass.value) {
            L.state.loginFails = (L.state.loginFails || 0) + 1;
            L.addLog('Неудачная попытка входа: ' + email.value.trim().slice(0, 60), null, 'Система', { cat: 'auth' });
            if (L.state.loginFails >= 5) {
                L.state.loginFails = 0;
                L.state.loginLockUntil = Date.now() + 60000;
                L.addLog('Вход временно заблокирован после 5 неверных попыток подряд', null, 'Система', { cat: 'auth' });
                L.save();
                setError('loginPasswordError', '5 неверных попыток подряд — вход временно заблокирован на 1 минуту.');
                return;
            }
            L.save();
            setError('loginPasswordError', 'Неверный логин или пароль. Проверьте раскладку клавиатуры и Caps Lock.');
            pass.focus();
            pass.select();
            return;
        }
        var st = acc.studentId ? L.student(acc.studentId) : null;
        if (st && st.archived) {
            setError('loginPasswordError', 'Учётная запись в архиве. Чтобы вернуть доступ, обратитесь в учебный центр: 8 (8512) 42-98-70.');
            return;
        }
        L.state.loginFails = 0;
        signIn(acc);
    }

    function askForgot() {
        var typed = (document.getElementById('loginEmail') || {}).value || '';
        L.openModal({
            title: 'Восстановление пароля',
            body: '<div id="forgotStep">' +
                '<label class="modal__field"><span>Электронная почта, указанная при записи на курс</span>' +
                '<input type="email" id="forgotEmail" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" aria-describedby="forgotError" value="' + esc(typed.trim()) + '"></label>' +
                '<p class="modal__error" id="forgotError" role="alert" hidden>Укажите адрес электронной почты, например name@mail.ru.</p>' +
                '<p>На этот адрес придёт письмо со ссылкой для смены пароля.</p>' +
                '<p>Нет электронной почты? Обратитесь в учебный центр: 8 (8512) 42-98-70.</p></div>',
            foot: '<button type="button" class="btn btn-primary" data-modal="send">Отправить письмо</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#forgotEmail',
            onAction: function (name, btn, el) {
                var input = el.querySelector('#forgotEmail');
                if (!input) { L.closeModal(); return; }
                var v = input.value.trim();
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
                    el.querySelector('#forgotError').hidden = false;
                    input.setAttribute('aria-invalid', 'true');
                    input.focus();
                    return;
                }
                el.querySelector('#forgotStep').innerHTML = '<p role="status"><strong>Запрос принят.</strong> Если адрес ' + esc(v) + ' есть в системе, на него придёт письмо со ссылкой для смены пароля.</p>' +
                    '<p>На тестовом стенде письма не отправляются.</p>';
                el.querySelector('.modal__foot').innerHTML = '<button type="button" class="btn btn-primary" data-modal="cancel">Закрыть</button>';
                el.querySelector('.modal__foot .btn').focus();
            }
        });
    }

    /* ------------------------------------------------------------------ согласие на обработку персональных данных */

    L.routes.public.consent = function () {
        var s = L.student(L.state.studentId);
        L.setTitle('Согласие на обработку персональных данных');
        app.innerHTML = L.hero('Учебный портал', { sub: s.fio }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            '<form class="form-card consent" id="consentForm" novalidate>' +
            '<h2>Согласие на обработку персональных данных</h2>' +
            '<p>Это ваш первый вход в учебный портал. Чтобы вести обучение и оформлять протоколы тестирования, учебный центр обрабатывает ваши данные:</p>' +
            '<ul class="consent__list"><li>фамилию, имя и отчество;</li><li>дату рождения;</li><li>адрес электронной почты или номер телефона;</li><li>результаты обучения: изученные лекции, попытки и протоколы тестирования.</li></ul>' +
            '<label class="consent__check"><input type="checkbox" id="consentBox" aria-describedby="consentError">' +
            '<span>Даю согласие на обработку моих персональных данных в соответствии с <a class="text-link" href="https://utcobt.ru/Privacy" target="_blank" rel="noopener noreferrer">Политикой конфиденциальности</a></span></label>' +
            '<p class="login__error" id="consentError" role="alert" hidden>Отметьте согласие: без него работать в учебном портале нельзя.</p>' +
            '<div class="consent__actions"><button type="submit" class="btn btn-primary">Продолжить</button>' +
            '<button type="button" class="btn btn-secondary" data-logout>Выйти</button></div>' +
            '<p class="field-hint">Дата и время согласия сохраняются в системе.</p>' +
            '</form></div></section>';
    };

    /* ------------------------------------------------------------------ события */

    app.addEventListener('submit', function (e) {
        if (e.target.id === 'loginForm') { e.preventDefault(); submitLogin(); }
        if (e.target.id === 'consentForm') {
            e.preventDefault();
            var box = document.getElementById('consentBox');
            if (!box.checked) {
                document.getElementById('consentError').hidden = false;
                box.setAttribute('aria-invalid', 'true');
                box.focus();
                return;
            }
            L.state.consent[L.state.studentId] = Date.now();
            L.addLog('Согласие на обработку персональных данных дано', null, null, { cat: 'auth' });
            L.save();
            L.go(L.startHash());
        }
    });

    app.addEventListener('change', function (e) {
        if (e.target.id === 'consentBox' && e.target.checked) {
            document.getElementById('consentError').hidden = true;
            e.target.removeAttribute('aria-invalid');
        }
    });

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-login]');
        if (!el) { return; }
        var action = el.getAttribute('data-login');
        if (action === 'toggle') {
            var pass = document.getElementById('loginPassword');
            var show = pass.type === 'password';
            pass.type = show ? 'text' : 'password';
            el.setAttribute('aria-pressed', show ? 'true' : 'false');
            el.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
            el.querySelector('span').textContent = show ? 'Скрыть' : 'Показать';
        } else if (action === 'forgot') {
            askForgot();
        } else if (action === 'demo') {
            var acc = demoAccount(el.getAttribute('data-demo'));
            if (!acc) { return; }
            document.getElementById('loginEmail').value = acc.login;
            document.getElementById('loginPassword').value = acc.password;
            submitLogin();
        }
    });

    document.addEventListener('click', function (e) {
        var out = e.target.closest('[data-logout]');
        if (out) { e.preventDefault(); L.logout(); }
    });

    L.ROLE_HOME = ROLE_HOME;
})(window.LMS);
