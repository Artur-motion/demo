/* Кабинет слушателя: «Мои курсы», экзамен (до начала и попытка), протокол слушателя. */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc, MIN = L.MIN;
    var calc = { open: false, cur: '0', acc: null, op: null, fresh: true };
    var focusQuestion = false;

    L.onReset = function () { calc = { open: false, cur: '0', acc: null, op: null, fresh: true }; };

    /* ------------------------------------------------------------------ общее для экранов слушателя */

    L.lecturesHint = function (st) {
        var n = st.unread.length;
        if (n <= 3) {
            return 'Отметьте ' + (n === 1 ? 'лекцию ' : 'лекции ') +
                (n === 1 ? st.unread[0] : st.unread.slice(0, -1).join(', ') + ' и ' + st.unread[n - 1]);
        }
        return 'Осталось отметить ' + n + ' ' + L.plural(n, 'лекцию', 'лекции', 'лекций') + ' из ' + st.lecturesTotal;
    };

    /* Номер протокола слушателю не показываем: по ТЗ (разд. 9) он есть только в протоколе экзаменатора */
    function resultLine(a) {
        var r = a.result;
        return '<strong' + (r.passed ? '' : ' class="is-fail"') + '>' + (r.passed ? 'сдано' : 'не сдано') + '</strong>, ' +
            L.fmtPct(r.percent) + ' %. <a class="text-link" href="#/protocol/' + a.id + '">Протокол от ' + L.fmtDate(a.finishedAt) + '</a>';
    }

    /* Работодатель слушателя (организация, которая направила его на обучение) */
    L.employerOf = function (s) {
        return s && s.employerId ? L.byId(L.DATA.employers || [], s.employerId) : null;
    };

    /* Честная строка о демо-банке: сколько вопросов сейчас и как будет с банком центра */
    L.bankDemoNote = function (c) {
        if (!c.tzBank || L.bank(c.id).source !== 'builtin') { return ''; }
        var counts = L.examCounts(c.id), takes = counts.sections.filter(function (s) { return s.take > 0; }).map(function (s) { return s.take; });
        var have = L.courseQuestions(c.id).length;
        return 'Демо-банк: ' + have + ' ' + L.plural(have, 'вопрос', 'вопроса', 'вопросов') + ', экзамен ' + takes.join(' + ') + '. ' +
            'С вашим банком из ' + c.tzBank.total + ' вопросов — ' + c.tzBank.picks.join(' + ') + ', как в ТЗ.';
    };

    /* «после лекции 4», «после лекций 3 и 4», «после всех лекций: осталось 9 из 21» */
    L.lecturesLeft = function (st) {
        var n = st.unread.length;
        if (n === 1) { return 'после лекции ' + st.unread[0]; }
        if (n <= 3) { return 'после лекций ' + st.unread.slice(0, -1).join(', ') + ' и ' + st.unread[n - 1]; }
        return 'после всех лекций: осталось ' + n + ' из ' + st.lecturesTotal;
    };

    /* Состояние экзамена одной строкой: открыт или когда откроется */
    L.examFact = function (st, now) {
        switch (st.state) {
            case 'open': return st.early ? 'открыт экзаменатором досрочно' : 'открыт';
            case 'inprogress': return 'идёт попытка ' + st.active.number + ', осталось <span data-timer="' + st.active.deadlineAt + '">' + L.fmtTimer(st.active.deadlineAt - now) + '</span>';
            case 'passed': return 'сдан';
            case 'noattempts': return 'попытки закончились, дополнительную даёт экзаменатор';
            case 'lectures': return 'откроется ' + L.lecturesLeft(st);
            case 'time': return 'откроется ' + L.fmtDayAt(st.opensAt) + ', через <span data-until="' + st.opensAt + '">' + L.fmtLeft(st.opensAt - now) + '</span>';
            case 'nobank': return 'готовится: преподаватель загружает вопросы';
            default: return 'закрыт';
        }
    };

    function totalLine(st) {
        if (st.last) { return resultLine(st.last); }
        return st.active ? 'попытка ещё идёт' : 'экзамен не начат';
    }

    /* Блок «что дальше» у экзамена: кнопка или причина, почему закрыт */
    L.examAction = function (st, now) {
        var c = st.course;
        switch (st.state) {
            case 'open':
                return '<a class="btn btn-primary" href="#/exam/' + c.id + '">Перейти к экзамену</a>';
            case 'inprogress':
                return '<a class="btn btn-primary" href="#/attempt/' + st.active.id + '">Продолжить попытку</a>';
            case 'time':
                return '<div class="exam-wait"><p class="exam-wait__when">Экзамен откроется ' + L.fmtDayAt(st.opensAt) + '</p>' +
                    '<p class="exam-wait__left">через <span data-until="' + st.opensAt + '">' + L.fmtLeft(st.opensAt - now) + '</span></p></div>';
            case 'lectures':
                return '<div class="exam-wait"><p class="exam-wait__when">Экзамен откроется, когда будут отмечены все лекции</p>' +
                    '<p class="exam-wait__left">' + L.lecturesHint(st) + '</p></div>';
            case 'passed':
                return '<a class="btn btn-secondary" href="#/protocol/' + st.last.id + '">Открыть протокол</a>';
            case 'noattempts':
                return '<div class="exam-wait"><p class="exam-wait__when">Попытки закончились</p>' +
                    '<p class="exam-wait__left">Дополнительную попытку даёт экзаменатор</p></div>';
            case 'nobank':
                return '<div class="exam-wait"><p class="exam-wait__when">Экзамен готовится</p>' +
                    '<p class="exam-wait__left">Преподаватель загружает вопросы</p></div>';
            default:
                return '';
        }
    };

    /* ------------------------------------------------------------------ экран 1: Мои курсы */

    L.routes.student.courses = function () {
        var now = Date.now();
        var s = L.student(L.state.studentId);
        var hasCoursePage = !!L.routes.student.course;
        L.setTitle('Мои курсы');
        var items = L.DATA.enrollments.filter(function (e) { return e.studentId === s.id && L.canStudy(s.id, e.courseId); }).map(function (e) {
            var st = L.examStatus(s.id, e.courseId, now), c = st.course;
            var action = hasCoursePage ? '<a class="btn btn-primary" href="#/course/' + c.id + '">Открыть курс<span class="visually-hidden">: ' + esc(c.code) + '</span></a>' : L.examAction(st, now);
            return '<li class="my-course">' +
                '<div class="my-course__main">' +
                '<p class="my-course__meta"><span>' + esc(c.code) + '</span><span>' + c.hours + ' ч.</span></p>' +
                '<h2 class="my-course__title">' + (hasCoursePage ? '<a href="#/course/' + c.id + '">' + esc(c.title) + '</a>' : esc(c.title)) + '</h2>' +
                '<dl class="facts">' +
                '<div><dt>Лекции</dt><dd>изучено ' + st.lecturesRead + ' из ' + st.lecturesTotal +
                '<span class="bar" aria-hidden="true"><span style="width:' + Math.round(st.lecturesRead / st.lecturesTotal * 100) + '%"></span></span></dd></div>' +
                (L.practiceList(c).length ? '<div><dt>Занятия</dt><dd>зачтено ' + L.practiceCounts(s.id, c).done + ' из ' + L.practiceList(c).length + '</dd></div>' : '') +
                '<div><dt>Экзамен</dt><dd>' + L.examFact(st, now) +
                (st.state === 'inprogress' ? '. <a class="text-link" href="#/attempt/' + st.active.id + '">Вернуться к попытке</a>' : '') + '</dd></div>' +
                '<div><dt>Попытки</dt><dd>осталось ' + st.attemptsLeft + ' из ' + st.attemptsAllowed + '</dd></div>' +
                '<div><dt>Итог</dt><dd>' + totalLine(st) + '</dd></div>' +
                '</dl></div>' +
                '<div class="my-course__action">' + action + '</div>' +
                '</li>';
        }).join('');
        app.innerHTML = L.hero('Мои курсы', { sub: s.fio }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            (items ? '<ul class="my-courses">' + items + '</ul>' : '<div class="page-stub"><p>Сейчас вы не записаны ни на один курс. Записаться можно в учебном центре.</p></div>') +
            '</div></section>';
    };

    /* ------------------------------------------------------------------ экран 3: экзамен, до начала попытки */

    function attemptStateText(a) {
        if (a.status === 'inprogress') { return 'Идёт'; }
        if (a.status === 'annulled') { return 'Аннулирована'; }
        return 'Завершена';
    }

    L.attemptStateText = attemptStateText;

    function courseCrumb(c) {
        return L.routes.student.course ? { text: c.code, href: '#/course/' + c.id } : { text: c.code };
    }

    L.historyTable = function (list, currentId) {
        var rows = list.map(function (a) {
            var res = a.status === 'annulled' ? 'не засчитана' : (a.result ? L.fmtPct(a.result.percent) + ' % — ' + (a.result.passed ? 'сдано' : 'не сдано') : '');
            var link = a.status === 'inprogress' ? '<a class="text-link" href="#/attempt/' + a.id + '">Продолжить</a>'
                : (a.id === currentId ? 'этот протокол' : (a.protocolNo ? '<a class="text-link" href="#/protocol/' + a.id + '">Открыть<span class="visually-hidden"> протокол попытки ' + a.number + '</span></a>' : ''));
            return '<tr><th scope="row"><span class="cards-only">Попытка </span>' + a.number + '</th><td data-label="Начата">' + L.fmtDateTime(a.startedAt) + '</td><td data-label="Состояние">' + attemptStateText(a) +
                '</td>' + (res ? '<td data-label="Результат">' + res + '</td>' : '<td class="is-empty"></td>') + (link ? '<td data-label="Протокол">' + link + '</td>' : '<td class="is-empty"></td>') + '</tr>';
        }).join('');
        return '<div class="table-scroll"><table class="data-table attempts-table cards-table"><thead><tr>' +
            '<th scope="col">Попытка</th><th scope="col">Начата</th><th scope="col">Состояние</th><th scope="col">Результат</th><th scope="col">Протокол</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    };

    L.routes.student.exam = function (p) {
        var courseId = p[0];
        var c = L.course(courseId);
        if (!c || !L.canStudy(L.state.studentId, courseId)) { location.hash = '#/courses'; return; }
        var now = Date.now();
        var st = L.examStatus(L.state.studentId, courseId, now), cfg = st.cfg;
        L.setTitle(c.code + '. Экзамен');
        var per = st.counts.sections.filter(function (s) { return s.take > 0; }).map(function (s) { return s.take; });
        var action;
        if (st.state === 'open') {
            action = '<div class="exam-intro__actions"><button type="button" class="btn btn-primary" data-action="ask-start" data-course="' + c.id + '">Начать тестирование</button></div>';
        } else if (st.state === 'inprogress') {
            action = '<div class="exam-intro__actions"><a class="btn btn-primary" href="#/attempt/' + st.active.id + '">Продолжить текущую попытку</a></div>';
        } else if (st.state === 'passed') {
            action = '<div class="exam-intro__actions"><a class="btn btn-secondary" href="#/protocol/' + st.last.id + '">Открыть протокол</a></div>';
        } else {
            action = L.examAction(st, now);
        }
        app.innerHTML = L.hero(c.code + '. Экзамен', { crumbs: [{ text: 'Мои курсы', href: '#/courses' }, courseCrumb(c), { text: 'Экзамен' }] }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            '<div class="exam-intro">' +
            '<h2>' + esc(c.title) + '</h2>' +
            '<dl class="facts">' +
            '<div><dt>Разрешено попыток</dt><dd>' + st.attemptsAllowed + '</dd></div>' +
            '<div><dt>Осталось попыток</dt><dd>' + st.attemptsLeft + '</dd></div>' +
            '<div><dt>Ограничение по времени</dt><dd>' + cfg.minutes + ' мин.</dd></div>' +
            '<div><dt>Вопросов</dt><dd>' + st.questions + (per.length > 1 ? ', по разделам: ' + per.join(' + ') : '') + '</dd></div>' +
            '<div><dt>Зачёт</dt><dd>от ' + cfg.passPercent + ' %</dd></div>' +
            '</dl>' +
            (st.state === 'open' || st.state === 'inprogress' ? '<p class="exam-rule">Уход со страницы фиксируется и виден экзаменатору.</p>' : '') + action +
            (L.bankDemoNote(c) ? '<p class="bank-note">' + esc(L.bankDemoNote(c)) + '</p>' : '') +
            '</div>' +
            (st.attempts.length ? '<h2 class="block-title">Ваши попытки</h2>' + L.historyTable(st.attempts) : '') +
            '</div></section>';
    };

    /* ------------------------------------------------------------------ вопрос: общая вёрстка (экзамен, учебный тест, просмотр) */

    var FLAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h9l.5 2H20v9h-6l-.5-2H7v8z"/></svg>';

    L.stateLabel = function (q, ans) {
        var s = L.answerState(q, ans);
        return s === 'done' ? 'Ответ сохранён' : (s === 'partial' ? 'Неполный ответ' : 'Пока нет ответа');
    };

    /* Поля ответа. disabled — после проверки в учебном тесте. */
    L.questionForm = function (q, ans, disabled, reveal) {
        var html = '', dis = disabled ? ' disabled' : '';
        if (q.type === 'single' || q.type === 'multi') {
            var multi = q.type === 'multi';
            html += '<p class="q-prompt" id="qPrompt">' + (multi ? 'Выберите один или несколько ответов:' : 'Выберите один ответ:') + '</p>' +
                '<ul class="q-options" role="' + (multi ? 'group' : 'radiogroup') + '" aria-labelledby="qText qPrompt">';
            q.options.forEach(function (o) {
                var on = multi ? (ans && ans.indexOf(o.id) >= 0) : ans === o.id;
                /* reveal — учебный тест после проверки: верные варианты подписаны */
                html += '<li><label class="q-option' + (on ? ' is-chosen' : '') + (reveal && o.correct ? ' is-correct' : '') + (reveal && on && !o.correct ? ' is-miss' : '') + '">' +
                    '<input type="' + (multi ? 'checkbox' : 'radio') + '" name="opt" value="' + o.id + '"' + (on ? ' checked' : '') + dis + '>' +
                    '<span>' + esc(o.text) + (reveal && o.correct ? ' <em class="q-option__mark">верный ответ</em>' : '') + (reveal && on && !o.correct ? ' <em class="q-option__mark is-miss">неверно</em>' : '') + '</span></label></li>';
            });
            return html + '</ul>';
        }
        if (q.type === 'short') {
            return '<p class="q-prompt" id="qPrompt"><label for="shortAnswer">Ответ:</label></p>' +
                '<input class="q-short" id="shortAnswer" type="text" autocomplete="off" maxlength="200" value="' + esc(ans || '') + '"' + dis + '>';
        }
        var choices = L.matchChoices(q);
        html += '<p class="q-prompt" id="qPrompt">Установите соответствие:</p><table class="q-match"><tbody>';
        q.pairs.forEach(function (p) {
            html += '<tr><th scope="row"><label for="m_' + p.id + '">' + esc(p.left) + '</label></th><td>' +
                '<select id="m_' + p.id + '" data-pair="' + p.id + '"' + dis + '><option value="">Выберите…</option>';
            choices.forEach(function (ch) {
                html += '<option value="' + ch.id + '"' + (ans && ans[p.id] === ch.id ? ' selected' : '') + '>' + esc(ch.text) + '</option>';
            });
            html += '</select></td></tr>';
        });
        return html + '</tbody></table>';
    };

    /* Читает ответ из полей внутри root (для вопроса q) */
    L.readAnswer = function (root, q, prev) {
        var i;
        if (q.type === 'single') {
            var on = root.querySelector('input[name="opt"]:checked');
            return on ? on.value : null;
        }
        if (q.type === 'multi') {
            var list = [], boxes = root.querySelectorAll('input[name="opt"]:checked');
            for (i = 0; i < boxes.length; i++) { list.push(boxes[i].value); }
            return list;
        }
        if (q.type === 'short') {
            var inp = root.querySelector('.q-short');
            return inp ? inp.value : (prev || '');
        }
        var ans = {}, sels = root.querySelectorAll('select[data-pair]');
        for (i = 0; i < sels.length; i++) { if (sels[i].value) { ans[sels[i].getAttribute('data-pair')] = sels[i].value; } }
        return ans;
    };

    L.markChosen = function (root) {
        var labels = root.querySelectorAll('.q-option');
        for (var k = 0; k < labels.length; k++) {
            labels[k].classList.toggle('is-chosen', labels[k].querySelector('input').checked);
        }
    };

    L.FLAG_SVG = FLAG_SVG;

    /* ------------------------------------------------------------------ экран 3: экзамен, попытка */

    function navBtnClass(a, i) {
        var q = a.questions[i], s = L.answerState(q, a.answers[q.id]);
        return 'q-nav__btn' + (s === 'done' ? ' is-answered' : '') + (s === 'partial' ? ' is-partial' : '') +
            (a.flags[q.id] ? ' is-flagged' : '') + (i === a.current ? ' is-current' : '');
    }

    function navBtnLabel(a, i) {
        var q = a.questions[i];
        return 'Вопрос ' + (i + 1) + ': ' + L.stateLabel(q, a.answers[q.id]).toLowerCase() + (a.flags[q.id] ? ', отмечен' : '') +
            (i === a.current ? ', текущий' : '');
    }

    function calcHtml() {
        var keys = [
            ['C', 'clear', 'is-op is-wide', 'Сброс'], ['←', 'back', 'is-op', 'Стереть цифру'], ['÷', '/', 'is-op', 'Разделить'],
            ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*', 'is-op', 'Умножить'],
            ['4', '4'], ['5', '5'], ['6', '6'], ['−', '-', 'is-op', 'Вычесть'],
            ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'is-op', 'Сложить'],
            ['0', '0', 'is-wide'], [',', ','], ['=', '=', 'is-op', 'Равно']
        ];
        return '<button type="button" class="calc-toggle" data-action="calc-toggle" aria-expanded="' + (calc.open ? 'true' : 'false') + '" aria-controls="calcPanel">Калькулятор</button>' +
            '<div class="calc" id="calcPanel" role="group" aria-label="Калькулятор"' + (calc.open ? '' : ' hidden') + '>' +
            '<input class="calc__screen" id="calcScreen" type="text" readonly aria-label="Калькулятор: значение" value="' + esc(calc.cur) + '">' +
            '<div class="calc__keys">' + keys.map(function (k) {
                return '<button type="button" data-calc="' + k[1] + '"' + (k[2] ? ' class="' + k[2] + '"' : '') +
                    (k[3] ? ' aria-label="' + k[3] + '"' : '') + '>' + k[0] + '</button>';
            }).join('') + '</div></div>';
    }

    L.scrollExamIntoView = function () {
        var t = document.getElementById('qText');
        if (t) { t.focus({ preventScroll: true }); }
        /* новый вопрос не должен оказаться под липкой шапкой */
        var headBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
        var examTop = app.querySelector('.exam').getBoundingClientRect().top;
        if (examTop < headBottom) { window.scrollBy(0, examTop - headBottom); }
    };

    L.routes.student.attempt = function (p) {
        var a = L.attemptById(p[0]);
        if (!a || a.studentId !== L.state.studentId) { location.hash = '#/courses'; return; }
        if (a.status !== 'inprogress') { location.hash = '#/protocol/' + a.id; return; }
        var c = L.course(a.courseId), now = Date.now();
        var i = a.current, q = a.questions[i], n = a.questions.length;
        var ans = a.answers[q.id];
        L.setTitle('Вопрос ' + (i + 1) + ' из ' + n + '. ' + c.code);

        var nav = a.questions.map(function (_, k) {
            return '<li><button type="button" class="' + navBtnClass(a, k) + '" data-action="goto" data-index="' + k + '" aria-label="' + navBtnLabel(a, k) + '"' +
                (k === i ? ' aria-current="true"' : '') + '><span>' + (k + 1) + '</span><span class="q-nav__flag">' + FLAG_SVG + '</span></button></li>';
        }).join('');

        var flagged = !!a.flags[q.id];
        var reported = !!a.reported[q.id];
        var low = a.deadlineAt - now <= 5 * MIN;

        app.innerHTML = L.hero(c.code + '. Экзамен', { wide: true, crumbs: [{ text: 'Мои курсы', href: '#/courses' }, courseCrumb(c), { text: 'Экзамен', href: '#/exam/' + c.id }, { text: 'Попытка ' + a.number }] }) +
            '<div class="exam" data-attempt="' + a.id + '">' +
            '<div class="q-info">' +
            '<p class="q-info__no">Вопрос <b>' + (i + 1) + '</b></p>' +
            '<p class="q-info__state" id="qState" aria-live="polite">' + L.stateLabel(q, ans) + '</p>' +
            '<p class="q-info__grade">Балл: 1,00</p>' +
            '<button type="button" class="q-info__flag" data-action="flag" aria-pressed="' + (flagged ? 'true' : 'false') + '">' + FLAG_SVG +
            '<span>' + (flagged ? 'Снять отметку' : 'Отметить вопрос') + '</span></button>' +
            '<button type="button" class="q-info__report" data-action="report"' + (reported ? ' disabled' : '') + '>' +
            (reported ? 'Сообщение об ошибке отправлено' : 'Сообщить об ошибке в вопросе №' + (i + 1)) + '</button>' +
            '</div>' +
            '<div class="q-main">' +
            '<div class="q-body"><p class="q-text" id="qText" tabindex="-1">' + esc(q.text) + '</p>' + L.questionForm(q, ans) + '</div>' +
            '<div class="q-pager">' +
            '<p class="q-pager__info"><span>Вопрос ' + (i + 1) + ' из ' + n + '</span><span>Оставшееся время <b data-timer="' + a.deadlineAt + '">' + L.fmtTimer(a.deadlineAt - now) + '</b></span></p>' +
            (i > 0 ? '<button type="button" class="btn btn-secondary" data-action="goto" data-index="' + (i - 1) + '">Предыдущий вопрос</button>' : '') +
            (i < n - 1 ? '<button type="button" class="btn btn-primary q-pager__next" data-action="goto" data-index="' + (i + 1) + '">Следующий вопрос</button>'
                : '<button type="button" class="btn btn-primary q-pager__next" data-action="finish">Закончить попытку…</button>') +
            '</div></div>' +
            '<aside class="exam-side' + (calc.open ? ' has-calc' : '') + '" aria-label="Навигация и время">' +
            '<div class="aside-card"><h2>Навигация по тесту</h2><ol class="q-nav">' + nav + '</ol>' +
            '<button type="button" class="exam-finish" data-action="finish">Закончить попытку…</button></div>' +
            '<div class="aside-card"><p class="exam-timer' + (low ? ' is-low' : '') + '" id="examTimer" role="timer">Оставшееся время <b data-timer="' + a.deadlineAt + '">' + L.fmtTimer(a.deadlineAt - now) + '</b></p></div>' +
            calcHtml() +
            '</aside></div>';

        if (focusQuestion) { focusQuestion = false; L.scrollExamIntoView(); }
    };

    function refreshAnswerMarks(a) {
        var q = a.questions[a.current];
        var el = document.getElementById('qState');
        if (el) { el.textContent = L.stateLabel(q, a.answers[q.id]); }
        var btns = app.querySelectorAll('.q-nav__btn');
        if (btns[a.current]) {
            btns[a.current].className = navBtnClass(a, a.current);
            btns[a.current].setAttribute('aria-label', navBtnLabel(a, a.current));
        }
    }

    function currentAttempt() {
        var box = app.querySelector('.exam[data-attempt]');
        var a = box ? L.attemptById(box.getAttribute('data-attempt')) : null;
        return a && a.status === 'inprogress' ? a : null;
    }

    function onAnswerInput(e) {
        var a = currentAttempt();
        if (!a) { return; }
        var t = e.target;
        if (!(t.name === 'opt' || t.hasAttribute('data-pair') || t.classList.contains('q-short'))) { return; }
        var q = a.questions[a.current];
        a.answers[q.id] = L.readAnswer(app, q, a.answers[q.id]);
        L.markChosen(app);
        L.save();
        refreshAnswerMarks(a);
    }

    /* ------------------------------------------------------------------ калькулятор */

    function calcFmt(x) {
        if (!isFinite(x)) { return 'Ошибка'; }
        var s = String(parseFloat(x.toPrecision(12)));
        if (s.indexOf('e') >= 0) { s = x.toPrecision(8); }
        return s.replace('.', ',');
    }

    function calcParse(s) { return parseFloat(String(s).replace(',', '.')) || 0; }

    function calcCompute(a, b, op) {
        if (op === '+') { return a + b; }
        if (op === '-') { return a - b; }
        if (op === '*') { return a * b; }
        return b === 0 ? NaN : a / b;
    }

    function calcPress(k) {
        if (calc.cur === 'Ошибка' && k !== 'clear') { calc.cur = '0'; calc.acc = null; calc.op = null; calc.fresh = true; }
        if (/^\d$/.test(k)) {
            if (calc.fresh) { calc.cur = k; calc.fresh = false; }
            else if (calc.cur.replace(',', '').length < 12) { calc.cur = calc.cur === '0' ? k : calc.cur + k; }
        } else if (k === ',') {
            if (calc.fresh) { calc.cur = '0,'; calc.fresh = false; }
            else if (calc.cur.indexOf(',') < 0) { calc.cur += ','; }
        } else if (k === 'clear') {
            calc.cur = '0'; calc.acc = null; calc.op = null; calc.fresh = true;
        } else if (k === 'back') {
            if (!calc.fresh) { calc.cur = calc.cur.length > 1 ? calc.cur.slice(0, -1) : '0'; }
        } else if (k === '=') {
            if (calc.op !== null && calc.acc !== null) {
                calc.cur = calcFmt(calcCompute(calc.acc, calcParse(calc.cur), calc.op));
                calc.acc = null; calc.op = null; calc.fresh = true;
            }
        } else {
            if (calc.op !== null && calc.acc !== null && !calc.fresh) {
                calc.acc = calcCompute(calc.acc, calcParse(calc.cur), calc.op);
                calc.cur = calcFmt(calc.acc);
            } else {
                calc.acc = calcParse(calc.cur);
            }
            if (calc.cur === 'Ошибка') { calc.acc = null; calc.op = null; } else { calc.op = k; }
            calc.fresh = true;
        }
        var scr = document.getElementById('calcScreen');
        if (scr) { scr.value = calc.cur; }
    }

    L.onKey = function (e) {
        var panel = document.getElementById('calcPanel');
        if (!panel || panel.hidden || !panel.contains(e.target)) { return; }
        var k = e.key;
        var map = { 'Enter': '=', 'Backspace': 'back', 'Delete': 'clear', '.': ',', 'x': '*', 'х': '*' };
        if (map[k]) { k = map[k]; }
        if (/^\d$/.test(k) || ['+', '-', '*', '/', ',', '=', 'back', 'clear'].indexOf(k) >= 0) {
            e.preventDefault();
            calcPress(k);
        }
    };

    /* ------------------------------------------------------------------ окна экзамена */

    function askStart(courseId) {
        var cfg = L.cfg(courseId);
        L.openModal({
            title: 'Начать попытку',
            body: '<h3>Тест с ограничением по времени</h3>' +
                '<p>Время на тест ограничено и равно ' + cfg.minutes + ' мин. Будет идти обратный отсчёт времени с момента начала вашей попытки, и вы должны завершить тест до окончания времени. Вы уверены, что хотите начать прямо сейчас?</p>' +
                '<p class="exam-rule">Уход со страницы фиксируется и виден экзаменатору.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="start">Начать попытку</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                var a = L.startAttempt(L.state.studentId, courseId);
                L.closeModal(true);
                if (a) { location.hash = '#/attempt/' + a.id; } else { L.render(); }
            }
        });
    }

    function numberButtons(list) {
        return '<ul class="missed__list">' + list.map(function (i) {
            return '<li><button type="button" data-modal="goto" data-index="' + i + '" aria-label="Перейти к вопросу ' + (i + 1) + '">' + (i + 1) + '</button></li>';
        }).join('') + '</ul>';
    }

    function askFinish() {
        var a = currentAttempt();
        if (!a) { return; }
        var none = [], part = [], flagged = [];
        a.questions.forEach(function (q, i) {
            var s = L.answerState(q, a.answers[q.id]);
            if (s === 'none') { none.push(i); }
            if (s === 'partial') { part.push(i); }
            if (a.flags[q.id]) { flagged.push(i); }
        });
        var body = '<p>После отправки Вы больше не сможете изменить свои ответы на эту попытку.</p>';
        if (none.length || part.length || flagged.length) {
            body += '<div class="missed">';
            if (none.length) {
                body += '<p>Нет ответа на ' + none.length + ' ' + L.plural(none.length, 'вопрос', 'вопроса', 'вопросов') + ':</p>' + numberButtons(none);
            }
            if (part.length) { body += '<p>Неполный ответ:</p>' + numberButtons(part); }
            if (flagged.length) { body += '<p>Отмечены вами:</p>' + numberButtons(flagged); }
            body += '</div>';
        }
        L.openModal({
            title: 'Подтверждение',
            body: body,
            foot: '<button type="button" class="btn btn-primary" data-modal="submit">Отправить всё и завершить тест</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: (none.length || part.length) ? '[data-modal="cancel"].btn' : '.modal__foot .btn-primary',
            onAction: function (name, btn) {
                if (name === 'goto') {
                    a.current = parseInt(btn.getAttribute('data-index'), 10);
                    L.save();
                    L.closeModal(true);
                    focusQuestion = true;
                    L.render();
                } else if (name === 'submit') {
                    L.finishAttempt(a, Date.now(), false);
                    L.closeModal(true);
                    location.hash = '#/protocol/' + a.id;
                }
            }
        });
    }

    function askReport() {
        var a = currentAttempt();
        if (!a) { return; }
        var q = a.questions[a.current], n = a.current + 1;
        L.openModal({
            title: 'Сообщить об ошибке в вопросе №' + n,
            body: '<label class="modal__field"><span>Что не так в вопросе или вариантах ответа?</span>' +
                '<textarea id="reportText" maxlength="1000" aria-describedby="reportError" required></textarea></label>' +
                '<p class="modal__error" id="reportError" role="alert" hidden>Опишите ошибку: поле пустое.</p>' +
                '<p>Сообщение получит преподаватель курса. Время экзамена при этом не останавливается.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="send">Отправить сообщение</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#reportText',
            onAction: function (name, btn, el) {
                var text = el.querySelector('#reportText').value.trim();
                if (!text) {
                    el.querySelector('#reportError').hidden = false;
                    el.querySelector('#reportText').focus();
                    return;
                }
                L.state.reports.push({ at: Date.now(), studentId: a.studentId, courseId: a.courseId, attemptId: a.id, questionId: q.id, questionText: q.text, text: text });
                a.reported[q.id] = true;
                L.save();
                L.closeModal(true);
                L.render();
            }
        });
    }

    /* ------------------------------------------------------------------ экран 4: протокол слушателя */

    function protocolPage(p) {
        var a = L.attemptById(p[0]);
        if (!a || a.studentId !== L.state.studentId) { location.hash = '#/courses'; return; }
        if (a.status === 'inprogress') { location.hash = '#/attempt/' + a.id; return; }
        var c = L.course(a.courseId), s = L.student(a.studentId), r = a.result;
        var st = L.examStatus(a.studentId, a.courseId, Date.now());
        var annulled = a.status === 'annulled';
        /* номер протокола — только у экзаменатора и администратора (ТЗ, разд. 9) */
        var title = 'Попытка ' + a.number;
        L.setTitle(c.code + '. Протокол тестирования, попытка ' + a.number);

        var verdict = annulled ? 'Аннулирован' : (r.passed ? 'Сдано' : 'Не сдано');
        var html = L.hero(c.code + '. Протокол тестирования', { crumbs: [{ text: 'Мои курсы', href: '#/courses' }, courseCrumb(c), { text: 'Экзамен', href: '#/exam/' + c.id }, { text: title }] }) +
            '<section class="page-body page-body--portal"><div class="container"><div class="result">';

        html += '<p class="result-verdict' + (annulled || (r && !r.passed) ? ' is-fail' : '') + '">' + verdict + '</p>';
        if (annulled) {
            html += '<div class="notice notice--warn"><p><strong>' + (a.protocolNo ? 'Протокол аннулирован' : 'Попытка аннулирована') + ' ' + L.fmtDate(a.annul.at) + '.</strong> Причина: ' + esc(a.annul.reason) + '</p>' +
                '<p>Попытка не засчитана и не уменьшает число оставшихся попыток.</p></div>';
        }
        html += '<div class="table-scroll"><table class="data-table"><tbody>' +
            '<tr><th scope="row">Слушатель</th><td>' + esc(s.fio) + '</td></tr>' +
            '<tr><th scope="row">Курс</th><td>' + esc(c.title) + '</td></tr>' +
            '<tr><th scope="row">Тест</th><td>Экзамен, попытка ' + a.number + '</td></tr>' +
            '<tr><th scope="row">Тест начат</th><td>' + L.fmtDateTime(a.startedAt) + '</td></tr>' +
            (a.finishedAt ? '<tr><th scope="row">Завершён</th><td>' + L.fmtDateTime(a.finishedAt) + (a.auto ? ' — время вышло, попытка завершена автоматически' : '') + '</td></tr>' +
                '<tr><th scope="row">Прошло времени</th><td>' + L.fmtSpent(a.finishedAt - a.startedAt) + '</td></tr>' : '');
        if (r) {
            html += '<tr><th scope="row">Баллы</th><td>' + L.fmtNum(r.points) + ' из ' + L.fmtNum(r.max) + '</td></tr>' +
                '<tr><th scope="row">Оценка</th><td>' + L.fmtPct(r.percent) + ' % (зачёт от ' + a.passPercent + ' %)</td></tr>' +
                '<tr><th scope="row">Итог</th><td><strong' + (r.passed ? '' : ' class="is-fail"') + '>' + (r.passed ? 'сдано' : 'не сдано') + '</strong></td></tr>';
        }
        html += '</tbody></table></div>';
        if (r) {
            var rows = r.sections.map(function (sec, i) {
                return '<tr><th scope="row">' + esc(L.sectionName(sec.title, i)) + '</th><td class="num" data-label="Вопросов">' + sec.count + '</td><td class="num" data-label="Баллы">' +
                    L.fmtNum(sec.points) + ' из ' + L.fmtNum(sec.count) + '</td><td class="num" data-label="Процент">' + L.fmtPct(sec.points / sec.count * 100) + ' %</td></tr>';
            }).join('');
            html += '<h2 class="block-title">Баллы по разделам</h2>' +
                '<div class="table-scroll"><table class="data-table sections-table cards-table"><thead><tr><th scope="col">Раздел</th><th scope="col" class="num">Вопросов</th><th scope="col" class="num">Баллы</th><th scope="col" class="num">Процент</th></tr></thead>' +
                '<tbody>' + rows + '</tbody>' +
                '<tfoot><tr><th scope="row">Итого</th><td class="num" data-label="Вопросов">' + r.max + '</td><td class="num" data-label="Баллы">' + L.fmtNum(r.points) + ' из ' + L.fmtNum(r.max) + '</td><td class="num" data-label="Процент">' + L.fmtPct(r.percent) + ' %</td></tr></tfoot>' +
                '</table></div>';
        }
        html += '<h2 class="block-title">История попыток</h2>' + L.historyTable(st.attempts, a.id) +
            '<p class="result__left">Осталось попыток: ' + st.attemptsLeft + ' из ' + st.attemptsAllowed + '</p>' +
            '<p class="result__actions">' +
            (st.state === 'open' ? '<a class="btn btn-primary" href="#/exam/' + c.id + '">Перейти к экзамену</a> ' : '') +
            '<a class="btn ' + (st.state === 'open' ? 'btn-secondary' : 'btn-primary') + '" href="#/courses">К моим курсам</a></p>' +
            '</div></div></section>';
        app.innerHTML = html;
    }

    L.routes.student.protocol = protocolPage;
    L.routes.student.result = protocolPage;

    /* ------------------------------------------------------------------ профиль слушателя (ТЗ, разд. 4) */

    var profileNote = null;   /* { form: 'email' | 'pass', text } — подтверждение после сохранения */

    function field(id, label, type, value, hint, auto) {
        return '<div class="login__field"><label for="' + id + '">' + label + '</label>' +
            '<input type="' + type + '" id="' + id + '" value="' + esc(value || '') + '" autocomplete="' + (auto || 'off') + '" aria-describedby="' + id + 'Error' + (hint ? ' ' + id + 'Hint' : '') + '"' +
            (type === 'email' ? ' inputmode="email" autocapitalize="none" spellcheck="false"' : '') + '>' +
            (hint ? '<p class="field-hint" id="' + id + 'Hint">' + hint + '</p>' : '') +
            '<p class="login__error" id="' + id + 'Error" role="alert" hidden></p></div>';
    }

    L.routes.student.profile = function () {
        var s = L.student(L.state.studentId), acc = L.accountOf(s.id), consent = L.state.consent[s.id];
        L.setTitle('Профиль');
        var note = function (form) {
            return profileNote && profileNote.form === form ? '<p class="profile__done" role="status">' + L.CHECK + '<span>' + esc(profileNote.text) + '</span></p>' : '';
        };
        app.innerHTML = L.hero('Профиль', { sub: s.fio, crumbs: [{ text: 'Мои курсы', href: '#/courses' }, { text: 'Профиль' }] }) +
            '<section class="page-body page-body--portal"><div class="container"><div class="profile">' +
            '<div class="form-card profile__card"><h2>Личные данные</h2>' +
            '<dl class="facts facts--wide">' +
            '<div><dt>ФИО</dt><dd>' + esc(s.fio) + '</dd></div>' +
            '<div><dt>Дата рождения</dt><dd>' + esc(s.birth) + '</dd></div>' +
            '<div><dt>Логин</dt><dd>' + esc(acc ? acc.login : '—') + '</dd></div>' +
            (s.phone ? '<div><dt>Телефон</dt><dd>' + esc(s.phone) + '</dd></div>' : '') +
            (s.position ? '<div><dt>Должность</dt><dd>' + esc(s.position) + '</dd></div>' : '') +
            (L.employerOf(s) ? '<div><dt>Организация</dt><dd>' + esc(L.employerOf(s).name) + '</dd></div>' : '') +
            '</dl>' +
            '<p class="profile__hint">ФИО, дату рождения, должность и организацию меняет администратор учебного центра.</p>' +
            (consent ? '<p class="profile__hint">Согласие на обработку персональных данных дано ' + L.fmtDateTime(consent) + '.</p>' : '') +
            '</div>' +
            '<form class="form-card profile__card" id="profEmail" novalidate><h2>Электронная почта</h2>' +
            '<p class="profile__now">' + (s.email ? 'Сейчас: <b>' + esc(s.email) + '</b>' : 'Почта не указана.') + '</p>' +
            field('profEmailNew', s.email ? 'Новый адрес' : 'Адрес электронной почты', 'email', '', 'Почта станет логином для входа. На неё приходят письма для восстановления пароля.', 'email') +
            '<button type="submit" class="btn btn-primary">Сохранить почту</button>' + note('email') +
            '</form>' +
            '<form class="form-card profile__card" id="profPass" novalidate><h2>Пароль</h2>' +
            '<input type="text" name="username" autocomplete="username" value="' + esc(acc ? acc.login : '') + '" hidden>' +
            field('profPassOld', 'Текущий пароль', 'password', '', '', 'current-password') +
            field('profPassNew', 'Новый пароль', 'password', '', 'Не короче 8 символов.', 'new-password') +
            field('profPassNew2', 'Повторите новый пароль', 'password', '', '', 'new-password') +
            '<button type="submit" class="btn btn-primary">Сменить пароль</button>' + note('pass') +
            '<p class="field-hint">В демо пароль сохраняется только в этом браузере.</p>' +
            '</form>' +
            '</div></div></section>';
        profileNote = null;
    };

    function profError(id, text) {
        var el = document.getElementById(id + 'Error'), input = document.getElementById(id);
        el.textContent = text || '';
        el.hidden = !text;
        if (text) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else { input.removeAttribute('aria-invalid'); }
        return !text;
    }

    app.addEventListener('submit', function (e) {
        var form = e.target;
        if (form.id !== 'profEmail' && form.id !== 'profPass') { return; }
        e.preventDefault();
        var s = L.student(L.state.studentId), acc = L.accountOf(s.id);
        if (form.id === 'profEmail') {
            var v = document.getElementById('profEmailNew').value.trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { profError('profEmailNew', 'Укажите адрес электронной почты, например name@mail.ru.'); return; }
            var other = L.findAccount(v);
            if (other && other !== acc) { profError('profEmailNew', 'Этот адрес уже занят другой учётной записью.'); return; }
            profError('profEmailNew', '');
            s.email = v;
            if (acc) { acc.login = v; }
            L.addLog('Электронная почта (логин) изменена: ' + v, null, null, { cat: 'auth' });
            profileNote = { form: 'email', text: 'Почта изменена. Теперь логин для входа — ' + v + '.' };
        } else {
            var oldP = document.getElementById('profPassOld').value, p1 = document.getElementById('profPassNew').value, p2 = document.getElementById('profPassNew2').value;
            ['profPassOld', 'profPassNew', 'profPassNew2'].forEach(function (id) { profError(id, ''); });
            if (!acc || oldP !== acc.password) { profError('profPassOld', 'Текущий пароль указан неверно.'); return; }
            if (p1.length < 8) { profError('profPassNew', 'Новый пароль — не короче 8 символов.'); return; }
            if (p1 !== p2) { profError('profPassNew2', 'Пароли не совпадают.'); return; }
            acc.password = p1;
            L.addLog('Пароль изменён', null, null, { cat: 'auth' });
            profileNote = { form: 'pass', text: 'Пароль изменён. В следующий раз входите с новым паролем.' };
        }
        L.save();
        var focus = form.id;
        L.render();
        var done = document.querySelector('#' + focus + ' .profile__done');
        if (done) { done.setAttribute('tabindex', '-1'); done.focus({ preventScroll: true }); }
    });

    /* ------------------------------------------------------------------ события экзамена */

    app.addEventListener('change', onAnswerInput);
    app.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('q-short')) { onAnswerInput(e); } });

    app.addEventListener('click', function (e) {
        var calcKey = e.target.closest('[data-calc]');
        if (calcKey) { calcPress(calcKey.getAttribute('data-calc')); return; }
        var el = e.target.closest('[data-action]');
        if (!el) { return; }
        var action = el.getAttribute('data-action');
        var a;
        if (action === 'ask-start') { askStart(el.getAttribute('data-course')); }
        else if (action === 'goto') {
            a = currentAttempt();
            if (a) { a.current = parseInt(el.getAttribute('data-index'), 10); L.save(); focusQuestion = true; L.render(); }
        }
        else if (action === 'flag') {
            a = currentAttempt();
            if (a) {
                var q = a.questions[a.current];
                if (a.flags[q.id]) { delete a.flags[q.id]; } else { a.flags[q.id] = true; }
                L.save();
                el.setAttribute('aria-pressed', a.flags[q.id] ? 'true' : 'false');
                el.querySelector('span').textContent = a.flags[q.id] ? 'Снять отметку' : 'Отметить вопрос';
                refreshAnswerMarks(a);
            }
        }
        else if (action === 'report') { askReport(); }
        else if (action === 'finish') { askFinish(); }
        else if (action === 'calc-toggle') {
            calc.open = !calc.open;
            var panel = document.getElementById('calcPanel');
            panel.hidden = !calc.open;
            el.setAttribute('aria-expanded', calc.open ? 'true' : 'false');
            app.querySelector('.exam-side').classList.toggle('has-calc', calc.open);
            if (calc.open && panel.scrollIntoView) { panel.scrollIntoView({ block: 'nearest' }); }
        }
    });
})(window.LMS);
