/* Кабинет слушателя: страница курса (папки разделов: лекции, практические занятия, самопроверка),
   лекция, учебный тест (весь курс или один раздел). Практические занятия — js/practice.js. */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc;
    var CHECK = '<svg class="ico-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>';
    var openFolders = {};
    var posTimer = null;

    L.CHECK = CHECK;

    function key(courseId) { return L.state.studentId + '|' + courseId; }

    function readList(courseId) {
        var k = key(courseId);
        if (!L.state.lecturesRead[k]) { L.state.lecturesRead[k] = []; }
        return L.state.lecturesRead[k];
    }

    function isRead(courseId, lectureId) { return readList(courseId).indexOf(lectureId) >= 0; }

    function blocks(courseId, lectureId) { return ((window.LMS_LECTURES || {})[L.contentOf(courseId)] || {})[lectureId] || []; }

    /* файл с лекциями КМ 3000 большой и подгружается после запуска: когда пришёл — обновляем открытую страницу */
    L.onLectures = function () {
        if (L.state && /^#\/(course|lecture)\//.test(location.hash) && !L.modalOpen()) { var y = window.pageYOffset; L.render(); window.scrollTo(0, y); }
    };

    function minutes(courseId, lectureId) {
        var words = 0;
        blocks(courseId, lectureId).forEach(function (b) { words += b[1].split(/\s+/).length; });
        return Math.max(1, Math.round(words / 170));
    }

    function lectureNo(c, lectureId) {
        for (var i = 0; i < c.lectures.length; i++) { if (c.lectures[i].id === lectureId) { return i + 1; } }
        return 0;
    }

    L.lectureNo = lectureNo;

    function qWord(n) { return n + ' ' + L.plural(n, 'вопрос', 'вопроса', 'вопросов'); }

    /* ------------------------------------------------------------------ разделы курса и вопросы раздела */

    /* Вопросы банка, относящиеся к разделу лекций: по тому же разделу банка, а у загруженного банка — по порядку разделов */
    function sectionQuestions(c, lectureSectionId) {
        var bank = L.bank(c.id);
        var same = L.byId(bank.sections, lectureSectionId);
        var target = same ? same.id : null;
        if (!target) {
            var real = bank.sections.filter(function (s) { return !s.none; });
            if (real.length === c.lectureSections.length) {
                for (var i = 0; i < c.lectureSections.length; i++) { if (c.lectureSections[i].id === lectureSectionId) { target = real[i].id; } }
            }
        }
        return target ? bank.questions.filter(function (q) { return q.sectionId === target; }) : [];
    }

    L.sectionQuestions = sectionQuestions;

    function sectionLectures(c, sectionId) { return c.lectures.filter(function (l) { return l.section === sectionId; }); }

    function sectionRead(c, sectionId) {
        return sectionLectures(c, sectionId).every(function (l) { return isRead(c.id, l.id); });
    }

    L.sectionRead = sectionRead;

    function practiceOf(c) { return L.practiceList ? L.practiceList(c) : []; }

    /* Пункты раздела по порядку программы: лекции, после лекции — её практические занятия, в конце — самопроверка */
    function sectionItems(c, sec) {
        var items = [], pz = practiceOf(c);
        sectionLectures(c, sec.id).forEach(function (l) {
            items.push({ type: 'lecture', lecture: l });
            pz.forEach(function (p) { if (p.after === l.id) { items.push({ type: 'practice', practice: p }); } });
        });
        var hasTestPz = pz.some(function (p) { return p.section === sec.id && p.kind === 'test'; });
        if (!hasTestPz && sectionQuestions(c, sec.id).length) { items.push({ type: 'selfcheck', section: sec }); }
        return items;
    }

    /* Следующий пункт курса, который слушатель может сделать сам: непрочитанная лекция или занятие с заданием */
    function nextItem(c) {
        for (var s = 0; s < c.lectureSections.length; s++) {
            var items = sectionItems(c, c.lectureSections[s]);
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (it.type === 'lecture' && !isRead(c.id, it.lecture.id)) { return it; }
                if (it.type === 'practice') {
                    var ps = L.practiceState(L.state.studentId, c, it.practice);
                    if (it.practice.kind === 'report' && (ps.status === 'none' || ps.status === 'returned')) { return it; }
                    if (it.practice.kind === 'test' && ps.status !== 'done' && sectionQuestions(c, it.practice.section).length && sectionRead(c, it.practice.section)) { return it; }
                }
            }
        }
        return null;
    }

    function trKey(courseId, scope) { return key(courseId) + '|' + (scope || 'all'); }

    function training(courseId, scope) {
        var k = trKey(courseId, scope);
        if (!L.state.training[k]) { L.state.training[k] = { answers: {}, checked: {}, explain: {}, current: 0, done: false, last: null, best: 0 }; }
        return L.state.training[k];
    }

    L.trainingOf = function (studentId, courseId, scope) { return L.state.training[studentId + '|' + courseId + '|' + (scope || 'all')] || null; };

    /* ------------------------------------------------------------------ экран 2: курс */

    /* Причина, по которой экзамен пока закрыт */
    function closedReason(st, now) {
        if (st.state === 'lectures') { return '<p class="next-note">Экзамен откроется ' + L.lecturesLeft(st) + '.</p>'; }
        if (st.state === 'time') {
            return '<p class="next-note">Экзамен откроется ' + L.fmtDayAt(st.opensAt) + ', через <span data-until="' + st.opensAt + '">' + L.fmtLeft(st.opensAt - now) + '</span>.</p>';
        }
        if (st.state === 'noattempts') { return '<p class="next-note">Попытки закончились. Дополнительную попытку даёт экзаменатор.</p>'; }
        if (st.state === 'nobank') { return '<p class="next-note">Экзамен готовится: преподаватель загружает вопросы.</p>'; }
        return '';
    }

    /* Одна строка под заголовком курса: сколько изучено и что с экзаменом */
    function statusLine(st, now) {
        var c = st.course, pz = practiceOf(c);
        var text = 'Изучено ' + st.lecturesRead + ' из ' + st.lecturesTotal + ' ' + L.plural(st.lecturesTotal, 'лекции', 'лекций', 'лекций');
        if (pz.length) {
            var pc = L.practiceCounts(L.state.studentId, c);
            text += ', зачтено ' + pc.done + ' из ' + pc.total + ' ' + L.plural(pc.total, 'занятия', 'занятий', 'занятий');
        }
        var exam;
        if (st.state === 'inprogress') { exam = 'Идёт попытка ' + st.active.number + ' экзамена, осталось <span data-timer="' + st.active.deadlineAt + '">' + L.fmtTimer(st.active.deadlineAt - now) + '</span>'; }
        else if (st.state === 'noattempts') { exam = 'Попытки экзамена закончились, дополнительную даёт экзаменатор'; }
        else if (st.state === 'nobank') { exam = 'Экзамен готовится: преподаватель загружает вопросы'; }
        else if (st.state === 'passed') { exam = 'Экзамен сдан: ' + L.fmtPct(st.last.result.percent) + ' %'; }
        else { exam = 'Экзамен ' + L.examFact(st, now); }
        return '<p class="course-status">' + text + '. ' + exam + '.</p>';
    }

    function checkItem(done, text, note, kind) {
        return '<li class="' + (done ? 'is-done' : (kind ? 'is-optional' : 'is-todo')) + '">' +
            '<span class="checks__box">' + (done ? CHECK : '') + '</span>' +
            '<span><span class="visually-hidden">' + (done ? 'Выполнено: ' : (kind === 'info' ? 'Для сведения: ' : 'Не выполнено: ')) + '</span>' + text +
            (note ? '<span class="cell-note">' + note + '</span>' : '') + '</span></li>';
    }

    function unreadLinks(c, st) {
        var list = st.unread.slice(0, 4).map(function (n) {
            return '<a class="text-link" href="#/lecture/' + c.id + '/' + c.lectures[n - 1].id + '">лекция ' + n + '</a>';
        });
        return 'Осталось: ' + list.join(', ') + (st.unread.length > 4 ? ' и ещё ' + (st.unread.length - 4) : '');
    }

    /* Условия открытия экзамена с отметками — что выполнено и чего не хватает */
    function examChecks(st, now) {
        var c = st.course, allRead = st.unread.length === 0;
        var items = checkItem(allRead, 'Лекции: изучено ' + st.lecturesRead + ' из ' + st.lecturesTotal, allRead ? '' : unreadLinks(c, st));
        if (c.exam.delayHours > 0) {
            items += checkItem(st.timeOk, c.exam.delayHours + ' ч после записи на курс',
                st.timeOk ? 'прошло' : st.early ? 'ещё не прошло; экзамен открыт экзаменатором досрочно' : 'экзамен откроется ' + L.fmtDayAt(st.opensAt) + ', через <span data-until="' + st.opensAt + '">' + L.fmtLeft(st.opensAt - now) + '</span>');
        }
        if (practiceOf(c).length) {
            var pc = L.practiceCounts(L.state.studentId, c);
            items += checkItem(pc.done === pc.total, 'Практические занятия: зачтено ' + pc.done + ' из ' + pc.total,
                (pc.review ? 'на проверке: ' + pc.review + '. ' : '') + 'Учитывать ли занятия при открытии экзамена, решает центр', 'info');
        }
        return '<ul class="checks">' + items + '</ul>';
    }

    function lectureRow(c, l) {
        var read = isRead(c.id, l.id), n = lectureNo(c, l.id), lock = lockedBy(c, l.id);
        var title = '<span class="lec__title"><span class="lec__no">Лекция ' + n + '.</span> ' + esc(l.title) + '</span>';
        if (lock) {
            return '<li><span class="lec is-locked">' + L.stateIcon('lock', 'Закрыта') + title + '<span class="lec__side">после лекции ' + lectureNo(c, lock.id) + '</span></span></li>';
        }
        return '<li><a class="lec' + (read ? ' is-read' : '') + '" href="#/lecture/' + c.id + '/' + l.id + '">' +
            L.stateIcon(read ? 'done' : 'empty', read ? 'Изучена' : 'Не изучена') + title +
            '<span class="lec__side">' + (blocks(c.id, l.id).length ? '≈ ' + minutes(c.id, l.id) + ' мин' : '') + '</span></a></li>';
    }

    function practiceRow(c, p) {
        var ps = L.practiceState(L.state.studentId, c, p);
        var m = /^(Практическое занятие №\d+)\.?\s*(.*)$/.exec(p.text);
        var icon = { done: 'done', review: 'wait', returned: 'back', none: 'empty' }[ps.status];
        var label = L.PZ_STATUS[ps.status].charAt(0).toUpperCase() + L.PZ_STATUS[ps.status].slice(1);
        var side = ps.status === 'review' || ps.status === 'returned' ? '<b>' + L.PZ_STATUS[ps.status] + '</b>' : L.PZ_KIND[p.kind];
        return '<li><a class="lec lec--pz' + (ps.status === 'done' ? ' is-read' : '') + '" href="#/practice/' + c.id + '/' + p.id + '">' +
            L.stateIcon(icon, label) +
            '<span class="lec__title"><span class="lec__no">' + esc(m[1]) + (/^[А-ЯЁA-Z«]/.test(m[2]) ? '.' : '') + '</span> ' + esc(m[2]) + '</span>' +
            '<span class="lec__side">' + side + '</span></a></li>';
    }

    function selfcheckRow(c, sec) {
        var n = sectionQuestions(c, sec.id).length, tr = L.trainingOf(L.state.studentId, c.id, sec.id);
        var open = sectionRead(c, sec.id);
        var allRight = !!(tr && tr.last && tr.last.right === tr.last.total);
        var title = '<span class="lec__title"><span class="lec__no">Проверьте себя:</span> ' + qWord(n) + '</span>';
        if (!open) {
            return '<li><span class="lec lec--pz is-locked">' + L.stateIcon('lock', 'Закрыто') + title + '<span class="lec__side">после лекций раздела</span></span></li>';
        }
        return '<li><a class="lec lec--pz' + (allRight ? ' is-read' : '') + '" href="#/training/' + c.id + '/' + sec.id + '">' +
            L.stateIcon(allRight ? 'done' : 'empty', tr && tr.last ? 'Пройдено' : 'Не пройдено') + title +
            '<span class="lec__side">' + (tr && tr.last ? 'верно ' + tr.last.right + ' из ' + tr.last.total : 'без оценки') + '</span></a></li>';
    }

    /* Папки разделов. Закрыты, пока слушатель сам не открыл; открытая папка остаётся открытой, когда он вернётся со страницы лекции */
    function folders(c) {
        return c.lectureSections.map(function (sec, index) {
            var items = sectionItems(c, sec);
            var lectures = items.filter(function (i) { return i.type === 'lecture'; });
            var pzs = items.filter(function (i) { return i.type === 'practice'; });
            var read = lectures.filter(function (i) { return isRead(c.id, i.lecture.id); }).length;
            var pzDone = pzs.filter(function (i) { return L.practiceState(L.state.studentId, c, i.practice).status === 'done'; }).length;
            var k = c.id + '|' + sec.id;
            var open = openFolders[k] === true;
            var allDone = read === lectures.length && pzDone === pzs.length;
            return '<details class="folder" id="sec_' + esc(sec.id) + '" data-lfolder="' + esc(k) + '"' + (open ? ' open' : '') + '>' +
                '<summary><span class="folder__title">' + esc(L.sectionName(sec.title, index)) + '</span><span class="folder__count' + (allDone ? ' is-done' : '') + '">' + (allDone ? CHECK : '') +
                (pzs.length ? 'лекции ' + read + ' из ' + lectures.length + ', занятия ' + pzDone + ' из ' + pzs.length : 'изучено ' + read + ' из ' + lectures.length) + '</span></summary>' +
                '<ul class="lec-list">' + items.map(function (it) {
                    return it.type === 'lecture' ? lectureRow(c, it.lecture) : (it.type === 'practice' ? practiceRow(c, it.practice) : selfcheckRow(c, it.section));
                }).join('') + '</ul></details>';
        }).join('');
    }

    function trainingCard(c, st) {
        var tr = L.trainingOf(L.state.studentId, c.id);
        var have = L.courseQuestions(c.id).length;
        var html = '<div class="form-card unit"><p>Тренировка перед экзаменом: все вопросы курса, без оценки, попыток сколько угодно. После каждого ответа — верный ответ и пояснение.</p>';
        if (!have) { html += '<p class="next-note">Учебный тест появится, когда преподаватель загрузит вопросы.</p>'; }
        else if (st.unread.length) { html += '<p class="next-note">Откроется ' + L.lecturesLeft(st) + '.</p>'; }
        else {
            html += (tr && tr.last ? '<p class="next-note">Прошлый результат: верно ' + tr.last.right + ' из ' + tr.last.total + ', ' + L.fmtDateTime(tr.last.at) + '.</p>' : '') +
                '<p class="unit__actions"><a class="btn btn-secondary" href="#/training/' + c.id + '">' + (tr && !tr.done && Object.keys(tr.checked).length ? 'Продолжить учебный тест' : 'Открыть учебный тест') + '</a></p>';
        }
        return html + '</div>';
    }

    function examCard(c, st, now) {
        var cfg = st.cfg, per = st.counts.sections.filter(function (s) { return s.take > 0; }).map(function (s) { return s.take; });
        var html = '<div class="form-card unit" id="courseExam">';
        if (st.questions) {
            html += '<dl class="facts facts--wide">' +
                '<div><dt>Вопросов</dt><dd>' + st.questions + (per.length > 1 ? ', по разделам: ' + per.join(' + ') : '') + '</dd></div>' +
                '<div><dt>Время</dt><dd>' + cfg.minutes + ' мин.</dd></div>' +
                '<div><dt>Попытки</dt><dd>осталось ' + st.attemptsLeft + ' из ' + st.attemptsAllowed + '</dd></div>' +
                '<div><dt>Зачёт</dt><dd>от ' + cfg.passPercent + ' %</dd></div>' +
                '</dl>';
        }
        html += '<h3 class="unit__sub">Когда открывается экзамен</h3>' +
            '<p class="unit__open">Сам, без заявок: когда изучены все лекции' + (c.exam.delayHours ? ' и прошло ' + c.exam.delayHours + ' ч после записи на курс' : '') + '.</p>' +
            examChecks(st, now);
        if (st.state === 'open') {
            html += '<p class="next-open">' + CHECK + '<span>' + (st.early ? 'Экзамен открыт экзаменатором досрочно, ' + L.fmtDate(st.early.at) : 'Экзамен открыт: условия выполнены') + '.' +
                (st.last ? ' Прошлая попытка: не сдано, ' + L.fmtPct(st.last.result.percent) + ' %.' : '') + '</span></p>';
        } else if (st.state === 'passed') {
            html += '<p class="next-open">' + CHECK + '<span>Экзамен сдан: ' + L.fmtPct(st.last.result.percent) + ' %, ' + L.fmtDate(st.last.finishedAt) + '.</span></p>';
        } else if (st.state === 'inprogress') {
            html += '<p class="next-note">Идёт попытка ' + st.active.number + ', осталось <span data-timer="' + st.active.deadlineAt + '">' + L.fmtTimer(st.active.deadlineAt - now) + '</span>.</p>';
        } else {
            html += closedReason(st, now);
        }
        if (st.state === 'open' || st.state === 'inprogress' || st.state === 'passed') { html += '<div class="unit__actions">' + L.examAction(st, now) + '</div>'; }
        if (st.last && st.state !== 'passed') { html += '<p class="next-note"><a class="text-link" href="#/protocol/' + st.last.id + '">Протокол прошлой попытки</a></p>'; }
        if (L.bankDemoNote(c)) { html += '<p class="bank-note">' + esc(L.bankDemoNote(c)) + '</p>'; }
        return html + '</div>';
    }

    L.routes.student.course = function (p) {
        var c = L.course(p[0]);
        if (!c || !L.canStudy(L.state.studentId, c.id)) { location.hash = '#/courses'; return; }
        var now = Date.now(), st = L.examStatus(L.state.studentId, c.id, now);
        /* адрес вида #/course/km3000/r2 открывает папку раздела — так ведут ссылки «повторить лекции раздела» */
        var jumpTo = p[1] && L.byId(c.lectureSections, p[1]) ? p[1] : null;
        if (jumpTo) { openFolders[c.id + '|' + jumpTo] = true; }
        L.setTitle(c.code);
        app.innerHTML = L.hero(c.code, { sub: c.title, crumbs: [{ text: 'Мои курсы', href: '#/courses' }, { text: c.code }] }) +
            '<section class="page-body page-body--portal"><div class="container"><div class="course-main">' +
            statusLine(st, now) +
            '<h2 class="block-title block-title--first">Разделы курса</h2>' + folders(c) +
            '<h2 class="block-title">Учебный тест</h2>' + trainingCard(c, st) +
            '<h2 class="block-title">Экзамен</h2>' + examCard(c, st, now) +
            '</div></div></section>';
        if (jumpTo) {
            var el = document.getElementById('sec_' + jumpTo);
            if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'start' }); }
        }
    };

    app.addEventListener('toggle', function (e) {
        var d = e.target;
        if (d.getAttribute && d.getAttribute('data-lfolder')) { openFolders[d.getAttribute('data-lfolder')] = d.open; }
    }, true);

    /* ------------------------------------------------------------------ лекция */

    /* Короткая лекция, которая целиком видна на экране, не отмечается в ту же секунду, как открылась */
    var STAY_MS = 5000;
    var NBSP = ' ';
    /* Страница должна постоять на месте, прежде чем низ лекции засчитается: см. lectureStep */
    var STILL_MS = 800;
    var track = { key: null, last: 0, unsaved: 0, movedAt: 0 };
    /* какая лекция сейчас на экране: undefined — страницу только что загрузили, null — слушатель перешёл на другой экран */
    var shownKey;
    window.addEventListener('hashchange', function () { shownKey = null; });

    /* Настройки лекций — у преподавателя, вкладка «Экзамен». У курса, сохранённого до появления настроек, их нет: действуют значения по умолчанию */
    function minMs(c) { return (parseInt(L.cfg(c.id).lectureMinutes, 10) || 0) * L.MIN; }

    /* Порядок «строго по порядку»: лекция закрыта, пока не изучена предыдущая; изученная остаётся открытой.
       Возвращает лекцию, после которой откроется эта, или null, если лекция открыта */
    function lockedBy(c, lectureId) {
        if (L.cfg(c.id).lectureOrder !== 'strict' || isRead(c.id, lectureId)) { return null; }
        var i = lectureNo(c, lectureId) - 1;
        return i > 0 && !isRead(c.id, c.lectures[i - 1].id) ? c.lectures[i - 1] : null;
    }

    /* Что известно о чтении лекции: сколько времени слушатель провёл на странице и долистал ли текст до конца */
    function seen(k, create) {
        if (!L.state.lectureSeen) { L.state.lectureSeen = {}; }
        if (!L.state.lectureSeen[k] && create) { L.state.lectureSeen[k] = { ms: 0, end: false }; }
        return L.state.lectureSeen[k] || { ms: 0, end: false };
    }

    /* «не меньше 5 минут» */
    function minWord(ms) {
        var m = Math.round(ms / L.MIN);
        return m + NBSP + L.plural(m, 'минуты', 'минут', 'минут');
    }

    /* «через 3 минуты», «через 40 секунд» */
    function inTime(ms) {
        if (ms >= L.MIN) {
            var m = Math.ceil(ms / L.MIN);
            return m + NBSP + L.plural(m, 'минуту', 'минуты', 'минут');
        }
        var s = Math.max(1, Math.ceil(ms / 1000));
        return s + NBSP + L.plural(s, 'секунду', 'секунды', 'секунд');
    }

    /* Строка под заголовком: как лекция станет изученной */
    function ruleText(c) {
        var min = minMs(c);
        return 'Лекция отметится изученной сама, когда вы дочитаете её до конца' + (min ? ' и проведёте на ней не меньше ' + minWord(min) : '') + '.';
    }

    /* Строка внизу лекции: чего не хватает, чтобы она отметилась */
    function waitText(c, sn) {
        var min = minMs(c);
        var need = min ? 'преподаватель задал на неё не меньше ' + minWord(min) : '';
        if (!sn.end) { return 'Дочитайте лекцию до конца.' + (need ? ' П' + need.slice(1) + '.' : ''); }
        return 'Лекция отметится изученной через ' + inTime(Math.max(min, STAY_MS) - sn.ms) + (need ? ': ' + need : '') + '.';
    }

    /* Бледная подпись по диагонали поверх текста: чей это экземпляр и когда открыт (ФИО и под ним дата).
       Плитка повторяется на всю высоту лекции; на телефоне ФИО помещается в колонку целиком */
    function markStyle(name, date) {
        var len = Math.max(name.length, date.length) * 8.4;
        var w = Math.max(220, Math.round(len * 0.91) + 70), h = Math.round(len * 0.41) + 80;
        function label(x, y) {
            return '<g transform="rotate(-24 ' + x + ' ' + y + ')"><text x="' + x + '" y="' + (y - 4) + '">' + esc(name) + '</text>' +
                '<text x="' + x + '" y="' + (y + 15) + '">' + esc(date) + '</text></g>';
        }
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + (h * 2) + '">' +
            '<g font-family="Inter, Segoe UI, Arial, sans-serif" font-size="15" text-anchor="middle" fill="#0A2440" fill-opacity="0.12">' +
            label(w / 2, h / 2) + label(0, h * 1.5) + label(w, h * 1.5) + '</g></svg>';
        var data = encodeURIComponent(svg).replace(/[!'()*]/g, function (ch) { return '%' + ch.charCodeAt(0).toString(16).toUpperCase(); });
        return 'background-image:url(&quot;data:image/svg+xml,' + data + '&quot;) !important';
    }

    function markRead(c, lectureId, how) {
        if (isRead(c.id, lectureId)) { return false; }
        var before = L.examStatus(L.state.studentId, c.id, Date.now()).state;
        readList(c.id).push(lectureId);
        L.state.readHow[key(c.id) + '|' + lectureId] = how;
        var after = L.examStatus(L.state.studentId, c.id, Date.now());
        if (before !== 'open' && after.state === 'open') {
            L.addLog('Экзамен ' + c.code + ' открыт автоматически: ' + L.shortFio(L.student(L.state.studentId).fio) + ' — все лекции изучены' +
                (c.exam.delayHours ? ', с записи на курс прошло ' + c.exam.delayHours + ' ч' : ''), null, 'Система', { cat: 'exam', course: c.id });
        }
        L.save();
        return true;
    }

    function afterRead(c, l, st, now) {
        var next = nextItem(c);
        if (next && next.type === 'lecture') {
            return '<p class="lecture__next">Дальше: <a class="text-link" href="#/lecture/' + c.id + '/' + next.lecture.id + '">лекция ' + lectureNo(c, next.lecture.id) + '. ' + esc(next.lecture.title) + '</a></p>';
        }
        if (next && next.type === 'practice' && st.unread.length) {
            return '<p class="lecture__next">Дальше: <a class="text-link" href="#/practice/' + c.id + '/' + next.practice.id + '">практическое занятие №' + next.practice.n + '</a></p>';
        }
        if (st.unread.length) { return '<p class="lecture__next"><a class="text-link" href="#/course/' + c.id + '">К разделам курса</a></p>'; }
        var html = '<div class="notice"><p><strong>Все лекции курса изучены.</strong> ';
        if (st.state === 'open') { html += 'Экзамен открыт: условия курса выполнены.'; }
        else if (st.state === 'time') { html += 'Экзамен откроется ' + L.fmtDayAt(st.opensAt) + ', через <span data-until="' + st.opensAt + '">' + L.fmtLeft(st.opensAt - now) + '</span>.'; }
        else if (st.state === 'nobank') { html += 'Экзамен готовится: преподаватель загружает вопросы.'; }
        html += '</p></div><p class="lecture__actions">' +
            '<a class="btn btn-secondary btn-home" href="#/courses">' + L.HOME_ICON + '<span>Мои курсы</span></a>' +
            '<a class="btn btn-secondary" href="#/course/' + c.id + '">К разделам курса</a>' +
            (L.courseQuestions(c.id).length ? '<a class="btn btn-secondary" href="#/training/' + c.id + '">Открыть учебный тест</a>' : '') +
            (st.state === 'open' ? '<a class="btn btn-secondary" href="#/exam/' + c.id + '">Перейти к экзамену</a>' : '') + '</p>';
        return html;
    }

    L.routes.student.lecture = function (p) {
        var c = L.course(p[0]), l = c ? L.byId(c.lectures, p[1]) : null;
        if (!c || !l || !L.canStudy(L.state.studentId, c.id)) { location.hash = '#/courses'; return; }
        var now = Date.now(), n = lectureNo(c, l.id), list = blocks(c.id, l.id);
        var sec = L.byId(c.lectureSections, l.section);
        var secSpan = sec ? '<span>' + esc(L.sectionName(sec.title, c.lectureSections.indexOf(sec))) + '</span>' : '';
        var top = L.hero(c.code + '. Лекция ' + n, { crumbs: [{ text: 'Мои курсы', href: '#/courses' }, { text: c.code, href: '#/course/' + c.id }, { text: 'Лекция ' + n }] }) +
            '<section class="page-body page-body--portal"><div class="container">';
        /* вернётся к разделам — папка этой лекции будет открыта */
        openFolders[c.id + '|' + l.section] = true;
        L.setTitle('Лекция ' + n + '. ' + c.code);

        /* порядок «строго по порядку»: закрытая лекция говорит, после какой откроется, и ведёт к той, что открыта сейчас */
        var lock = lockedBy(c, l.id);
        if (lock) {
            var first = c.lectures.filter(function (x) { return !isRead(c.id, x.id); })[0];
            app.innerHTML = top + '<article class="lecture">' +
                '<h2 class="lecture__title">' + esc(l.title) + '</h2>' +
                '<p class="lecture__meta">' + secSpan + '<span>закрыта</span></p>' +
                '<div class="exam-wait lecture__locked"><p class="exam-wait__when">Лекция откроется после лекции ' + lectureNo(c, lock.id) + '</p>' +
                '<p class="exam-wait__left">Лекции этого курса изучают по порядку</p></div>' +
                '<p class="lecture__next">Дальше: <a class="text-link" href="#/lecture/' + c.id + '/' + first.id + '">лекция ' + lectureNo(c, first.id) + '. ' + esc(first.title) + '</a></p>' +
                '<p class="lecture__next"><a class="text-link" href="#/course/' + c.id + '">К разделам курса</a></p>' +
                '</article></div></section>';
            return;
        }

        var st = L.examStatus(L.state.studentId, c.id, now);
        var read = isRead(c.id, l.id);
        var posKey = key(c.id) + '|' + l.id, pos = L.state.lecturePos[posKey] || 0;
        if (L.state.lastLecture[key(c.id)] !== l.id) { L.state.lastLecture[key(c.id)] = l.id; L.save(); }

        var heads = [], body = '', inList = false, h = 0;
        list.forEach(function (b) {
            if (b[0] === 'li') { if (!inList) { body += '<ul>'; inList = true; } body += '<li>' + esc(b[1]) + '</li>'; return; }
            if (inList) { body += '</ul>'; inList = false; }
            if (b[0] === 'h') { h++; heads.push(b[1]); body += '<h3 id="lh' + h + '">' + esc(b[1]) + '</h3>'; }
            else { body += '<p>' + esc(b[1]) + '</p>'; }
        });
        if (inList) { body += '</ul>'; }
        var mark = '<div class="lecture__mark" aria-hidden="true" style="' + markStyle(L.student(L.state.studentId).fio, L.fmtDate(now)) + '"></div>';

        /* data-track — лекция ещё не изучена и её текст на странице: за ней следит lectureStep */
        app.innerHTML = top +
            '<article class="lecture lecture--guard" data-lecture="' + esc(posKey) + '"' +
            (!read && list.length ? ' data-track data-course="' + esc(c.id) + '" data-lecture-id="' + esc(l.id) + '"' : '') + '>' +
            '<p class="lecture__noprint">Печать лекции недоступна. Материалы курса открываются только на сайте учебного центра.</p>' +
            '<h2 class="lecture__title">' + esc(l.title) + '</h2>' +
            '<p class="lecture__meta">' + secSpan + '<span>≈ ' + minutes(c.id, l.id) + ' мин чтения</span>' +
            '<span class="lecture__status' + (read ? ' is-read' : '') + '">' + (read ? CHECK + 'изучена' : 'не изучена') + '</span></p>' +
            '<p class="lecture__note">Материалы курса открываются только на сайте центра: скачать и распечатать лекцию нельзя.' + (read ? '' : ' ' + ruleText(c)) + '</p>' +
            (!read && pos > 0.08 && pos < 0.95 ? '<p class="lecture__resume"><span>Вы остановились на этой лекции.</span> <button type="button" class="btn-small" data-lec="resume">Продолжить с того же места</button></p>' : '') +
            (heads.length > 1 ? '<nav class="lecture-toc" aria-label="Содержание лекции"><p>Содержание</p><ol>' + heads.map(function (t, i) {
                return '<li><button type="button" data-lec="jump" data-target="lh' + (i + 1) + '">' + esc(t) + '</button></li>';
            }).join('') + '</ol></nav>' : '') +
            '<div class="lecture__text">' + (list.length ? body + mark : '<p>Текст лекции загружается…</p>') + '</div>' +
            '<div class="lecture__done">' +
            (read ? '<p class="lecture__read">' + CHECK + '<span>Лекция изучена</span></p>'
                : '<p class="lecture__wait">' + waitText(c, seen(posKey)) + '</p>') +
            '</div>' +
            (read ? afterRead(c, l, st, now) : '') +
            '</article></div></section>';
        /* Лекцию открыли с другого экрана (или сменили слушателя): начинаем с её начала сразу, без плавной прокрутки.
           Иначе окно ещё стоит там, где было на прошлой странице, и низ новой лекции засчитался бы сам.
           После перезагрузки страницы место, где слушатель читал, остаётся как было */
        if (shownKey !== posKey) {
            if (shownKey !== undefined) {
                try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
            }
            shownKey = posKey;
        }
    };

    function articleMetrics() {
        var art = app.querySelector('.lecture[data-lecture]');
        if (!art) { return null; }
        var rect = art.getBoundingClientRect();
        var total = rect.height - window.innerHeight;
        return { art: art, top: rect.top + window.pageYOffset, total: total };
    }

    /* Низ текста лекции уже в окне (или выше него): слушатель долистал до конца. Для лекции, которая целиком помещается на экран, это верно сразу */
    function endReached(art) {
        var vh = window.innerHeight || document.documentElement.clientHeight;
        if (art.querySelector('.lecture__done').getBoundingClientRect().top <= vh) { return true; }
        return window.pageYOffset + vh >= document.documentElement.scrollHeight - 2;
    }

    /* Лекция отметилась сама: перерисовываем страницу, оставляя перед глазами то же место, и коротко подтверждаем */
    function finishLecture(art, c, lectureId, k) {
        var y = art.querySelector('.lecture__done').getBoundingClientRect().top;
        delete L.state.lecturePos[k];
        delete L.state.lectureSeen[k];
        track.unsaved = 0;
        if (!markRead(c, lectureId, 'auto')) { L.save(); }
        L.render();
        var done = app.querySelector('.lecture__done');
        if (done) { window.scrollBy(0, done.getBoundingClientRect().top - y); }
        var left = L.examStatus(L.state.studentId, c.id, Date.now()).unread.length;
        L.toast('<strong>Лекция ' + lectureNo(c, lectureId) + ' изучена.</strong>' + (left ? '' : ' Все лекции курса изучены.'));
    }

    /* Раз в секунду и при прокрутке: считаем время на открытой лекции и смотрим, долистал ли слушатель до конца.
       Оба условия выполнены — лекция отмечается изученной без кнопки */
    function lectureStep() {
        var art = app.querySelector('.lecture[data-track]');
        if (!art) {
            if (track.unsaved) { track.unsaved = 0; L.save(); }
            track.key = null;
            return;
        }
        var k = art.getAttribute('data-lecture'), c = L.course(art.getAttribute('data-course'));
        if (!c) { return; }
        var now = Date.now(), sn = seen(k, true);
        if (track.key !== k) { track.key = k; track.last = now; track.movedAt = now; }
        /* время идёт, пока страница на экране: свёрнутое окно, другая вкладка и сон компьютера не считаются */
        var add = document.hidden ? 0 : Math.max(0, Math.min(now - track.last, 2000));
        track.last = now;
        sn.ms += add;
        track.unsaved += add;
        /* низ засчитывается, когда страница стоит на месте: при переходе с прокрученной страницы окно ещё плавно
           возвращается наверх, и низ новой лекции на миг оказывается в окне сам */
        var endNow = !sn.end && !document.hidden && now - track.movedAt >= STILL_MS && endReached(art);
        if (endNow) { sn.end = true; }
        if (sn.end && sn.ms >= Math.max(minMs(c), STAY_MS) && !L.modalOpen()) {
            finishLecture(art, c, art.getAttribute('data-lecture-id'), k);
            return;
        }
        var wait = art.querySelector('.lecture__wait'), text = waitText(c, sn);
        if (wait && wait.textContent !== text) { wait.textContent = text; }
        if (endNow || track.unsaved >= 10000) { track.unsaved = 0; L.save(); }
    }

    setInterval(lectureStep, 1000);
    window.addEventListener('pagehide', function () { if (track.unsaved) { track.unsaved = 0; L.save(); } });

    window.addEventListener('scroll', function () {
        track.movedAt = Date.now();
        if (posTimer) { return; }
        posTimer = setTimeout(function () {
            posTimer = null;
            lectureStep();
            var m = articleMetrics();
            if (!m || m.total <= 200) { return; }
            var pos = Math.max(0, Math.min(1, (window.pageYOffset - m.top) / m.total));
            var k = m.art.getAttribute('data-lecture');
            if (Math.abs((L.state.lecturePos[k] || 0) - pos) > 0.02) { L.state.lecturePos[k] = Math.round(pos * 1000) / 1000; L.save(); }
        }, 700);
    }, { passive: true });

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-lec]');
        if (!el) { return; }
        var action = el.getAttribute('data-lec'), m;
        if (action === 'jump') {
            var target = document.getElementById(el.getAttribute('data-target'));
            if (target) { target.scrollIntoView({ block: 'start' }); target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
        } else if (action === 'resume') {
            m = articleMetrics();
            if (m) { window.scrollTo(0, m.top + (L.state.lecturePos[m.art.getAttribute('data-lecture')] || 0) * m.total); }
            el.parentNode.hidden = true;
        }
    });

    /* Материалы курса открываются только на сайте: текст лекции нельзя выделить, скопировать и перетащить, у него нет меню «Сохранить» */
    ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach(function (type) {
        app.addEventListener(type, function (e) {
            var t = e.target && e.target.nodeType === 1 ? e.target : (e.target ? e.target.parentNode : null);
            if (t && t.closest && t.closest('.lecture--guard .lecture__text')) { e.preventDefault(); return; }
            /* выделение начато выше текста (с заголовка) и захватывает лекцию — копирование тоже закрыто */
            var text = type === 'copy' || type === 'cut' ? app.querySelector('.lecture--guard .lecture__text') : null;
            var sel = text && window.getSelection ? window.getSelection() : null;
            if (sel && sel.rangeCount && !sel.isCollapsed && sel.containsNode(text, true)) { e.preventDefault(); }
        });
    });

    /* Ctrl+S и Ctrl+P на странице лекции: вместо сохранения и печати — короткое объяснение. Печать из меню браузера закрыта в css (@media print) */
    document.addEventListener('keydown', function (e) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || !app.querySelector('.lecture--guard')) { return; }
        if (e.code === 'KeyS' || e.code === 'KeyP') {
            e.preventDefault();
            L.toast('Лекция открывается только на сайте центра: сохранить и распечатать её нельзя.');
        }
    });

    /* ------------------------------------------------------------------ учебный тест: весь курс или один раздел */

    function verdictOf(pts) { return pts >= 1 - 1e-9 ? 'right' : (pts > 0 ? 'part' : 'wrong'); }
    var VERDICT = { right: 'Верно', part: 'Частично верно', wrong: 'Неверно' };

    function trNavClass(tr, qs, i) {
        var q = qs[i], v = tr.checked[q.id] !== undefined ? verdictOf(tr.checked[q.id]) : null;
        return 'q-nav__btn' + (v === 'right' ? ' is-right' : '') + (v === 'part' ? ' is-part' : '') + (v === 'wrong' ? ' is-wrong' : '') + (i === tr.current ? ' is-current' : '');
    }

    /* Раздел лекций, к которому относится раздел банка: тот же раздел, а у загруженного банка — по порядку разделов */
    function lectureSectionOf(c, bankSectionId) {
        var bank = L.bank(c.id), real = bank.sections.filter(function (s) { return !s.none; });
        var secId = bankSectionId, k;
        if (!L.byId(c.lectureSections, secId) && real.length === c.lectureSections.length) {
            for (k = 0; k < real.length; k++) { if (real[k].id === bankSectionId) { secId = c.lectureSections[k].id; } }
        }
        for (k = 0; k < c.lectureSections.length; k++) { if (c.lectureSections[k].id === secId) { return { sec: c.lectureSections[k], index: k }; } }
        return null;
    }

    /* Что повторить по разделу: одна лекция — ссылка на неё, несколько — на папку раздела */
    function repeatLink(c, bankSectionId) {
        var hit = lectureSectionOf(c, bankSectionId);
        if (!hit) { return ''; }
        var list = sectionLectures(c, hit.sec.id);
        if (!list.length) { return ''; }
        if (list.length === 1) {
            return '<a class="text-link" href="#/lecture/' + c.id + '/' + list[0].id + '">Лекция ' + lectureNo(c, list[0].id) + '. ' + esc(list[0].title) + '</a>';
        }
        return '<a class="text-link" href="#/course/' + c.id + '/' + hit.sec.id + '">лекции раздела ' + (hit.index + 1) + '</a>';
    }

    function passNeed(c) { return L.cfg(c.id).sectionPassPercent || 100; }

    L.sectionPassNeed = passNeed;

    /* Что это за тест: учебный тест курса, самопроверка раздела или практическое занятие — промежуточная аттестация */
    function trainingInfo(c, scope) {
        if (!scope) { return { title: 'Учебный тест', questions: L.courseQuestions(c.id), back: '#/course/' + c.id }; }
        var sec = L.byId(c.lectureSections, scope);
        if (!sec) { return null; }
        var pz = practiceOf(c).filter(function (p) { return p.section === scope && p.kind === 'test'; })[0] || null;
        return {
            title: pz ? 'Практическое занятие №' + pz.n : 'Проверьте себя',
            section: sec,
            practice: pz,
            questions: sectionQuestions(c, scope),
            back: pz ? '#/practice/' + c.id + '/' + pz.id : '#/course/' + c.id
        };
    }

    function trainingSummary(c, tr, qs) {
        var right = 0, part = 0, wrong = 0, none = 0;
        qs.forEach(function (q) {
            var p = tr.checked[q.id];
            if (p === undefined) { none++; }
            else if (verdictOf(p) === 'right') { right++; }
            else if (verdictOf(p) === 'part') { part++; }
            else { wrong++; }
        });
        var bank = L.bank(c.id), sections = [];
        bank.sections.forEach(function (sec, index) {
            var list = qs.filter(function (q) { return q.sectionId === sec.id; });
            if (!list.length) { return; }
            sections.push({
                id: sec.id,
                title: L.sectionName(sec.title, index),
                count: list.length,
                right: list.filter(function (q) { return tr.checked[q.id] !== undefined && verdictOf(tr.checked[q.id]) === 'right'; }).length
            });
        });
        return { right: right, part: part, wrong: wrong, none: none, sections: sections };
    }

    function trainingCrumbs(c, info) {
        return [{ text: 'Мои курсы', href: '#/courses' }, { text: c.code, href: '#/course/' + c.id }, { text: info.title }];
    }

    function trainingResult(c, tr, qs, info, scope) {
        var s = trainingSummary(c, tr, qs);
        L.setTitle(c.code + '. ' + info.title + ': итог');
        var percent = qs.length ? s.right / qs.length * 100 : 0, need = passNeed(c);
        var pzNote = '';
        if (info.practice) {
            pzNote = percent >= need ? '<div class="notice"><p><strong>Занятие зачтено:</strong> результат ' + L.fmtPct(percent) + ' %.</p></div>'
                : '<div class="notice notice--warn"><p><strong>Результат ' + L.fmtPct(percent) + ' %.</strong> Для зачёта нужно ' + (need >= 100 ? '100' : 'не меньше ' + need) + ' %. Пройдите тест ещё раз: число попыток не ограничено.</p></div>';
        }
        var rest = [];
        if (s.part) { rest.push('частично верно — ' + s.part); }
        if (s.wrong) { rest.push('неверно — ' + s.wrong); }
        if (s.none) { rest.push('без ответа — ' + s.none); }
        var restLine = rest.join(', ');
        var rows = s.sections.map(function (x) {
            var all = x.right === x.count, link = all ? '' : repeatLink(c, x.id);
            return '<li class="sec-result' + (all ? ' is-done' : '') + '">' +
                '<p class="sec-result__title">' + esc(x.title) + '</p>' +
                '<p class="sec-result__score"><b>' + x.right + ' из ' + x.count + '</b><span class="visually-hidden"> верных ответов</span></p>' +
                '<p class="sec-result__repeat">' + (all ? CHECK + '<span>Все ответы верные</span>' : (link ? 'Повторить: ' + link : 'Есть ошибки')) + '</p></li>';
        }).join('');
        app.innerHTML = L.hero(c.code + '. ' + info.title, { crumbs: trainingCrumbs(c, info) }) +
            '<section class="page-body page-body--portal"><div class="container"><div class="result">' +
            '<p class="result-verdict">Верно ' + s.right + ' из ' + qs.length + '</p>' +
            (restLine ? '<p class="result-sub">' + restLine.charAt(0).toUpperCase() + restLine.slice(1) + '.</p>' : '<p class="result-sub">Все ответы верные.</p>') + pzNote +
            (s.sections.length > 1 ? '<h2 class="block-title">Результат по разделам</h2>' +
                '<ul class="sec-results"><li class="sec-results__head" aria-hidden="true"><span>Раздел</span><span>Верно</span><span>Что повторить</span></li>' + rows + '</ul>' : '') +
            (s.sections.length === 1 && s.right < qs.length && repeatLink(c, s.sections[0].id) ? '<p class="result-repeat">Повторить: ' + repeatLink(c, s.sections[0].id) + '</p>' : '') +
            (info.practice ? '' : '<p class="table-note">' + (scope ? 'Самопроверка' : 'Учебный тест') + ' — тренировка: на экзамен не влияет, протокол не составляется.</p>') +
            '<p class="result__actions"><button type="button" class="btn btn-primary" data-tr="restart" data-course="' + c.id + '" data-scope="' + esc(scope || '') + '">Пройти ещё раз</button> ' +
            '<a class="btn btn-secondary" href="' + info.back + '">' + (info.practice ? 'К занятию' : 'К разделам курса') + '</a></p>' +
            '</div></div></section>';
    }

    L.routes.student.training = function (p) {
        var c = L.course(p[0]), scope = p[1] || '';
        if (!c || !L.canStudy(L.state.studentId, c.id)) { location.hash = '#/courses'; return; }
        var st = L.examStatus(L.state.studentId, c.id, Date.now());
        var info = trainingInfo(c, scope);
        if (!info) { location.hash = '#/course/' + c.id; return; }
        var qs = info.questions;
        var ready = scope ? sectionRead(c, scope) : !st.unread.length;
        if (!qs.length || !ready) { location.hash = info.back; return; }
        var tr = training(c.id, scope);
        /* банк мог смениться: номер вопроса не должен выходить за список */
        if (tr.current >= qs.length) { tr.current = 0; }
        if (tr.done) { trainingResult(c, tr, qs, info, scope); return; }
        var i = tr.current, q = qs[i], ans = tr.answers[q.id];
        var checked = tr.checked[q.id] !== undefined, v = checked ? verdictOf(tr.checked[q.id]) : null;
        L.setTitle(info.title + '. Вопрос ' + (i + 1) + ' из ' + qs.length + '. ' + c.code);

        var nav = qs.map(function (x, k) {
            var vk = tr.checked[x.id] !== undefined ? VERDICT[verdictOf(tr.checked[x.id])].toLowerCase() : 'не проверен';
            return '<li><button type="button" class="' + trNavClass(tr, qs, k) + '" data-tr="goto" data-index="' + k + '" aria-label="Вопрос ' + (k + 1) + ': ' + vk + '"' +
                (k === i ? ' aria-current="true"' : '') + '><span>' + (k + 1) + '</span></button></li>';
        }).join('');
        var doneCount = qs.filter(function (x) { return tr.checked[x.id] !== undefined; }).length;
        var rightCount = qs.filter(function (x) { return tr.checked[x.id] !== undefined && verdictOf(tr.checked[x.id]) === 'right'; }).length;

        /* показывать ли верный ответ после проверки — настройка преподавателя (вкладка «Учебный тест») */
        var feedback = '', showRight = L.cfg(c.id).trainingShowRight !== false;
        if (checked) {
            /* после проверки верный ответ и пояснение видны сразу; кнопка «Пояснение» сворачивает и разворачивает текст */
            var repeat = repeatLink(c, q.sectionId), shown = tr.explain[q.id] !== false;
            feedback = '<div class="q-feedback is-' + v + '" role="status">' +
                '<p class="q-feedback__verdict">' + (v === 'right' ? CHECK : '<span class="ico-cross" aria-hidden="true">×</span>') + VERDICT[v] + '</p>' +
                (v !== 'right' && showRight ? '<p class="q-feedback__right"><b>Верный ответ:</b> ' + esc(L.correctText(q)) + '</p>' : '') +
                (q.explain ? '<button type="button" class="btn-small" data-tr="explain" aria-expanded="' + (shown ? 'true' : 'false') + '" aria-controls="qExplain">Пояснение</button>' +
                    '<div class="q-explain" id="qExplain"' + (shown ? '' : ' hidden') + '><p>' + esc(q.explain) + '</p>' +
                    (q.ref ? '<p class="cell-note">' + esc(q.ref) + '</p>' : '') +
                    (repeat ? '<p>' + (v === 'right' ? 'Подробнее: ' : 'Повторить: ') + repeat + '</p>' : '') + '</div>'
                    : '<p class="cell-note">К этому вопросу пояснение не добавлено.</p>') +
                '</div>';
        }
        var need = passNeed(c);
        var modeNote = info.practice ? 'Промежуточная аттестация по разделу: для зачёта нужно ' + (need >= 100 ? '100' : 'не меньше ' + need) + ' %, попыток сколько угодно.'
            : (scope ? 'Самопроверка по разделу: без оценки, попыток сколько угодно.' : 'Тренировка: без оценки и без ограничения времени, попыток сколько угодно.');

        app.innerHTML = L.hero(c.code + '. ' + info.title, { wide: true, crumbs: trainingCrumbs(c, info) }) +
            '<div class="exam exam--training" data-training="' + c.id + '" data-scope="' + esc(scope) + '">' +
            '<div class="q-info">' +
            '<p class="q-info__no">Вопрос <b>' + (i + 1) + '</b></p>' +
            '<p class="q-info__state" id="qState">' + (checked ? VERDICT[v] : L.stateLabel(q, ans).replace('Ответ сохранён', 'Ответ выбран')) + '</p>' +
            '<p class="q-info__grade">' + (checked ? 'Балл: ' + L.fmtNum(tr.checked[q.id]) + ' из 1,00' : 'Балл: 1,00') + '</p>' +
            '</div>' +
            '<div class="q-main">' +
            '<div class="q-body"><p class="q-text" id="qText" tabindex="-1">' + esc(q.text) + '</p>' + L.questionForm(q, ans, checked, checked && showRight) + feedback + '</div>' +
            '<div class="q-pager">' +
            '<p class="q-pager__info"><span>Вопрос ' + (i + 1) + ' из ' + qs.length + '</span><span>' + (info.practice ? 'Для зачёта — ' + (need >= 100 ? '100' : 'от ' + need) + ' %' : 'Тренировка, без оценки') + '</span></p>' +
            (i > 0 ? '<button type="button" class="btn btn-secondary" data-tr="goto" data-index="' + (i - 1) + '">Предыдущая страница</button>' : '') +
            (!checked ? '<button type="button" class="btn btn-primary q-pager__next" data-tr="check">Проверить</button>'
                : (i < qs.length - 1 ? '<button type="button" class="btn btn-primary q-pager__next" data-tr="goto" data-index="' + (i + 1) + '">Следующая страница</button>'
                    : '<button type="button" class="btn btn-primary q-pager__next" data-tr="finish">Закончить тест</button>')) +
            '</div></div>' +
            '<aside class="exam-side" aria-label="Навигация по тесту">' +
            '<div class="aside-card"><h2>Навигация по тесту</h2><ol class="q-nav">' + nav + '</ol>' +
            '<button type="button" class="exam-finish" data-tr="finish">Закончить тест</button></div>' +
            '<div class="aside-card"><p class="exam-timer">' + modeNote + '</p>' +
            '<p class="exam-timer tr-count">Проверено ' + doneCount + ' из ' + qs.length + ', верно ' + rightCount + '.</p></div>' +
            '</aside></div>';
        if (L._focusTraining) { L._focusTraining = false; L.scrollExamIntoView(); }
    };

    function trainingRoot() { return app.querySelector('.exam[data-training]'); }

    function trainingCtx(el) {
        var root = trainingRoot();
        var c = L.course(root ? root.getAttribute('data-training') : el.getAttribute('data-course'));
        if (!c) { return null; }
        var scope = (root ? root.getAttribute('data-scope') : el.getAttribute('data-scope')) || '';
        var info = trainingInfo(c, scope);
        return info ? { c: c, scope: scope, info: info, tr: training(c.id, scope), qs: info.questions } : null;
    }

    function onTrainingInput(e) {
        if (!trainingRoot()) { return; }
        var t = e.target;
        if (!(t.name === 'opt' || (t.hasAttribute && t.hasAttribute('data-pair')) || (t.classList && t.classList.contains('q-short')))) { return; }
        var x = trainingCtx(t), q = x.qs[x.tr.current];
        if (x.tr.checked[q.id] !== undefined) { return; }
        x.tr.answers[q.id] = L.readAnswer(app, q, x.tr.answers[q.id]);
        L.markChosen(app);
        document.getElementById('qState').textContent = L.stateLabel(q, x.tr.answers[q.id]).replace('Ответ сохранён', 'Ответ выбран');
        L.save();
    }

    app.addEventListener('change', onTrainingInput);
    app.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('q-short')) { onTrainingInput(e); } });

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-tr]');
        if (!el) { return; }
        var action = el.getAttribute('data-tr');
        var x = trainingCtx(el);
        if (!x) { return; }
        var tr = x.tr, qs = x.qs, c = x.c, q = qs[tr.current];
        if (action === 'check') {
            if (L.answerState(q, tr.answers[q.id]) === 'none') {
                var st = document.getElementById('qState');
                st.textContent = 'Сначала выберите ответ';
                st.classList.add('is-fail');
                return;
            }
            tr.checked[q.id] = L.questionPoints(q, tr.answers[q.id]);
            L.save();
            L.render();
            var fb = app.querySelector('.q-feedback');
            if (fb) { fb.setAttribute('tabindex', '-1'); fb.focus({ preventScroll: true }); if (fb.scrollIntoView) { fb.scrollIntoView({ block: 'nearest' }); } }
        } else if (action === 'explain') {
            tr.explain[q.id] = tr.explain[q.id] === false;
            L.save();
            document.getElementById('qExplain').hidden = !tr.explain[q.id];
            el.setAttribute('aria-expanded', tr.explain[q.id] ? 'true' : 'false');
        } else if (action === 'goto') {
            tr.current = parseInt(el.getAttribute('data-index'), 10);
            L.save();
            L._focusTraining = true;
            L.render();
        } else if (action === 'finish') {
            var s = trainingSummary(c, tr, qs);
            var percent = qs.length ? s.right / qs.length * 100 : 0;
            var wasDone = (tr.best || 0) >= passNeed(c);
            tr.done = true;
            tr.last = { right: s.right, total: qs.length, at: Date.now() };
            tr.best = Math.max(tr.best || 0, percent);
            if (x.info.practice && percent >= passNeed(c) && !wasDone) {
                L.addLog('Промежуточная аттестация пройдена (практическое занятие №' + x.info.practice.n + '): ' + c.code + ', ' + L.fmtPct(percent) + ' %', null, null, { cat: 'study', course: c.id });
            }
            L.save();
            L.render();
            window.scrollTo(0, 0);
        } else if (action === 'restart') {
            L.state.training[trKey(c.id, x.scope)] = { answers: {}, checked: {}, explain: {}, current: 0, done: false, last: tr.last, best: tr.best || 0 };
            L.save();
            L.render();
        }
    });
})(window.LMS);
