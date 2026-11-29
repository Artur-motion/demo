/* Практические занятия: страница занятия у слушателя (тест раздела, задание с отчётом, очное занятие)
   и проверка заданий у преподавателя («Зачесть», «Вернуть на доработку»). */
(function (L) {
    'use strict';

    var app = L.app, esc = L.esc;
    var FILE_LIMIT = 500 * 1024;

    L.PZ_STATUS = { none: 'не выполнено', review: 'на проверке', returned: 'на доработке', done: 'зачтено' };
    L.PZ_KIND = { test: 'тест раздела', report: 'задание', trainer: 'на тренажёре', 'class': 'очно' };
    L.PZ_KIND_FULL = { test: 'тест раздела', report: 'задание с отчётом', trainer: 'очно, на тренажёре', 'class': 'очно, в учебном центре' };

    L.practiceList = function (c) { return (window.LMS_PRACTICE || {})[c.contentFrom || c.id] || []; };

    function recKey(studentId, courseId, pzId) { return studentId + '|' + courseId + '|' + pzId; }

    /* Состояние занятия у слушателя. Тест раздела зачтён, когда хотя бы раз пройден на проходной процент курса (по программе — 100 %). */
    L.practiceState = function (studentId, c, p) {
        if (p.kind === 'test') {
            var tr = L.trainingOf(studentId, c.id, p.section);
            return { status: tr && (tr.best || 0) >= (L.cfg(c.id).sectionPassPercent || 100) ? 'done' : 'none', last: tr ? tr.last : null };
        }
        return L.state.practice[recKey(studentId, c.id, p.id)] || { status: 'none' };
    };

    L.practiceCounts = function (studentId, c) {
        var list = L.practiceList(c), done = 0, review = 0;
        list.forEach(function (p) {
            var s = L.practiceState(studentId, c, p).status;
            if (s === 'done') { done++; }
            if (s === 'review') { review++; }
        });
        return { total: list.length, done: done, review: review };
    };

    function sizeText(n) { return n >= 1024 * 1024 ? L.fmtPct(n / 1024 / 1024) + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ'; }

    function fileLink(f) {
        return '<a class="text-link" href="' + esc(f.data) + '" download="' + esc(f.name) + '">' + esc(f.name) + '</a> <span class="cell-note cell-note--inline">' + sizeText(f.size) + '</span>';
    }

    /* ------------------------------------------------------------------ слушатель: страница занятия */

    function statusLine(ps) {
        var cls = ps.status === 'done' ? ' is-done' : (ps.status === 'returned' ? ' is-back' : '');
        return '<p class="pz-status' + cls + '">' + (ps.status === 'done' ? L.CHECK : '') + '<span>' + L.PZ_STATUS[ps.status].charAt(0).toUpperCase() + L.PZ_STATUS[ps.status].slice(1) + '</span>' +
            (ps.status === 'done' && ps.checkedAt ? '<span class="cell-note cell-note--inline">' + L.fmtDate(ps.checkedAt) + (ps.by ? ', ' + esc(L.shortFio(ps.by)) : '') + '</span>' : '') + '</p>';
    }

    function sentBlock(ps) {
        return '<div class="pz-sent"><p class="pz-sent__head">Отправлено ' + L.fmtDateTime(ps.sentAt) + '</p>' +
            (ps.text ? '<p class="pz-sent__text">' + esc(ps.text) + '</p>' : '') +
            (ps.file ? '<p>Файл: ' + fileLink(ps.file) + '</p>' : '') + '</div>';
    }

    function reportForm(c, p, ps) {
        return '<form class="pz-form" id="pzForm" data-course="' + c.id + '" data-pz="' + p.id + '" novalidate>' +
            '<div class="form-field"><label for="pzText">Ответ</label>' +
            '<textarea id="pzText" rows="7" maxlength="6000" aria-describedby="pzError">' + esc(ps.status === 'returned' && ps.text ? ps.text : '') + '</textarea></div>' +
            '<div class="form-field"><label for="pzFile">Файл с отчётом (необязательно)</label>' +
            '<input type="file" id="pzFile" aria-describedby="pzFileHint pzError">' +
            '<span class="field-hint" id="pzFileHint">Один файл до 500 КБ: Word, Excel, PDF или фото.</span></div>' +
            '<p class="login__error" id="pzError" role="alert" hidden></p>' +
            '<p class="pz-form__actions"><button type="submit" class="btn btn-primary">Отправить на проверку</button></p>' +
            '</form>';
    }

    L.routes.student.practice = function (parts) {
        var c = L.course(parts[0]);
        var p = c ? L.byId(L.practiceList(c), parts[1]) : null;
        if (!c || !p || !L.canStudy(L.state.studentId, c.id)) { location.hash = '#/courses'; return; }
        var ps = L.practiceState(L.state.studentId, c, p);
        var sec = L.byId(c.lectureSections, p.section);
        var title = 'Практическое занятие №' + p.n;
        L.setTitle(title + '. ' + c.code);
        var body = '';
        if (p.kind === 'test') {
            var qs = L.sectionQuestions(c, p.section), ready = L.sectionRead(c, p.section);
            var need = L.cfg(c.id).sectionPassPercent || 100;
            body = '<p class="pz-kind">Тест по вопросам раздела. Число попыток не ограничено, для зачёта нужен результат ' + (need >= 100 ? '100' : 'от ' + need) + ' %.</p>' + statusLine(ps) +
                (ps.last ? '<p class="next-note">Последний результат: верно ' + ps.last.right + ' из ' + ps.last.total + ', ' + L.fmtDateTime(ps.last.at) + '.</p>' : '');
            if (!qs.length) { body += '<div class="exam-wait"><p class="exam-wait__when">Тест готовится</p><p class="exam-wait__left">Преподаватель загружает вопросы раздела</p></div>'; }
            else if (!ready) { body += '<div class="exam-wait"><p class="exam-wait__when">Тест откроется после лекций раздела</p><p class="exam-wait__left">Изучите все лекции раздела и вернитесь к занятию</p></div>'; }
            else { body += '<p class="pz-form__actions"><a class="btn btn-primary" href="#/training/' + c.id + '/' + p.section + '">' + (ps.last ? 'Пройти тест ещё раз' : 'Начать тест') + '</a></p>'; }
        } else if (p.kind === 'report') {
            body = '<p class="pz-kind">Задание с отчётом: напишите ответ или приложите файл. Преподаватель проверит и поставит «зачтено» или вернёт на доработку.</p>' + statusLine(ps);
            if (ps.status === 'review') { body += sentBlock(ps) + '<p class="next-note">Задание на проверке у преподавателя.</p>'; }
            else if (ps.status === 'done') { body += sentBlock(ps) + (ps.comment ? '<div class="notice"><p><strong>Комментарий преподавателя.</strong> ' + esc(ps.comment) + '</p></div>' : ''); }
            else {
                if (ps.status === 'returned') { body += '<div class="notice notice--warn"><p><strong>Возвращено на доработку ' + L.fmtDate(ps.checkedAt) + '.</strong> ' + esc(ps.comment) + '</p></div>'; }
                body += reportForm(c, p, ps);
            }
        } else {
            body = '<p class="pz-kind">' + (p.kind === 'trainer' ? 'Занятие проходит очно, на тренажёре центра.' : 'Занятие проходит очно, в учебном центре.') + ' Зачёт ставит преподаватель.</p>' + statusLine(ps);
        }
        app.innerHTML = L.hero(c.code + '. ' + title, { crumbs: [{ text: 'Мои курсы', href: '#/courses' }, { text: c.code, href: '#/course/' + c.id }, { text: title }] }) +
            '<section class="page-body page-body--portal"><div class="container">' +
            '<article class="lecture pz">' +
            '<h2 class="lecture__title">' + title + '</h2>' +
            '<p class="lecture__meta">' + (sec ? '<span>' + esc(L.sectionName(sec.title, c.lectureSections.indexOf(sec))) + '</span>' : '') + '<span>' + L.PZ_KIND_FULL[p.kind] + '</span></p>' +
            '<p class="pz-text">' + esc(p.text) + '</p>' + body +
            '<p class="lecture__next"><a class="text-link" href="#/course/' + c.id + '">К разделам курса</a></p>' +
            '</article></div></section>';
    };

    function submitReport(form) {
        var c = L.course(form.getAttribute('data-course')), p = L.byId(L.practiceList(c), form.getAttribute('data-pz'));
        var text = document.getElementById('pzText').value.trim();
        var input = document.getElementById('pzFile'), file = input.files && input.files[0];
        var err = document.getElementById('pzError');
        function fail(msg, focusEl) { err.textContent = msg; err.hidden = false; focusEl.focus(); }
        if (!text && !file) { fail('Напишите ответ или приложите файл.', document.getElementById('pzText')); return; }
        if (file && file.size > FILE_LIMIT) { fail('Файл больше 500 КБ (' + sizeText(file.size) + '). Сожмите его или вставьте ответ текстом.', input); return; }
        function send(fileRec) {
            var k = recKey(L.state.studentId, c.id, p.id);
            L.state.practice[k] = { status: 'review', text: text, file: fileRec, sentAt: Date.now() };
            L.addLog('Практическое занятие №' + p.n + ' отправлено на проверку: ' + c.code, null, null, { cat: 'study', course: c.id });
            L.save();
            L.render();
            window.scrollTo(0, 0);
        }
        if (!file) { send(null); return; }
        var reader = new FileReader();
        reader.onerror = function () { fail('Не удалось прочитать файл. Выберите его ещё раз.', input); };
        reader.onload = function () { send({ name: file.name, size: file.size, data: reader.result }); };
        reader.readAsDataURL(file);
    }

    app.addEventListener('submit', function (e) {
        if (e.target.id === 'pzForm') { e.preventDefault(); submitReport(e.target); }
    });

    /* ------------------------------------------------------------------ преподаватель: проверка заданий */

    function reviewItems(courseId) {
        var out = [];
        L.DATA.courses.forEach(function (c) {
            if (courseId && c.id !== courseId) { return; }
            L.DATA.enrollments.forEach(function (e) {
                if (e.courseId !== c.id) { return; }
                L.practiceList(c).forEach(function (p) {
                    var rec = L.state.practice[recKey(e.studentId, c.id, p.id)];
                    if (rec) { out.push({ c: c, p: p, student: L.student(e.studentId), rec: rec }); }
                });
            });
        });
        return out;
    }

    /* Сколько заданий ждёт проверки: по курсу или по всем курсам */
    L.practiceReviewCount = function (courseId) {
        return reviewItems(courseId).filter(function (x) { return x.rec.status === 'review'; }).length;
    };

    /* Вкладка «Практические занятия» в курсе преподавателя */
    L.practiceReviewHtml = function (c) {
        var all = reviewItems(c.id);
        var waiting = all.filter(function (x) { return x.rec.status === 'review'; }).sort(function (a, b) { return a.rec.sentAt - b.rec.sentAt; });
        var checked = all.filter(function (x) { return x.p.kind === 'report' && (x.rec.status === 'done' || x.rec.status === 'returned') && x.rec.checkedAt; })
            .sort(function (a, b) { return b.rec.checkedAt - a.rec.checkedAt; });
        var cards = waiting.map(function (x) {
            var k = recKey(x.student.id, x.c.id, x.p.id);
            return '<li class="review">' +
                '<p class="review__who"><strong>' + esc(x.student.fio) + '</strong><span>практическое занятие №' + x.p.n + '</span><span>отправлено ' + L.fmtDateTime(x.rec.sentAt) + '</span></p>' +
                '<p class="review__task">' + esc(x.p.text) + '</p>' +
                (x.rec.text ? '<p class="pz-sent__text">' + esc(x.rec.text) + '</p>' : '') +
                (x.rec.file ? '<p>Файл: ' + fileLink(x.rec.file) + '</p>' : '') +
                '<p class="review__actions"><button type="button" class="btn btn-primary" data-review="accept" data-key="' + esc(k) + '">Зачесть</button>' +
                '<button type="button" class="btn btn-secondary" data-review="return" data-key="' + esc(k) + '">Вернуть на доработку</button></p>' +
                '</li>';
        }).join('');
        var rows = [];
        L.DATA.enrollments.forEach(function (e) {
            if (e.courseId !== c.id) { return; }
            var pc = L.practiceCounts(e.studentId, c);
            rows.push('<tr><th scope="row">' + esc(L.student(e.studentId).fio) + '</th><td data-label="Зачтено занятий">' + pc.done + ' из ' + pc.total + '</td><td data-label="На проверке">' + pc.review + '</td></tr>');
        });
        return '<h2 class="block-title block-title--first">На проверке: ' + waiting.length + '</h2>' +
            (waiting.length ? '<ul class="review-list">' + cards + '</ul>' : '<div class="page-stub"><p>Все присланные задания проверены.</p></div>') +
            (checked.length ? '<h2 class="block-title">Проверенные</h2><div class="table-scroll"><table class="data-table wide-table cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Когда</th><th scope="col">Занятие</th><th scope="col">Решение</th><th scope="col">Комментарий</th></tr></thead><tbody>' +
                checked.map(function (x) {
                    return '<tr><th scope="row">' + esc(L.shortFio(x.student.fio)) + '</th><td class="nowrap" data-label="Когда">' + L.fmtDateTime(x.rec.checkedAt) + '</td><td data-label="Занятие">№' + x.p.n + '</td><td data-label="Решение">' +
                        (x.rec.status === 'done' ? 'зачтено' : '<span class="is-fail">на доработке</span>') + '</td>' + (x.rec.comment ? '<td data-label="Комментарий">' + esc(x.rec.comment) + '</td>' : '<td class="is-empty"></td>') + '</tr>';
                }).join('') + '</tbody></table></div>' : '') +
            '<h2 class="block-title">Слушатели курса</h2><div class="table-scroll"><table class="data-table wide-table picks cards-table"><thead><tr><th scope="col">Слушатель</th><th scope="col">Зачтено занятий</th><th scope="col">На проверке</th></tr></thead><tbody>' +
            rows.join('') + '</tbody></table></div>';
    };

    function findByKey(k) {
        var hit = null;
        reviewItems().forEach(function (x) { if (recKey(x.student.id, x.c.id, x.p.id) === k) { hit = x; } });
        return hit;
    }

    function decide(k, accept) {
        var x = findByKey(k);
        if (!x) { return; }
        var who = esc(x.student.fio) + ', ' + esc(x.c.code) + ', практическое занятие №' + x.p.n + '.';
        L.openModal({
            title: accept ? 'Зачесть задание' : 'Вернуть на доработку',
            body: '<p>' + who + '</p>' +
                '<label class="modal__field"><span>' + (accept ? 'Комментарий слушателю (необязательно)' : 'Что нужно исправить (обязательно)') + '</span>' +
                '<textarea id="reviewComment" maxlength="800" aria-describedby="reviewError"' + (accept ? '' : ' required') + '></textarea></label>' +
                '<p class="modal__error" id="reviewError" role="alert" hidden>Напишите, что исправить: без этого слушатель не поймёт, что делать.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="ok">' + (accept ? 'Зачесть' : 'Вернуть на доработку') + '</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            focus: '#reviewComment',
            onAction: function (name, btn, el) {
                var comment = el.querySelector('#reviewComment').value.trim();
                if (!accept && !comment) { el.querySelector('#reviewError').hidden = false; el.querySelector('#reviewComment').focus(); return; }
                if (x.rec.status !== 'review') { L.closeModal(true); L.render(); return; }
                x.rec.status = accept ? 'done' : 'returned';
                x.rec.comment = comment;
                x.rec.checkedAt = Date.now();
                x.rec.by = L.staff('teacher').fio;
                L.addLog('Практическое занятие №' + x.p.n + (accept ? ' зачтено: ' : ' возвращено на доработку: ') + L.shortFio(x.student.fio) + ', ' + x.c.code + (comment ? '. ' + comment : ''), null, null, { cat: 'study', course: x.c.id });
                L.save();
                L.closeModal(true);
                L.render();
            }
        });
    }

    app.addEventListener('click', function (e) {
        var el = e.target.closest('[data-review]');
        if (el) { decide(el.getAttribute('data-key'), el.getAttribute('data-review') === 'accept'); }
    });
})(window.LMS);
