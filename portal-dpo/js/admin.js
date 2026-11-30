/* Админ-панель: слушатели, записи на курс, сотрудники, курсы, отчёты и выгрузки, напоминания, настройки, журнал.
   Все изменения — в состоянии стенда (L.state.db, L.state.settings); «Сбросить демо» возвращает исходные данные. */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc, DAY = L.DAY, FILES = window.LMS_FILES;
    var TABS = [
        { id: 'index', text: 'Слушатели' },
        { id: 'enroll', text: 'Записи на курс', short: 'Записи' },
        { id: 'staff', text: 'Сотрудники' },
        { id: 'courses', text: 'Курсы' },
        { id: 'reports', text: 'Отчёты' },
        { id: 'settings', text: 'Настройки' },
        { id: 'journal', text: 'Журнал' }
    ];
    var TITLE = { index: 'Слушатели', enroll: 'Записи на курс', staff: 'Сотрудники', courses: 'Курсы', reports: 'Отчёты', settings: 'Настройки', journal: 'Журнал действий' };
    var LEAD = {
        index: 'Учётные записи слушателей. Загрузите список из Excel — система создаст логины и пароли и сразу запишет группу на курс. Слушателей не удаляют, а переносят в архив.',
        enroll: 'Кто учится на курсе и до какого числа открыт доступ. Здесь записывают на курс, продлевают доступ и отчисляют.',
        staff: 'Сотрудники центра и их роли. Здесь назначают преподавателя и экзаменатора на каждый курс.',
        courses: 'Программы центра. Скрытый курс слушатели не видят. Новую программу быстрее завести копией готовой.',
        reports: 'Кто сдал, реестр протоколов и готовые файлы: таблица для ФИС ФРДО, данные для реестра обученных Минтруда, отчёт работодателю. Внизу — кому пора напомнить об обучении.',
        settings: 'Форма протокола, аббревиатуры в номерах протоколов, почта для уведомлений. Изменения действуют на новые протоколы.',
        journal: 'Все действия в системе: входы, записи на курс, изменения тестов, аннулирования и дополнительные попытки — кто, что и когда. Записи не удаляются.'
    };
    var CATS = [
        ['', 'Все записи'], ['auth', 'Входы и пароли'], ['people', 'Слушатели и сотрудники'], ['enroll', 'Записи на курс'],
        ['tests', 'Тесты и вопросы'], ['exam', 'Экзамены и протоколы'], ['study', 'Лекции и занятия'], ['admin', 'Курсы и настройки'], ['reports', 'Отчёты и выгрузки']
    ];
    var ROLE_LIST = [['teacher', 'Преподаватель'], ['examiner', 'Экзаменатор'], ['admin', 'Администратор']];

    var view = { archive: false, course: null, cat: '', limit: 100, repCourse: '', repEmployer: '' };
    var savedAt = null;

    function admin() { return L.staff('admin'); }
    function hrefOf(id) { return id === 'index' ? '#/admin' : '#/admin/' + id; }
    function people(n) { return n + ' ' + L.plural(n, 'слушатель', 'слушателя', 'слушателей'); }
    function isoDay(ts) { return L.isoDate(ts); }
    function dayEnd(iso) { return L.dayStart(iso) + DAY - 60000; }

    function page(tab, body) {
        L.setTitle(TITLE[tab]);
        app.innerHTML = L.hero(TITLE[tab], {
            sub: 'Администратор: ' + admin().fio, wide: 'table', tabsLabel: 'Разделы админ-панели',
            tabs: TABS.map(function (t) { return { text: t.text, short: t.short, href: hrefOf(t.id), current: t.id === tab }; })
        }) + '<section class="page-body page-body--portal adm"><div class="container container--wide">' + L.lead(LEAD[tab]) + body + '</div></section>';
    }

    function rerender(focusId) {
        var y = window.pageYOffset;
        L.render();
        window.scrollTo(0, y);
        if (focusId) { var el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); } }
    }

    function log(text, cat, course) { L.addLog(text, null, null, { cat: cat, course: course }); }

    function done(text, cat, course) {
        log(text, cat, course);
        L.save();
        L.closeModal(true);
        rerender();
        L.toast('<strong>Записано в журнал.</strong> ' + esc(L.sentence(text)) + ' <a href="#/admin/journal">Открыть журнал</a>');
    }

    function fieldErr(el, id, text) {
        var p = el.querySelector('#' + id + 'Error'), input = el.querySelector('#' + id);
        if (p) { p.textContent = text || ''; p.hidden = !text; }
        if (input) { if (text) { input.setAttribute('aria-invalid', 'true'); } else { input.removeAttribute('aria-invalid'); } }
        return !text;
    }

    function input(id, label, type, value, opts) {
        opts = opts || {};
        return '<label class="modal__field' + (opts.full ? ' modal__field--full' : '') + '"><span>' + label + (opts.req ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</span>' +
            '<input type="' + type + '" id="' + id + '" value="' + esc(value || '') + '" autocomplete="off"' + (opts.attrs || '') + ' aria-describedby="' + id + 'Error' + (opts.hint ? ' ' + id + 'Hint' : '') + '">' +
            (opts.hint ? '<span class="field-hint" id="' + id + 'Hint">' + opts.hint + '</span>' : '') +
            '<span class="modal__error" id="' + id + 'Error" role="alert" hidden></span></label>';
    }

    /* ------------------------------------------------------------------ люди: проверка данных */

    function excelDate(v) {
        var n = parseFloat(v);
        if (/^\d{4,5}(\.\d+)?$/.test(String(v).trim()) && n > 3000 && n < 80000) {
            var d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * DAY);
            return L.pad(d.getUTCDate()) + '.' + L.pad(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
        }
        return null;
    }

    /* ДД.ММ.ГГГГ, ГГГГ-ММ-ДД или число-дата из Excel → «ДД.ММ.ГГГГ»; пусто или ошибка — null */
    function normBirth(v) {
        var s = String(v || '').trim(), m;
        if (!s) { return { empty: true }; }
        var fromExcel = excelDate(s);
        if (fromExcel) { s = fromExcel; }
        if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { s = m[3] + '.' + m[2] + '.' + m[1]; }
        m = /^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/.exec(s);
        if (!m) { return { bad: 'дата рождения — в виде ДД.ММ.ГГГГ' }; }
        var d = +m[1], mo = +m[2], y = +m[3], dt = new Date(y, mo - 1, d);
        if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) { return { bad: 'такой даты нет: ' + s }; }
        var age = (Date.now() - dt.getTime()) / (365.25 * DAY);
        if (age < 16 || age > 90) { return { bad: 'проверьте год рождения: ' + y }; }
        return { value: L.pad(d) + '.' + L.pad(mo) + '.' + y };
    }

    function normPhone(v) {
        var s = String(v || '').trim();
        if (!s) { return { empty: true }; }
        var d = s.replace(/\D/g, '');
        if (d.length < 10 || d.length > 11) { return { bad: 'телефон — 10 или 11 цифр, например 8 900 123-45-67' }; }
        return { value: s, login: L.normLogin(s) };
    }

    function loginTaken(login, exceptStudent) {
        var acc = L.findAccount(login);
        if (!acc || (exceptStudent && acc.studentId === exceptStudent)) { return null; }
        var who = acc.studentId ? L.student(acc.studentId) : L.byId(L.DATA.staff, acc.staffId);
        return who ? who.fio : acc.login;
    }

    /* Проверка одного слушателя: { fio, birth, email, phone } → { errors: { поле: текст }, value } */
    function checkPerson(p) {
        var errors = {}, value = {};
        var fio = String(p.fio || '').replace(/\s+/g, ' ').trim();
        if (!fio) { errors.fio = 'нет ФИО'; }
        else if (fio.split(' ').length < 2 || !/^[А-ЯЁA-Z][А-ЯЁа-яёA-Za-z'’.\- ]+$/.test(fio)) { errors.fio = 'ФИО — фамилия, имя и отчество буквами'; }
        value.fio = fio;
        var b = normBirth(p.birth);
        if (b.empty) { errors.birth = 'нет даты рождения'; } else if (b.bad) { errors.birth = b.bad; } else { value.birth = b.value; }
        var email = String(p.email || '').trim().toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errors.email = 'почта указана с ошибкой: ' + email; }
        value.email = email;
        var ph = normPhone(p.phone);
        if (ph.bad) { errors.phone = ph.bad; } else if (!ph.empty) { value.phone = ph.value; }
        if (!email && ph.empty) { errors.email = 'нет ни почты, ни телефона — нечем входить'; }
        if (!errors.email && !errors.phone) {
            value.login = email || ph.login;
            var taken = loginTaken(value.login);
            if (taken) { errors[email ? 'email' : 'phone'] = 'логин ' + value.login + ' уже есть: ' + taken; }
        }
        return { errors: errors, value: value };
    }

    function createStudent(v) {
        L.state.seq.student++;
        var s = { id: 'st' + L.state.seq.student, fio: v.fio, birth: v.birth, created: Date.now() };
        if (v.email) { s.email = v.email; }
        if (v.phone) { s.phone = v.phone; }
        L.DATA.students.push(s);
        var acc = { login: v.login, password: L.newPassword(), role: 'student', studentId: s.id };
        L.DATA.accounts.push(acc);
        return { fio: s.fio, login: acc.login, password: acc.password, email: s.email || '', kind: 'student' };
    }

    function enrollStudent(studentId, courseId, until) {
        if (L.enrollment(studentId, courseId)) { return false; }
        L.DATA.enrollments.push({ studentId: studentId, courseId: courseId, enrolledAt: Date.now(), enrolledMinAgo: 0, until: until, lecturesRead: [], by: admin().fio });
        return true;
    }

    /* ------------------------------------------------------------------ логин и пароль: показать, распечатать, отправить */

    function slipHtml(list) {
        var set = L.state.settings;
        return list.map(function (x) {
            return '<section class="slip">' +
                '<p class="slip__org">' + set.orgLines.map(esc).join('<br>') + '</p>' +
                '<h2 class="slip__title">Доступ к учебному порталу</h2>' +
                '<table class="slip__facts"><tbody>' +
                '<tr><th scope="row">' + (x.kind === 'staff' ? 'Сотрудник' : 'Слушатель') + '</th><td>' + esc(x.fio) + '</td></tr>' +
                '<tr><th scope="row">Логин</th><td><b>' + esc(x.login) + '</b></td></tr>' +
                '<tr><th scope="row">Пароль</th><td><b>' + esc(x.password) + '</b></td></tr>' +
                '</tbody></table>' +
                '<p>Вход: сайт учебного центра, раздел «Учебный портал». После первого входа смените пароль в профиле.</p>' +
                '<p>Вопросы о входе и обучении — администратору учебного центра.</p>' +
                '</section>';
        }).join('');
    }

    function credTable(list) {
        return '<div class="table-scroll"><table class="data-table wide-table cards-table cred-table"><thead><tr><th scope="col">ФИО</th><th scope="col">Логин</th><th scope="col">Пароль</th></tr></thead><tbody>' +
            list.map(function (x) { return '<tr><th scope="row">' + esc(x.fio) + '</th><td data-label="Логин">' + esc(x.login) + '</td><td class="cred-pass" data-label="Пароль">' + esc(x.password) + '</td></tr>'; }).join('') +
            '</tbody></table></div>';
    }

    function letterText(x) {
        var parts = x.fio.split(' ');
        var name = parts.slice(1).join(' ') || x.fio;
        return 'Здравствуйте, ' + name + '!\nДля вас открыт доступ к учебному порталу учебного центра.\nЛогин: ' + x.login + '\nПароль: ' + x.password +
            '\nВход: сайт учебного центра, раздел «Учебный портал». После первого входа смените пароль в профиле.';
    }

    function showCredentials(list, title, intro) {
        var withMail = list.filter(function (x) { return x.email; });
        L.openModal({
            title: title,
            wide: true,
            body: (intro ? '<p>' + intro + '</p>' : '') + credTable(list) +
                '<p class="field-hint">Пароль виден один раз — сейчас. Распечатайте лист или отправьте письмом. В рабочей системе пароль хранится только в зашифрованном виде.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="print">Распечатать</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="mail"' + (withMail.length ? '' : ' disabled') + '>Отправить письмом' + (list.length > 1 && withMail.length ? ' (' + withMail.length + ')' : '') + '</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Готово</button>',
            onAction: function (name, btn, el) {
                if (name === 'print') {
                    L.printSlip(slipHtml(list));
                    log('Логин и пароль распечатаны: ' + list.map(function (x) { return L.shortFio(x.fio); }).join(', '), 'auth');
                    L.save();
                } else if (name === 'mail') {
                    var noMail = list.length - withMail.length;
                    el.querySelector('.modal__body').innerHTML = withMail.map(function (x) {
                        return '<div class="letter"><p class="letter__to">Кому: ' + esc(x.email) + '. Тема: «Доступ к учебному порталу»</p><p class="letter__text">' + esc(letterText(x)) + '</p></div>';
                    }).join('') +
                        (noMail ? '<p class="field-hint">Без почты: ' + noMail + '. Им распечатайте лист или продиктуйте логин и пароль по телефону.</p>' : '') +
                        '<p class="field-hint">В демо письма не отправляются: здесь показано, что получит слушатель.</p>';
                    btn.disabled = true;
                    btn.textContent = 'Письма отправлены';
                    log('Логин и пароль отправлены на почту: ' + withMail.map(function (x) { return x.email; }).join(', '), 'auth');
                    L.save();
                }
            }
        });
    }

    /* ------------------------------------------------------------------ «Слушатели» */

    function activeCourses(studentId) {
        return L.DATA.enrollments.filter(function (e) { return e.studentId === studentId; }).map(function (e) { return L.course(e.courseId); }).filter(Boolean);
    }

    /* у кого записей нет: курс окончен (есть сданный экзамен) или записей ещё не было */
    function finishedText(studentId) {
        var done = L.state.attempts.filter(function (a) { return a.studentId === studentId && a.status === 'finished' && a.result.passed; });
        if (!done.length) { return 'Активных записей нет'; }
        return done.map(function (a) { return esc(L.course(a.courseId).code) + ' — окончен'; }).join(', ') + '<span class="cell-note">Активных записей нет</span>';
    }

    L.routes.admin.index = function () {
        var all = L.DATA.students, arch = all.filter(function (s) { return s.archived; });
        var list = all.filter(function (s) { return !!s.archived === view.archive; });
        var rows = list.map(function (s) {
            var acc = L.accountOf(s.id), cs = activeCourses(s.id), consent = L.state.consent[s.id];
            var act = s.archived
                ? '<button type="button" class="btn-small" data-adm="unarchive" data-id="' + s.id + '">Вернуть из архива</button>'
                : '<button type="button" class="btn-small" data-adm="reset-pass" data-id="' + s.id + '">Сбросить пароль</button>' +
                '<button type="button" class="btn-small" data-adm="enroll-one" data-id="' + s.id + '">Записать на курс</button>' +
                '<button type="button" class="btn-small" data-adm="archive" data-id="' + s.id + '">В архив</button>';
            var emp = L.employerOf(s);
            return '<tr><th scope="row">' + esc(s.fio) + (s.position || emp ? '<span class="cell-note">' + esc([s.position, emp ? emp.name : ''].filter(Boolean).join(', ')) + '</span>' : '') +
                (s.created ? '<span class="cell-note">учётная запись с ' + L.fmtDate(s.created) + '</span>' : '') +
                (s.archived ? '<span class="cell-note">в архиве с ' + L.fmtDate(s.archived.at) + '</span>' : '') + '</th>' +
                '<td class="nowrap" data-label="Дата рождения">' + esc(s.birth) + '</td>' +
                '<td data-label="Логин">' + esc(acc ? acc.login : '—') + (s.phone && acc && acc.login.indexOf('@') > 0 ? '<span class="cell-note">' + esc(s.phone) + '</span>' : '') + '</td>' +
                '<td data-label="Курсы">' + (cs.length ? cs.map(function (c) { return esc(c.code); }).join(', ') : finishedText(s.id)) + '</td>' +
                '<td data-label="Согласие на ПД">' + (consent ? L.fmtDate(consent) : 'входа ещё не было') + '</td>' +
                '<td class="cell-actions">' + act + '</td></tr>';
        }).join('');
        page('index',
            '<div class="adm-bar">' +
            '<button type="button" class="btn btn-primary" data-adm="add-student">Добавить слушателя</button>' +
            '<label class="btn btn-secondary file-btn"><input type="file" id="admFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"> Загрузить список из Excel</label>' +
            '<button type="button" class="btn btn-secondary" data-adm="student-template">Скачать шаблон Excel</button>' +
            '</div>' +
            '<p class="field-hint adm-hint">Список из Excel: ФИО, дата рождения, электронная почта, телефон. Строки с ошибками не загрузятся — система покажет их списком. Файл читается в вашем браузере и никуда не отправляется.</p>' +
            '<div class="seg" role="group" aria-label="Какие учётные записи показать">' +
            '<button type="button" data-adm="show-active" aria-pressed="' + (!view.archive) + '">Действующие: ' + (all.length - arch.length) + '</button>' +
            '<button type="button" data-adm="show-archive" aria-pressed="' + view.archive + '">Архив: ' + arch.length + '</button></div>' +
            (rows ? '<div class="table-scroll"><table class="data-table wide-table cards-table adm-people"><thead><tr><th scope="col">Слушатель</th><th scope="col">Дата рождения</th><th scope="col">Логин</th><th scope="col">Курсы</th><th scope="col">Согласие на обработку ПД</th><th scope="col">Действия</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
                : '<div class="page-stub"><p>' + (view.archive ? 'В архиве никого нет. Слушателей не удаляют: их переносят сюда кнопкой «В архив».' : 'Слушателей нет.') + '</p></div>'));
    };

    function askStudent(afterCourse) {
        L.openModal({
            title: 'Новый слушатель',
            wide: true,
            body: '<div class="modal__grid">' +
                input('stFio', 'ФИО', 'text', '', { req: true, full: true }) +
                input('stBirth', 'Дата рождения', 'date', '', { req: true, attrs: ' max="' + isoDay(Date.now() - 16 * 365.25 * DAY) + '" min="1935-01-01"' }) +
                input('stEmail', 'Электронная почта', 'email', '', { attrs: ' inputmode="email" autocapitalize="none" spellcheck="false"' }) +
                input('stPhone', 'Телефон', 'tel', '', { attrs: ' inputmode="tel"', hint: 'Если почты нет, логином станет телефон.' }) +
                '</div><p class="field-hint">Нужна почта или телефон: это логин для входа. Пароль система создаст сама.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Добавить слушателя</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#stFio',
            onAction: function (name, btn, el) {
                var res = checkPerson({ fio: el.querySelector('#stFio').value, birth: el.querySelector('#stBirth').value, email: el.querySelector('#stEmail').value, phone: el.querySelector('#stPhone').value });
                var e = res.errors, first = null;
                [['stFio', 'fio'], ['stBirth', 'birth'], ['stEmail', 'email'], ['stPhone', 'phone']].forEach(function (f) {
                    var msg = e[f[1]] ? e[f[1]].charAt(0).toUpperCase() + e[f[1]].slice(1) + '.' : '';
                    fieldErr(el, f[0], msg);
                    if (msg && !first) { first = f[0]; }
                });
                if (first) { el.querySelector('#' + first).focus(); return; }
                var cred = createStudent(res.value);
                log('Новый слушатель: ' + cred.fio + ', логин ' + cred.login, 'people');
                L.save();
                L.closeModal(true);
                rerender();
                showCredentials([cred], 'Логин и пароль слушателя', 'Учётная запись создана: ' + esc(cred.fio) + '. Запись на курс — в разделе «Записи на курс».');
            }
        });
    }

    function askArchive(s) {
        var cs = activeCourses(s.id);
        L.openModal({
            title: 'Перенести в архив',
            body: '<p>' + esc(s.fio) + '.</p>' +
                (cs.length ? '<p>Слушатель будет отчислен с ' + (cs.length > 1 ? 'курсов' : 'курса') + ': ' + cs.map(function (c) { return esc(c.code); }).join(', ') + '.</p>' : '') +
                '<p>Вход в портал закроется. Попытки, протоколы и согласие на обработку данных сохранятся. Вернуть из архива можно в любой момент.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">В архив</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                cs.forEach(function (c) { expel(s.id, c.id, 'перенесён в архив'); });
                s.archived = { at: Date.now(), by: admin().fio };
                done('Перенос в архив: ' + L.shortFio(s.fio) + (cs.length ? ', отчисление с ' + cs.map(function (c) { return c.code; }).join(', ') : ''), 'people');
            }
        });
    }

    function askResetPass(acc, fio, kind) {
        L.openModal({
            title: 'Сбросить пароль',
            body: '<p>' + esc(fio) + ', логин ' + esc(acc.login) + '.</p><p>Старый пароль перестанет действовать. Новый система создаст сама — его можно распечатать или отправить письмом.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Сбросить пароль</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                acc.password = L.newPassword();
                log('Пароль сброшен: ' + L.shortFio(fio), 'auth');
                L.save();
                L.closeModal(true);
                var email = acc.login.indexOf('@') > 0 ? acc.login : '';
                showCredentials([{ fio: fio, login: acc.login, password: acc.password, email: email, kind: kind }], 'Новый пароль');
            }
        });
    }

    /* Excel: ФИО, Дата рождения, Электронная почта, Телефон */
    function parsePeople(rows) {
        if (!rows.length) { throw new Error('Лист Excel пуст.'); }
        var head = rows[0].map(function (c) { return String(c || '').trim().toLowerCase(); });
        function col(names) { for (var i = 0; i < head.length; i++) { if (names.indexOf(head[i]) >= 0) { return i; } } return -1; }
        var map = { fio: col(['фио', 'ф.и.о.', 'фамилия имя отчество']), birth: col(['дата рождения']), email: col(['электронная почта', 'email', 'e-mail', 'почта']), phone: col(['телефон']) };
        if (map.fio < 0 || map.birth < 0 || (map.email < 0 && map.phone < 0)) {
            throw new Error('В первой строке должны быть колонки: ФИО, Дата рождения, Электронная почта, Телефон. Скачайте шаблон и заполните его.');
        }
        var ok = [], errors = [], seen = {}, total = 0;
        for (var r = 1; r < rows.length; r++) {
            var row = rows[r], get = function (k) { return map[k] >= 0 ? String(row[map[k]] || '') : ''; };
            if (!get('fio').trim() && !get('birth').trim() && !get('email').trim() && !get('phone').trim()) { continue; }
            total++;
            var res = checkPerson({ fio: get('fio'), birth: get('birth'), email: get('email'), phone: get('phone') });
            var msgs = ['fio', 'birth', 'email', 'phone'].filter(function (k) { return res.errors[k]; }).map(function (k) { return res.errors[k]; });
            if (!msgs.length && seen[res.value.login]) { msgs.push('повторяет строку ' + seen[res.value.login]); }
            if (msgs.length) { errors.push({ n: r + 1, fio: res.value.fio || '(без ФИО)', reasons: msgs }); }
            else { seen[res.value.login] = r + 1; ok.push(res.value); }
        }
        return { total: total, ok: ok, errors: errors };
    }

    function readPeopleFile(file) {
        if (!/\.xlsx$/i.test(file.name)) { failFile('Нужен файл Excel (.xlsx) по шаблону. Выбран файл «' + file.name + '».'); return; }
        var reader = new FileReader();
        reader.onerror = function () { failFile('Не удалось прочитать файл «' + file.name + '».'); };
        reader.onload = function () {
            FILES.readXlsx(reader.result).then(function (rows) { confirmPeople(file.name, parsePeople(rows)); }, function (err) { failFile(err.message || String(err)); })
                .catch(function (err) { failFile(err.message || String(err)); });
        };
        reader.readAsArrayBuffer(file);
    }

    function failFile(message) {
        L.openModal({ title: 'Файл не загружен', body: '<p>' + esc(message) + '</p>', foot: '<button type="button" class="btn btn-primary" data-modal="cancel">Закрыть</button>', focus: '[data-modal="cancel"].btn' });
    }

    function courseOptions(selected, withNone) {
        return (withNone ? '<option value="">Не записывать</option>' : '') + L.DATA.courses.map(function (c) {
            return '<option value="' + c.id + '"' + (c.id === selected ? ' selected' : '') + '>' + esc(c.code) + (c.hidden ? ' (скрыт)' : '') + '</option>';
        }).join('');
    }

    function confirmPeople(name, res) {
        if (!res.ok.length) {
            failFile('В файле «' + name + '» нет строк, которые можно загрузить.' + (res.errors.length ? ' Первая ошибка: строка ' + res.errors[0].n + ' — ' + res.errors[0].reasons.join('; ') + '.' : ''));
            return;
        }
        var body = '<p>Файл «' + esc(name) + '»: ' + people(res.total) + '. Будет добавлено ' + res.ok.length + (res.errors.length ? ', с ошибками ' + res.errors.length + ' — они не загрузятся.' : '.') + '</p>' +
            '<table class="mini-table"><tbody>' + res.ok.map(function (v) { return '<tr><th scope="row">' + esc(v.fio) + '</th><td>' + esc(v.birth) + '</td><td class="mini-table__wide">' + esc(v.login) + '</td></tr>'; }).join('') + '</tbody></table>';
        if (res.errors.length) {
            body += '<div class="missed"><p>Не загрузятся:</p><ol class="err-list">' + res.errors.map(function (e) {
                return '<li>Строка ' + e.n + ', ' + esc(e.fio) + ': ' + esc(e.reasons.join('; ')) + '</li>';
            }).join('') + '</ol></div>';
        }
        body += '<div class="modal__grid modal__grid--tight">' +
            '<label class="modal__field"><span>Сразу записать на курс</span><select id="impCourse">' + courseOptions('', true) + '</select></label>' +
            input('impUntil', 'Доступ до', 'date', isoDay(Date.now() + 60 * DAY), { attrs: ' min="' + isoDay(Date.now()) + '"' }) +
            '</div><p class="field-hint">Так записывают группу, которую направила и оплатила организация-работодатель.</p>';
        L.openModal({
            title: 'Загрузка слушателей',
            wide: true,
            body: body,
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Добавить: ' + res.ok.length + '</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function (n, btn, el) {
                var courseId = el.querySelector('#impCourse').value, untilIso = el.querySelector('#impUntil').value;
                var until = untilIso ? dayEnd(untilIso) : Date.now() + 60 * DAY;
                var creds = res.ok.map(function (v) { return createStudent(v); });
                var c = courseId ? L.course(courseId) : null;
                if (c) {
                    L.DATA.students.slice(-creds.length).forEach(function (s) { enrollStudent(s.id, c.id, until); });
                    log('Запись на курс ' + c.code + ' списком из Excel: ' + people(creds.length) + ', доступ до ' + L.fmtDate(until), 'enroll', c.id);
                }
                log('Список слушателей из Excel «' + name + '»: добавлено ' + creds.length + ', с ошибками ' + res.errors.length, 'people');
                L.save();
                L.closeModal(true);
                rerender();
                showCredentials(creds, 'Логины и пароли: ' + people(creds.length),
                    'Добавлено: ' + creds.length + (c ? ', все записаны на курс ' + esc(c.code) : '') + '.');
            }
        });
    }

    /* ------------------------------------------------------------------ «Записи на курс» */

    function expel(studentId, courseId, reason) {
        var list = L.DATA.enrollments;
        for (var i = 0; i < list.length; i++) {
            if (list[i].studentId === studentId && list[i].courseId === courseId) {
                var e = list.splice(i, 1)[0];
                e.expelledAt = Date.now();
                e.reason = reason || '';
                e.expelledBy = admin().fio;
                L.state.expelled.push(e);
                return true;
            }
        }
        return false;
    }

    function chips(current, base) {
        return '<nav class="seg seg--links" aria-label="Курс">' + L.DATA.courses.map(function (c) {
            return '<a href="' + base + '/' + c.id + '"' + (c.id === current ? ' aria-current="page"' : '') + '>' + esc(c.code) + (c.hidden ? ' · скрыт' : '') + '</a>';
        }).join('') + '</nav>';
    }

    L.routes.admin.enroll = function (p) {
        var c = L.course(p[0]) || L.course(view.course) || L.DATA.courses[0];
        view.course = c.id;
        var now = Date.now();
        var list = L.DATA.enrollments.filter(function (e) { return e.courseId === c.id; });
        var rows = list.map(function (e) {
            var s = L.student(e.studentId), st = L.examStatus(s.id, c.id, now);
            var late = e.until && e.until < now;
            return '<tr><th scope="row">' + esc(s.fio) + '</th>' +
                '<td class="nowrap" data-label="Записан">' + L.fmtDate(e.enrolledAt) + (e.by ? '<span class="cell-note">вручную</span>' : '') + '</td>' +
                '<td class="nowrap" data-label="Доступ до">' + (e.until ? (late ? '<span class="is-fail">закончился ' + L.fmtDate(e.until) + '</span>' : L.fmtDate(e.until)) : 'без срока') + '</td>' +
                '<td data-label="Лекции">' + st.lecturesRead + ' из ' + st.lecturesTotal + '</td>' +
                '<td data-label="Экзамен">' + L.examFact(st, now) + '</td>' +
                '<td class="cell-actions"><button type="button" class="btn-small" data-adm="extend" data-id="' + s.id + '">Продлить доступ</button>' +
                '<button type="button" class="btn-small" data-adm="expel" data-id="' + s.id + '">Отчислить</button></td></tr>';
        }).join('');
        var gone = L.state.expelled.filter(function (e) { return e.courseId === c.id; });
        page('enroll',
            chips(c.id, '#/admin/enroll') +
            '<div class="adm-bar"><button type="button" class="btn btn-primary" data-adm="enroll" data-course="' + c.id + '">Записать на курс ' + esc(c.code) + '</button></div>' +
            (c.hidden ? '<div class="notice notice--warn"><p>Курс скрыт: записанные слушатели его пока не видят. Опубликовать — в разделе «Курсы».</p></div>' : '') +
            '<h2 class="block-title">На курсе: ' + list.length + '</h2>' +
            (rows ? '<div class="table-scroll"><table class="data-table wide-table cards-table adm-enroll"><thead><tr><th scope="col">Слушатель</th><th scope="col">Записан</th><th scope="col">Доступ до</th><th scope="col">Лекции</th><th scope="col">Экзамен</th><th scope="col">Действия</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
                : '<div class="page-stub"><p>На курс пока никто не записан.</p></div>') +
            (gone.length ? '<h2 class="block-title">Отчислены: ' + gone.length + '</h2><div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Отчислен</th><th scope="col">Причина</th><th scope="col">Кто отчислил</th></tr></thead><tbody>' +
                gone.map(function (e) {
                    return '<tr><th scope="row">' + esc(L.student(e.studentId).fio) + '</th><td class="nowrap" data-label="Отчислен">' + L.fmtDate(e.expelledAt) + '</td>' +
                        '<td data-label="Причина">' + esc(e.reason || '—') + '</td><td data-label="Кто отчислил">' + esc(L.shortFio(e.expelledBy)) + '</td></tr>';
                }).join('') + '</tbody></table></div><p class="table-note">История попыток и протоколы отчисленных сохраняются.</p>' : '') +
            '<p class="table-note adm-orders">Заказы и оплаты появятся здесь после подключения оплаты на сайте.</p>');
        if (view.pendingEnroll) {
            var who = view.pendingEnroll;
            view.pendingEnroll = null;
            askEnroll(c, who);
        }
    };

    function askEnroll(c, preselect) {
        var cand = L.DATA.students.filter(function (s) { return !s.archived && !L.enrollment(s.id, c.id); });
        if (!cand.length) {
            L.openModal({
                title: 'Записать на курс ' + c.code,
                body: '<p>Все действующие слушатели уже записаны на этот курс. Добавьте нового слушателя — и сразу запишите его.</p>',
                foot: '<button type="button" class="btn btn-primary" data-modal="add">Добавить слушателя</button><button type="button" class="btn btn-secondary" data-modal="cancel">Закрыть</button>',
                onAction: function () { L.closeModal(true); askStudent(); }
            });
            return;
        }
        L.openModal({
            title: 'Записать на курс ' + c.code,
            wide: true,
            body: '<fieldset class="people-pick-wrap"><legend>Кого записать</legend><ul class="people-pick">' + cand.map(function (s) {
                return '<li><label><input type="checkbox" name="enrollWho" value="' + s.id + '"' + (s.id === preselect ? ' checked' : '') + '> <span>' + esc(s.fio) + '<span class="cell-note">' + esc(s.birth) + '</span></span></label></li>';
            }).join('') + '</ul></fieldset>' +
                '<p class="modal__error" id="enrollWhoError" role="alert" hidden>Отметьте хотя бы одного слушателя.</p>' +
                '<div class="modal__grid modal__grid--tight">' + input('enrollUntil', 'Доступ до', 'date', isoDay(Date.now() + 60 * DAY), { attrs: ' min="' + isoDay(Date.now()) + '"' }) + '</div>' +
                '<p class="field-hint">Экзамен откроется через ' + c.exam.delayHours + ' ч после записи, когда изучены все лекции.' + (c.hidden ? ' Курс скрыт: слушатели увидят его после публикации.' : '') + '</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Записать</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function (n, btn, el) {
                var ids = [].map.call(el.querySelectorAll('input[name="enrollWho"]:checked'), function (i) { return i.value; });
                if (!ids.length) { el.querySelector('#enrollWhoError').hidden = false; return; }
                var iso = el.querySelector('#enrollUntil').value;
                var until = iso ? dayEnd(iso) : Date.now() + 60 * DAY;
                ids.forEach(function (id) { enrollStudent(id, c.id, until); });
                L.state.lastEnrolled = ids;
                done('Запись на курс ' + c.code + ': ' + ids.map(function (id) { return L.shortFio(L.student(id).fio); }).join(', ') + ', доступ до ' + L.fmtDate(until), 'enroll', c.id);
            }
        });
    }

    function askExtendAccess(s, c) {
        var e = L.enrollment(s.id, c.id);
        L.openModal({
            title: 'Продлить доступ',
            body: '<p>' + esc(s.fio) + ', ' + esc(c.code) + '. Сейчас доступ ' + (e.until ? 'до ' + L.fmtDate(e.until) : 'без срока') + '.</p>' +
                '<div class="modal__grid modal__grid--tight">' + input('accUntil', 'Новый срок: доступ до', 'date', isoDay(Math.max(Date.now(), e.until || 0) + 30 * DAY), { attrs: ' min="' + isoDay(Date.now()) + '"' }) + '</div>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Продлить</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#accUntil',
            onAction: function (n, btn, el) {
                var iso = el.querySelector('#accUntil').value;
                if (!iso) { fieldErr(el, 'accUntil', 'Укажите дату.'); return; }
                e.until = dayEnd(iso);
                done('Доступ к курсу ' + c.code + ' продлён до ' + L.fmtDate(e.until) + ': ' + L.shortFio(s.fio), 'enroll', c.id);
            }
        });
    }

    function askExpel(s, c) {
        L.openModal({
            title: 'Отчислить с курса',
            body: '<p>' + esc(s.fio) + ', ' + esc(c.code) + '.</p>' +
                '<label class="modal__field"><span>Причина (необязательно)</span><textarea id="expelReason" maxlength="300"></textarea></label>' +
                '<p>Доступ к курсу закроется. История попыток и протоколы сохранятся. Записать снова можно в любой момент.</p>',
            foot: '<button type="button" class="btn btn-danger" data-modal="ok">Отчислить</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#expelReason',
            onAction: function (n, btn, el) {
                var reason = el.querySelector('#expelReason').value.trim();
                expel(s.id, c.id, reason);
                done('Отчисление с курса ' + c.code + ': ' + L.shortFio(s.fio) + (reason ? ' — причина: ' + reason : ''), 'enroll', c.id);
            }
        });
    }

    /* ------------------------------------------------------------------ «Сотрудники» */

    function staffShort(id) { var s = L.byId(L.DATA.staff, id); return s ? L.shortFio(s.fio) : '—'; }

    function rolesText(s) { return ROLE_LIST.filter(function (r) { return s.roles.indexOf(r[0]) >= 0; }).map(function (r) { return r[1].toLowerCase(); }).join(', '); }

    function assignSelect(c, kind) {
        var role = kind === 'teacher' ? 'teacher' : 'examiner', other = kind === 'teacher' ? c.examinerId : c.teacherId;
        var cur = kind === 'teacher' ? c.teacherId : c.examinerId;
        return '<select id="as_' + kind + '_' + c.id + '" data-assign="' + kind + '" data-course="' + c.id + '" aria-describedby="asErr_' + c.id + '">' +
            L.DATA.staff.filter(function (s) { return s.roles.indexOf(role) >= 0; }).map(function (s) {
                return '<option value="' + s.id + '"' + (s.id === cur ? ' selected' : '') + '>' + esc(L.shortFio(s.fio)) +
                    (s.id === other ? (kind === 'teacher' ? ' — экзаменует этот курс' : ' — преподаёт этот курс') : '') + '</option>';
            }).join('') + '</select>';
    }

    L.routes.admin.staff = function () {
        var rows = L.DATA.staff.map(function (s) {
            var acc = L.staffAccount(s.id);
            var teach = L.DATA.courses.filter(function (c) { return c.teacherId === s.id; }).map(function (c) { return c.code; });
            var exam = L.DATA.courses.filter(function (c) { return c.examinerId === s.id; }).map(function (c) { return c.code; });
            var cs = [];
            if (teach.length) { cs.push('преподаёт: ' + teach.join(', ')); }
            if (exam.length) { cs.push('экзаменует: ' + exam.join(', ')); }
            return '<tr><th scope="row">' + esc(s.fio) + (s.created ? '<span class="cell-note">учётная запись с ' + L.fmtDate(s.created) + '</span>' : '') + '</th>' +
                '<td data-label="Логин">' + esc(acc ? acc.login : s.email || '—') + '</td>' +
                '<td data-label="Роли">' + esc(rolesText(s)) + '</td>' +
                '<td data-label="Курсы">' + (cs.length ? esc(cs.join('; ')) : 'не назначен') + '</td>' +
                '<td class="cell-actions"><button type="button" class="btn-small" data-adm="roles" data-id="' + s.id + '">Изменить роли</button>' +
                (acc ? '<button type="button" class="btn-small" data-adm="staff-pass" data-id="' + s.id + '">Сбросить пароль</button>' : '') + '</td></tr>';
        }).join('');
        var assign = L.DATA.courses.map(function (c) {
            return '<tr><th scope="row">' + esc(c.code) + (c.hidden ? '<span class="cell-note">скрыт</span>' : '') + '</th>' +
                '<td data-label="Преподаватель"><label class="visually-hidden" for="as_teacher_' + c.id + '">Преподаватель курса ' + esc(c.code) + '</label>' + assignSelect(c, 'teacher') + '</td>' +
                '<td data-label="Экзаменатор"><label class="visually-hidden" for="as_examiner_' + c.id + '">Экзаменатор курса ' + esc(c.code) + '</label>' + assignSelect(c, 'examiner') +
                '<p class="assign-error" id="asErr_' + c.id + '" role="alert" hidden></p></td></tr>';
        }).join('');
        page('staff',
            '<div class="adm-bar"><button type="button" class="btn btn-primary" data-adm="add-staff">Добавить сотрудника</button></div>' +
            '<div class="table-scroll"><table class="data-table wide-table cards-table adm-staff"><thead><tr><th scope="col">Сотрудник</th><th scope="col">Логин</th><th scope="col">Роли</th><th scope="col">Курсы</th><th scope="col">Действия</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
            '<p class="table-note">У сотрудника может быть несколько ролей — например, преподаватель и экзаменатор.</p>' +
            '<h2 class="block-title">Назначения на курсы</h2>' +
            '<div class="table-scroll"><table class="data-table wide-table cards-table assign"><thead><tr><th scope="col">Курс</th><th scope="col">Преподаватель</th><th scope="col">Экзаменатор</th></tr></thead><tbody>' + assign + '</tbody></table></div>' +
            '<p class="table-note">Экзаменатор не экзаменует по курсу, где он преподаватель: система не даёт так назначить. Изменения сохраняются сразу.</p>');
    };

    function roleChecks(selected) {
        return '<fieldset class="check-list roles-pick"><legend>Роли</legend>' + ROLE_LIST.map(function (r) {
            return '<label><input type="checkbox" name="role" value="' + r[0] + '"' + (selected.indexOf(r[0]) >= 0 ? ' checked' : '') + '> ' + r[1] + '</label>';
        }).join('') + '</fieldset><p class="modal__error" id="rolesError" role="alert" hidden></p>';
    }

    function readRoles(el) { return [].map.call(el.querySelectorAll('input[name="role"]:checked'), function (i) { return i.value; }); }

    function askStaff() {
        L.openModal({
            title: 'Новый сотрудник',
            wide: true,
            body: '<div class="modal__grid">' +
                input('sfFio', 'ФИО', 'text', '', { req: true, full: true }) +
                input('sfEmail', 'Электронная почта — логин', 'email', '', { req: true, full: true, attrs: ' inputmode="email" autocapitalize="none" spellcheck="false"' }) +
                '</div>' + roleChecks(['teacher']),
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Добавить сотрудника</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#sfFio',
            onAction: function (n, btn, el) {
                var fio = el.querySelector('#sfFio').value.replace(/\s+/g, ' ').trim(), email = el.querySelector('#sfEmail').value.trim().toLowerCase(), roles = readRoles(el);
                var okF = fieldErr(el, 'sfFio', fio.split(' ').length < 2 ? 'Укажите фамилию, имя и отчество.' : '');
                var taken = email ? loginTaken(email) : null;
                var okE = fieldErr(el, 'sfEmail', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Укажите почту, например name@mail.ru.' : (taken ? 'Этот логин уже есть: ' + taken + '.' : ''));
                var errR = el.querySelector('#rolesError');
                errR.hidden = !!roles.length; errR.textContent = roles.length ? '' : 'Отметьте хотя бы одну роль.';
                if (!okF || !okE || !roles.length) { var bad = el.querySelector('[aria-invalid="true"]'); if (bad) { bad.focus(); } return; }
                L.state.seq.staff++;
                var s = { id: 'sf' + L.state.seq.staff, fio: fio, email: email, roles: roles, created: Date.now() };
                L.DATA.staff.push(s);
                var acc = { login: email, password: L.newPassword(), role: roles[0], staffId: s.id };
                L.DATA.accounts.push(acc);
                log('Новый сотрудник: ' + fio + ' — ' + rolesText(s), 'people');
                L.save();
                L.closeModal(true);
                rerender();
                showCredentials([{ fio: fio, login: email, password: acc.password, email: email, kind: 'staff' }], 'Логин и пароль сотрудника', 'Учётная запись создана: ' + esc(fio) + '. Назначение на курс — в таблице «Назначения на курсы».');
            }
        });
    }

    function askRoles(s) {
        L.openModal({
            title: 'Роли сотрудника',
            body: '<p>' + esc(s.fio) + '.</p>' + roleChecks(s.roles),
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Сохранить</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function (n, btn, el) {
                var roles = readRoles(el), err = el.querySelector('#rolesError'), msg = '';
                if (!roles.length) { msg = 'Отметьте хотя бы одну роль.'; }
                else if (s.id === admin().id && roles.indexOf('admin') < 0) { msg = 'Свою роль администратора снять нельзя.'; }
                else {
                    var t = L.DATA.courses.filter(function (c) { return c.teacherId === s.id; }), x = L.DATA.courses.filter(function (c) { return c.examinerId === s.id; });
                    if (roles.indexOf('teacher') < 0 && t.length) { msg = 'Сначала назначьте другого преподавателя на ' + t.map(function (c) { return c.code; }).join(', ') + '.'; }
                    else if (roles.indexOf('examiner') < 0 && x.length) { msg = 'Сначала назначьте другого экзаменатора на ' + x.map(function (c) { return c.code; }).join(', ') + '.'; }
                }
                err.textContent = msg; err.hidden = !msg;
                if (msg) { return; }
                s.roles = roles;
                var acc = L.staffAccount(s.id);
                if (acc && roles.indexOf(acc.role) < 0) { acc.role = roles[0]; }
                done('Роли изменены: ' + L.shortFio(s.fio) + ' — ' + rolesText(s), 'people');
            }
        });
    }

    function onAssign(sel) {
        var c = L.course(sel.getAttribute('data-course')), kind = sel.getAttribute('data-assign'), id = sel.value;
        var err = document.getElementById('asErr_' + c.id), s = L.byId(L.DATA.staff, id);
        var clash = kind === 'examiner' ? id === c.teacherId : id === c.examinerId;
        if (clash) {
            err.textContent = L.shortFio(s.fio) + (kind === 'examiner' ? ' преподаёт курс ' + c.code + ' и не может его экзаменовать.' : ' экзаменует курс ' + c.code + ' и не может его преподавать.') +
                ' Выберите другого ' + (kind === 'examiner' ? 'экзаменатора' : 'преподавателя') + '.';
            err.hidden = false;
            sel.value = kind === 'examiner' ? c.examinerId : c.teacherId;
            sel.setAttribute('aria-invalid', 'true');
            log('Отказ системы: назначение ' + (kind === 'examiner' ? 'экзаменатором' : 'преподавателем') + ' курса ' + c.code + ' отклонено — ' + L.shortFio(s.fio) + (kind === 'examiner' ? ' преподаёт' : ' экзаменует') + ' этот курс', 'admin', c.id);
            L.save();
            sel.focus();
            return;
        }
        if (kind === 'examiner') { c.examinerId = id; } else { c.teacherId = id; }
        done('Назначение ' + (kind === 'examiner' ? 'экзаменатором' : 'преподавателем') + ' курса ' + c.code + ': ' + L.shortFio(s.fio), 'admin', c.id);
    }

    /* ------------------------------------------------------------------ «Курсы» */

    L.routes.admin.courses = function () {
        var items = L.DATA.courses.map(function (c) {
            var counts = L.examCounts(c.id), cfg = L.cfg(c.id), n = L.DATA.enrollments.filter(function (e) { return e.courseId === c.id; }).length;
            return '<li class="my-course' + (c.hidden ? ' is-hidden' : '') + '">' +
                '<div class="my-course__main">' +
                '<p class="my-course__meta"><span>' + esc(c.code) + '</span><span>' + c.hours + ' ч.</span><span class="course-state' + (c.hidden ? ' is-off' : '') + '">' + (c.hidden ? 'скрыт от слушателей' : 'опубликован') + '</span></p>' +
                '<h2 class="my-course__title">' + esc(c.title) + '</h2>' +
                '<dl class="facts facts--wide">' +
                '<div><dt>Преподаватель</dt><dd>' + esc(staffShort(c.teacherId)) + '</dd></div>' +
                '<div><dt>Экзаменатор</dt><dd>' + esc(staffShort(c.examinerId)) + '</dd></div>' +
                '<div><dt>Слушатели</dt><dd>' + n + '</dd></div>' +
                '<div><dt>Экзамен</dt><dd>' + (counts.total ? counts.total + ' ' + L.plural(counts.total, 'вопрос', 'вопроса', 'вопросов') + ', ' + cfg.minutes + ' мин, попыток: ' + cfg.attempts + ', зачёт от ' + cfg.passPercent + ' %' : 'ждёт банк вопросов') + '</dd></div>' +
                '<div><dt>Протоколы</dt><dd>следующий № ' + esc(L.peekProtocolNo(c.protocolPrefix)) + '</dd></div>' +
                (c.copyOf ? '<div><dt>Копия</dt><dd>курса ' + esc((L.course(c.copyOf) || {}).code || '') + ', ' + L.fmtDate(c.created) + '</dd></div>' : '') +
                '</dl></div>' +
                '<div class="my-course__action adm-course-actions">' +
                (c.hidden ? '<button type="button" class="btn btn-primary" data-adm="publish" data-course="' + c.id + '">Опубликовать</button>'
                    : '<button type="button" class="btn btn-secondary" data-adm="hide" data-course="' + c.id + '">Скрыть курс</button>') +
                '<button type="button" class="btn btn-secondary" data-adm="copy" data-course="' + c.id + '">Сделать копию</button>' +
                '</div></li>';
        }).join('');
        page('courses', '<ul class="my-courses">' + items + '</ul>' +
            '<p class="table-note">Тесты, банк вопросов и ход экзаменов администратор ведёт в кабинетах преподавателя и экзаменатора: у него все их права. В демо они открываются в полоске «Смотреть как».</p>');
    };

    function askHide(c) {
        var n = L.DATA.enrollments.filter(function (e) { return e.courseId === c.id; }).length;
        L.openModal({
            title: 'Скрыть курс',
            body: '<p>' + esc(c.code) + '. ' + esc(c.title) + '</p><p>Слушатели (' + n + ') не увидят курс в «Моих курсах», пока он скрыт. Записи, попытки и протоколы сохранятся. Опубликовать снова можно в любой момент.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Скрыть курс</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                c.hidden = true;
                done('Курс скрыт от слушателей: ' + c.code, 'admin', c.id);
            }
        });
    }

    function prefixError(v, exceptId) {
        if (!/^[A-Za-zА-ЯЁа-яё0-9.\-]{2,16}$/.test(v)) { return 'От 2 до 16 знаков: буквы, цифры, точка, дефис.'; }
        var other = L.DATA.courses.filter(function (c) { return c.protocolPrefix.toLowerCase() === v.toLowerCase() && c.id !== exceptId; })[0];
        return other ? 'Эта аббревиатура уже у курса ' + other.code + '.' : '';
    }

    function askCopy(src) {
        var suggestPrefix = src.protocolPrefix + '-2', k = 2;
        while (prefixError(suggestPrefix)) { k++; suggestPrefix = src.protocolPrefix + '-' + k; }
        L.openModal({
            title: 'Копия курса ' + src.code,
            wide: true,
            body: '<div class="modal__grid">' +
                input('cpCode', 'Код курса', 'text', src.code + ' повторная', { req: true }) +
                input('cpHours', 'Часы', 'number', String(src.hours), { req: true, attrs: ' min="1" max="1000" inputmode="numeric"' }) +
                input('cpTitle', 'Название программы', 'text', src.title, { req: true, full: true }) +
                input('cpPrefix', 'Аббревиатура для номеров протоколов', 'text', suggestPrefix, { req: true, full: true, hint: 'Первый протокол копии: <b id="cpPreview">' + esc(suggestPrefix) + '-000001</b>' }) +
                '</div>' +
                '<p>Копируются разделы и лекции, банк вопросов, настройки экзамена, преподаватель и экзаменатор. Слушатели, попытки и протоколы не копируются.</p>' +
                '<p class="field-hint">Копия создаётся скрытой: проверьте её и опубликуйте.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Сделать копию</button><button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#cpCode',
            onAction: function (n, btn, el) {
                var code = el.querySelector('#cpCode').value.replace(/\s+/g, ' ').trim(), title = el.querySelector('#cpTitle').value.trim();
                var hours = parseInt(el.querySelector('#cpHours').value, 10), prefix = el.querySelector('#cpPrefix').value.trim();
                var dup = L.DATA.courses.some(function (c) { return c.code.toLowerCase() === code.toLowerCase(); });
                var ok = [fieldErr(el, 'cpCode', !code ? 'Укажите код курса.' : (dup ? 'Курс с таким кодом уже есть.' : '')),
                    fieldErr(el, 'cpHours', !(hours >= 1 && hours <= 1000) ? 'Часы — число от 1 до 1000.' : ''),
                    fieldErr(el, 'cpTitle', !title ? 'Укажите название программы.' : ''),
                    fieldErr(el, 'cpPrefix', prefixError(prefix))].every(Boolean);
                if (!ok) { var bad = el.querySelector('[aria-invalid="true"]'); if (bad) { bad.focus(); } return; }
                L.state.seq.course++;
                var c = L.clone(src);
                c.id = 'copy' + L.state.seq.course;
                c.code = code; c.title = title; c.hours = hours; c.protocolPrefix = prefix;
                c.hidden = true; c.copyOf = src.id; c.created = Date.now();
                c.contentFrom = src.contentFrom || src.id;
                delete c.tzBank;
                L.DATA.courses.push(c);
                L.state.bank[c.id] = L.clone(L.bank(src.id));
                L.state.examConfig[c.id] = L.clone(L.cfg(src.id));
                done('Копия курса ' + src.code + ' создана: ' + code + ' (скрыт, протоколы ' + prefix + ')', 'admin', c.id);
            }
        });
        var inp = document.getElementById('cpPrefix');
        if (inp) { inp.addEventListener('input', function () { var p = document.getElementById('cpPreview'); if (p) { p.textContent = inp.value.trim() + '-000001'; } }); }
    }

    /* ------------------------------------------------------------------ «Отчёты» */

    function reportCourseIds() { return view.repCourse ? [view.repCourse] : L.DATA.courses.map(function (c) { return c.id; }); }

    function passedRows(per) {
        var from = L.dayStart(per.from), to = L.dayStart(per.to) + DAY, ids = reportCourseIds();
        return L.state.attempts.filter(function (a) {
            return a.status === 'finished' && a.result.passed && ids.indexOf(a.courseId) >= 0 && a.finishedAt >= from && a.finishedAt < to;
        }).sort(function (x, y) { return y.finishedAt - x.finishedAt; });
    }

    L.routes.admin.reports = function () {
        var per = L.getPeriod(), passed = passedRows(per), reg = L.registryRows(reportCourseIds(), per);
        var failed = reg.filter(function (p) { return p.state === 'valid' && !p.a.result.passed; }).length;
        var filter = '<label><span>Курс</span><select id="repCourse"><option value="">Все курсы</option>' + L.DATA.courses.map(function (c) {
            return '<option value="' + c.id + '"' + (c.id === view.repCourse ? ' selected' : '') + '>' + esc(c.code) + '</option>';
        }).join('') + '</select></label>';
        var rows = passed.map(function (a) {
            var s = L.student(a.studentId), c = L.course(a.courseId);
            return '<tr><th scope="row">' + esc(s.fio) + '</th><td class="nowrap" data-label="Дата рождения">' + esc(s.birth) + '</td><td data-label="Курс">' + esc(c.code) + '</td>' +
                '<td class="nowrap" data-label="Сдал">' + L.fmtDate(a.finishedAt) + '</td><td data-label="Оценка">' + L.fmtPct(a.result.percent) + ' %</td>' +
                '<td data-label="Протокол"><a class="text-link" href="#/admin/protocol/' + a.id + '">№ ' + esc(a.protocolNo) + '</a></td></tr>';
        }).join('');
        page('reports',
            L.periodForm(per, null, false, filter) +
            '<h2 class="block-title block-title--first">Кто и когда сдал</h2>' +
            '<p class="list-summary">Сдали за период: <strong>' + passed.length + '</strong>. Не сдали (действующие протоколы с итогом «не сдано»): ' + failed + '.</p>' +
            (rows ? '<div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Дата рождения</th><th scope="col">Курс</th><th scope="col">Сдал</th><th scope="col">Оценка</th><th scope="col">Протокол</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
                : '<div class="page-stub"><p>За этот период экзамен никто не сдал. Выберите другие даты.</p></div>') +
            '<p class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="xlsx-passed"' + (passed.length ? '' : ' disabled') + '>Скачать список в Excel</button></p>' +
            '<h2 class="block-title">Реестр протоколов</h2>' +
            '<p class="list-summary">Протоколов за период: <strong>' + reg.length + '</strong>' + (reg.filter(function (p) { return p.state !== 'valid'; }).length ? ', из них аннулировано: ' + reg.filter(function (p) { return p.state !== 'valid'; }).length : '') + '.</p>' +
            (reg.length ? L.registryTable(reg, '#/admin') : '<div class="page-stub"><p>За этот период протоколов нет.</p></div>') +
            '<p class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="xlsx-registry"' + (reg.length ? '' : ' disabled') + '>Скачать реестр в Excel</button></p>' +
            '<p class="table-note">Архив PDF всех протоколов за период — в рабочей системе, одним файлом. В демо протокол печатается по одному: откройте его и нажмите «Печать».</p>' +
            exportsBlock(per) + remindBlocks(Date.now()));
    };

    function downloadPassed() {
        var per = L.getPeriod(), rows = [['Слушатель', 'Дата рождения', 'Курс', 'Программа', 'Дата сдачи', 'Оценка, %', '№ протокола']];
        passedRows(per).forEach(function (a) {
            var s = L.student(a.studentId), c = L.course(a.courseId);
            rows.push([s.fio, s.birth, c.code, c.title, L.fmtDate(a.finishedAt), Math.round(a.result.percent * 100) / 100, a.protocolNo]);
        });
        FILES.download(FILES.xlsx(rows, { sheet: 'Сдали', headerRows: 1, widths: [34, 14, 12, 60, 12, 11, 18] }), 'Сдали экзамен ' + L.ruDate(per.from) + '-' + L.ruDate(per.to) + '.xlsx');
        log('Список сдавших скачан за ' + L.ruDate(per.from) + '–' + L.ruDate(per.to) + ' (Excel)', 'reports');
        L.save();
    }

    /* ------------------------------------------------------------------ «Отчёты»: выгрузки и напоминания */

    var RETRAIN_YEARS = 3;      /* плановое обучение — не реже одного раза в 3 года (Правила № 2464, п. 59) */
    var RETRAIN_WINDOW = 60;    /* в списке — у кого срок истекает в ближайшие 60 дней */
    var ACCESS_WINDOW = 14;     /* доступ к курсу заканчивается в ближайшие 14 дней */
    var STALE_DAYS = 3;         /* или записан больше 3 дней назад, а экзамен не сдан */

    function employers() { return L.DATA.employers || []; }

    function splitFio(fio) {
        var p = String(fio || '').trim().split(/\s+/);
        return { last: p[0] || '', first: p[1] || '', middle: p.slice(2).join(' ') };
    }

    function callName(fio) { var f = splitFio(fio); return (f.first + ' ' + f.middle).trim() || fio; }

    /* пол — по отчеству; нет отчества — поле пустое, его заполнят вручную */
    function sexOf(fio) {
        var m = splitFio(fio).middle.toLowerCase();
        if (/(вич|ич|оглы)$/.test(m)) { return 'Муж'; }
        if (/(вна|чна|кызы)$/.test(m)) { return 'Жен'; }
        return '';
    }

    function fileDate(per) { return L.ruDate(per.from) + '-' + L.ruDate(per.to); }

    function fileSafe(t) { return String(t).replace(/[«»"']/g, '').replace(/[\\\/:*?<>|]/g, ' ').replace(/\s+/g, ' ').trim(); }

    function days(n) { return n + ' ' + L.plural(n, 'день', 'дня', 'дней'); }

    function lowerFirst(t) { t = String(t || ''); return t.charAt(0).toLowerCase() + t.slice(1); }

    function personNote(s) {
        var emp = L.employerOf(s), t = [s.position, emp ? emp.name : ''].filter(Boolean).join(', ');
        return t ? '<span class="cell-note">' + esc(t) + '</span>' : '';
    }

    /* Действующие протоколы за период по курсам отчёта */
    function validProtocols(per) {
        return L.registryRows(reportCourseIds(), per).filter(function (p) { return p.state === 'valid'; });
    }

    /* Дата начала обучения: запись на курс (в том числе у отчисленных), иначе начало попытки */
    function startOfStudy(a) {
        var e = L.enrollment(a.studentId, a.courseId);
        if (!e) { L.state.expelled.forEach(function (x) { if (x.studentId === a.studentId && x.courseId === a.courseId) { e = x; } }); }
        return e && e.enrolledAt ? e.enrolledAt : a.startedAt;
    }

    /* ФИС ФРДО: колонки — по инструкции Рособрнадзора к файлу-шаблону ДПО (Приложение 1), лист «Шаблон».
       Колонки для дубликатов оставлены пустыми: в выгрузку попадают оригиналы. */
    var FRDO_HEAD = ['Вид документа', 'Статус документа', 'Подтверждение утраты', 'Подтверждение обмена', 'Подтверждение уничтожения',
        'Серия документа', 'Номер документа', 'Дата выдачи', 'Регистрационный номер', 'Дополнительная профессиональная программа',
        'Наименование дополнительной профессиональной программы', 'Наименование области профессиональной деятельности',
        'Укрупненные группы специальностей', 'Наименование квалификации/ вид деятельности', 'Уровень образования ВО/СПО',
        'Серия документа о ВО/СПО', 'Номер документа о ВО/СПО', 'Дата начала обучения', 'Дата окончания обучения', 'Срок обучения',
        'Фамилия получателя', 'Имя получателя', 'Отчество получателя', 'Дата рождения', 'Пол', 'СНИЛС',
        'Наименование документа об образовании (оригинала)', 'Серия (оригинала)', 'Номер (оригинала)', 'Регистрационный N (оригинала)',
        'Дата выдачи (оригинала)', 'Фамилия получателя (оригинала)', 'Имя получателя (оригинала)', 'Отчество получателя (оригинала)'];

    function frdoRows(per) {
        return passedRows(per).filter(function (a) { var c = L.course(a.courseId); return c && c.dpp; });
    }

    function downloadFrdo() {
        var per = L.getPeriod(), rows = [FRDO_HEAD];
        frdoRows(per).forEach(function (a) {
            var s = L.student(a.studentId), c = L.course(a.courseId), f = splitFio(s.fio);
            rows.push([
                c.dpp === 'Профессиональная переподготовка' ? 'Диплом о профессиональной переподготовке' : 'Удостоверение о повышении квалификации',
                'Оригинал', '', '', '',
                '', a.protocolNo.replace(/^.*-/, ''), L.fmtDate(a.finishedAt), a.protocolNo,
                c.dpp, c.title, '', '', c.activity || '', s.edu || '', '', '',
                L.fmtDate(startOfStudy(a)), L.fmtDate(a.finishedAt), c.hours,
                f.last, f.first, f.middle, s.birth, sexOf(s.fio), s.snils || '',
                '', '', '', '', '', '', '', ''
            ]);
        });
        var widths = FRDO_HEAD.map(function (h) { return Math.max(12, Math.min(40, h.length + 2)); });
        FILES.download(FILES.xlsx(rows, { sheet: 'Шаблон', headerRows: 1, widths: widths }), 'ФИС ФРДО, ДПО ' + fileDate(per) + '.xlsx');
        log('Таблица для ФИС ФРДО скачана за ' + L.ruDate(per.from) + '–' + L.ruDate(per.to) + ': документов ' + (rows.length - 1), 'reports');
        L.save();
    }

    /* Реестр обученных по охране труда лиц: сведения из п. 118 Правил № 2464 (организация обучает чужих работников) */
    var MT_HEAD = ['Фамилия', 'Имя', 'Отчество', 'СНИЛС', 'Профессия (должность)', 'Наименование организации-работодателя', 'ИНН организации-работодателя',
        'Наименование программы обучения', 'Результат проверки знания требований охраны труда', 'Дата проверки знания требований охраны труда', 'Номер протокола'];

    function mintrudRows(per) {
        return validProtocols(per).filter(function (p) { var c = L.course(p.a.courseId); return c && c.ot; });
    }

    function downloadMintrud() {
        var per = L.getPeriod(), rows = [MT_HEAD];
        mintrudRows(per).forEach(function (p) {
            var a = p.a, s = L.student(a.studentId), c = L.course(a.courseId), f = splitFio(s.fio), emp = L.employerOf(s) || {};
            rows.push([f.last, f.first, f.middle, s.snils || '', s.position || '', emp.name || '', emp.inn || '', c.title,
                a.result.passed ? 'удовлетворительно' : 'неудовлетворительно', L.fmtDate(p.date), p.no]);
        });
        FILES.download(FILES.xlsx(rows, { sheet: 'Реестр обученных', headerRows: 1, widths: [18, 14, 18, 16, 30, 32, 16, 60, 22, 16, 16] }),
            'Реестр обученных по охране труда ' + fileDate(per) + '.xlsx');
        log('Данные для реестра обученных Минтруда скачаны за ' + L.ruDate(per.from) + '–' + L.ruDate(per.to) + ': записей ' + (rows.length - 1), 'reports');
        L.save();
    }

    /* Отчёт работодателю: его работники с протоколом за период */
    function employerRows(empId, per) {
        return validProtocols(per).filter(function (p) { var s = L.student(p.a.studentId); return s && s.employerId === empId; });
    }

    function employerFileName(emp, per) { return 'Обучение работников ' + fileSafe(emp.name) + ' ' + fileDate(per) + '.xlsx'; }

    function downloadEmployer(emp) {
        var per = L.getPeriod();
        var rows = [['Работник', 'Должность', 'СНИЛС', 'Программа обучения', 'Часов', 'Результат проверки знаний', 'Оценка, %', 'Дата проверки', '№ протокола']];
        employerRows(emp.id, per).forEach(function (p) {
            var a = p.a, s = L.student(a.studentId), c = L.course(a.courseId);
            rows.push([s.fio, s.position || '', s.snils || '', c.title, c.hours, a.result.passed ? 'удовлетворительно' : 'неудовлетворительно',
                Math.round(a.result.percent * 100) / 100, L.fmtDate(p.date), p.no]);
        });
        FILES.download(FILES.xlsx(rows, { sheet: 'Обучение работников', headerRows: 1, widths: [34, 30, 16, 60, 8, 22, 11, 14, 16] }), employerFileName(emp, per));
        log('Отчёт работодателю скачан: ' + emp.name + ', ' + L.ruDate(per.from) + '–' + L.ruDate(per.to), 'reports');
        L.save();
    }

    function lettersHtml(letters, noMail) {
        return letters.map(function (m) {
            return '<div class="letter"><p class="letter__to">Кому: ' + esc(m.to) + '. Тема: «' + esc(m.subject) + '»' + (m.attach ? '. Вложение: ' + esc(m.attach) : '') + '</p>' +
                '<p class="letter__text">' + esc(m.text) + '</p></div>';
        }).join('') +
            (noMail && noMail.length ? '<p class="field-hint">Без почты: ' + noMail.map(esc).join('; ') + '. Им лучше позвонить.</p>' : '') +
            '<p class="field-hint">В демо письма не отправляются: здесь показано, кому и что ушло бы.</p>';
    }

    function showLetters(title, letters, noMail) {
        L.openModal({
            title: title,
            wide: true,
            body: lettersHtml(letters, noMail),
            foot: '<button type="button" class="btn btn-primary" data-modal="cancel">Готово</button>',
            focus: '.modal__foot .btn-primary'
        });
    }

    function mailEmployer(emp) {
        var per = L.getPeriod(), list = employerRows(emp.id, per);
        var ok = list.filter(function (p) { return p.a.result.passed; }).length;
        var text = 'Здравствуйте!\nНаправляем результаты обучения ваших работников в учебном центре за ' + L.ruDate(per.from) + '–' + L.ruDate(per.to) + '.\n' +
            'Прошли проверку знаний: ' + ok + '. Не прошли: ' + (list.length - ok) + '.\n' +
            list.map(function (p) {
                var s = L.student(p.a.studentId);
                return '— ' + s.fio + ', ' + lowerFirst(s.position || 'должность не указана') + ': ' + (p.a.result.passed ? 'удовлетворительно' : 'неудовлетворительно') + ', протокол № ' + p.no + ' от ' + L.fmtDate(p.date);
            }).join('\n') +
            '\nТаблица с СНИЛС, программой и номерами протоколов — во вложении.';
        showLetters('Письмо работодателю отправлено', [{ to: emp.email, subject: 'Обучение по охране труда: результаты работников', attach: employerFileName(emp, per), text: text }]);
        log('Отчёт работодателю отправлен на почту: ' + emp.name + ' (' + emp.email + '), работников: ' + list.length, 'reports');
        L.save();
    }

    function reminded() { if (!L.state.reminded) { L.state.reminded = {}; } return L.state.reminded; }

    function remindedNote(key) {
        var at = (L.state.reminded || {})[key];
        return at ? 'отправлено ' + L.fmtDayAt(at) : '—';
    }

    /* Повторное обучение: у кого три года с проверки знаний истекают в ближайшие 60 дней */
    function retrainList(now) {
        return (L.DATA.pastTrainings || []).map(function (x) {
            var s = L.student(x.studentId), c = L.course(x.courseId);
            if (!s || s.archived || !c) { return null; }
            var due = L.state.t0 + x.dueInDays * DAY, d = new Date(due);
            d.setFullYear(d.getFullYear() - RETRAIN_YEARS);
            return { key: 'rt|' + s.id + '|' + c.id, s: s, c: c, protocolNo: x.protocolNo, checkedAt: d.getTime(), due: due,
                left: Math.ceil((due - now) / DAY), enrolled: !!L.enrollment(s.id, c.id) };
        }).filter(function (x) { return x && x.left <= RETRAIN_WINDOW; }).sort(function (a, b) { return a.due - b.due; });
    }

    function retrainLetters(list) {
        var letters = [], noMail = [], byEmp = {}, order = [];
        list.forEach(function (x) {
            if (x.s.email) {
                letters.push({
                    to: x.s.email,
                    subject: 'Срок обучения по охране труда истекает ' + L.fmtDate(x.due),
                    text: 'Здравствуйте, ' + callName(x.s.fio) + '!\n' + L.fmtDate(x.checkedAt) + ' вы прошли проверку знания требований охраны труда по программе «' + x.c.title + '», протокол № ' + x.protocolNo + '.\n' +
                        'Обучение по этой программе проходят не реже одного раза в 3 года (п. 59 Правил обучения по охране труда, утв. постановлением Правительства РФ от 24.12.2021 № 2464). Ваш срок — до ' + L.fmtDate(x.due) + '.\n' +
                        'Чтобы записаться на обучение, ответьте на это письмо.'
                });
            } else {
                noMail.push(x.s.fio + (x.s.phone ? ', ' + x.s.phone : ''));
            }
            var emp = L.employerOf(x.s);
            if (emp) {
                if (!byEmp[emp.id]) { byEmp[emp.id] = { emp: emp, list: [] }; order.push(emp.id); }
                byEmp[emp.id].list.push(x);
            }
        });
        order.forEach(function (id) {
            var g = byEmp[id];
            letters.push({
                to: g.emp.email,
                subject: 'Повторное обучение по охране труда: ' + g.list.length + ' ' + L.plural(g.list.length, 'работник', 'работника', 'работников'),
                text: 'Здравствуйте!\nУ ваших работников истекает срок обучения по охране труда. Обучение проходят не реже одного раза в 3 года (п. 59 Правил, утв. постановлением Правительства РФ № 2464).\n' +
                    g.list.map(function (x) { return '— ' + x.s.fio + ', ' + lowerFirst(x.s.position || 'должность не указана') + ': срок до ' + L.fmtDate(x.due); }).join('\n') +
                    '\nМожем записать их на обучение: ответьте на это письмо, и мы пришлём договор и счёт.'
            });
        });
        return { letters: letters, noMail: noMail };
    }

    /* Слушатели, которым пора напомнить: доступ скоро закончится или экзамен не сдан, а записаны давно */
    function todoText(st) {
        var t = [];
        if (st.unread.length) { t.push(st.unread.length === 1 ? 'изучить лекцию ' + st.unread[0] : 'изучить лекции ' + st.unread.slice(0, -1).join(', ') + ' и ' + st.unread[st.unread.length - 1]); }
        if (st.state === 'noattempts') { t.push('попытки экзамена закончились — нужна дополнительная попытка'); }
        else { t.push(st.last ? 'пересдать экзамен' : 'сдать экзамен'); }
        return t.join(', ');
    }

    function studyList(now) {
        var out = [];
        L.DATA.enrollments.forEach(function (e) {
            var s = L.student(e.studentId), c = L.course(e.courseId);
            if (!s || !c || s.archived || s.id === 'guest' || c.hidden) { return; }
            var st = L.examStatus(s.id, c.id, now);
            if (st.state === 'passed' || st.state === 'inprogress') { return; }
            var left = e.until ? Math.ceil((e.until - now) / DAY) : null;
            var soon = left !== null && left <= ACCESS_WINDOW, stale = now - (e.enrolledAt || now) >= STALE_DAYS * DAY;
            if (!soon && !stale) { return; }
            out.push({ key: 'st|' + s.id + '|' + c.id, s: s, c: c, e: e, st: st, left: left, soon: soon, todo: todoText(st) });
        });
        return out.sort(function (a, b) { return (a.e.until || 9e15) - (b.e.until || 9e15); });
    }

    function studyLetters(list) {
        var letters = [], noMail = [];
        list.forEach(function (x) {
            if (!x.s.email) { noMail.push(x.s.fio + (x.s.phone ? ', ' + x.s.phone : '')); return; }
            letters.push({
                to: x.s.email,
                subject: x.c.code + ': осталось ' + x.todo.split(', ').pop(),
                text: 'Здравствуйте, ' + callName(x.s.fio) + '!\nНапоминаем о курсе «' + x.c.title + '».\nОсталось: ' + x.todo + '.\n' +
                    (x.e.until ? 'Доступ к курсу открыт до ' + L.fmtDate(x.e.until) + '.\n' : '') +
                    'Вход: сайт учебного центра, раздел «Учебный портал».'
            });
        });
        return { letters: letters, noMail: noMail };
    }

    function sendReminders(kind) {
        var now = Date.now(), list = kind === 'retrain' ? retrainList(now) : studyList(now);
        if (!list.length) { return; }
        var res = kind === 'retrain' ? retrainLetters(list) : studyLetters(list), mark = reminded();
        list.forEach(function (x) { mark[x.key] = now; });
        log((kind === 'retrain' ? 'Напоминания о повторном обучении отправлены: ' : 'Напоминания слушателям отправлены: ') +
            list.map(function (x) { return L.shortFio(x.s.fio); }).join(', ') + ' (писем: ' + res.letters.length + ')', 'reports');
        L.save();
        rerender();
        showLetters(kind === 'retrain' ? 'Напоминания о повторном обучении отправлены' : 'Напоминания слушателям отправлены', res.letters, res.noMail);
    }

    function exportsBlock(per) {
        var frdo = frdoRows(per).length, mt = mintrudRows(per).length, emps = employers();
        if (!view.repEmployer || !L.byId(emps, view.repEmployer)) { view.repEmployer = emps.length ? emps[0].id : ''; }
        var emp = L.byId(emps, view.repEmployer), er = emp ? employerRows(emp.id, per) : [];
        var ok = er.filter(function (p) { return p.a.result.passed; }).length;
        return '<h2 class="block-title">Выгрузки за период</h2>' +
            '<div class="form-card unit adm-exports">' +
            '<h3 class="unit__sub">Таблица для ФИС ФРДО</h3>' +
            '<p>Удостоверения о повышении квалификации и дипломы о переподготовке за период: <strong>' + frdo + '</strong>. ФИО, СНИЛС, программа, часы и даты обучения заполнятся сами.</p>' +
            '<div class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="xlsx-frdo"' + (frdo ? '' : ' disabled') + '>Скачать таблицу для ФИС ФРДО</button></div>' +
            '<p class="field-hint">Колонки — по инструкции Рособрнадзора к шаблону ДПО; колонки сверим с вашим шаблоном. Номер бланка и регистрационный номер в демо условные: в системе они придут из вашего журнала выдачи документов.</p>' +
            '<h3 class="unit__sub">Данные для реестра обученных Минтруда</h3>' +
            '<p>Проверок знаний по охране труда за период: <strong>' + mt + '</strong>. В файле — сведения из п. 118 Правил обучения по охране труда: ФИО, СНИЛС, профессия (должность), работодатель и его ИНН, программа, результат, дата и номер протокола.</p>' +
            '<div class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="xlsx-mintrud"' + (mt ? '' : ' disabled') + '>Скачать данные для реестра</button></div>' +
            '<p class="field-hint">Файл готовит данные для загрузки в реестр по форме Минтруда; точную форму загрузки сверим при настройке.</p>' +
            '<h3 class="unit__sub">Отчёт работодателю</h3>' +
            (emps.length ? '<form class="period" id="empForm"><label><span>Организация</span><select id="repEmployer">' + emps.map(function (x) {
                return '<option value="' + x.id + '"' + (x.id === view.repEmployer ? ' selected' : '') + '>' + esc(x.name) + '</option>';
            }).join('') + '</select></label></form>' +
                '<p>Работников с протоколом за период: <strong>' + er.length + '</strong>' + (er.length ? ', прошли проверку знаний: ' + ok : '') + '.</p>' +
                '<div class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="xlsx-employer"' + (er.length ? '' : ' disabled') + '>Скачать отчёт</button>' +
                '<button type="button" class="btn btn-secondary" data-adm="mail-employer"' + (er.length ? '' : ' disabled') + '>Отправить работодателю на почту</button></div>' +
                '<p class="field-hint">Кто из работников прошёл обучение и проверку знаний, по какой программе, с каким результатом, дата и номер протокола. Письмо уйдёт на ' + esc(emp.email) + '.</p>'
                : '<p>Организаций пока нет: они появятся вместе со слушателями.</p>') +
            '</div>';
    }

    function remindBlocks(now) {
        var rt = retrainList(now), sl = studyList(now);
        var rtRows = rt.map(function (x) {
            return '<tr><th scope="row">' + esc(x.s.fio) + personNote(x.s) + '</th>' +
                '<td data-label="Программа">' + esc(x.c.code) + '</td>' +
                '<td class="nowrap" data-label="Проверка знаний">' + L.fmtDate(x.checkedAt) + '<span class="cell-note">протокол № ' + esc(x.protocolNo) + '</span></td>' +
                '<td class="nowrap" data-label="Срок до">' + L.fmtDate(x.due) + '</td>' +
                '<td data-label="Осталось">' + (x.left < 0 ? '<span class="is-fail">срок прошёл</span>' : (x.left <= 14 ? '<strong>' + days(x.left) + '</strong>' : days(x.left))) +
                (x.enrolled ? '<span class="cell-note">уже записан на курс</span>' : '') + '</td>' +
                '<td data-label="Напоминание">' + remindedNote(x.key) + '</td></tr>';
        }).join('');
        var slRows = sl.map(function (x) {
            return '<tr><th scope="row">' + esc(x.s.fio) + personNote(x.s) + '</th>' +
                '<td data-label="Курс">' + esc(x.c.code) + '</td>' +
                '<td class="nowrap" data-label="Доступ до">' + (x.e.until ? L.fmtDate(x.e.until) : 'без срока') +
                (x.soon ? '<span class="cell-note"><strong>' + (x.left > 0 ? 'через ' + days(x.left) : 'сегодня') + '</strong></span>' : '') + '</td>' +
                '<td data-label="Что осталось">' + esc(x.todo) + '</td>' +
                '<td data-label="Напоминание">' + remindedNote(x.key) + '</td></tr>';
        }).join('');
        return '<h2 class="block-title">Повторное обучение: срок истекает в ближайшие ' + RETRAIN_WINDOW + ' дней</h2>' +
            '<p class="list-summary">Обучение по охране труда проходят не реже одного раза в 3 года (п. 59 Правил № 2464). Напоминание уйдёт работнику и его работодателю. Работников в списке: <strong>' + rt.length + '</strong>.</p>' +
            (rtRows ? '<div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Работник</th><th scope="col">Программа</th><th scope="col">Проверка знаний</th><th scope="col">Срок до</th><th scope="col">Осталось</th><th scope="col">Напоминание</th></tr></thead><tbody>' + rtRows + '</tbody></table></div>' +
                '<p class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="remind-retrain">Отправить напоминание: ' + rt.length + '</button></p>'
                : '<div class="page-stub"><p>В ближайшие ' + RETRAIN_WINDOW + ' дней ни у кого не истекает срок обучения.</p></div>') +
            '<h2 class="block-title">Слушатели: доступ заканчивается или экзамен не сдан</h2>' +
            '<p class="list-summary">Кому доступ к курсу закроется в ближайшие ' + ACCESS_WINDOW + ' дней или кто записан давно, а экзамен не сдал. Слушателей в списке: <strong>' + sl.length + '</strong>.</p>' +
            (slRows ? '<div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Курс</th><th scope="col">Доступ до</th><th scope="col">Что осталось</th><th scope="col">Напоминание</th></tr></thead><tbody>' + slRows + '</tbody></table></div>' +
                '<p class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="remind-study">Отправить напоминание: ' + sl.length + '</button></p>'
                : '<div class="page-stub"><p>Напоминать некому: все слушатели успевают.</p></div>');
    }

    L.routes.admin.protocol = function (p) {
        var a = L.attemptById(p[0]);
        if (!a || !a.protocolNo) { location.hash = '#/admin/reports'; return; }
        L.renderProtocol(a, p[1] || null, { base: '#/admin', sub: 'Администратор: ' + admin().fio, crumbs: [{ text: 'Отчёты', href: '#/admin/reports' }] });
    };

    /* ------------------------------------------------------------------ «Настройки» */

    function saveLine(id) {
        return '<p class="save-state" id="' + id + '" role="status">' + (savedAt ? '<strong>Сохранено в ' + L.fmtTime(savedAt) + '.</strong> ' : 'Изменения сохраняются сразу. ') + 'Действуют на новые протоколы и письма.</p>';
    }

    L.routes.admin.settings = function () {
        var set = L.state.settings;
        var sample = L.protocolList().filter(function (p) { return p.state === 'valid'; }).pop();
        var prefixes = L.DATA.courses.map(function (c) {
            return '<li class="pick"><label class="pick__title" for="px_' + c.id + '">' + esc(c.code) + '</label>' +
                '<span class="pick__have">следующий № ' + esc(L.peekProtocolNo(c.protocolPrefix)) + '</span>' +
                '<span class="pick__take"><input class="num-input prefix-input" type="text" id="px_' + c.id + '" data-prefix="' + c.id + '" value="' + esc(c.protocolPrefix) + '" maxlength="16" aria-describedby="pxErr_' + c.id + '"></span>' +
                '<span class="assign-error pick__err" id="pxErr_' + c.id + '" role="alert" hidden></span></li>';
        }).join('');
        page('settings',
            '<h2 class="block-title block-title--first">Форма протокола</h2><div class="form-card settings">' +
            '<div class="form-field"><label for="setOrg">Организация в шапке протокола</label><textarea id="setOrg" data-set="orgLines" rows="3">' + esc(set.orgLines.join('\n')) + '</textarea><span class="field-hint">Каждая строка — с новой строки.</span></div>' +
            '<div class="settings-grid settings-grid--2">' +
            '<div class="form-field"><label for="setCity">Место составления</label><input type="text" id="setCity" data-set="city" value="' + esc(set.city) + '"></div>' +
            '<div class="form-field"><label for="setSign">Кто подписывает</label><input type="text" id="setSign" data-set="signRole" value="' + esc(set.signRole) + '"></div>' +
            '</div>' +
            '<div class="check-list">' +
            '<label><input type="checkbox" data-set="appendix"' + (set.appendix ? ' checked' : '') + '> Приложение: ответы слушателя рядом с правильными</label>' +
            '<label><input type="checkbox" data-set="awayRow"' + (set.awayRow ? ' checked' : '') + '> Строка «Уход со страницы»</label>' +
            '</div>' + saveLine('saveForm') +
            (sample ? '<p class="unit__actions"><a class="btn btn-secondary" href="#/admin/protocol/' + sample.a.id + '">Открыть протокол с этой формой</a></p>' : '') +
            '<p class="table-note">Форма — пример. В системе будет форма вашего центра.</p></div>' +
            '<h2 class="block-title">Аббревиатуры для номеров протоколов</h2>' +
            '<ul class="pick-list prefix-list">' + prefixes + '</ul>' +
            '<p class="table-note">Номер протокола — аббревиатура и порядковый номер. Номер даётся один раз и больше не используется. Аббревиатуры в демо условные.</p>' +
            '<h2 class="block-title">Почта для уведомлений</h2><div class="form-card settings">' +
            '<div class="form-field"><label for="setMail">Адрес</label><input type="email" id="setMail" data-set="notifyEmail" value="' + esc(set.notifyEmail) + '" inputmode="email" autocapitalize="none" spellcheck="false" aria-describedby="setMailError"><span class="modal__error" id="setMailError" role="alert" hidden></span></div>' +
            '<div class="check-list">' +
            '<label><input type="checkbox" data-notify="enroll"' + (set.notify.enroll ? ' checked' : '') + '> Новая запись на курс</label>' +
            '<label><input type="checkbox" data-notify="protocol"' + (set.notify.protocol ? ' checked' : '') + '> Аннулирование и переоформление протокола</label>' +
            '<label><input type="checkbox" data-notify="reports"' + (set.notify.reports ? ' checked' : '') + '> Сообщение слушателя об ошибке в вопросе</label>' +
            '</div><p class="table-note">В демо письма не отправляются.</p></div>' +
            '<h2 class="block-title">Хранение данных</h2><div class="form-card settings">' +
            '<div class="form-field settings-field--one"><label for="setKeep">Срок хранения протоколов и данных отчисленных, лет</label><input type="number" inputmode="numeric" id="setKeep" data-set="keepYears" min="1" max="75" value="' + set.keepYears + '"><span class="field-hint">По умолчанию 5 лет.</span></div>' +
            '</div>');
    };

    function onSetting(t) {
        var set = L.state.settings, key = t.getAttribute('data-set'), what = '';
        if (t.hasAttribute('data-notify')) {
            set.notify[t.getAttribute('data-notify')] = t.checked;
            what = 'уведомление «' + t.parentNode.textContent.trim() + '» — ' + (t.checked ? 'включено' : 'выключено');
        } else if (key === 'orgLines') {
            var lines = t.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
            if (!lines.length) { t.value = set.orgLines.join('\n'); return; }
            set.orgLines = lines.slice(0, 5); what = 'организация в шапке протокола';
        } else if (key === 'notifyEmail') {
            var v = t.value.trim();
            var err = document.getElementById('setMailError');
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { err.textContent = 'Укажите адрес, например name@mail.ru.'; err.hidden = false; t.setAttribute('aria-invalid', 'true'); return; }
            err.hidden = true; t.removeAttribute('aria-invalid');
            set.notifyEmail = v; what = 'почта для уведомлений ' + v;
        } else if (key === 'keepYears') {
            var y = parseInt(t.value, 10); if (!(y >= 1 && y <= 75)) { y = set.keepYears; }
            set.keepYears = y; what = 'срок хранения ' + y + ' ' + L.plural(y, 'год', 'года', 'лет');
        } else if (t.type === 'checkbox') {
            set[key] = t.checked; what = (key === 'appendix' ? 'приложение с ответами' : 'строка «Уход со страницы»') + ' — ' + (t.checked ? 'включено' : 'выключено');
        } else {
            var val = t.value.trim(); if (!val) { t.value = set[key]; return; }
            set[key] = val; what = (key === 'city' ? 'место составления' : 'кто подписывает') + ' — ' + val;
        }
        savedAt = Date.now();
        log('Настройки изменены: ' + what, 'admin');
        L.save();
        rerender(t.id || null);
    }

    function onPrefix(t) {
        var c = L.course(t.getAttribute('data-prefix')), v = t.value.trim(), err = document.getElementById('pxErr_' + c.id);
        var msg = prefixError(v, c.id);
        if (msg) { err.textContent = msg; err.hidden = false; t.setAttribute('aria-invalid', 'true'); return; }
        if (v === c.protocolPrefix) { return; }
        var old = c.protocolPrefix;
        c.protocolPrefix = v;
        savedAt = Date.now();
        log('Аббревиатура протоколов курса ' + c.code + ' изменена: ' + old + ' → ' + v, 'admin', c.id);
        L.save();
        rerender(t.id);
        L.toast('<strong>Сохранено.</strong> Следующий протокол курса ' + esc(c.code) + ' — № ' + esc(L.peekProtocolNo(v)) + '. Выданные номера не меняются.');
    }

    /* ------------------------------------------------------------------ «Журнал» */

    L.routes.admin.journal = function () {
        var all = L.state.log.filter(function (e) { return !view.cat || e.cat === view.cat; })
            .sort(function (a, b) { return b.at - a.at; });
        var list = all.slice(0, view.limit);
        page('journal',
            '<form class="period journal-filter" id="journalForm"><label><span>Показать</span><select id="jrCat">' + CATS.map(function (c) {
                return '<option value="' + c[0] + '"' + (c[0] === view.cat ? ' selected' : '') + '>' + c[1] + '</option>';
            }).join('') + '</select></label></form>' +
            '<p class="list-summary" aria-live="polite">Записей: <strong>' + all.length + '</strong>' + (all.length > list.length ? ', показаны последние ' + list.length : '') + '.</p>' +
            (list.length ? L.journalTable(list) : '<div class="page-stub"><p>Таких записей нет.</p></div>') +
            (all.length > list.length ? '<p class="adm-bar adm-bar--after"><button type="button" class="btn btn-secondary" data-adm="more">Показать ещё</button></p>' : ''));
    };

    /* ------------------------------------------------------------------ события */

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-adm]');
        if (!el || L.state.role !== 'admin') { return; }
        var act = el.getAttribute('data-adm'), id = el.getAttribute('data-id'), s = id ? L.student(id) : null;
        var c = el.getAttribute('data-course') ? L.course(el.getAttribute('data-course')) : L.course(view.course);
        if (act === 'add-student') { askStudent(); }
        else if (act === 'student-template') {
            FILES.download(FILES.xlsx([['ФИО', 'Дата рождения', 'Электронная почта', 'Телефон'],
                ['Смирнов Алексей Петрович', '12.05.1984', 'smirnov@example.com', '8 900 000-00-01'],
                ['Ковалёв Дмитрий Игоревич', '03.11.1979', '', '8 900 000-00-02']], { sheet: 'Слушатели', headerRows: 1, widths: [36, 16, 30, 20] }), 'Шаблон слушателей.xlsx');
        }
        else if (act === 'show-active' || act === 'show-archive') { view.archive = act === 'show-archive'; rerender(); }
        else if (act === 'reset-pass' && s) { askResetPass(L.accountOf(s.id), s.fio, 'student'); }
        else if (act === 'archive' && s) { askArchive(s); }
        else if (act === 'unarchive' && s) { delete s.archived; done('Возврат из архива: ' + L.shortFio(s.fio), 'people'); }
        else if (act === 'enroll-one' && s) {
            var free = L.DATA.courses.filter(function (x) { return !L.enrollment(s.id, x.id); });
            if (!free.length) { L.toast('Свободных курсов нет: ' + esc(L.shortFio(s.fio)) + ' — на всех курсах.'); return; }
            view.course = free[0].id;
            view.pendingEnroll = s.id;
            L.go('#/admin/enroll/' + free[0].id);
        }
        else if (act === 'enroll' && c) { askEnroll(c); }
        else if (act === 'extend' && s) { askExtendAccess(s, L.course(view.course)); }
        else if (act === 'expel' && s) { askExpel(s, L.course(view.course)); }
        else if (act === 'add-staff') { askStaff(); }
        else if (act === 'roles') { askRoles(L.byId(L.DATA.staff, id)); }
        else if (act === 'staff-pass') { var sf = L.byId(L.DATA.staff, id); askResetPass(L.staffAccount(sf.id), sf.fio, 'staff'); }
        else if (act === 'hide' && c) { askHide(c); }
        else if (act === 'publish' && c) { c.hidden = false; done('Курс опубликован: ' + c.code, 'admin', c.id); }
        else if (act === 'copy' && c) { askCopy(c); }
        else if (act === 'xlsx-registry') { L.downloadRegistry(L.registryRows(reportCourseIds(), L.getPeriod()), L.getPeriod()); }
        else if (act === 'xlsx-passed') { downloadPassed(); }
        else if (act === 'xlsx-frdo') { downloadFrdo(); }
        else if (act === 'xlsx-mintrud') { downloadMintrud(); }
        else if (act === 'xlsx-employer' || act === 'mail-employer') {
            var emp = L.byId(employers(), view.repEmployer);
            if (emp) { if (act === 'xlsx-employer') { downloadEmployer(emp); } else { mailEmployer(emp); } }
        }
        else if (act === 'remind-retrain') { sendReminders('retrain'); }
        else if (act === 'remind-study') { sendReminders('study'); }
        else if (act === 'more') { view.limit += 100; rerender(); }
    });

    app.addEventListener('change', function (e) {
        if (L.state.role !== 'admin') { return; }
        var t = e.target;
        if (t.id === 'admFile') { if (t.files && t.files[0]) { readPeopleFile(t.files[0]); } t.value = ''; }
        else if (t.hasAttribute('data-assign')) { onAssign(t); }
        else if (t.hasAttribute('data-set') || t.hasAttribute('data-notify')) { onSetting(t); }
        else if (t.hasAttribute('data-prefix')) { onPrefix(t); }
        else if (t.id === 'repCourse') { view.repCourse = t.value; rerender('repCourse'); }
        else if (t.id === 'repEmployer') { view.repEmployer = t.value; rerender('repEmployer'); }
        else if (t.id === 'jrCat') { view.cat = t.value; view.limit = 100; rerender('jrCat'); }
    });

    app.addEventListener('submit', function (e) { if (e.target.id === 'journalForm' || e.target.id === 'empForm') { e.preventDefault(); } });

    L.onResetAdmin = function () { view = { archive: false, course: null, cat: '', limit: 100, repCourse: '', repEmployer: '' }; savedAt = null; };
})(window.LMS);
