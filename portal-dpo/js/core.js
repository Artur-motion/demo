/* Учебный портал: общее ядро — состояние, расчёты, рамка, окна, маршруты.
   Данные — window.LMS_DATA (js/data.js). Состояние хранится в localStorage.
   Экраны подключаются отдельными файлами и регистрируются в LMS.routes. */
window.LMS = (function () {
    'use strict';

    var DATA = window.LMS_DATA;
    var KEY = 'dpo_lms_demo_v1';
    var MIN = 60000;
    var DAY = 24 * 60 * MIN;
    var app = document.getElementById('app');
    var memoryOnly = false;

    var L = {
        DATA: DATA,
        MIN: MIN,
        DAY: DAY,
        app: app,
        state: null,
        routes: { 'public': {}, student: {}, examiner: {}, teacher: {}, admin: {} },
        tickers: []
    };

    L.ROLE_NAME = { student: 'слушатель', examiner: 'экзаменатор', teacher: 'преподаватель', admin: 'администратор' };

    /* То, что меняет администратор (люди, учётные записи, записи на курс, курсы), живёт в состоянии стенда.
       Исходные данные из js/data.js сохраняются отдельно: «Сбросить демо» возвращает к ним. */
    var DB_KEYS = ['students', 'staff', 'accounts', 'enrollments', 'courses'];
    var SEED = JSON.parse(JSON.stringify(DB_KEYS.reduce(function (o, k) { o[k] = DATA[k]; return o; }, {})));
    var SEED_SETTINGS = JSON.parse(JSON.stringify(DATA.settings));

    function bindDb() {
        DB_KEYS.forEach(function (k) { DATA[k] = L.state.db[k]; });
    }

    /* ------------------------------------------------------------------ вспомогательное */

    L.esc = function (s) {
        return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    };

    L.pad = function (n, len) {
        var s = String(n);
        while (s.length < (len || 2)) { s = '0' + s; }
        return s;
    };

    L.byId = function (list, id) {
        for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } }
        return null;
    };

    L.plural = function (n, one, few, many) {
        var a = Math.abs(n) % 100, b = a % 10;
        if (a > 10 && a < 20) { return many; }
        if (b === 1) { return one; }
        if (b >= 2 && b <= 4) { return few; }
        return many;
    };

    L.fmtDate = function (ts) {
        var d = new Date(ts);
        return L.pad(d.getDate()) + '.' + L.pad(d.getMonth() + 1) + '.' + d.getFullYear();
    };

    L.fmtTime = function (ts) {
        var d = new Date(ts);
        return L.pad(d.getHours()) + ':' + L.pad(d.getMinutes());
    };

    L.fmtDateTime = function (ts) { return L.fmtDate(ts) + ', ' + L.fmtTime(ts); };

    /* «29.11 в 15:45» — как в ТЗ */
    L.fmtDayAt = function (ts) {
        var d = new Date(ts);
        return L.pad(d.getDate()) + '.' + L.pad(d.getMonth() + 1) + ' в ' + L.fmtTime(ts);
    };

    /* «2 ч 15 мин», «34 мин» */
    L.fmtLeft = function (ms) {
        var m = Math.max(1, Math.ceil(ms / MIN));
        var h = Math.floor(m / 60), r = m % 60;
        if (h === 0) { return r + ' мин'; }
        if (r === 0) { return h + ' ч'; }
        return h + ' ч ' + r + ' мин';
    };

    /* «1:29:57» — таймер экзамена */
    L.fmtTimer = function (ms) {
        var s = Math.max(0, Math.ceil(ms / 1000));
        return Math.floor(s / 3600) + ':' + L.pad(Math.floor(s % 3600 / 60)) + ':' + L.pad(s % 60);
    };

    L.fmtSpent = function (ms) {
        var s = Math.max(0, Math.round(ms / 1000));
        var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
        var out = [];
        if (h) { out.push(h + ' ч'); }
        if (m || h) { out.push(m + ' мин'); }
        out.push(sec + ' с');
        return out.join(' ');
    };

    /* Уходы со страницы экзамена: «2 раза, всего 47 с» */
    L.fmtAway = function (a) {
        var w = a && a.away;
        if (!w || !w.count) { return ''; }
        return w.count + ' ' + L.plural(w.count, 'раз', 'раза', 'раз') + ', всего ' + L.fmtSpent(w.ms);
    };

    /* «Раздел 2. Записи, учения и тренировки»: номер ставим сами, если его нет в названии */
    L.sectionName = function (title, index) {
        return /^(Раздел\s|Без раздела)/i.test(title) ? title : 'Раздел ' + (index + 1) + '. ' + title;
    };

    L.fmtNum = function (x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ','); };
    L.fmtPct = function (x) { return String(Math.round(x * 100) / 100).replace('.', ','); };

    L.shortFio = function (fio) {
        var p = String(fio || '').trim().split(/\s+/);
        return (p[0] + ' ' + (p[1] ? p[1].charAt(0) + '. ' : '') + (p[2] ? p[2].charAt(0) + '.' : '')).trim();
    };

    L.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

    function shuffle(list) {
        for (var i = list.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = list[i]; list[i] = list[j]; list[j] = t;
        }
        return list;
    }

    /* ------------------------------------------------------------------ состояние */

    L.save = function () {
        if (memoryOnly) { return; }
        try { window.localStorage.setItem(KEY, JSON.stringify(L.state)); } catch (e) { memoryOnly = true; }
    };

    function load() {
        try {
            var raw = window.localStorage.getItem(KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && parsed.v === 4 && parsed.attempts && parsed.bank && parsed.lecturePos && parsed.consent && parsed.practice && parsed.earlyOpen &&
                    parsed.db && parsed.settings && parsed.seq) { return parsed; }
            }
        } catch (e) { memoryOnly = true; }
        return null;
    }

    L.course = function (id) { return L.byId(DATA.courses, id); };
    L.student = function (id) { return L.byId(DATA.students, id); };

    /* Откуда берутся тексты лекций и занятия курса: у копии курса — из исходного */
    L.contentOf = function (courseId) {
        var c = L.course(courseId);
        return c && c.contentFrom ? c.contentFrom : courseId;
    };

    /* Сотрудник в роли: тот, кто вошёл (если у него есть эта роль), иначе первый с этой ролью (полоска «Смотреть как») */
    L.staff = function (role) {
        var me = L.state && L.state.staffId ? L.byId(DATA.staff, L.state.staffId) : null;
        if (me && me.roles.indexOf(role) >= 0) { return me; }
        for (var i = 0; i < DATA.staff.length; i++) {
            if (DATA.staff[i].roles.indexOf(role) >= 0) { return DATA.staff[i]; }
        }
        return null;
    };

    L.enrollment = function (studentId, courseId) {
        for (var i = 0; i < DATA.enrollments.length; i++) {
            var e = DATA.enrollments[i];
            if (e.studentId === studentId && e.courseId === courseId) { return e; }
        }
        return null;
    };

    /* Может ли слушатель заниматься на курсе: записан, срок доступа не прошёл, курс не скрыт */
    L.canStudy = function (studentId, courseId) {
        var e = L.enrollment(studentId, courseId), c = L.course(courseId), s = L.student(studentId);
        return !!(e && c && !c.hidden && s && !s.archived && (!e.until || e.until > Date.now()));
    };

    L.accountOf = function (studentId) {
        for (var i = 0; i < DATA.accounts.length; i++) { if (DATA.accounts[i].studentId === studentId) { return DATA.accounts[i]; } }
        return null;
    };

    L.staffAccount = function (staffId) {
        for (var i = 0; i < DATA.accounts.length; i++) { if (DATA.accounts[i].staffId === staffId) { return DATA.accounts[i]; } }
        return null;
    };

    /* Банк вопросов курса: разделы (с числом «брать в экзамен») и вопросы. Хранится в состоянии — его меняет преподаватель. */
    L.bank = function (courseId) { return L.state.bank[courseId]; };
    L.cfg = function (courseId) { return L.state.examConfig[courseId]; };
    L.courseQuestions = function (courseId) { return L.state.bank[courseId].questions; };

    /* Сколько вопросов попадёт в экзамен: по разделам и всего */
    L.examCounts = function (courseId) {
        var b = L.bank(courseId), per = [], total = 0;
        b.sections.forEach(function (sec) {
            var have = b.questions.filter(function (q) { return q.sectionId === sec.id; }).length;
            var n = Math.max(0, Math.min(sec.pick, have));
            per.push({ id: sec.id, title: sec.title, have: have, take: n });
            total += n;
        });
        return { total: total, sections: per };
    };

    L.attemptsOf = function (studentId, courseId) {
        return L.state.attempts.filter(function (a) { return a.studentId === studentId && a.courseId === courseId; })
            .sort(function (a, b) { return a.number - b.number; });
    };

    L.attemptById = function (id) { return L.byId(L.state.attempts, id); };

    /* Варианты для соотнесения: правые части пар и лишние, по алфавиту (порядок не подсказывает ответ) */
    L.matchChoices = function (q) {
        var list = q.pairs.map(function (p) { return { id: p.id, text: p.right }; });
        (q.extra || []).forEach(function (t, i) { list.push({ id: 'x' + i, text: t }); });
        return list.sort(function (a, b) { return a.text < b.text ? -1 : (a.text > b.text ? 1 : 0); });
    };

    L.who = function () {
        if (L.state.role === 'student') { return L.shortFio(L.student(L.state.studentId).fio) + ', слушатель'; }
        var s = L.staff(L.state.role);
        return L.shortFio(s.fio) + ', ' + L.ROLE_NAME[L.state.role];
    };

    /* meta: { cat, course } — раздел журнала и курс. cat: auth — входы и учётные записи, enroll — записи на курс,
       tests — тесты и вопросы, exam — экзамены, study — обучение, admin — курсы, сотрудники, настройки.
       Экзаменатор видит только cat === 'exam' своих курсов, администратор — всё. */
    L.addLog = function (what, at, who, meta) {
        var e = { at: at || Date.now(), who: who || L.who(), what: what };
        if (meta) { e.cat = meta.cat; if (meta.course) { e.course = meta.course; } }
        L.state.log.push(e);
    };

    /* ------------------------------------------------------------------ оценка */

    function normShort(s) { return String(s || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' '); }

    /* Короткий ответ: сравнение без учёта регистра; звёздочка в эталоне — любые символы (как в Moodle) */
    L.shortMatches = function (q, ans) {
        var a = normShort(ans);
        if (!a) { return false; }
        return q.accept.some(function (pattern) {
            var p = normShort(pattern);
            if (p.indexOf('*') < 0) { return p === a; }
            var re = new RegExp('^' + p.split('*').map(function (part) { return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }).join('.*') + '$');
            return re.test(a);
        });
    };

    /* 'none' — нет ответа, 'partial' — соотнесение заполнено не полностью, 'done' — ответ есть */
    L.answerState = function (q, ans) {
        if (q.type === 'single') { return ans ? 'done' : 'none'; }
        if (q.type === 'short') { return ans && String(ans).trim() ? 'done' : 'none'; }
        if (q.type === 'multi') { return ans && ans.length ? 'done' : 'none'; }
        var n = 0;
        q.pairs.forEach(function (p) { if (ans && ans[p.id]) { n++; } });
        if (n === 0) { return 'none'; }
        return n === q.pairs.length ? 'done' : 'partial';
    };

    /* Балл за вопрос от 0 до 1.
       Несколько верных: доля выбранных верных, любой неверный даёт 0 (ТЗ, разд. 9).
       Соотнесение: доля верных пар (как в Moodle). */
    L.questionPoints = function (q, ans) {
        if (q.type === 'single') {
            var opt = ans ? L.byId(q.options, ans) : null;
            return opt && opt.correct ? 1 : 0;
        }
        if (q.type === 'short') { return L.shortMatches(q, ans) ? 1 : 0; }
        if (q.type === 'multi') {
            if (!ans || !ans.length) { return 0; }
            var total = 0, good = 0, bad = 0;
            q.options.forEach(function (o) {
                if (o.correct) { total++; }
                if (ans.indexOf(o.id) >= 0) { if (o.correct) { good++; } else { bad++; } }
            });
            return bad > 0 || total === 0 ? 0 : good / total;
        }
        var ok = 0;
        q.pairs.forEach(function (p) { if (ans && ans[p.id] === p.id) { ok++; } });
        return ok / q.pairs.length;
    };

    L.correctText = function (q) {
        if (q.type === 'single' || q.type === 'multi') {
            return q.options.filter(function (o) { return o.correct; }).map(function (o) { return o.text; }).join('; ');
        }
        if (q.type === 'short') { return q.accept.join(' / '); }
        return q.pairs.map(function (p) { return p.left + ' — ' + p.right; }).join('; ');
    };

    L.scoreAttempt = function (a) {
        var sections = [], bySection = {};
        a.sections.forEach(function (s) {
            var row = { id: s.id, title: s.title, count: 0, points: 0 };
            bySection[s.id] = row;
            sections.push(row);
        });
        var points = 0;
        a.questions.forEach(function (q) {
            var p = L.questionPoints(q, a.answers[q.id]);
            points += p;
            if (bySection[q.sectionId]) { bySection[q.sectionId].count++; bySection[q.sectionId].points += p; }
        });
        var max = a.questions.length;
        var percent = max ? points / max * 100 : 0;
        return {
            points: points,
            max: max,
            percent: percent,
            passed: percent >= a.passPercent - 1e-9,
            sections: sections.filter(function (s) { return s.count > 0; })
        };
    };

    function nextProtocolNo(c) {
        var n = (L.state.protocolSeq[c.protocolPrefix] || 0) + 1;
        L.state.protocolSeq[c.protocolPrefix] = n;
        return c.protocolPrefix + '-' + L.pad(n, 6);
    }

    /* Какой номер получит следующий протокол курса (для настроек администратора) */
    L.peekProtocolNo = function (prefix) { return prefix + '-' + L.pad((L.state.protocolSeq[prefix] || 0) + 1, 6); };

    L.finishAttempt = function (a, at, auto) {
        if (a.status !== 'inprogress') { return; }
        var c = L.course(a.courseId), s = L.student(a.studentId);
        closeAway(a, at, true);
        a.status = 'finished';
        a.finishedAt = at;
        a.auto = !!auto;
        a.result = L.scoreAttempt(a);
        a.protocolNo = nextProtocolNo(c);
        a.protocolDate = at;
        a.examinerId = c.examinerId;
        L.addLog((auto ? 'Время вышло, попытка ' + a.number + ' завершена автоматически' : 'Попытка ' + a.number + ' завершена') + ': ' + c.code +
            ', ' + L.fmtPct(a.result.percent) + ' %, протокол № ' + a.protocolNo,
            at, auto ? 'Система (' + L.shortFio(s.fio) + ')' : L.shortFio(s.fio) + ', слушатель', { cat: 'exam', course: c.id });
        L.save();
    };

    /* Переоформить протокол (ТЗ, разд. 9: ошибка в протоколе — аннулирование и новый номер).
       Старый номер аннулируется с причиной и остаётся в истории и реестре; та же попытка получает новый номер,
       результат не меняется, пересдавать не нужно. */
    L.reissueProtocol = function (a, reason, byFio) {
        if (a.status !== 'finished' || !a.protocolNo) { return null; }
        var c = L.course(a.courseId), now = Date.now(), old = a.protocolNo;
        var no = nextProtocolNo(c);
        if (!a.protocolHistory) { a.protocolHistory = []; }
        a.protocolHistory.push({ no: old, date: a.protocolDate, annulledAt: now, reason: reason, by: byFio, newNo: no });
        a.protocolNo = no;
        a.protocolDate = now;
        a.replaces = old;
        return { old: old, no: no };
    };

    /* Все протоколы: действующие, аннулированные вместе с попыткой и переоформленные (старые номера) */
    L.protocolList = function (courseIds) {
        var out = [];
        L.state.attempts.forEach(function (a) {
            if (!a.protocolNo || (courseIds && courseIds.indexOf(a.courseId) < 0)) { return; }
            (a.protocolHistory || []).forEach(function (h) {
                out.push({ a: a, no: h.no, date: h.date, state: 'reissued', annul: { at: h.annulledAt, reason: h.reason, by: h.by }, newNo: h.newNo });
            });
            out.push({ a: a, no: a.protocolNo, date: a.protocolDate, state: a.status === 'annulled' ? 'annulled' : 'valid',
                annul: a.status === 'annulled' ? a.annul : null, replaces: a.replaces || null });
        });
        return out.sort(function (x, y) { return x.no < y.no ? -1 : (x.no > y.no ? 1 : 0); });
    };

    /* Один протокол попытки по номеру (по умолчанию — действующий) */
    L.protocolOf = function (a, no) {
        if (!a || !a.protocolNo) { return null; }
        var list = L.protocolList([a.courseId]).filter(function (p) { return p.a === a; });
        for (var i = 0; i < list.length; i++) { if (list[i].no === (no || a.protocolNo)) { return list[i]; } }
        return null;
    };

    /* ------------------------------------------------------------------ уход со страницы во время экзамена */

    /* Считаем, сколько раз слушатель ушёл со страницы попытки (другая вкладка, свёрнутое окно) и на сколько.
       Попытку это не останавливает: запись видит экзаменатор. */
    function closeAway(a, now, silent) {
        var w = a.away;
        if (!w || !w.since) { return false; }
        var ms = Math.max(1000, now - w.since);
        w.since = null;
        w.count++;
        w.ms += ms;
        var c = L.course(a.courseId), s = L.student(a.studentId);
        L.addLog('Уход со страницы экзамена на ' + L.fmtSpent(ms) + ': ' + c.code + ', попытка ' + a.number +
            ' (всего ' + w.count + ' ' + L.plural(w.count, 'раз', 'раза', 'раз') + ', ' + L.fmtSpent(w.ms) + ')', now, L.shortFio(s.fio) + ', слушатель', { cat: 'exam', course: c.id });
        if (!silent) { L.save(); }
        return true;
    }

    L.closeAway = closeAway;

    function viewedAttempt() {
        if (!L.state || !L.state.loggedIn || L.state.role !== 'student') { return null; }
        var box = app.querySelector('.exam[data-attempt]');
        var a = box ? L.attemptById(box.getAttribute('data-attempt')) : null;
        return a && a.status === 'inprogress' ? a : null;
    }

    function awayStart() {
        var a = viewedAttempt();
        if (!a) { return; }
        if (!a.away) { a.away = { count: 0, ms: 0, since: null }; }
        if (!a.away.since) { a.away.since = Date.now(); L.save(); }
    }

    function awayEnd() {
        if (!L.state) { return; }
        var now = Date.now(), changed = false, gone = 0;
        L.state.attempts.forEach(function (a) {
            if (a.status !== 'inprogress' || a.studentId !== L.state.studentId || !a.away || !a.away.since) { return; }
            var before = a.away.ms;
            closeAway(a, now, true);
            changed = true;
            gone = a.away.ms - before;
        });
        if (!changed) { return; }
        L.save();
        /* слушатель сразу видит, что уход записан */
        if (L.state.loggedIn && L.state.role === 'student' && L.toast) {
            L.toast('<strong>Уход со страницы зафиксирован:</strong> ' + L.fmtSpent(gone) + '. Запись видит экзаменатор.');
        }
    }

    L.finalizeExpired = function (now) {
        var changed = false;
        L.state.attempts.forEach(function (a) {
            if (a.status === 'inprogress' && now >= a.deadlineAt) { L.finishAttempt(a, a.deadlineAt, true); changed = true; }
        });
        return changed;
    };

    /* ------------------------------------------------------------------ попытки */

    /* Вопросы попытки: из каждого раздела — заданное число случайных вопросов */
    function drawQuestions(courseId) {
        var b = L.bank(courseId), cfg = L.cfg(courseId), out = [];
        b.sections.forEach(function (sec) {
            var qs = b.questions.filter(function (q) { return q.sectionId === sec.id; });
            var n = Math.max(0, Math.min(sec.pick, qs.length));
            var chosen;
            if (n >= qs.length) {
                chosen = qs.slice();
            } else {
                var idx = shuffle(qs.map(function (_, i) { return i; })).slice(0, n).sort(function (x, y) { return x - y; });
                chosen = idx.map(function (i) { return qs[i]; });
            }
            if (cfg.shuffleQuestions) { shuffle(chosen); }
            out = out.concat(chosen);
        });
        out = L.clone(out);
        if (cfg.shuffleOptions) {
            out.forEach(function (q) { if (q.options && !q.fixedOrder) { shuffle(q.options); } });
        }
        return out;
    }

    function newAttempt(studentId, courseId, number, startedAt, questions) {
        var cfg = L.cfg(courseId);
        return {
            id: 'a' + (L.state.attempts.length + 1),
            studentId: studentId,
            courseId: courseId,
            number: number,
            status: 'inprogress',
            startedAt: startedAt,
            deadlineAt: startedAt + cfg.minutes * MIN,
            finishedAt: null,
            extraMinutes: 0,
            passPercent: cfg.passPercent,
            sections: L.bank(courseId).sections.map(function (s) { return { id: s.id, title: s.title }; }),
            questions: questions,
            answers: {},
            flags: {},
            reported: {},
            away: { count: 0, ms: 0, since: null },
            current: 0,
            result: null,
            protocolNo: null
        };
    }

    function wrongAnswer(q) {
        if (q.type === 'single') {
            return q.options.filter(function (o) { return !o.correct; })[0].id;
        }
        if (q.type === 'multi') {
            return [q.options.filter(function (o) { return o.correct; })[0].id, q.options.filter(function (o) { return !o.correct; })[0].id];
        }
        var ans = {};
        q.pairs.forEach(function (p, i) { ans[p.id] = q.pairs[(i + 1) % q.pairs.length].id; });
        return ans;
    }

    function rightAnswer(q) {
        if (q.type === 'single') { return q.options.filter(function (o) { return o.correct; })[0].id; }
        if (q.type === 'multi') { return q.options.filter(function (o) { return o.correct; }).map(function (o) { return o.id; }); }
        var ans = {};
        q.pairs.forEach(function (p) { ans[p.id] = p.id; });
        return ans;
    }

    /* Вопросы готовой попытки: из каждого раздела столько, сколько берёт экзамен.
       Сначала вопросы, названные в seed (wrong, skip, partial), затем остальные по порядку раздела со сдвигом —
       чтобы у разных слушателей были разные наборы. */
    function seedQuestions(seed, shift) {
        var b = L.bank(seed.courseId), named = seed.wrong.concat(seed.skip, Object.keys(seed.partial)), out = [];
        b.sections.forEach(function (sec) {
            var qs = b.questions.filter(function (q) { return q.sectionId === sec.id; });
            var n = Math.max(0, Math.min(sec.pick, qs.length));
            var chosen = qs.filter(function (q) { return named.indexOf(q.id) >= 0; });
            for (var k = 0; k < qs.length && chosen.length < n; k++) {
                var q = qs[(k + shift) % qs.length];
                if (chosen.indexOf(q) < 0) { chosen.push(q); }
            }
            out = out.concat(qs.filter(function (q) { return chosen.indexOf(q) >= 0; }));
        });
        return L.clone(out);
    }

    /* Готовые попытки других слушателей (для списка экзаменатора и реестра) */
    function buildSeedAttempt(seed, index) {
        var c = L.course(seed.courseId), s = L.student(seed.studentId);
        var started = L.state.t0 - seed.startedMinAgo * MIN;
        if (!L.state.consent[s.id] && DATA.firstLogin.indexOf(s.id) < 0) { L.state.consent[s.id] = started - 3 * DAY; }
        var a = newAttempt(seed.studentId, seed.courseId, 1, started, seedQuestions(seed, index || 0));
        a.questions.forEach(function (q) {
            if (seed.skip.indexOf(q.id) >= 0) { return; }
            if (seed.partial[q.id]) { a.answers[q.id] = seed.partial[q.id].slice(); return; }
            a.answers[q.id] = seed.wrong.indexOf(q.id) >= 0 ? wrongAnswer(q) : rightAnswer(q);
        });
        L.state.attempts.push(a);
        var meta = { cat: 'exam', course: c.id };
        L.addLog('Попытка 1 начата: ' + c.code, started, L.shortFio(s.fio) + ', слушатель', meta);
        (seed.away || []).forEach(function (w) {
            a.away.count++;
            a.away.ms += w.sec * 1000;
            L.addLog('Уход со страницы экзамена на ' + L.fmtSpent(w.sec * 1000) + ': ' + c.code + ', попытка 1 (всего ' + a.away.count + ' ' +
                L.plural(a.away.count, 'раз', 'раза', 'раз') + ', ' + L.fmtSpent(a.away.ms) + ')', started + w.atMin * MIN + w.sec * 1000, L.shortFio(s.fio) + ', слушатель', meta);
        });
        if (!seed.inProgress) {
            a.status = 'finished';
            a.finishedAt = started + seed.tookMin * MIN;
            a.result = L.scoreAttempt(a);
            a.protocolNo = c.protocolPrefix + '-' + L.pad(seed.protocolNo, 6);
            a.protocolDate = a.finishedAt;
            a.examinerId = c.examinerId;
            L.state.protocolSeq[c.protocolPrefix] = Math.max(L.state.protocolSeq[c.protocolPrefix] || 0, seed.protocolNo);
            L.addLog('Попытка 1 завершена: ' + c.code + ', ' + L.fmtPct(a.result.percent) + ' %, протокол № ' + a.protocolNo,
                a.finishedAt, L.shortFio(s.fio) + ', слушатель', meta);
        } else {
            a.current = Object.keys(a.answers).length;
        }
    }

    L.initState = function () {
        var now = Date.now();
        L.state = {
            v: 4,
            t0: now,
            db: L.clone(SEED),
            expelled: [],
            settings: L.clone(SEED_SETTINGS),
            seq: { student: 0, staff: 0, course: 0 },
            loggedIn: false,
            loginFails: 0,
            consent: {},
            role: 'student',
            studentId: 'ivanov',
            staffId: null,
            lecturesRead: {},
            practice: {},
            earlyOpen: {},
            readHow: {},
            lastLecture: {},
            lecturePos: {},
            extraAttempts: {},
            bank: {},
            examConfig: {},
            training: {},
            attempts: [],
            protocolSeq: {},
            reports: [],
            log: []
        };
        bindDb();
        /* дата записи и срок доступа (по умолчанию 60 дней с записи); запись на курс — в журнале от имени администратора */
        var adm = L.byId(DATA.staff, 'admin1');
        DATA.enrollments.forEach(function (e) {
            e.enrolledAt = now - e.enrolledMinAgo * MIN;
            if (!e.until) { e.until = e.enrolledAt + 60 * DAY; }
            var c = L.byId(DATA.courses, e.courseId), s = L.byId(DATA.students, e.studentId);
            if (adm && c && s) {
                L.addLog('Запись на курс ' + c.code + ': ' + L.shortFio(s.fio) + ', доступ до ' + L.fmtDate(e.until), e.enrolledAt,
                    L.shortFio(adm.fio) + ', администратор', { cat: 'enroll', course: c.id });
            }
        });
        DATA.courses.forEach(function (c) {
            L.state.bank[c.id] = {
                source: 'builtin',
                sections: L.clone(c.sections),
                questions: L.clone(DATA.questions.filter(function (q) { return q.courseId === c.id; }))
            };
            L.state.examConfig[c.id] = {
                minutes: c.exam.minutes,
                attempts: c.exam.attempts,
                passPercent: c.exam.passPercent,
                sectionPassPercent: 100,
                shuffleQuestions: false,
                shuffleOptions: false
            };
        });
        DATA.enrollments.forEach(function (e) {
            L.state.lecturesRead[e.studentId + '|' + e.courseId] = e.lecturesRead.slice();
            if (DATA.firstLogin.indexOf(e.studentId) < 0 && !L.state.consent[e.studentId]) { L.state.consent[e.studentId] = now - e.enrolledMinAgo * MIN; }
        });
        (DATA.practiceSeed || []).forEach(function (p) {
            var at = now - p.minAgo * MIN, st = L.student(p.studentId), c = L.course(p.courseId);
            var no = p.pz.replace('pz', '');
            if (p.status === 'done') {
                L.state.practice[p.studentId + '|' + p.courseId + '|' + p.pz] = { status: 'done', checkedAt: at, by: L.byId(DATA.staff, c.teacherId).fio };
            } else {
                L.state.practice[p.studentId + '|' + p.courseId + '|' + p.pz] = { status: 'review', text: p.text, file: null, sentAt: at };
                L.addLog('Практическое занятие №' + no + ' отправлено на проверку: ' + c.code, at, L.shortFio(st.fio) + ', слушатель', { cat: 'study', course: c.id });
            }
        });
        DATA.seedAttempts.forEach(buildSeedAttempt);
        L.state.log.sort(function (a, b) { return a.at - b.at; });
        L.save();
    };

    L.resetState = function () {
        try { window.localStorage.removeItem(KEY); } catch (e) { /* хранилище недоступно */ }
        L.initState();
    };

    /* ------------------------------------------------------------------ доступ к экзамену */

    L.examStatus = function (studentId, courseId, now) {
        var c = L.course(courseId), e = L.enrollment(studentId, courseId) || { enrolledAt: L.state.t0 }, cfg = L.cfg(courseId);
        var key = studentId + '|' + courseId;
        var read = L.state.lecturesRead[key] || [];
        var unread = [];
        c.lectures.forEach(function (l, i) { if (read.indexOf(l.id) < 0) { unread.push(i + 1); } });
        var list = L.attemptsOf(studentId, courseId);
        var counted = list.filter(function (a) { return a.status !== 'annulled'; });
        var allowed = cfg.attempts + (L.state.extraAttempts[key] || 0);
        var active = null, last = null, passed = false;
        list.forEach(function (a) {
            if (a.status === 'inprogress') { active = a; }
            if (a.status === 'finished') { last = a; if (a.result.passed) { passed = true; } }
        });
        var enrolledAt = e.enrolledAt || (L.state.t0 - (e.enrolledMinAgo || 0) * MIN);
        var opensAt = enrolledAt + c.exam.delayHours * 60 * MIN;
        var counts = L.examCounts(courseId);
        var early = L.state.earlyOpen[key] || null;
        var st = {
            course: c,
            cfg: cfg,
            lecturesTotal: c.lectures.length,
            lecturesRead: c.lectures.length - unread.length,
            unread: unread,
            attemptsAllowed: allowed,
            attemptsLeft: Math.max(0, allowed - counted.length),
            attempts: list,
            active: active,
            last: last,
            latest: list.length ? list[list.length - 1] : null,
            passed: passed,
            opensAt: opensAt,
            timeOk: now >= opensAt,
            early: early,
            counts: counts,
            questions: counts.total
        };
        if (active) { st.state = 'inprogress'; }
        else if (passed) { st.state = 'passed'; }
        else if (unread.length && !early) { st.state = 'lectures'; }
        else if (!st.timeOk && !early) { st.state = 'time'; }
        else if (st.attemptsLeft <= 0) { st.state = 'noattempts'; }
        else if (!st.questions) { st.state = 'nobank'; }
        else { st.state = 'open'; }
        return st;
    };

    L.startAttempt = function (studentId, courseId) {
        var now = Date.now();
        var st = L.examStatus(studentId, courseId, now);
        if (st.state !== 'open') { return st.active; }
        var a = newAttempt(studentId, courseId, st.attempts.length + 1, now, drawQuestions(courseId));
        L.state.attempts.push(a);
        L.addLog('Попытка ' + a.number + ' начата: ' + st.course.code, now, L.shortFio(L.student(studentId).fio) + ', слушатель', { cat: 'exam', course: courseId });
        L.save();
        return a;
    };

    /* ------------------------------------------------------------------ рамка */

    function currentUserFio() {
        return L.state.role === 'student' ? L.student(L.state.studentId).fio : L.staff(L.state.role).fio;
    }

    L.currentUserFio = currentUserFio;

    L.homeHash = function () { return L.state.role === 'student' ? '#/courses' : '#/' + L.state.role; };

    /* Слушатели в полоске «Смотреть как»: демо-учётки и те, кого завёл администратор */
    function pickList() {
        return DATA.students.filter(function (s) {
            return !s.archived && (['guest', 'novikov', 'egorova'].indexOf(s.id) >= 0 || s.created);
        }).map(function (s) { return s.id; });
    }

    function syncFrame() {
        var guest = !L.state.loggedIn;
        document.documentElement.classList.toggle('is-guest', guest);
        var roles = document.querySelectorAll('[data-role]');
        for (var i = 0; i < roles.length; i++) {
            roles[i].setAttribute('aria-pressed', roles[i].getAttribute('data-role') === L.state.role ? 'true' : 'false');
        }
        var roleSel = document.getElementById('roleSelect');
        if (roleSel) { roleSel.value = L.state.role; }
        var pick = document.getElementById('studentPick');
        var sel = document.getElementById('studentSelect');
        pick.hidden = L.state.role !== 'student';
        var ids = pickList();
        if (ids.indexOf(L.state.studentId) < 0 && L.student(L.state.studentId)) { ids.push(L.state.studentId); }
        var want = ids.join('|'), have = [].map.call(sel.options, function (o) { return o.value; }).join('|');
        if (want !== have) {
            sel.innerHTML = '';
            ids.forEach(function (id) {
                var o = document.createElement('option');
                o.value = id;
                o.textContent = L.shortFio(L.student(id).fio);
                sel.appendChild(o);
            });
        }
        sel.value = L.state.studentId;
        var link = document.getElementById('userLink');
        /* имя в шапке: у слушателя — профиль (ТЗ, разд. 4), у сотрудника — его кабинет */
        link.setAttribute('href', guest ? '#/login' : (L.state.role === 'student' ? '#/profile' : L.homeHash()));
        link.setAttribute('aria-label', guest ? 'Учебный портал — вход' : (L.state.role === 'student' ? 'Профиль — ' : 'Личный кабинет — ') + currentUserFio());
        document.getElementById('userName').textContent = guest ? 'Учебный портал' : L.shortFio(currentUserFio());
        var shortName = guest ? '' : L.shortFio(currentUserFio());
        if (L.state.userShort !== shortName) { L.state.userShort = shortName; L.save(); }
    }

    L.setTitle = function (t) { document.title = t + ' — Учебный центр'; };

    var HOME_ICON = L.HOME_ICON = '<svg class="crumbs__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3L12 3z"/></svg>';

    /* Куда попадает слушатель после входа: один курс — сразу в курс, несколько — «Мои курсы» */
    L.startHash = function () {
        return L.homeHash();   /* единый вид: всегда «Мои курсы» (решение заказчика) */
    };

    /* Кнопка «назад на шаг» над заголовком: слушатель — к странице курса (а со страницы курса — в «Мои курсы»),
       экзаменатор и преподаватель — к своему списку */
    function backLink(opts) {
        if (!L.state || !L.state.loggedIn) { return ''; }
        if (opts.back) { return '<a class="back-link" href="' + opts.back.href + '"><span aria-hidden="true">←</span> ' + L.esc(opts.back.text) + '</a>'; }
        if (!opts.crumbs) { return ''; }
        var href = '', text = '', i;
        if (L.state.role === 'student') {
            for (i = 0; i < opts.crumbs.length; i++) {
                if (opts.crumbs[i].href && opts.crumbs[i].href.indexOf('#/course/') === 0) { href = opts.crumbs[i].href; text = 'К разделам курса'; break; }
            }
            if (!href) { href = L.homeHash(); text = 'Мои курсы'; }
        } else {
            for (i = opts.crumbs.length - 1; i >= 0; i--) {
                if (opts.crumbs[i].href) { href = opts.crumbs[i].href; text = opts.crumbs[i].text; break; }
            }
        }
        if (!href) { return ''; }
        return '<a class="back-link" href="' + href + '"><span aria-hidden="true">←</span> ' + L.esc(text) + '</a>';
    }

    /* У сотрудника с несколькими ролями (ТЗ, разд. 3) — переключатель кабинетов под своим логином */
    var ROLE_ORDER = ['teacher', 'examiner', 'admin'];
    var ROLE_CAB = { teacher: 'Преподаватель', examiner: 'Экзаменатор', admin: 'Администратор' };

    function roleSwitch() {
        if (!L.state || !L.state.loggedIn || L.state.role === 'student' || !L.state.staffId) { return ''; }
        var me = L.byId(DATA.staff, L.state.staffId);
        if (!me || me.roles.length < 2 || me.roles.indexOf(L.state.role) < 0) { return ''; }
        return '<p class="role-switch"><span class="role-switch__label">Ваши роли:</span>' + ROLE_ORDER.filter(function (r) { return me.roles.indexOf(r) >= 0; }).map(function (r) {
            return r === L.state.role ? '<span class="role-switch__item" aria-current="true">' + ROLE_CAB[r] + '</span>'
                : '<button type="button" class="role-switch__item" data-switch-role="' + r + '">' + ROLE_CAB[r] + '</button>';
        }).join('') + '</p>';
    }

    /* Тёмная полоса с заголовком экрана: opts = { crumbs, sub, wide, tabs } */
    L.hero = function (title, opts) {
        opts = opts || {};
        var html = '<section class="page-hero page-hero--portal"><div class="container' + (opts.wide === 'table' ? ' container--wide' : (opts.wide ? ' is-wide' : '')) + '">' +
            backLink(opts) + '<h1>' + L.esc(title) + '</h1>';
        if (opts.sub) { html += '<p class="portal-user">' + L.esc(opts.sub) + '</p>' + roleSwitch(); }
        if (opts.crumbs) {
            html += '<nav aria-label="Путь"><ol class="crumbs">' + opts.crumbs.map(function (c, i) {
                if (i === 0 && c.href && L.state && L.state.loggedIn && c.href === L.homeHash()) {
                    return '<li><a class="crumbs__home" href="' + c.href + '">' + HOME_ICON + '<span>' + L.esc(c.text) + '</span></a></li>';
                }
                return '<li>' + (c.href ? '<a href="' + c.href + '">' + L.esc(c.text) + '</a>' : L.esc(c.text)) + '</li>';
            }).join('') + '</ol></nav>';
        }
        if (opts.tabs) {
            html += '<nav class="hero-tabs" aria-label="' + L.esc(opts.tabsLabel || 'Разделы кабинета') + '">' + opts.tabs.map(function (t) {
                return '<a href="' + t.href + '"' + (t.current ? ' aria-current="page"' : '') + '>' +
                    (t.short ? '<span class="tab-full">' + L.esc(t.text) + '</span><span class="tab-short">' + L.esc(t.short) + '</span>' : L.esc(t.text)) +
                    (t.badge ? ' <span class="tab-badge"><span class="visually-hidden">' + L.esc(t.badgeLabel || '') + ': </span>' + t.badge + '</span>' : '') + '</a>';
            }).join('') + '</nav>';
        }
        return html + '</div></section>';
    };

    /* Короткое подтверждение действия поверх страницы: видно, даже если список прокручен. Само исчезает. */
    var toastTimer = null;
    L.toast = function (html) {
        var el = document.getElementById('toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'toast';
            el.className = 'toast';
            el.setAttribute('role', 'status');
            document.body.appendChild(el);
            el.addEventListener('click', function (e) { if (e.target.closest('a, button')) { el.hidden = true; } });
        }
        el.innerHTML = '<p>' + html + '</p><button type="button" class="toast__close" aria-label="Закрыть">&times;</button>';
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.hidden = true; }, 7000);
    };

    /* Строка под заголовком экрана: зачем экран и что на нём делают */
    L.lead = function (text) { return '<p class="page-lead">' + L.esc(text) + '</p>'; };

    /* Печать отдельного листа (логин и пароль слушателя): на время печати виден только он */
    L.printSlip = function (html) {
        var el = document.getElementById('printSlip');
        if (!el) {
            el = document.createElement('div');
            el.id = 'printSlip';
            el.className = 'print-slip';
            el.setAttribute('aria-hidden', 'true');
            document.body.appendChild(el);
        }
        el.innerHTML = html;
        document.documentElement.classList.add('is-printing-slip');
        window.print();
    };

    L.endSlip = function () { document.documentElement.classList.remove('is-printing-slip'); };
    window.addEventListener('afterprint', L.endSlip);

    /* Текст для сообщения: одна точка в конце, даже если он кончается инициалами («Петров А. В.») */
    L.sentence = function (t) { return String(t).replace(/\.+$/, '') + '.'; };

    /* Пароль для новой учётной записи: без похожих букв и цифр (l и 1, O и 0) */
    L.newPassword = function () {
        var abc = 'abcdefghjkmnpqrstuvwxyz', dig = '23456789', out = '', r = new Uint32Array(8);
        try { window.crypto.getRandomValues(r); } catch (e) { for (var k = 0; k < 8; k++) { r[k] = Math.floor(Math.random() * 1e9); } }
        for (var i = 0; i < 8; i++) { out += (i === 4 ? '-' : '') + (i % 4 < 2 ? abc.charAt(r[i] % abc.length) : dig.charAt(r[i] % dig.length)); }
        return out;
    };

    /* Значок состояния в строке списка: done — выполнено, wait — на проверке, back — вернули, lock — закрыто, empty — не выполнено */
    L.stateIcon = function (kind, label) {
        var svg = {
            done: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg>',
            wait: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v5l3 2"/></svg>',
            back: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.5v.5"/></svg>',
            lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
            empty: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg>'
        }[kind];
        return '<span class="st-ico st-ico--' + kind + '" title="' + L.esc(label) + '">' + svg + '<span class="visually-hidden">' + L.esc(label) + '. </span></span>';
    };

    /* ------------------------------------------------------------------ окна */

    var modalEl = null, modalReturn = null, modalHandler = null;

    L.openModal = function (opts) {
        L.closeModal(true);
        modalReturn = document.activeElement;
        modalHandler = opts.onAction || null;
        var root = document.getElementById('modalRoot');
        root.innerHTML = '<div class="modal" data-modal-backdrop>' +
            '<div class="modal__dialog' + (opts.wide ? ' modal__dialog--wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
            '<div class="modal__head"><h2 id="modalTitle">' + L.esc(opts.title) + '</h2>' +
            '<button type="button" class="modal__close" data-modal="cancel" aria-label="Закрыть">&times;</button></div>' +
            '<div class="modal__body">' + opts.body + '</div>' +
            '<div class="modal__foot">' + opts.foot + '</div>' +
            '</div></div>';
        modalEl = root.firstChild;
        document.body.classList.add('modal-open');
        void modalEl.offsetWidth;
        modalEl.classList.add('is-open');
        var first = modalEl.querySelector(opts.focus || '.modal__foot .btn-primary');
        if (first) { first.focus(); }
        return modalEl;
    };

    L.closeModal = function (instant) {
        if (!modalEl) { return; }
        var el = modalEl, back = modalReturn;
        modalEl = null; modalReturn = null; modalHandler = null;
        document.body.classList.remove('modal-open');
        if (instant) {
            if (el.parentNode) { el.parentNode.removeChild(el); }
        } else {
            el.classList.add('is-closing');
            el.classList.remove('is-open');
            setTimeout(function () { if (el.parentNode) { el.parentNode.removeChild(el); } }, 160);
        }
        if (back && document.body.contains(back) && back.focus) { back.focus(); }
    };

    L.modalOpen = function () { return !!modalEl; };

    function onModalClick(e) {
        if (!modalEl) { return; }
        if (e.target === modalEl) { L.closeModal(); return; }
        var btn = e.target.closest('[data-modal]');
        if (!btn) { return; }
        var name = btn.getAttribute('data-modal');
        if (name === 'cancel') { L.closeModal(); return; }
        if (modalHandler) { modalHandler(name, btn, modalEl); }
    }

    function onModalKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); L.closeModal(); return; }
        if (e.key !== 'Tab') { return; }
        var items = modalEl.querySelectorAll('button, [href], textarea, input, select');
        if (!items.length) { return; }
        var first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    function askReset() {
        L.openModal({
            title: 'Сбросить демо',
            body: '<p>Все попытки, ответы, отметки о лекциях, настройки экзамена и загруженные вопросы вернутся к начальному состоянию. Слушатели, сотрудники, записи на курс и настройки из админ-панели — тоже.</p>',
            foot: '<button type="button" class="btn btn-primary" data-modal="reset">Сбросить демо</button>' +
                '<button type="button" class="btn btn-secondary" data-modal="cancel">Отмена</button>',
            onAction: function () {
                L.resetState();
                var t = document.getElementById('toast');
                if (t) { t.hidden = true; }
                L.closeModal(true);
                L.endSlip();
                [L.onReset, L.onResetExaminer, L.onResetAdmin].forEach(function (fn) { if (fn) { fn(); } });
                L.go('#/login');
            }
        });
    }

    /* ------------------------------------------------------------------ маршруты */

    L.go = function (hash) {
        if (location.hash === hash) { L.render(); } else { location.hash = hash; }
    };

    L.render = function () {
        L.finalizeExpired(Date.now());
        syncFrame();
        var parts = location.hash.replace(/^#\/?/, '').split('/').map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
        var role = L.state.role, handler;
        if (!L.state.loggedIn) {
            if (parts[0] !== 'login') { location.hash = '#/login'; return; }
            L.routes['public'].login();
            return;
        }
        if (parts[0] === 'login') { location.hash = L.startHash(); return; }
        /* первый вход слушателя: без согласия на обработку персональных данных дальше не пускаем */
        if (role === 'student' && !L.state.consent[L.state.studentId]) { L.routes['public'].consent(); return; }
        if (role === 'student') {
            handler = L.routes.student[parts[0]];
            if (!handler) { location.hash = '#/courses'; return; }
            handler(parts.slice(1));
            return;
        }
        if (parts[0] !== role) { location.hash = '#/' + role; return; }
        handler = L.routes[role][parts[1] || 'index'];
        if (!handler) { location.hash = '#/' + role; return; }
        handler(parts.slice(2));
    };

    function tick() {
        var now = Date.now();
        var viewed = app.querySelector('.exam[data-attempt]');
        var viewedId = viewed ? viewed.getAttribute('data-attempt') : null;
        if (L.finalizeExpired(now)) {
            if (viewedId && L.attemptById(viewedId).status !== 'inprogress') {
                L.closeModal(true);
                location.hash = '#/protocol/' + viewedId;
            } else if (!L.modalOpen()) {
                L.render();
            }
            return;
        }
        var i, ms;
        var timers = document.querySelectorAll('[data-timer]');
        for (i = 0; i < timers.length; i++) {
            ms = parseInt(timers[i].getAttribute('data-timer'), 10) - now;
            timers[i].textContent = L.fmtTimer(ms);
            if (timers[i].parentNode.id === 'examTimer') { timers[i].parentNode.classList.toggle('is-low', ms <= 5 * MIN); }
        }
        var remain = document.querySelectorAll('[data-remain]');
        for (i = 0; i < remain.length; i++) {
            remain[i].textContent = L.fmtLeft(parseInt(remain[i].getAttribute('data-remain'), 10) - now);
        }
        var untils = document.querySelectorAll('[data-until]');
        for (i = 0; i < untils.length; i++) {
            ms = parseInt(untils[i].getAttribute('data-until'), 10) - now;
            if (ms <= 0) { if (!L.modalOpen()) { L.render(); } return; }
            untils[i].textContent = L.fmtLeft(ms);
        }
        L.tickers.forEach(function (fn) { fn(now); });
    }

    /* ------------------------------------------------------------------ запуск */

    L.start = function () {
        L.state = load();
        if (!L.state) { L.initState(); } else { bindDb(); }
        document.body.classList.add('portal');

        document.addEventListener('keydown', function (e) {
            if (modalEl) { onModalKey(e); return; }
            if (L.onKey) { L.onKey(e); }
        });

        document.getElementById('modalRoot').addEventListener('click', onModalClick);

        /* «Смотреть как» показывает демо-сотрудников стенда; в роли слушателя — того, кто уже давал согласие (иначе гостя) */
        function viewAs(role) {
            if (!L.state.loggedIn) { return; }
            L.state.role = role;
            L.state.staffId = null;
            if (role === 'student' && !L.state.consent[L.state.studentId]) { L.state.studentId = 'guest'; }
            L.save();
            L.go(L.startHash());
        }

        document.querySelector('.view-as').addEventListener('click', function (e) {
            var roleBtn = e.target.closest('[data-role]');
            if (roleBtn) { viewAs(roleBtn.getAttribute('data-role')); return; }
            if (e.target.closest('[data-reset]')) { askReset(); }
        });

        var roleSelect = document.getElementById('roleSelect');
        if (roleSelect) { roleSelect.addEventListener('change', function () { viewAs(this.value); }); }

        /* переключатель кабинетов у сотрудника с несколькими ролями: вошедший остаётся собой */
        app.addEventListener('click', function (e) {
            var b = e.target.closest('[data-switch-role]');
            if (!b || !L.state.loggedIn) { return; }
            L.state.role = b.getAttribute('data-switch-role');
            L.addLog('Переход в кабинет: ' + ROLE_CAB[L.state.role].toLowerCase(), null, null, { cat: 'auth' });
            L.save();
            L.go(L.startHash());
        });

        document.getElementById('studentSelect').addEventListener('change', function () {
            L.state.studentId = this.value;
            L.save();
            L.go(L.startHash());
        });

        /* «Перейти к содержимому»: адрес страницы занят маршрутами, поэтому переносим фокус сами */
        document.querySelector('.skip-link').addEventListener('click', function (e) { e.preventDefault(); app.focus(); });

        var burger = document.getElementById('burgerBtn');
        var mainNav = document.getElementById('mainNav');
        if (burger && mainNav) {
            burger.addEventListener('click', function () {
                var open = mainNav.classList.toggle('open');
                burger.setAttribute('aria-expanded', open ? 'true' : 'false');
                burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
            });
        }

        window.addEventListener('hashchange', function () { L.closeModal(true); L.endSlip(); window.scrollTo(0, 0); L.render(); });

        /* Другая вкладка изменила данные — показываем актуальное */
        window.addEventListener('storage', function (e) {
            if (e.key === KEY) { var fresh = load(); if (fresh) { L.state = fresh; bindDb(); if (!L.modalOpen()) { L.render(); } } }
        });

        document.addEventListener('visibilitychange', function () { if (document.hidden) { awayStart(); } else { awayEnd(); } });
        window.addEventListener('blur', awayStart);
        window.addEventListener('focus', awayEnd);

        L.render();
        awayEnd();
        setInterval(tick, 1000);
    };

    return L;
})();
