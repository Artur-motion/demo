/* Кабинет преподавателя: список курсов; в курсе — вкладки «Экзамен», «Учебный тест», «Тесты разделов»,
   «Банк вопросов», «Практические занятия». Настройки у каждого курса свои. */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc, FILES = window.LMS_FILES;
    var courseId = null;
    var openFolders = {};
    var savedAt = null;
    var TYPE_LABEL = { single: 'один ответ', multi: 'несколько ответов', match: 'соотнесение', short: 'короткий ответ' };
    var TABS = [
        { id: 'exam', text: 'Экзамен' },
        { id: 'training', text: 'Учебный тест' },
        { id: 'sections', text: 'Тесты разделов' },
        { id: 'bank', text: 'Банк вопросов' },
        { id: 'practice', text: 'Практические занятия' },
        { id: 'stats', text: 'Статистика' }
    ];
    var LECTURE_MINUTES = [5, 10, 20, 30];
    var LEAD = {
        exam: 'Сколько времени, попыток и вопросов получает слушатель на экзамене. Здесь же — порядок лекций и время на них.',
        training: 'Тренировка перед экзаменом: все вопросы курса с пояснениями, без оценки и протокола.',
        sections: 'Короткие тесты внутри разделов: самопроверка после лекций и тесты практических занятий.',
        bank: 'Вопросы курса по разделам. Из этого банка берут вопросы экзамен и все тесты.',
        practice: 'Задания, которые прислали слушатели. Зачтите или верните на доработку с комментарием.',
        stats: 'Какие вопросы экзамена чаще решают неверно и как идут слушатели курса.'
    };

    function teacher() { return L.staff('teacher'); }

    function myCourses() {
        var id = teacher().id;
        return L.DATA.courses.filter(function (c) { return c.teacherId === id; });
    }

    function qWord(n) { return n + ' ' + L.plural(n, 'вопрос', 'вопроса', 'вопросов'); }

    function short(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; }

    function tabHref(c, tab) { return '#/teacher/course/' + c.id + '/' + tab; }

    function students(c) {
        return L.DATA.enrollments.filter(function (e) { return e.courseId === c.id; }).map(function (e) { return L.student(e.studentId); });
    }

    /* ------------------------------------------------------------------ список курсов */

    L.routes.teacher.index = function () {
        courseId = null;
        L.setTitle('Курсы');
        var items = myCourses().map(function (c) {
            var counts = L.examCounts(c.id), cfg = L.cfg(c.id), bank = L.bank(c.id);
            var real = bank.sections.filter(function (s) { return !s.none; }).length;
            var review = L.practiceList(c).length ? L.practiceReviewCount(c.id) : 0;
            return '<li class="my-course">' +
                '<div class="my-course__main">' +
                '<p class="my-course__meta"><span>' + esc(c.code) + '</span><span>' + c.hours + ' ч.</span>' + (c.hidden ? '<span class="is-fail">скрыт от слушателей</span>' : '') + '</p>' +
                '<h2 class="my-course__title"><a href="' + tabHref(c, 'exam') + '">' + esc(c.title) + '</a></h2>' +
                '<dl class="facts">' +
                '<div><dt>Экзамен</dt><dd>' + (counts.total ? qWord(counts.total) + ', ' + cfg.minutes + ' мин, попыток: ' + cfg.attempts + ', зачёт от ' + cfg.passPercent + ' %' : 'ждёт банк вопросов') + '</dd></div>' +
                '<div><dt>Банк</dt><dd>' + (bank.questions.length ? qWord(bank.questions.length) + ', разделов: ' + real : 'ещё не загружен') + '</dd></div>' +
                '<div><dt>Слушатели</dt><dd>' + students(c).length + '</dd></div>' +
                (L.practiceList(c).length ? '<div><dt>Задания</dt><dd>' + (review ? '<strong>на проверке: ' + review + '</strong>' : 'на проверке нет') + '</dd></div>' : '') +
                '</dl></div>' +
                '<div class="my-course__action"><a class="btn btn-primary" href="' + tabHref(c, 'exam') + '">Открыть курс<span class="visually-hidden">: ' + esc(c.code) + '</span></a></div>' +
                '</li>';
        }).join('');
        app.innerHTML = L.hero('Курсы', { sub: 'Преподаватель: ' + teacher().fio }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            L.lead('Выберите курс. Внутри — экзамен, учебный тест, тесты разделов, банк вопросов и практические занятия.') +
            '<ul class="my-courses">' + items + '</ul></div></section>';
    };

    /* ------------------------------------------------------------------ вкладка «Экзамен» */

    function settingsForm(c) {
        var cfg = L.cfg(c.id);
        function num(id, label, key, min, max, unit) {
            return '<div class="form-field"><label for="' + id + '">' + label + '</label>' +
                '<input type="number" inputmode="numeric" id="' + id + '" data-cfg="' + key + '" min="' + min + '" max="' + max + '" value="' + cfg[key] + '">' +
                '<span class="field-hint">' + unit + '</span></div>';
        }
        return '<div class="settings-grid">' +
            num('cfgMinutes', 'Время на экзамен', 'minutes', 5, 300, 'минут, от 5 до 300') +
            num('cfgAttempts', 'Число попыток', 'attempts', 1, 10, 'от 1 до 10') +
            num('cfgPass', 'Проходной балл', 'passPercent', 1, 100, 'процентов, от 1 до 100') +
            '</div>' +
            '<div class="check-list">' +
            '<label><input type="checkbox" data-cfg="shuffleQuestions"' + (cfg.shuffleQuestions ? ' checked' : '') + '> Перемешивать вопросы внутри раздела</label>' +
            '<label><input type="checkbox" data-cfg="shuffleOptions"' + (cfg.shuffleOptions ? ' checked' : '') + '> Перемешивать варианты ответов</label>' +
            '</div>' + saveState();
    }

    function saveState(note, id) {
        return '<p class="save-state" id="' + (id || 'saveState') + '" role="status">' + (savedAt ? '<strong>Сохранено в ' + L.fmtTime(savedAt) + '.</strong> ' : 'Изменения сохраняются сразу. ') +
            (note === undefined ? 'Новые настройки действуют для новых попыток; начатые идут по прежним.' : note) + '</p>';
    }

    /* Лекции: в каком порядке слушатель их открывает и сколько времени должен провести на каждой */
    function lecturesForm(c) {
        var cfg = L.cfg(c.id), order = cfg.lectureOrder === 'strict' ? 'strict' : 'any', min = parseInt(cfg.lectureMinutes, 10) || 0;
        function opt(value, text, current) { return '<option value="' + value + '"' + (value === current ? ' selected' : '') + '>' + text + '</option>'; }
        return '<div class="settings-grid">' +
            '<div class="form-field"><label for="cfgLecOrder">Порядок лекций</label>' +
            '<select id="cfgLecOrder" data-cfg="lectureOrder">' + opt('any', 'в любом порядке', order) + opt('strict', 'строго по порядку', order) + '</select>' +
            '<span class="field-hint">при строгом порядке следующая лекция открывается после предыдущей</span></div>' +
            '<div class="form-field"><label for="cfgLecMinutes">Минимальное время на лекции</label>' +
            '<select id="cfgLecMinutes" data-cfg="lectureMinutes">' + opt(0, 'нет', min) +
            LECTURE_MINUTES.map(function (m) { return opt(m, m + ' минут', min); }).join('') + '</select>' +
            '<span class="field-hint">раньше лекция изученной не отметится</span></div>' +
            '</div>' + saveState('Изученные лекции остаются изученными.', 'saveStateLectures');
    }

    function picksList(c) {
        var counts = L.examCounts(c.id);
        if (!counts.sections.length) {
            return '<div class="page-stub"><p>Банк вопросов этого курса ещё не загружен. Загрузите файл из Moodle или Excel — экзамен соберётся из него сам.</p>' +
                '<p><a class="btn btn-secondary" href="' + tabHref(c, 'bank') + '">Загрузить вопросы</a></p></div>';
        }
        var inBank = counts.sections.reduce(function (s, x) { return s + x.have; }, 0);
        var rows = counts.sections.map(function (s, i) {
            return '<li class="pick"><label class="pick__title" for="pick_' + i + '">' + esc(L.sectionName(s.title, i)) + '</label>' +
                '<span class="pick__have">в банке ' + s.have + '</span>' +
                '<label class="pick__take" for="pick_' + i + '">в экзамен берём <input class="num-input" type="number" inputmode="numeric" id="pick_' + i + '" data-pick="' + esc(s.id) + '" min="0" max="' + s.have + '" value="' + s.take + '"' + (s.have ? '' : ' disabled') + '></label></li>';
        }).join('');
        var takes = counts.sections.filter(function (s) { return s.take > 0; }).map(function (s) { return s.take; });
        return '<ul class="pick-list">' + rows +
            '<li class="pick pick--total"><span class="pick__title">Итого</span><span class="pick__have">в банке ' + inBank + '</span>' +
            '<span class="pick__take">в экзамене <b id="pickTotal">' + counts.total + '</b></span></li></ul>' +
            '<p class="table-note">Из каждого раздела слушатель получает случайные вопросы, у каждого слушателя — свои.' +
            (counts.total ? ' Сейчас в экзамене ' + (takes.length > 1 ? takes.join(' + ') + ' = ' : '') + qWord(counts.total) + '.' : ' Сейчас в экзамене нет вопросов.') + '</p>';
    }

    function examTab(c) {
        var demo = L.bankDemoNote(c);
        return '<h2 class="block-title block-title--first">Время, попытки, проходной балл</h2><div class="form-card settings">' + settingsForm(c) + '</div>' +
            '<p class="table-note">Экзамен открывается слушателю сам: когда изучены все лекции' + (c.exam.delayHours ? ' и прошло ' + c.exam.delayHours + ' ч после записи на курс' : '') + '.</p>' +
            '<h2 class="block-title">Лекции: порядок и минимальное время</h2><div class="form-card settings">' + lecturesForm(c) + '</div>' +
            '<p class="table-note">Лекция отмечается изученной сама, когда слушатель дочитал её до конца и провёл на ней не меньше заданного времени. Скачать и распечатать лекцию слушатель не может.</p>' +
            '<h2 class="block-title">Сколько вопросов брать из каждого раздела</h2>' +
            (demo ? '<div class="notice"><p>' + esc(demo) + '</p></div>' : '') + picksList(c);
    }

    /* ------------------------------------------------------------------ вкладка «Статистика» (ТЗ, разд. 5) */

    function statsTab(c) {
        var attempts = L.state.attempts.filter(function (a) { return a.courseId === c.id && a.status === 'finished'; });
        var html = '<h2 class="block-title block-title--first">Какие вопросы решают неверно</h2>';
        if (!attempts.length) {
            html += '<div class="page-stub"><p>Завершённых попыток экзамена пока нет. Статистика появится после первых попыток.</p></div>';
        } else {
            var map = {}, order = [];
            attempts.forEach(function (a) {
                var secTitle = {};
                a.sections.forEach(function (s, i) { secTitle[s.id] = L.sectionName(s.title, i); });
                a.questions.forEach(function (q) {
                    var k = q.id + '|' + q.text;
                    if (!map[k]) { map[k] = { q: q, section: secTitle[q.sectionId] || '', n: 0, wrong: 0, part: 0 }; order.push(k); }
                    var p = L.questionPoints(q, a.answers[q.id]);
                    map[k].n++;
                    if (p <= 1e-9) { map[k].wrong++; } else if (p < 1 - 1e-9) { map[k].part++; }
                });
            });
            var list = order.map(function (k) { var x = map[k]; x.share = (x.wrong + x.part) / x.n; return x; })
                .sort(function (a, b) { return b.share - a.share || b.wrong - a.wrong; });
            var rows = list.map(function (x) {
                var pct = Math.round(x.share * 100);
                return '<tr><th scope="row">' + esc(short(x.q.text, 150)) + '<span class="cell-note">' + esc(x.section) + '</span></th>' +
                    '<td data-label="Ответов">' + x.n + '</td><td data-label="Неверно">' + x.wrong + '</td><td data-label="Частично">' + x.part + '</td>' +
                    '<td data-label="Доля ошибок"><span class="stat"><span class="stat__bar" aria-hidden="true"><span style="width:' + pct + '%"></span></span><b>' + pct + ' %</b></span></td></tr>';
            }).join('');
            html += '<p class="list-summary">По завершённым попыткам экзамена: <strong>' + attempts.length + '</strong>. Сверху — вопросы, в которых ошибаются чаще.</p>' +
                '<div class="table-scroll"><table class="data-table wide-table cards-table stats-table"><thead><tr><th scope="col">Вопрос</th><th scope="col">Ответов</th><th scope="col">Неверно</th><th scope="col">Частично</th><th scope="col">Доля ошибок</th></tr></thead>' +
                '<tbody>' + rows + '</tbody></table></div>' +
                '<p class="table-note">Ошибка — неверный или частично верный ответ, а также вопрос без ответа. Аннулированные попытки не учитываются.</p>';
        }
        var now = Date.now(), pz = L.practiceList(c).length;
        var prog = students(c).map(function (s) {
            var st = L.examStatus(s.id, c.id, now), tr = L.trainingOf(s.id, c.id);
            var exam = st.state === 'passed' ? 'сдан, ' + L.fmtPct(st.last.result.percent) + ' %' : st.state === 'inprogress' ? 'идёт попытка ' + st.active.number
                : st.last ? 'не сдан, ' + L.fmtPct(st.last.result.percent) + ' %' : L.examFact(st, now).replace(/<[^>]+>/g, '');
            return '<tr><th scope="row">' + esc(s.fio) + '</th><td data-label="Лекции">' + st.lecturesRead + ' из ' + st.lecturesTotal + '</td>' +
                (pz ? '<td data-label="Занятия">' + L.practiceCounts(s.id, c).done + ' из ' + pz + '</td>' : '') +
                '<td data-label="Учебный тест">' + (tr && tr.last ? 'верно ' + tr.last.right + ' из ' + tr.last.total : 'не пройден') + '</td>' +
                '<td data-label="Экзамен">' + esc(exam) + '</td><td data-label="Попытки">осталось ' + st.attemptsLeft + ' из ' + st.attemptsAllowed + '</td></tr>';
        }).join('');
        html += '<h2 class="block-title">Прогресс слушателей</h2>' +
            (prog ? '<div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Лекции</th>' + (pz ? '<th scope="col">Занятия</th>' : '') +
                '<th scope="col">Учебный тест</th><th scope="col">Экзамен</th><th scope="col">Попытки</th></tr></thead><tbody>' + prog + '</tbody></table></div>'
                : '<div class="page-stub"><p>На курс пока никто не записан.</p></div>');
        return html;
    }

    /* ------------------------------------------------------------------ вкладка «Учебный тест» */

    function trainingTab(c) {
        var qs = L.courseQuestions(c.id), cfg = L.cfg(c.id);
        if (!qs.length) {
            return '<div class="page-stub"><p>Учебный тест появится, когда в банке будут вопросы.</p>' +
                '<p><a class="btn btn-secondary" href="' + tabHref(c, 'bank') + '">Загрузить вопросы</a></p></div>';
        }
        var noExplain = qs.filter(function (q) { return !q.explain; });
        var rows = [];
        students(c).forEach(function (s) {
            var tr = L.trainingOf(s.id, c.id);
            if (tr && tr.last) {
                rows.push('<tr><th scope="row">' + esc(s.fio) + '</th><td data-label="Результат">верно ' + tr.last.right + ' из ' + tr.last.total + '</td><td class="nowrap" data-label="Когда">' + L.fmtDateTime(tr.last.at) + '</td></tr>');
            }
        });
        return '<h2 class="block-title block-title--first">Как устроен</h2><div class="form-card settings">' +
            '<dl class="facts facts--wide">' +
            '<div><dt>Вопросы</dt><dd>все ' + qWord(qs.length) + ' банка</dd></div>' +
            '<div><dt>Пояснения</dt><dd>' + (noExplain.length ? 'есть у ' + (qs.length - noExplain.length) + ' из ' + qs.length + ' вопросов' : 'есть у всех вопросов') + '</dd></div>' +
            '<div><dt>Открывается</dt><dd>после всех лекций курса</dd></div>' +
            '<div><dt>Попытки</dt><dd>без ограничения</dd></div>' +
            '<div><dt>Оценка</dt><dd>не ставится, протокол не составляется</dd></div>' +
            '</dl>' +
            '<div class="check-list"><label><input type="checkbox" data-cfg="trainingShowRight"' + (cfg.trainingShowRight !== false ? ' checked' : '') + '> Показывать верный ответ после проверки</label></div>' +
            saveState('') +
            '</div>' +
            (noExplain.length ? '<details class="import-errors"><summary>Без пояснения: ' + qWord(noExplain.length) + '</summary><ol>' +
                noExplain.slice(0, 60).map(function (q) { return '<li>' + esc(short(q.text, 140)) + '</li>'; }).join('') + '</ol>' +
                '<p class="table-note">Пояснение загружается из Moodle: поле «Общий отзыв» в вопросе.</p></details>' : '') +
            '<h2 class="block-title">Результаты слушателей</h2>' +
            (rows.length ? '<div class="table-scroll"><table class="data-table wide-table picks cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Последний результат</th><th scope="col">Когда</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
                : '<div class="page-stub"><p>Учебный тест ещё никто не прошёл.</p></div>');
    }

    /* ------------------------------------------------------------------ вкладка «Тесты разделов» */

    function sectionsTab(c) {
        var pz = L.practiceList(c), need = L.cfg(c.id).sectionPassPercent || 100;
        var hasGraded = pz.some(function (p) { return p.kind === 'test'; });
        var rows = c.lectureSections.map(function (sec, i) {
            var n = L.sectionQuestions(c, sec.id).length;
            var test = pz.filter(function (p) { return p.section === sec.id && p.kind === 'test'; })[0] || null;
            var kind = test ? 'Практическое занятие №' + test.n + ' — тест раздела' : (n ? 'Проверьте себя — самопроверка' : 'теста нет');
            return '<tr><th scope="row">' + esc(L.sectionName(sec.title, i)) + '</th><td data-label="Тест">' + kind + '</td>' +
                '<td data-label="Вопросов">' + (n ? n : (test ? 'не загружены' : '—')) + '</td>' +
                '<td data-label="Зачёт">' + (test ? (need >= 100 ? '100 %' : 'от ' + need + ' %') : (n ? 'без оценки' : '—')) + '</td></tr>';
        }).join('');
        return '<div class="table-scroll"><table class="data-table wide-table cards-table sec-tests"><thead><tr><th scope="col">Раздел</th><th scope="col">Тест</th><th scope="col">Вопросов</th><th scope="col">Зачёт</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
            '<p class="table-note">Тест открывается слушателю после лекций своего раздела. Вопросы — из того же раздела банка, попытки не ограничены.</p>' +
            (hasGraded ? '<h2 class="block-title">Зачёт по тесту практического занятия</h2><div class="form-card settings"><div class="settings-grid">' +
                '<div class="form-field"><label for="cfgSecPass">Проходной процент</label>' +
                '<input type="number" inputmode="numeric" id="cfgSecPass" data-cfg="sectionPassPercent" min="1" max="100" value="' + need + '">' +
                '<span class="field-hint">от 1 до 100; по программе курса — 100</span></div></div>' +
                saveState('Занятие зачитывается, когда слушатель набрал этот процент.') + '</div>' : '') +
            (!L.courseQuestions(c.id).length ? '<p class="unit__actions"><a class="btn btn-secondary" href="' + tabHref(c, 'bank') + '">Загрузить вопросы</a></p>' : '');
    }

    /* ------------------------------------------------------------------ вкладка «Банк вопросов» */

    function importReport(b) {
        var f = b.file, html = '';
        if (!f) { return ''; }
        html += '<div class="notice"><p><strong>Загружен файл «' + esc(f.name) + '»</strong>, ' + L.fmtDateTime(f.at) + '. В файле ' + qWord(f.total) + ', загружено ' + f.loaded +
            (f.errors.length ? ', не загружено ' + f.errors.length : '') + '.</p>' +
            (f.images ? '<p>Вопросов с картинками: ' + f.images + '. В демо картинки не показываются, текст вопросов загружен.</p>' : '') +
            '</div>';
        if (f.errors.length) {
            html += '<details class="import-errors" open><summary>Не загружено: ' + qWord(f.errors.length) + '</summary><ol>' +
                f.errors.map(function (e) {
                    return '<li value="' + e.n + '">«' + esc(e.name) + '» — ' + esc(e.reason) + '</li>';
                }).join('') + '</ol><p class="table-note">Номер — порядковый номер вопроса в файле. Исправьте вопросы в Moodle и загрузите файл ещё раз.</p></details>';
        }
        return html;
    }

    function folders(c) {
        var b = L.bank(c.id);
        if (!b.questions.length) { return ''; }
        var options = b.sections.map(function (s, i) { return { id: s.id, title: L.sectionName(s.title, i) }; });
        return b.sections.map(function (sec, index) {
            var qs = b.questions.filter(function (q) { return q.sectionId === sec.id; });
            var open = openFolders[c.id + '|' + sec.id];
            var items = qs.map(function (q, i) {
                return '<li class="bank-q"><span class="bank-q__no">' + (i + 1) + '.</span>' +
                    '<span class="bank-q__text">' + esc(short(q.text, 170)) + '<span class="cell-note">' + TYPE_LABEL[q.type] + '</span></span>' +
                    '<label class="bank-q__move"><span class="visually-hidden">Раздел вопроса ' + (i + 1) + '</span><select data-move="' + esc(q.id) + '">' +
                    options.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === sec.id ? ' selected' : '') + '>' + esc(short(o.title, 40)) + '</option>'; }).join('') +
                    '</select></label>' +
                    '<button type="button" class="btn-small" data-preview="' + esc(q.id) + '">Просмотр</button></li>';
            }).join('');
            return '<details class="folder" data-folder="' + esc(sec.id) + '"' + (open ? ' open' : '') + '>' +
                '<summary><span class="folder__title">' + esc(L.sectionName(sec.title, index)) + '</span><span class="folder__count">' + qWord(qs.length) + '</span></summary>' +
                (sec.none ? '<p class="folder__hint">У этих вопросов в файле не указана категория. Перенесите их в нужные разделы — выберите раздел в строке вопроса.</p>' : '') +
                (qs.length ? '<ol class="bank-list">' + items + '</ol>' : '<p class="folder__hint">В разделе нет вопросов.</p>') +
                '</details>';
        }).join('');
    }

    function reportsBlock(c) {
        var list = L.state.reports.filter(function (r) { return r.courseId === c.id; });
        if (!list.length) { return ''; }
        return '<h2 class="block-title">Сообщения слушателей об ошибках в вопросах</h2><div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Когда</th><th scope="col">Вопрос</th><th scope="col">Сообщение</th></tr></thead><tbody>' +
            list.map(function (r) {
                return '<tr><th scope="row">' + esc(L.shortFio(L.student(r.studentId).fio)) + '</th><td class="nowrap" data-label="Когда">' + L.fmtDateTime(r.at) + '</td><td data-label="Вопрос">' + esc(short(r.questionText || '', 120)) + '</td><td data-label="Сообщение">' + esc(r.text) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
    }

    function bankTab(c) {
        var b = L.bank(c.id);
        return '<div class="form-card bank-load">' +
            '<p class="bank-load__now">' + (b.source === 'import' ? 'В банке ' + qWord(b.questions.length) + ' из загруженного файла.' :
                (b.questions.length ? 'В банке ' + qWord(b.questions.length) + '. ' + esc(c.bankNote || '') : 'Банк пуст. Загрузите вопросы из Moodle или Excel.')) + '</p>' +
            '<div class="bank-load__actions">' +
            '<label class="btn btn-primary file-btn"><input type="file" id="bankFile" accept=".xml,.xlsx,text/xml,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"> Загрузить вопросы (Moodle XML, Excel)</label>' +
            '<button type="button" class="btn btn-secondary" data-teacher="template">Скачать шаблон Excel</button>' +
            (b.source === 'import' && c.id === 'osps62' ? '<button type="button" class="btn btn-secondary" data-teacher="restore">Вернуть демонстрационный банк</button>' : '') +
            '</div>' +
            '<p class="field-hint">Из Moodle: Банк вопросов → Экспорт → Формат Moodle XML. Категории из файла станут разделами. ' +
            'Шаблон Excel: колонки «Раздел», «Вопрос», «Варианты», «Верные». Файл читается в вашем браузере и никуда не отправляется.</p>' +
            '</div>' +
            importReport(b) +
            (b.questions.length ? '<h2 class="block-title">Вопросы по разделам</h2>' : '') + folders(c) + reportsBlock(c);
    }

    /* ------------------------------------------------------------------ вкладка «Практические занятия» */

    function practiceTab(c) {
        if (!L.practiceList(c).length) {
            var other = myCourses().filter(function (x) { return L.practiceList(x).length; })[0];
            return '<div class="page-stub"><p>В программе ' + esc(c.code) + ' практических занятий нет.</p>' +
                (other ? '<p><a class="btn btn-secondary" href="' + tabHref(other, 'practice') + '">Открыть занятия курса ' + esc(other.code) + '</a></p>' : '') + '</div>';
        }
        return L.practiceReviewHtml(c);
    }

    /* ------------------------------------------------------------------ страница курса */

    L.routes.teacher.course = function (p) {
        var c = L.course(p[0]);
        if (!c || c.teacherId !== teacher().id) { location.hash = '#/teacher'; return; }
        var tab = p[1], known = TABS.some(function (t) { return t.id === tab; });
        if (!known) { tab = 'exam'; }
        if (courseId !== c.id) { savedAt = null; }
        courseId = c.id;
        var review = L.practiceList(c).length ? L.practiceReviewCount(c.id) : 0;
        var tabs = TABS.map(function (t) {
            return { text: t.text, href: tabHref(c, t.id), current: t.id === tab, badge: t.id === 'practice' && review ? review : 0, badgeLabel: 'на проверке' };
        });
        var name = TABS.filter(function (t) { return t.id === tab; })[0].text;
        L.setTitle(c.code + '. ' + name);
        var body = tab === 'exam' ? examTab(c) : tab === 'training' ? trainingTab(c) : tab === 'sections' ? sectionsTab(c) : tab === 'bank' ? bankTab(c) : tab === 'stats' ? statsTab(c) : practiceTab(c);
        app.innerHTML = L.hero(c.code, { back: { href: '#/teacher', text: 'Все курсы' }, tabs: tabs, tabsLabel: 'Разделы курса' }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            '<h2 class="visually-hidden">' + esc(name) + '</h2>' + L.lead(LEAD[tab]) + body +
            '</div></section>';
    };

    /* прежние адреса: #/teacher/osps62 и #/teacher/practice */
    L.DATA.courses.forEach(function (c) { L.routes.teacher[c.id] = function () { location.hash = tabHref(c, 'exam'); }; });
    L.routes.teacher.practice = function () {
        var c = myCourses().filter(function (x) { return L.practiceList(x).length; })[0] || myCourses()[0];
        location.hash = tabHref(c, 'practice');
    };

    function rerender(focusId) {
        var y = window.pageYOffset;
        L.render();
        window.scrollTo(0, y);
        if (focusId) { var el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); } }
    }

    function logSave(what) {
        savedAt = Date.now();
        L.addLog(what, null, null, { cat: 'tests', course: courseId });
        L.save();
    }

    /* ------------------------------------------------------------------ изменения настроек */

    app.addEventListener('change', function (e) {
        var t = e.target, c, v;
        if (t.id === 'bankFile') { if (t.files && t.files[0]) { readFile(t.files[0]); } t.value = ''; return; }
        if (!courseId || L.state.role !== 'teacher') { return; }
        c = L.course(courseId);
        if (t.hasAttribute('data-pick')) {
            var sec = L.byId(L.bank(c.id).sections, t.getAttribute('data-pick'));
            var have = parseInt(t.getAttribute('max'), 10);
            v = Math.max(0, Math.min(have, parseInt(t.value, 10) || 0));
            sec.pick = v;
            logSave('Число вопросов в экзамене ' + c.code + ' изменено' + ': «' + sec.title + '» — ' + v + ' из ' + have);
            rerender(t.id);
        } else if (t.hasAttribute('data-cfg')) {
            var key = t.getAttribute('data-cfg'), cfg = L.cfg(c.id);
            if (key === 'lectureOrder') {
                cfg[key] = t.value === 'strict' ? 'strict' : 'any';
                logSave('Настройки курса ' + c.code + ' изменены: порядок лекций — ' + (cfg[key] === 'strict' ? 'строго по порядку' : 'в любом порядке'));
            } else if (key === 'lectureMinutes') {
                v = parseInt(t.value, 10);
                cfg[key] = LECTURE_MINUTES.indexOf(v) >= 0 ? v : 0;
                logSave('Настройки курса ' + c.code + ' изменены: минимальное время на лекции — ' + (cfg[key] ? cfg[key] + ' мин' : 'нет'));
            } else if (t.type === 'checkbox') {
                cfg[key] = t.checked;
                logSave('Настройки курса ' + c.code + ' изменены: ' + ({ shuffleQuestions: 'перемешивание вопросов', shuffleOptions: 'перемешивание вариантов', trainingShowRight: 'верный ответ в учебном тесте' })[key] + ' — ' + (t.checked ? 'включено' : 'выключено'));
            } else {
                v = parseInt(t.value, 10);
                var min = parseInt(t.min, 10), max = parseInt(t.max, 10);
                if (isNaN(v)) { v = cfg[key]; }
                v = Math.max(min, Math.min(max, v));
                cfg[key] = v;
                logSave('Настройки курса ' + c.code + ' изменены: ' + ({ minutes: 'время экзамена ' + v + ' мин', attempts: 'число попыток ' + v, passPercent: 'проходной балл экзамена ' + v + ' %', sectionPassPercent: 'проходной процент теста раздела ' + v + ' %' })[key]);
            }
            rerender(t.id || null);
        } else if (t.hasAttribute('data-move')) {
            var b = L.bank(c.id), q = L.byId(b.questions, t.getAttribute('data-move'));
            var to = L.byId(b.sections, t.value);
            if (q && to) {
                q.sectionId = to.id;
                openFolders[c.id + '|' + to.id] = true;
                logSave('Вопрос перенесён в раздел «' + to.title + '»: ' + c.code);
                rerender();
            }
        }
    });

    /* какие папки открыты — запоминаем, чтобы они не закрывались при перерисовке */
    app.addEventListener('toggle', function (e) {
        var d = e.target;
        if (d.classList && d.classList.contains('folder') && d.hasAttribute('data-folder') && courseId) { openFolders[courseId + '|' + d.getAttribute('data-folder')] = d.open; }
    }, true);

    app.addEventListener('click', function (e) {
        var pv = e.target.closest('[data-preview]');
        if (pv) { preview(pv.getAttribute('data-preview')); return; }
        var el = e.target.closest('[data-teacher]');
        if (!el) { return; }
        var action = el.getAttribute('data-teacher');
        if (action === 'template') { FILES.download(FILES.excelTemplate(), 'Шаблон вопросов.xlsx'); }
        else if (action === 'restore') { askRestore(); }
    });

    function preview(qid) {
        var q = L.byId(L.bank(courseId).questions, qid);
        if (!q) { return; }
        var el = L.openModal({
            title: 'Вопрос глазами слушателя',
            wide: true,
            body: '<div class="q-preview"><p class="q-text" id="qText">' + esc(q.text) + '</p>' + L.questionForm(q, null) + '</div>',
            foot: '<button type="button" class="btn btn-primary" data-modal="cancel">Закрыть</button>',
            focus: '[data-modal="cancel"].btn'
        });
        el.addEventListener('change', function () { L.markChosen(el); });
    }

    /* ------------------------------------------------------------------ загрузка файла */

    function fail(message) {
        L.openModal({
            title: 'Файл не загружен',
            body: '<p>' + esc(message) + '</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="cancel">Закрыть</button>',
            focus: '[data-modal="cancel"].btn'
        });
    }

    function readFile(file) {
        var name = file.name, isXlsx = /\.xlsx$/i.test(name), isXml = /\.xml$/i.test(name);
        if (!isXlsx && !isXml) { fail('Нужен файл Moodle XML (.xml) или Excel по шаблону (.xlsx). Выбран файл «' + name + '».'); return; }
        var reader = new FileReader();
        reader.onerror = function () { fail('Не удалось прочитать файл «' + name + '».'); };
        reader.onload = function () {
            var job;
            try {
                job = isXml ? Promise.resolve(FILES.parseMoodleXml(reader.result))
                    : FILES.readXlsx(reader.result).then(function (rows) { return FILES.parseExcelRows(rows); });
            } catch (err) { fail(err.message || String(err)); return; }
            job.then(function (res) { confirmImport(name, res); }, function (err) { fail(err.message || String(err)); });
        };
        if (isXml) { reader.readAsText(file, 'utf-8'); } else { reader.readAsArrayBuffer(file); }
    }

    function confirmImport(name, res) {
        var c = L.course(courseId);
        if (!res.questions.length) {
            fail('В файле «' + name + '» нет вопросов, которые можно загрузить.' + (res.errors.length ? ' Вопросов с ошибками: ' + res.errors.length + '. Первая ошибка: «' + res.errors[0].name + '» — ' + res.errors[0].reason + '.' : ''));
            return;
        }
        var body = '<p>Файл «' + esc(name) + '»: ' + qWord(res.total) + '. Будет загружено ' + res.questions.length +
            (res.errors.length ? ', с ошибками ' + res.errors.length + ' — они не загрузятся.' : '.') + '</p>' +
            '<table class="mini-table"><tbody>' + res.sections.map(function (s) {
                return '<tr><th scope="row">' + esc(s.title) + '</th><td class="num">' + s.count + '</td></tr>';
            }).join('') + '</tbody></table>';
        if (res.errors.length) {
            body += '<div class="missed"><p>Не загрузятся:</p><ol class="err-list">' + res.errors.map(function (e) {
                return '<li value="' + e.n + '">«' + esc(e.name) + '» — ' + esc(e.reason) + '</li>';
            }).join('') + '</ol></div>';
        }
        body += '<p>Вопросы курса ' + esc(c.code) + ' будут заменены загруженными. Новые попытки экзамена пойдут по ним.</p>';
        L.openModal({
            title: 'Загрузка вопросов',
            wide: true,
            body: body,
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Загрузить в банк</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () { applyImport(name, res); }
        });
    }

    function applyImport(name, res) {
        var c = L.course(courseId);
        var real = res.sections.filter(function (s) { return !s.none; });
        var preset = c.importPicks && c.importPicks.length === real.length ? c.importPicks : null;
        var ids = {}, k = 0;
        var sections = res.sections.map(function (s) {
            var id = s.none ? 'none' : 'i' + (++k);
            ids[s.title] = id;
            return { id: id, title: s.title, none: !!s.none, pick: s.none ? 0 : (preset ? Math.min(s.count, preset[k - 1]) : s.count) };
        });
        var questions = res.questions.map(function (q, i) {
            var copy = L.clone(q);
            copy.id = 'm' + (i + 1);
            copy.courseId = c.id;
            copy.sectionId = ids[q.section];
            delete copy.section;
            return copy;
        });
        L.state.bank[c.id] = {
            source: 'import',
            file: { name: name, at: Date.now(), total: res.total, loaded: questions.length, errors: res.errors, images: res.images },
            sections: sections,
            questions: questions
        };
        openFolders = {};
        logSave('Банк вопросов ' + c.code + ' загружен' + ' из файла «' + name + '»: загружено ' + questions.length + ', с ошибками ' + res.errors.length);
        L.closeModal(true);
        L.render();
        window.scrollTo(0, 0);
    }

    function askRestore() {
        var c = L.course(courseId);
        L.openModal({
            title: 'Вернуть демонстрационный банк',
            body: '<p>Загруженные вопросы курса ' + esc(c.code) + ' будут заменены демонстрационными (15 вопросов).</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">Вернуть</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                L.state.bank[c.id] = {
                    source: 'builtin',
                    sections: L.clone(c.sections),
                    questions: L.clone(L.DATA.questions.filter(function (q) { return q.courseId === c.id; }))
                };
                openFolders = {};
                logSave('Демонстрационный банк вопросов возвращён: ' + c.code);
                L.closeModal(true);
                L.render();
            }
        });
    }
})(window.LMS);
