/* Кабинет экзаменатора: список экзаменуемых, журнал его экзаменов, реестр протоколов, протокол для печати.
   Протокол, реестр и переоформление протокола общие с админ-панелью (js/admin.js). */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc, MIN = L.MIN, DAY = 24 * 60 * L.MIN;
    var period = null;          /* { from: 'ГГГГ-ММ-ДД', to: 'ГГГГ-ММ-ДД' } */
    var justLogged = false;

    function examiner() { return L.staff('examiner'); }

    function tabs(current) {
        return [
            { text: 'Экзаменуемые', href: '#/examiner', current: current === 'list' },
            { text: 'Журнал экзаменов', short: 'Журнал', href: '#/examiner/journal', current: current === 'journal' },
            { text: 'Реестр протоколов', short: 'Протоколы', href: '#/examiner/registry', current: current === 'registry' }
        ];
    }

    function myCourses() {
        var id = examiner().id;
        return L.DATA.courses.filter(function (c) { return c.examinerId === id; });
    }

    function rowsData(now) {
        var courseIds = myCourses().map(function (c) { return c.id; });
        var rows = [];
        L.DATA.enrollments.forEach(function (e) {
            if (courseIds.indexOf(e.courseId) < 0) { return; }
            var st = L.examStatus(e.studentId, e.courseId, now);
            /* курс без вопросов и без попыток экзаменатору показывать незачем */
            if (!st.questions && !st.attempts.length) { return; }
            var rank = st.active ? 0 : (st.latest ? 1 : 2);
            rows.push({ student: L.student(e.studentId), st: st, rank: rank, time: st.latest ? (st.latest.finishedAt || st.latest.startedAt) : 0 });
        });
        rows.sort(function (a, b) {
            if (a.rank !== b.rank) { return a.rank - b.rank; }
            if (a.time !== b.time) { return b.time - a.time; }
            return a.student.fio < b.student.fio ? -1 : 1;
        });
        return rows;
    }

    /* ------------------------------------------------------------------ экран 5: список экзаменуемых */

    /* «уход со страницы: 2 раза, всего 47 с» — видно экзаменатору, пока идёт попытка и после неё */
    function awayNote(a) {
        var t = L.fmtAway(a);
        return t ? '<span class="cell-note away-note">уход со страницы: ' + t + '</span>' : '';
    }

    function statusCell(st, now) {
        var a = st.latest;
        if (st.active) {
            return '<strong>проходит</strong>, осталось <span data-remain="' + st.active.deadlineAt + '">' + L.fmtLeft(st.active.deadlineAt - now) + '</span>' +
                '<span class="cell-note">попытка ' + st.active.number + ', начата в ' + L.fmtTime(st.active.startedAt) +
                (st.active.extraMinutes ? ', продлено на ' + st.active.extraMinutes + ' мин' : '') + '</span>' + awayNote(st.active);
        }
        if (a && a.status === 'finished') {
            return '<strong>завершил</strong>, ' + L.fmtPct(a.result.percent) + ' % — <span' + (a.result.passed ? '' : ' class="is-fail"') + '>' + (a.result.passed ? 'сдано' : 'не сдано') + '</span>' +
                '<span class="cell-note">' + L.fmtDateTime(a.finishedAt) + ', <a class="text-link" href="#/examiner/protocol/' + a.id + '">протокол № ' + esc(a.protocolNo) + '</a></span>' + awayNote(a);
        }
        if (a && a.status === 'annulled') {
            return '<strong>попытка ' + a.number + ' аннулирована</strong>' +
                '<span class="cell-note">' + esc(a.annul.reason) + (a.protocolNo ? ', <a class="text-link" href="#/examiner/protocol/' + a.id + '">протокол № ' + esc(a.protocolNo) + '</a>' : '') + '</span>';
        }
        var why = '';
        if (st.state === 'time') { why = 'экзамен откроется ' + L.fmtDayAt(st.opensAt); }
        else if (st.state === 'lectures') { why = 'изучено лекций: ' + st.lecturesRead + ' из ' + st.lecturesTotal; }
        else if (st.state === 'open') { why = st.early ? 'экзамен открыт досрочно ' + L.fmtDayAt(st.early.at) : 'экзамен открыт'; }
        return '<strong>не начал</strong>' + (why ? '<span class="cell-note">' + why + '</span>' : '');
    }

    function actionsCell(row) {
        var st = row.st, a = st.latest, sid = row.student.id, cid = st.course.id, out = [];
        function btn(action, text, attemptId) {
            return '<button type="button" class="btn-small' + (action === 'annul' ? ' btn-small--danger' : '') + '" data-ex="' + action + '" data-student="' + sid + '" data-course="' + cid + '"' +
                (attemptId ? ' data-attempt="' + attemptId + '"' : '') + '>' + text + '</button>';
        }
        if (st.active) {
            out.push(btn('extend', 'Продлить время', st.active.id));
            out.push(btn('annul', 'Аннулировать', st.active.id));
        } else {
            if ((st.state === 'time' || st.state === 'lectures') && st.questions) { out.push(btn('early', 'Открыть экзамен сейчас')); }
            out.push(btn('extra', 'Дополнительная попытка'));
            if (a && a.status === 'finished') { out.push(btn('annul', 'Аннулировать', a.id)); }
        }
        return out.join('');
    }

    L.routes.examiner.index = function () {
        var now = Date.now(), ex = examiner();
        L.setTitle('Экзаменуемые');
        var rows = rowsData(now);
        var active = rows.filter(function (r) { return r.st.active; }).length;
        var body = rows.map(function (r) {
            return '<tr><th scope="row">' + esc(r.student.fio) + '</th><td data-label="Курс">' + esc(r.st.course.code) + '</td><td data-label="Состояние"><div>' + statusCell(r.st, now) + '</div></td>' +
                '<td class="nowrap" data-label="Попыток осталось">' + r.st.attemptsLeft + ' из ' + r.st.attemptsAllowed + '</td><td class="cell-actions">' + actionsCell(r) + '</td></tr>';
        }).join('');
        app.innerHTML = L.hero('Экзаменуемые', { sub: 'Экзаменатор: ' + ex.fio, tabs: tabs('list'), wide: 'table' }) +
            '<section class="page-body page-body--portal"><div class="container container--wide">' +
            L.lead('Кто сдаёт экзамен сейчас, кто уже сдал и кто ещё не начал. Отсюда продлевают время, дают попытку и аннулируют результат.') +
            (myCourses().length ? '<p class="list-summary">Сейчас сдают: <strong>' + active + '</strong>. Всего в списке: ' + rows.length + '.</p>' +
                '<div class="table-scroll"><table class="data-table wide-table examinees cards-table"><thead><tr>' +
                '<th scope="col">Слушатель</th><th scope="col">Курс</th><th scope="col">Состояние</th><th scope="col">Попыток осталось</th><th scope="col">Действия</th>' +
                '</tr></thead><tbody>' + body + '</tbody></table></div>'
                : '<div class="page-stub"><p>Вы пока не назначены экзаменатором ни одного курса. Назначает администратор. Курс, где вы преподаватель, экзаменовать нельзя.</p></div>') +
            '</div></section>';
    };

    /* ------------------------------------------------------------------ журнал действий */

    /* Таблица журнала: общая с админ-панелью */
    L.journalTable = function (list, highlightFirst) {
        var rows = list.map(function (e, i) {
            return '<tr' + (i === 0 && highlightFirst ? ' class="is-new"' : '') + '><td class="nowrap" data-label="Когда">' + L.fmtDateTime(e.at) + '</td><td data-label="Кто">' + esc(e.who) + '</td><td data-label="Что сделано">' + esc(e.what) + '</td></tr>';
        }).join('');
        return '<div class="table-scroll"><table class="data-table wide-table journal-table cards-table"><thead><tr><th scope="col">Когда</th><th scope="col">Кто</th><th scope="col">Что сделано</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table></div>';
    };

    /* Экзаменатору — только события экзаменов его курсов (ТЗ, разд. 3: весь журнал видит администратор) */
    L.routes.examiner.journal = function () {
        var ex = examiner(), ids = myCourses().map(function (c) { return c.id; });
        L.setTitle('Журнал экзаменов');
        var all = L.state.log.filter(function (e) { return e.cat === 'exam' && ids.indexOf(e.course) >= 0; });
        var list = all.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 60);
        var hl = justLogged;
        justLogged = false;
        app.innerHTML = L.hero('Журнал экзаменов', { sub: 'Экзаменатор: ' + ex.fio, tabs: tabs('journal'), wide: 'table' }) +
            '<section class="page-body page-body--portal"><div class="container container--wide">' +
            L.lead('События ваших экзаменов: начало и конец попытки, уход со страницы, продление, дополнительная попытка, аннулирование, переоформление протокола. Записи не удаляются.') +
            (list.length ? L.journalTable(list, hl) : '<div class="page-stub"><p>Событий пока нет.</p></div>') +
            (all.length > list.length ? '<p class="table-note">Показаны последние ' + list.length + ' записей из ' + all.length + '.</p>' : '') +
            '<p class="table-note">Полный журнал системы — входы, записи на курс, изменения тестов — ведёт администратор.</p>' +
            '</div></section>';
    };

    /* ------------------------------------------------------------------ действия экзаменатора */

    function person(studentId, courseId) {
        return L.shortFio(L.student(studentId).fio) + ', ' + L.course(courseId).code;
    }

    function done(text, courseId) {
        L.addLog(text, null, null, { cat: 'exam', course: courseId });
        L.save();
        justLogged = true;
        L.closeModal(true);
        L.render();
        L.toast('<strong>Записано в журнал.</strong> ' + esc(L.sentence(text)) + ' <a href="' + (L.state.role === 'admin' ? '#/admin/journal' : '#/examiner/journal') + '">Открыть журнал</a>');
    }

    function askExtend(a) {
        var who = person(a.studentId, a.courseId);
        L.openModal({
            title: 'Продлить время',
            body: '<p>' + esc(L.student(a.studentId).fio) + ', ' + esc(L.course(a.courseId).code) + ', попытка ' + a.number + '. Сейчас осталось ' + L.fmtLeft(a.deadlineAt - Date.now()) + '.</p>' +
                '<fieldset class="choice"><legend>Добавить</legend>' +
                [5, 10, 15, 30].map(function (m) {
                    return '<label><input type="radio" name="extendMin" value="' + m + '"' + (m === 10 ? ' checked' : '') + '> ' + m + ' мин</label>';
                }).join('') + '</fieldset>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Продлить время</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function (name, btn, el) {
                if (a.status !== 'inprogress') { L.closeModal(true); L.render(); return; }
                var m = parseInt(el.querySelector('input[name="extendMin"]:checked').value, 10);
                a.deadlineAt += m * MIN;
                a.extraMinutes += m;
                done('Время продлено на ' + m + ' мин: ' + who + ', попытка ' + a.number, a.courseId);
            }
        });
    }

    function askExtra(studentId, courseId) {
        var st = L.examStatus(studentId, courseId, Date.now());
        L.openModal({
            title: 'Дополнительная попытка',
            body: '<p>' + esc(L.student(studentId).fio) + ', ' + esc(st.course.code) + '. Сейчас осталось попыток: ' + st.attemptsLeft + ' из ' + st.attemptsAllowed + '.</p>' +
                '<p>Слушатель получит ещё одну попытку. Действие попадёт в журнал.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Дать попытку</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                var key = studentId + '|' + courseId;
                L.state.extraAttempts[key] = (L.state.extraAttempts[key] || 0) + 1;
                done('Дополнительная попытка дана: ' + person(studentId, courseId), courseId);
            }
        });
    }

    function askEarly(studentId, courseId) {
        var st = L.examStatus(studentId, courseId, Date.now()), c = st.course;
        var why = st.state === 'time' ? 'По условиям курса экзамен откроется ' + L.fmtDayAt(st.opensAt) + '.'
            : 'По условиям курса экзамен откроется после всех лекций: изучено ' + st.lecturesRead + ' из ' + st.lecturesTotal + '.';
        L.openModal({
            title: 'Открыть экзамен сейчас',
            body: '<p>' + esc(L.student(studentId).fio) + ', ' + esc(c.code) + '. ' + why + '</p>' +
                '<p>Экзамен откроется этому слушателю сразу, раньше условий курса. Действие попадёт в журнал.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Открыть экзамен</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                L.state.earlyOpen[studentId + '|' + courseId] = { at: Date.now(), by: examiner().fio };
                done('Экзамен открыт досрочно: ' + person(studentId, courseId), courseId);
            }
        });
    }

    function askAnnul(a) {
        var who = person(a.studentId, a.courseId);
        var running = a.status === 'inprogress';
        L.openModal({
            title: 'Аннулировать попытку',
            body: '<p>' + esc(L.student(a.studentId).fio) + ', ' + esc(L.course(a.courseId).code) + ', попытка ' + a.number +
                (a.protocolNo ? ', протокол № ' + esc(a.protocolNo) : '') + '.</p>' +
                '<label class="modal__field"><span>Причина (обязательно)</span><textarea id="annulReason" maxlength="500" aria-describedby="annulError" required></textarea></label>' +
                '<p class="modal__error" id="annulError" role="alert" hidden>Укажите причину: без неё попытку аннулировать нельзя.</p>' +
                '<p>' + (running ? 'Попытка будет остановлена и не засчитается слушателю.' : 'Протокол останется в реестре с пометкой «аннулирован», его номер больше не используется. Попытка слушателю не засчитывается: он сдаёт заново.') + '</p>' +
                (running ? '' : '<p class="field-hint">Ошибка только в самом протоколе, а результат верный? Не аннулируйте попытку — откройте протокол и нажмите «Переоформить протокол».</p>'),
            foot: '<button type="button" class="btn btn-danger" data-modal="ok">Аннулировать</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#annulReason',
            onAction: function (name, btn, el) {
                var reason = el.querySelector('#annulReason').value.trim();
                if (!reason) {
                    el.querySelector('#annulError').hidden = false;
                    el.querySelector('#annulReason').focus();
                    return;
                }
                if (a.status === 'annulled') { L.closeModal(true); L.render(); return; }
                var now = Date.now();
                if (a.status === 'inprogress') { a.finishedAt = now; }
                a.status = 'annulled';
                a.annul = { reason: reason, by: examiner().fio, at: now };
                done('Попытка ' + a.number + ' аннулирована' + (a.protocolNo ? ' (протокол № ' + a.protocolNo + ')' : '') + ': ' + who + '. Причина: ' + reason, a.courseId);
            }
        });
    }

    /* Переоформить протокол: общий для экзаменатора и администратора. Старый номер аннулируется с причиной,
       та же попытка получает новый номер; результат и число попыток не меняются. */
    L.askReissue = function (a, onDone) {
        var c = L.course(a.courseId), s = L.student(a.studentId), r = a.result;
        L.openModal({
            title: 'Переоформить протокол',
            body: '<p>' + esc(s.fio) + ', ' + esc(c.code) + ', попытка ' + a.number + '. Протокол № ' + esc(a.protocolNo) + ' от ' + L.fmtDate(a.protocolDate) + ': ' +
                L.fmtPct(r.percent) + ' %, ' + (r.passed ? 'сдано' : 'не сдано') + '.</p>' +
                '<label class="modal__field"><span>Что не так в протоколе (обязательно)</span><textarea id="reissueReason" maxlength="500" aria-describedby="reissueError" required></textarea></label>' +
                '<p class="modal__error" id="reissueError" role="alert" hidden>Укажите причину: без неё протокол не переоформить.</p>' +
                '<p>Номер ' + esc(a.protocolNo) + ' будет аннулирован и останется в реестре с причиной. Та же попытка получит новый номер — результат сохранится, пересдавать не нужно.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Переоформить</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#reissueReason',
            onAction: function (name, btn, el) {
                var reason = el.querySelector('#reissueReason').value.trim();
                if (!reason) {
                    el.querySelector('#reissueError').hidden = false;
                    el.querySelector('#reissueReason').focus();
                    return;
                }
                var me = L.staff(L.state.role === 'admin' ? 'admin' : 'examiner');
                var res = L.reissueProtocol(a, reason, me.fio);
                if (!res) { L.closeModal(true); L.render(); return; }
                var text = 'Протокол № ' + res.old + ' переоформлен в № ' + res.no + ': ' + L.shortFio(s.fio) + ', ' + c.code + ', попытка ' + a.number + '. Причина: ' + reason;
                L.addLog(text, null, null, { cat: 'exam', course: c.id });
                L.save();
                justLogged = true;
                L.closeModal(true);
                if (onDone) { onDone(res); } else { L.render(); }
                L.toast('<strong>Протокол переоформлен:</strong> № ' + esc(res.no) + ' взамен № ' + esc(res.old) + '. Результат сохранён, запись в журнале.');
            }
        });
    };

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-ex]');
        if (!el) { return; }
        var action = el.getAttribute('data-ex');
        var a = el.getAttribute('data-attempt') ? L.attemptById(el.getAttribute('data-attempt')) : null;
        if (action === 'extend' && a) { askExtend(a); }
        else if (action === 'extra') { askExtra(el.getAttribute('data-student'), el.getAttribute('data-course')); }
        else if (action === 'early') { askEarly(el.getAttribute('data-student'), el.getAttribute('data-course')); }
        else if (action === 'annul' && a) { askAnnul(a); }
        else if (action === 'reissue' && a) {
            L.askReissue(a, function (res) { location.hash = '#/' + L.state.role + '/protocol/' + a.id; L.render(); });
        }
        else if (action === 'print') { L.endSlip(); window.print(); }
        else if (action === 'xlsx') { downloadRegistry(); }
    });

    /* ------------------------------------------------------------------ экран 6: протокол экзаменатора (для печати) */

    function optionTexts(q, ids) {
        return ids.map(function (id) { var o = L.byId(q.options, id); return o ? o.text : ''; }).filter(Boolean);
    }

    function answerText(q, ans) {
        if (L.answerState(q, ans) === 'none') { return ''; }
        if (q.type === 'single') { return optionTexts(q, [ans]).join(''); }
        if (q.type === 'multi') { return optionTexts(q, ans).join('; '); }
        if (q.type === 'short') { return String(ans); }
        var choices = L.matchChoices(q);
        return q.pairs.filter(function (p) { return ans[p.id]; }).map(function (p) {
            return p.left + ' — ' + (L.byId(choices, ans[p.id]) || {}).text;
        }).join('; ');
    }

    /* Протокол экзаменатора: лист для печати + приложение с ответами. Форма — из настроек администратора.
       ctx = { base: '#/examiner' | '#/admin', crumbs, sub } */
    L.renderProtocol = function (a, no, ctx) {
        var pr = L.protocolOf(a, no);
        if (!pr) { location.hash = ctx.base; return; }
        var c = L.course(a.courseId), s = L.student(a.studentId), r = a.result;
        var ex = L.byId(L.DATA.staff, a.examinerId || c.examinerId) || L.byId(L.DATA.staff, c.examinerId);
        var set = L.state.settings;
        var current = pr.state !== 'reissued';
        L.setTitle('Протокол № ' + pr.no);

        var sectionRows = r.sections.map(function (sec, i) {
            return '<tr><td>' + (i + 1) + '. ' + esc(sec.title) + '</td><td class="num">' + sec.count + '</td><td class="num">' + L.fmtNum(sec.points) + '</td><td class="num">' + L.fmtPct(sec.points / sec.count * 100) + '</td></tr>';
        }).join('');
        var answerRows = a.questions.map(function (q, i) {
            var pts = L.questionPoints(q, a.answers[q.id]);
            var given = answerText(q, a.answers[q.id]);
            return '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(q.text) + '</td><td>' + (given ? esc(given) : 'нет ответа') + '</td><td>' + esc(L.correctText(q)) + '</td><td class="num">' + L.fmtNum(pts) + '</td></tr>';
        }).join('');

        var stamp = '';
        if (pr.state === 'annulled') {
            stamp = '<p class="sheet__annul">АННУЛИРОВАН ' + L.fmtDate(pr.annul.at) + '. Причина: ' + esc(pr.annul.reason) + '. Экзаменатор: ' + esc(L.shortFio(pr.annul.by)) + '</p>';
        } else if (pr.state === 'reissued') {
            stamp = '<p class="sheet__annul">АННУЛИРОВАН ' + L.fmtDate(pr.annul.at) + ', переоформлен: взамен выдан протокол № ' + esc(pr.newNo) + '. Причина: ' + esc(pr.annul.reason) + '. ' + esc(L.shortFio(pr.annul.by)) + '</p>';
        }
        var canReissue = current && a.status === 'finished';
        var tools = '<div class="doc-tools">' +
            '<button type="button" class="btn btn-primary" data-ex="print">Печать</button>' +
            (canReissue ? '<button type="button" class="btn btn-secondary" data-ex="reissue" data-attempt="' + a.id + '">Переоформить протокол</button>' : '') +
            '<p class="doc-note">Нужен PDF — в окне печати выберите «Сохранить как PDF». Форма протокола — пример: в системе будет форма вашего центра.' +
            (c.ot ? ' Для охраны труда добавим реквизиты из п. 92 Правил № 2464: приказ о комиссии, состав комиссии, номер записи в реестре обученных лиц.' : '') +
            (canReissue ? ' Нашли ошибку в протоколе — «Переоформить протокол»: старый номер аннулируется, результат сохранится.' : '') + '</p>' +
            '</div>';
        var notice = '';
        if (pr.state === 'reissued') {
            notice = '<div class="notice notice--warn screen-only"><p><strong>Этот номер аннулирован ' + L.fmtDate(pr.annul.at) + '.</strong> Действующий протокол той же попытки — <a class="text-link" href="' + ctx.base + '/protocol/' + a.id + '">№ ' + esc(pr.newNo) + '</a>.</p></div>';
        } else if (pr.replaces) {
            notice = '<div class="notice screen-only"><p>Протокол выдан взамен аннулированного № <a class="text-link" href="' + ctx.base + '/protocol/' + a.id + '/' + encodeURIComponent(pr.replaces) + '">' + esc(pr.replaces) + '</a>.</p></div>';
        }

        app.innerHTML = L.hero('Протокол № ' + pr.no, { sub: ctx.sub, crumbs: ctx.crumbs.concat([{ text: L.shortFio(s.fio) }]) }) +
            '<section class="page-body page-body--portal doc-page"><div class="container">' +
            L.lead('Протокол экзамена: итог, баллы по разделам и ответы слушателя рядом с правильными. Распечатайте и подпишите.') +
            tools + notice +
            '<article class="sheet">' +
            '<p class="sheet__org">' + set.orgLines.map(esc).join('<br>') + '</p>' +
            '<h2 class="sheet__title">ПРОТОКОЛ ТЕСТИРОВАНИЯ<br>№ ' + esc(pr.no) + '</h2>' +
            (pr.replaces ? '<p class="sheet__replaces">взамен аннулированного протокола № ' + esc(pr.replaces) + '</p>' : '') +
            '<p class="sheet__place"><span>' + esc(set.city) + '</span><span>' + L.fmtDate(pr.date) + '</span></p>' +
            stamp +
            '<table class="sheet__facts"><tbody>' +
            '<tr><th scope="row">Слушатель</th><td>' + esc(s.fio) + ', дата рождения ' + esc(s.birth) + '</td></tr>' +
            (s.position || L.employerOf(s) ? '<tr><th scope="row">Должность, место работы</th><td>' + esc([s.position, L.employerOf(s) ? L.employerOf(s).name : ''].filter(Boolean).join(', ')) + '</td></tr>' : '') +
            '<tr><th scope="row">Программа</th><td>' + esc(c.title) + ', ' + c.hours + ' ч.</td></tr>' +
            '<tr><th scope="row">Вид тестирования</th><td>экзамен, попытка ' + a.number + '</td></tr>' +
            '<tr><th scope="row">Начало</th><td>' + L.fmtDateTime(a.startedAt) + '</td></tr>' +
            '<tr><th scope="row">Окончание</th><td>' + L.fmtDateTime(a.finishedAt) + (a.auto ? ' (время вышло)' : '') + '</td></tr>' +
            '<tr><th scope="row">Затрачено времени</th><td>' + L.fmtSpent(a.finishedAt - a.startedAt) + '</td></tr>' +
            (set.awayRow ? '<tr><th scope="row">Уход со страницы</th><td>' + (L.fmtAway(a) || 'не зафиксирован') + '</td></tr>' : '') +
            '</tbody></table>' +
            '<table class="sheet__table"><thead><tr><th scope="col">Раздел</th><th scope="col" class="num">Вопросов</th><th scope="col" class="num">Баллы</th><th scope="col" class="num">%</th></tr></thead>' +
            '<tbody>' + sectionRows + '</tbody>' +
            '<tfoot><tr><td>Итого</td><td class="num">' + r.max + '</td><td class="num">' + L.fmtNum(r.points) + '</td><td class="num">' + L.fmtPct(r.percent) + '</td></tr></tfoot></table>' +
            '<p class="sheet__total">Набрано ' + L.fmtNum(r.points) + ' из ' + L.fmtNum(r.max) + ' баллов (' + L.fmtPct(r.percent) + ' %). Проходной балл — ' + a.passPercent + ' %.</p>' +
            '<p class="sheet__verdict">Итог: ' + (r.passed ? 'сдано' : 'не сдано') + '</p>' +
            '<p class="sheet__sign"><span>' + esc(set.signRole) + '</span><span class="sheet__line"></span><span>/ ' + esc(L.shortFio(ex.fio)) + ' /</span></p>' +
            '<p class="sheet__signhint"><span></span><span>подпись</span><span></span></p>' +
            '</article>' +
            (set.appendix ? '<article class="sheet sheet--appendix">' +
                '<h2 class="sheet__subtitle">Приложение к протоколу № ' + esc(pr.no) + '</h2>' +
                '<p class="sheet__caption">Ответы слушателя: ' + esc(s.fio) + '</p>' +
                '<table class="sheet__table sheet__answers"><thead><tr><th scope="col" class="num">№</th><th scope="col">Вопрос</th><th scope="col">Ответ слушателя</th><th scope="col">Правильный ответ</th><th scope="col" class="num">Балл</th></tr></thead>' +
                '<tbody>' + answerRows + '</tbody></table>' +
                '<p class="sheet__sign"><span>' + esc(set.signRole) + '</span><span class="sheet__line"></span><span>/ ' + esc(L.shortFio(ex.fio)) + ' /</span></p>' +
                '</article>' : '') +
            '</div></section>';
    };

    L.routes.examiner.protocol = function (p) {
        var a = L.attemptById(p[0]);
        if (!a || !a.protocolNo || myCourses().map(function (c) { return c.id; }).indexOf(a.courseId) < 0) { location.hash = '#/examiner'; return; }
        L.renderProtocol(a, p[1] || null, {
            base: '#/examiner',
            sub: 'Экзаменатор: ' + examiner().fio,
            crumbs: [{ text: 'Экзаменуемые', href: '#/examiner' }, { text: 'Реестр протоколов', href: '#/examiner/registry' }]
        });
    };

    /* ------------------------------------------------------------------ экран 6: реестр протоколов */

    function isoDate(ts) {
        var d = new Date(ts);
        return d.getFullYear() + '-' + L.pad(d.getMonth() + 1) + '-' + L.pad(d.getDate());
    }

    function ruDate(iso) { var p = iso.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; }

    function dayStart(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }

    L.isoDate = isoDate;
    L.ruDate = ruDate;
    L.dayStart = dayStart;

    function ensurePeriod() {
        if (!period) { period = { from: isoDate(Date.now() - 7 * DAY), to: isoDate(Date.now()) }; }
        return period;
    }

    /* Протоколы курсов за период (по дате протокола) */
    L.registryRows = function (courseIds, per) {
        var from = dayStart(per.from), to = dayStart(per.to) + DAY;
        return L.protocolList(courseIds).filter(function (p) { return p.date >= from && p.date < to; });
    };

    function registryRows() {
        return L.registryRows(myCourses().map(function (c) { return c.id; }), ensurePeriod());
    }

    /* Состояние протокола в реестре: «действует», «аннулирован», «аннулирован, переоформлен» */
    L.registryState = function (p) {
        if (p.state === 'valid') { return 'действует' + (p.replaces ? '<span class="cell-note">взамен № ' + esc(p.replaces) + '</span>' : ''); }
        if (p.state === 'annulled') { return '<strong>аннулирован</strong> ' + L.fmtDate(p.annul.at) + '<span class="cell-note">' + esc(p.annul.reason) + '</span>'; }
        return '<strong>аннулирован</strong> ' + L.fmtDate(p.annul.at) + '<span class="cell-note">переоформлен в № ' + esc(p.newNo) + '. ' + esc(p.annul.reason) + '</span>';
    };

    L.registryTable = function (list, base) {
        var rows = list.map(function (p) {
            var a = p.a, s = L.student(a.studentId), c = L.course(a.courseId), r = a.result;
            var href = base + '/protocol/' + a.id + (p.state === 'reissued' ? '/' + encodeURIComponent(p.no) : '');
            return '<tr' + (p.state !== 'valid' ? ' class="is-annulled"' : '') + '><th scope="row"><span class="cards-only">Протокол № </span><a class="text-link" href="' + href + '">' + esc(p.no) + '</a></th>' +
                '<td class="nowrap" data-label="Дата">' + L.fmtDate(p.date) + '</td><td data-label="Слушатель">' + esc(s.fio) + '</td><td data-label="Курс">' + esc(c.code) + '</td><td data-label="Попытка">' + a.number + '</td>' +
                '<td data-label="Оценка">' + L.fmtPct(r.percent) + ' %</td><td data-label="Итог">' + (r.passed ? 'сдано' : '<span class="is-fail">не сдано</span>') + '</td>' +
                '<td data-label="Состояние"><div>' + L.registryState(p) + '</div></td></tr>';
        }).join('');
        return '<div class="table-scroll"><table class="data-table wide-table registry cards-table"><thead><tr>' +
            '<th scope="col">№ протокола</th><th scope="col">Дата</th><th scope="col">Слушатель</th><th scope="col">Курс</th><th scope="col">Попытка</th><th scope="col">Оценка</th><th scope="col">Итог</th><th scope="col">Состояние</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    };

    L.periodForm = function (per, xlsxAction, disabled, extra) {
        return '<form class="period" id="periodForm">' +
            '<label><span>Период с</span><input type="date" id="periodFrom" value="' + per.from + '" max="' + per.to + '"></label>' +
            '<label><span>по</span><input type="date" id="periodTo" value="' + per.to + '" min="' + per.from + '"></label>' +
            (extra || '') +
            (xlsxAction ? '<button type="button" class="btn btn-primary" ' + xlsxAction + (disabled ? ' disabled' : '') + '>Скачать реестр в Excel</button>' : '') +
            '</form>';
    };

    L.routes.examiner.registry = function () {
        var per = ensurePeriod(), ex = examiner();
        L.setTitle('Реестр протоколов');
        var list = registryRows();
        var annulled = list.filter(function (p) { return p.state !== 'valid'; }).length;
        app.innerHTML = L.hero('Реестр протоколов', { sub: 'Экзаменатор: ' + ex.fio, tabs: tabs('registry'), wide: 'table' }) +
            '<section class="page-body page-body--portal"><div class="container container--wide">' +
            L.lead('Все протоколы за выбранный период. Откройте любой, чтобы распечатать, или скачайте весь список в Excel.') +
            L.periodForm(per, 'data-ex="xlsx"', !list.length) +
            '<p class="list-summary" aria-live="polite">Протоколов за период: <strong>' + list.length + '</strong>' + (annulled ? ', из них аннулировано: ' + annulled : '') + '.</p>' +
            (list.length ? L.registryTable(list, '#/examiner') : '<div class="page-stub"><p>За этот период протоколов нет. Выберите другие даты.</p></div>') +
            '<p class="table-note">Номер протокола даётся один раз. Аннулированный протокол остаётся в реестре; переоформленный получает новый номер, старый остаётся с причиной.</p>' +
            '</div></section>';
    };

    /* период общий для реестра экзаменатора и отчётов администратора */
    L.getPeriod = ensurePeriod;
    L.setPeriod = function (p) { period = p; };

    app.addEventListener('change', function (e) {
        if (e.target.id !== 'periodFrom' && e.target.id !== 'periodTo') { return; }
        var from = document.getElementById('periodFrom').value, to = document.getElementById('periodTo').value;
        if (!from || !to) { return; }
        if (from > to) { if (e.target.id === 'periodFrom') { to = from; } else { from = to; } }
        period = { from: from, to: to };
        var focusId = e.target.id;
        L.render();
        var el = document.getElementById(focusId);
        if (el) { el.focus(); }
    });

    /* Реестр в Excel: общий для экзаменатора и администратора */
    L.downloadRegistry = function (list, per) {
        var head = ['№ протокола', 'Дата', 'Время', 'Слушатель', 'Дата рождения', 'Курс', 'Программа', 'Попытка', 'Баллы', 'Максимум', 'Оценка, %', 'Итог', 'Состояние', 'Дата аннулирования', 'Причина аннулирования', 'Экзаменатор', 'Уходов со страницы', 'Вне страницы, с', 'Взамен / переоформлен в'];
        var rows = [head];
        list.forEach(function (p) {
            var a = p.a, s = L.student(a.studentId), c = L.course(a.courseId), r = a.result;
            var ex = L.byId(L.DATA.staff, a.examinerId || c.examinerId) || {};
            rows.push([
                p.no, L.fmtDate(p.date), L.fmtTime(p.date), s.fio, s.birth, c.code, c.title, a.number,
                Math.round(r.points * 100) / 100, r.max, Math.round(r.percent * 100) / 100, r.passed ? 'сдано' : 'не сдано',
                p.state === 'valid' ? 'действует' : (p.state === 'reissued' ? 'аннулирован, переоформлен' : 'аннулирован'),
                p.annul ? L.fmtDate(p.annul.at) : '', p.annul ? p.annul.reason : '', ex.fio || '',
                a.away ? a.away.count : 0, a.away ? Math.round(a.away.ms / 1000) : 0,
                p.state === 'reissued' ? 'переоформлен в № ' + p.newNo : (p.replaces ? 'взамен № ' + p.replaces : '')
            ]);
        });
        var blob = window.LMS_FILES.xlsx(rows, { sheet: 'Реестр протоколов', headerRows: 1, widths: [18, 12, 8, 32, 14, 11, 60, 9, 9, 10, 11, 11, 22, 14, 40, 30, 12, 12, 26] });
        window.LMS_FILES.download(blob, 'Реестр протоколов ' + ruDate(per.from) + '-' + ruDate(per.to) + '.xlsx');
        L.addLog('Реестр протоколов скачан за ' + ruDate(per.from) + '–' + ruDate(per.to) + ' (Excel)', null, null, { cat: 'reports' });
        L.save();
    };

    function downloadRegistry() { L.downloadRegistry(registryRows(), ensurePeriod()); }

    L.onResetExaminer = function () { period = null; };
})(window.LMS);
