/* Файлы без сторонних библиотек:
   - запись .xlsx и .docx (zip без сжатия + XML);
   - чтение .xlsx (zip, в том числе сжатый — через DecompressionStream браузера);
   - разбор банка вопросов Moodle XML и таблицы Excel по шаблону. */
window.LMS_FILES = (function () {
    'use strict';

    var F = {};
    var enc = new TextEncoder();

    function xml(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ------------------------------------------------------------------ zip: запись без сжатия */

    var crcTable = null;

    function crc32(bytes) {
        if (!crcTable) {
            crcTable = [];
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; }
                crcTable[n] = c >>> 0;
            }
        }
        var crc = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) { crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    /* files: [{ name, text }] → Uint8Array готового zip-архива */
    F.zip = function (files) {
        var now = new Date();
        var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
        var dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        var parts = [], central = [], offset = 0;
        files.forEach(function (f) {
            var name = enc.encode(f.name);
            var data = f.bytes || enc.encode(f.text);
            var crc = crc32(data);
            var head = new DataView(new ArrayBuffer(30));
            head.setUint32(0, 0x04034b50, true);
            head.setUint16(4, 20, true);
            head.setUint16(6, 0x0800, true);          /* имена в UTF-8 */
            head.setUint16(8, 0, true);               /* без сжатия */
            head.setUint16(10, dosTime, true);
            head.setUint16(12, dosDate, true);
            head.setUint32(14, crc, true);
            head.setUint32(18, data.length, true);
            head.setUint32(22, data.length, true);
            head.setUint16(26, name.length, true);
            head.setUint16(28, 0, true);
            parts.push(new Uint8Array(head.buffer), name, data);

            var cen = new DataView(new ArrayBuffer(46));
            cen.setUint32(0, 0x02014b50, true);
            cen.setUint16(4, 20, true);
            cen.setUint16(6, 20, true);
            cen.setUint16(8, 0x0800, true);
            cen.setUint16(10, 0, true);
            cen.setUint16(12, dosTime, true);
            cen.setUint16(14, dosDate, true);
            cen.setUint32(16, crc, true);
            cen.setUint32(20, data.length, true);
            cen.setUint32(24, data.length, true);
            cen.setUint16(28, name.length, true);
            cen.setUint32(42, offset, true);
            central.push(new Uint8Array(cen.buffer), name);
            offset += 30 + name.length + data.length;
        });
        var centralSize = central.reduce(function (s, p) { return s + p.length; }, 0);
        var end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, centralSize, true);
        end.setUint32(16, offset, true);
        var all = parts.concat(central, [new Uint8Array(end.buffer)]);
        var out = new Uint8Array(offset + centralSize + 22), pos = 0;
        all.forEach(function (p) { out.set(p, pos); pos += p.length; });
        return out;
    };

    /* ------------------------------------------------------------------ .xlsx: запись */

    function colName(i) {
        var s = '';
        i++;
        while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
        return s;
    }

    /* rows: массив строк; ячейка — строка, число или { v, bold, wrap }.
       opts: { sheet: 'Реестр', widths: [..], headerRows: 1 } */
    F.xlsx = function (rows, opts) {
        opts = opts || {};
        var sheetName = (opts.sheet || 'Лист1').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31);
        var headerRows = opts.headerRows || 0;
        var body = rows.map(function (row, r) {
            var cells = row.map(function (cell, c) {
                var ref = colName(c) + (r + 1);
                var v = cell && typeof cell === 'object' ? cell.v : cell;
                var bold = (cell && typeof cell === 'object' && cell.bold) || r < headerRows;
                if (v === null || v === undefined || v === '') { return bold ? '<c r="' + ref + '" s="1"/>' : ''; }
                if (typeof v === 'number' && isFinite(v)) {
                    return '<c r="' + ref + '" s="' + (bold ? 1 : (Math.round(v) === v ? 0 : 2)) + '"><v>' + v + '</v></c>';
                }
                return '<c r="' + ref + '" t="inlineStr" s="' + (bold ? 1 : 3) + '"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
            }).join('');
            return '<row r="' + (r + 1) + '">' + cells + '</row>';
        }).join('');
        var cols = '';
        if (opts.widths) {
            cols = '<cols>' + opts.widths.map(function (w, i) {
                return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
            }).join('') + '</cols>';
        }
        var pane = headerRows ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + headerRows + '" topLeftCell="A' + (headerRows + 1) +
            '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
        var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
        var files = [
            { name: '[Content_Types].xml', text: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
                '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
                '<Default Extension="xml" ContentType="application/xml"/>' +
                '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
                '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
                '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
                '</Types>' },
            { name: '_rels/.rels', text: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
                '</Relationships>' },
            { name: 'xl/workbook.xml', text: head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
                '<sheets><sheet name="' + xml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>' },
            { name: 'xl/_rels/workbook.xml.rels', text: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
                '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
                '</Relationships>' },
            { name: 'xl/styles.xml', text: head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
                '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
                '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
                '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
                '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
                '<cellXfs count="4">' +
                '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
                '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
                '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
                '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
                '</cellXfs></styleSheet>' },
            { name: 'xl/worksheets/sheet1.xml', text: head + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
                pane + cols + '<sheetData>' + body + '</sheetData></worksheet>' }
        ];
        return new Blob([F.zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    };

    /* ------------------------------------------------------------------ .docx: запись (лекция для скачивания) */

    /* blocks: [['h', текст] | ['p', текст] | ['li', текст]] */
    F.docx = function (title, blocks) {
        function par(text, o) {
            o = o || {};
            return '<w:p><w:pPr>' + (o.center ? '<w:jc w:val="center"/>' : '<w:jc w:val="both"/>') +
                '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after === undefined ? 120 : o.after) + '" w:line="300" w:lineRule="auto"/>' +
                (o.indent ? '<w:ind w:left="567" w:hanging="283"/>' : (o.first ? '<w:ind w:firstLine="567"/>' : '')) + '</w:pPr>' +
                '<w:r><w:rPr>' + (o.bold ? '<w:b/>' : '') + '<w:sz w:val="' + (o.size || 26) + '"/><w:szCs w:val="' + (o.size || 26) + '"/></w:rPr>' +
                '<w:t xml:space="preserve">' + xml(text) + '</w:t></w:r></w:p>';
        }
        var body = par(title, { bold: true, center: true, size: 28, after: 240 });
        blocks.forEach(function (b) {
            if (b[0] === 'h') { body += par(b[1], { bold: true, before: 200 }); }
            else if (b[0] === 'li') { body += par('– ' + b[1], { indent: true, after: 60 }); }
            else { body += par(b[1], { first: true }); }
        });
        var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
        var files = [
            { name: '[Content_Types].xml', text: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
                '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
                '<Default Extension="xml" ContentType="application/xml"/>' +
                '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
                '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
                '</Types>' },
            { name: '_rels/.rels', text: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
                '</Relationships>' },
            { name: 'word/_rels/document.xml.rels', text: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
                '</Relationships>' },
            { name: 'word/styles.xml', text: head + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
                '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
                '<w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault></w:docDefaults>' +
                '<w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style></w:styles>' },
            { name: 'word/document.xml', text: head + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body +
                '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
                '</w:body></w:document>' }
        ];
        return new Blob([F.zip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    };

    F.download = function (blob, filename) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    };

    /* ------------------------------------------------------------------ zip и .xlsx: чтение */

    function inflateRaw(bytes) {
        if (typeof DecompressionStream === 'undefined') {
            return Promise.reject(new Error('Браузер не умеет распаковывать файлы Excel. Обновите браузер или загрузите Moodle XML.'));
        }
        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
    }

    /* ArrayBuffer архива → Promise<{ имя: Uint8Array }> */
    F.unzip = function (buffer) {
        var u8 = new Uint8Array(buffer), dv = new DataView(buffer);
        var end = -1;
        for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
            if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
        }
        if (end < 0) { return Promise.reject(new Error('Это не файл Excel (.xlsx).')); }
        var count = dv.getUint16(end + 10, true), pos = dv.getUint32(end + 16, true);
        var dec = new TextDecoder('utf-8');
        var jobs = [], out = {};
        for (var n = 0; n < count; n++) {
            if (dv.getUint32(pos, true) !== 0x02014b50) { break; }
            var method = dv.getUint16(pos + 10, true);
            var csize = dv.getUint32(pos + 20, true);
            var nameLen = dv.getUint16(pos + 28, true), extraLen = dv.getUint16(pos + 30, true), commentLen = dv.getUint16(pos + 32, true);
            var local = dv.getUint32(pos + 42, true);
            var name = dec.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
            var dataStart = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
            var raw = u8.subarray(dataStart, dataStart + csize);
            (function (name, method, raw) {
                if (method === 0) { out[name] = raw; }
                else if (method === 8) { jobs.push(inflateRaw(raw).then(function (data) { out[name] = data; })); }
            })(name, method, raw);
            pos += 46 + nameLen + extraLen + commentLen;
        }
        return Promise.all(jobs).then(function () { return out; });
    };

    function parseXml(text) {
        var doc = new DOMParser().parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) { throw new Error('Файл повреждён: это не XML.'); }
        return doc;
    }

    function colIndex(ref) {
        var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
        if (!m) { return -1; }
        for (var i = 0; i < m[1].length; i++) { n = n * 26 + (m[1].charCodeAt(i) - 64); }
        return n - 1;
    }

    function allText(node, tag) {
        var list = node.getElementsByTagName(tag), s = '';
        for (var i = 0; i < list.length; i++) { s += list[i].textContent; }
        return s;
    }

    /* ArrayBuffer .xlsx → Promise<строки первого листа: [[текст ячеек]]> */
    F.readXlsx = function (buffer) {
        return F.unzip(buffer).then(function (files) {
            var dec = new TextDecoder('utf-8');
            var names = Object.keys(files);
            var sheetName = names.filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort()[0];
            if (!sheetName) { throw new Error('В файле Excel нет листов.'); }
            var shared = [];
            if (files['xl/sharedStrings.xml']) {
                var sdoc = parseXml(dec.decode(files['xl/sharedStrings.xml']));
                var si = sdoc.getElementsByTagName('si');
                for (var i = 0; i < si.length; i++) {
                    /* фонетические подсказки <rPh> в текст не входят */
                    var ph = si[i].getElementsByTagName('rPh');
                    while (ph.length) { ph[0].parentNode.removeChild(ph[0]); }
                    shared.push(allText(si[i], 't'));
                }
            }
            var doc = parseXml(dec.decode(files[sheetName]));
            var rows = [], rowEls = doc.getElementsByTagName('row');
            for (var r = 0; r < rowEls.length; r++) {
                var cells = rowEls[r].getElementsByTagName('c'), row = [];
                for (var c = 0; c < cells.length; c++) {
                    var cell = cells[c], idx = colIndex(cell.getAttribute('r'));
                    if (idx < 0) { idx = row.length; }
                    var t = cell.getAttribute('t'), v = cell.getElementsByTagName('v')[0], val = '';
                    if (t === 's') { val = v ? (shared[parseInt(v.textContent, 10)] || '') : ''; }
                    else if (t === 'inlineStr') { val = allText(cell, 't'); }
                    else { val = v ? v.textContent : ''; }
                    row[idx] = val;
                }
                for (var k = 0; k < row.length; k++) { if (row[k] === undefined) { row[k] = ''; } }
                rows.push(row);
            }
            return rows;
        });
    };

    /* ------------------------------------------------------------------ банк вопросов: общее */

    var TYPE_NAMES = {
        essay: 'эссе', numerical: 'числовой ответ', cloze: 'вложенные ответы', description: 'описание',
        ddwtos: 'перетаскивание в текст', ddimageortext: 'перетаскивание на изображение', ddmarker: 'перетаскивание маркеров',
        gapselect: 'выбор пропущенных слов', calculated: 'вычисляемый', calculatedsimple: 'простой вычисляемый',
        calculatedmulti: 'множественный вычисляемый', randomsamatch: 'случайный вопрос на соответствие', ordering: 'упорядочение'
    };

    /* HTML из Moodle → простой текст; считает картинки, которые демо не показывает */
    function plain(html, counter) {
        var s = String(html || '');
        if (!/[<&]/.test(s)) { return s.replace(/\s+/g, ' ').trim(); }
        var doc = new DOMParser().parseFromString('<div>' + s + '</div>', 'text/html');
        if (counter && doc.getElementsByTagName('img').length) { counter.images++; }
        var blocks = doc.querySelectorAll('p, br, li, div, tr');
        for (var i = 0; i < blocks.length; i++) { blocks[i].appendChild(doc.createTextNode(' ')); }
        return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function child(node, tag) {
        for (var i = 0; i < node.children.length; i++) { if (node.children[i].tagName === tag) { return node.children[i]; } }
        return null;
    }

    function children(node, tag) {
        var out = [];
        for (var i = 0; i < node.children.length; i++) { if (node.children[i].tagName === tag) { out.push(node.children[i]); } }
        return out;
    }

    function textOf(node, tag) {
        var el = node ? child(node, tag) : null;
        if (!el) { return ''; }
        var t = child(el, 'text');
        return t ? t.textContent : '';
    }

    function short(s, n) {
        s = String(s || '');
        return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
    }

    /* Собирает результат загрузки: разделы в порядке появления, вопросы с номерами разделов */
    function Collector() {
        this.sections = [];      /* [{ title, count }] */
        this.questions = [];
        this.errors = [];        /* [{ n, name, reason }] */
        this.total = 0;
        this.images = 0;
    }

    /* path — путь вложенных категорий (Moodle); раздел определяется всем путём, а не последним именем */
    Collector.prototype.add = function (sectionTitle, q, path) {
        var title = sectionTitle || 'Без раздела';
        var sec = null;
        for (var i = 0; i < this.sections.length; i++) { if (this.sections[i].title === title) { sec = this.sections[i]; } }
        if (!sec) { sec = { title: title, count: 0, none: !sectionTitle }; if (path && path.length) { sec.path = path; } this.sections.push(sec); }
        sec.count++;
        q.section = title;
        this.questions.push(q);
    };

    Collector.prototype.fail = function (n, name, reason) {
        this.errors.push({ n: n, name: short(name, 90) || 'без названия', reason: reason });
    };

    /* Общее начало всех путей («Охрана труда») в названия не идёт: остаётся «Раздел 2» и «Раздел 2 / Учения».
       Последнюю часть пути не срезаем никогда, поэтому одноимённые подкатегории разных разделов не сливаются. */
    Collector.prototype.shortenPaths = function () {
        var withPath = this.sections.filter(function (s) { return s.path; });
        if (!withPath.length) { return; }
        var limit = Math.min.apply(null, withPath.map(function (s) { return s.path.length; })) - 1;
        var common = 0;
        while (common < limit && withPath.every(function (s) { return s.path[common] === withPath[0].path[common]; })) { common++; }
        var rename = {};
        withPath.forEach(function (s) {
            var title = s.path.slice(common).join(' / ');
            rename[s.title] = title;
            s.title = title;
            s.level = s.path.length - common;
            delete s.path;
        });
        this.questions.forEach(function (q) { if (rename[q.section] !== undefined) { q.section = rename[q.section]; } });
    };

    Collector.prototype.result = function () {
        this.shortenPaths();
        /* «Без раздела» — всегда последним */
        this.sections.sort(function (a, b) { return (a.none ? 1 : 0) - (b.none ? 1 : 0); });
        return { sections: this.sections, questions: this.questions, errors: this.errors, total: this.total, images: this.images };
    };

    /* ------------------------------------------------------------------ Moodle XML */

    /* «$course$/top/Охрана труда/Раздел 2» → ['Охрана труда', 'Раздел 2']: путь вложенных категорий; «//» в Moodle — косая черта внутри названия */
    function categoryPath(path) {
        var parts = String(path || '').replace(/\/\//g, '\u0001').split('/').map(function (p) { return p.replace(/\u0001/g, '/').trim(); })
            .filter(function (p) { return p && p !== '$course$' && p !== '$module$' && p !== '$system$' && p !== '$cat$' && p !== 'top'; });
        return parts;
    }

    F.parseMoodleXml = function (text) {
        var doc = parseXml(text);
        var quiz = doc.documentElement;
        if (!quiz || quiz.tagName !== 'quiz') { throw new Error('Это не банк вопросов Moodle: в файле нет раздела <quiz>.'); }
        var col = new Collector();
        var section = [];
        var nodes = children(quiz, 'question');
        nodes.forEach(function (node) {
            var type = node.getAttribute('type');
            if (type === 'category') {
                section = categoryPath(textOf(node, 'category'));
                return;
            }
            col.total++;
            var n = col.total;
            var name = plain(textOf(node, 'name'));
            var textCounter = { images: 0 };
            var qtext = plain(textOf(node, 'questiontext'), textCounter);
            var label = name || qtext;
            var explain = plain(textOf(node, 'generalfeedback'));
            var answers, q;

            if (['multichoice', 'truefalse', 'matching', 'shortanswer'].indexOf(type) < 0) {
                col.fail(n, label, 'тип «' + (TYPE_NAMES[type] || type) + '» в демо не загружается');
                return;
            }
            if (!qtext) { col.fail(n, label, 'пустой текст вопроса'); return; }

            if (type === 'multichoice' || type === 'truefalse') {
                answers = children(node, 'answer').map(function (a) {
                    var t = plain(child(a, 'text') ? child(a, 'text').textContent : '', textCounter);
                    if (type === 'truefalse') { t = /^true$/i.test(t) ? 'Верно' : (/^false$/i.test(t) ? 'Неверно' : t); }
                    return { text: t, fraction: parseFloat(a.getAttribute('fraction')) || 0 };
                }).filter(function (a) { return a.text; });
                if (answers.length < 2) { col.fail(n, label, 'меньше двух вариантов ответа'); return; }
                var good = answers.filter(function (a) { return a.fraction > 0; });
                if (!good.length) { col.fail(n, label, 'нет верного ответа'); return; }
                var singleEl = child(node, 'single');
                var single = type === 'truefalse' || !singleEl || /^(true|1)$/i.test(singleEl.textContent.trim());
                if (single) {
                    var best = Math.max.apply(null, answers.map(function (a) { return a.fraction; }));
                    var marked = false;
                    q = { type: 'single', text: qtext, options: answers.map(function (a, i) {
                        var o = { id: 'o' + (i + 1), text: a.text };
                        if (a.fraction === best && !marked) { o.correct = true; marked = true; }
                        return o;
                    }) };
                    if (type === 'truefalse') { q.fixedOrder = true; }
                } else {
                    q = { type: 'multi', text: qtext, options: answers.map(function (a, i) {
                        var o = { id: 'o' + (i + 1), text: a.text };
                        if (a.fraction > 0) { o.correct = true; }
                        return o;
                    }) };
                    if (good.length === answers.length) { col.fail(n, label, 'все варианты отмечены верными'); return; }
                }
            } else if (type === 'matching') {
                var pairs = [], extra = [];
                children(node, 'subquestion').forEach(function (sq) {
                    var left = plain(child(sq, 'text') ? child(sq, 'text').textContent : '', textCounter);
                    var ansEl = child(sq, 'answer');
                    var right = plain(ansEl && child(ansEl, 'text') ? child(ansEl, 'text').textContent : '');
                    if (left && right) { pairs.push({ id: 'p' + (pairs.length + 1), left: left, right: right }); }
                    else if (!left && right) { extra.push(right); }
                });
                if (pairs.length < 2) { col.fail(n, label, 'в соотнесении меньше двух пар'); return; }
                q = { type: 'match', text: qtext, pairs: pairs, extra: extra };
            } else {
                var accept = children(node, 'answer').filter(function (a) { return (parseFloat(a.getAttribute('fraction')) || 0) >= 100; })
                    .map(function (a) { return plain(child(a, 'text') ? child(a, 'text').textContent : ''); }).filter(Boolean);
                if (!accept.length) { col.fail(n, label, 'нет верного ответа'); return; }
                q = { type: 'short', text: qtext, accept: accept };
            }
            if (textCounter.images) { col.images++; }
            q.explain = explain;
            q.source = name;
            col.add(section.join(' / '), q, section);
        });
        return col.result();
    };

    /* ------------------------------------------------------------------ Excel по шаблону */

    F.EXCEL_HEAD = ['Раздел', 'Вопрос', 'Варианты', 'Верные'];

    F.excelTemplate = function () {
        return F.xlsx([
            F.EXCEL_HEAD,
            ['Раздел 1', 'Какой производственный фактор называют опасным?', 'Фактор, который может привести к профессиональному заболеванию работника\nФактор, который может привести к травме или гибели работника\nЛюбой фактор, выявленный при медицинском осмотре', '2'],
            ['Раздел 3', 'В каких случаях проводится внеплановый инструктаж по охране труда?', 'Изменения в технологическом процессе, влияющие на безопасность труда\nПеред ежегодным отпуском работника\nПерерыв в работе более 60 календарных дней', '1; 3']
        ], { sheet: 'Вопросы', widths: [18, 60, 70, 12], headerRows: 1 });
    };

    /* rows — строки листа. Варианты: каждый с новой строки (или через «;»). Верные: номера вариантов через «;» или «,». */
    F.parseExcelRows = function (rows) {
        var col = new Collector();
        if (!rows.length) { throw new Error('Лист Excel пуст.'); }
        var head = rows[0].map(function (c) { return String(c || '').trim().toLowerCase(); });
        var map = {};
        ['раздел', 'вопрос', 'варианты', 'верные'].forEach(function (name) { map[name] = head.indexOf(name); });
        if (map['вопрос'] < 0 || map['варианты'] < 0 || map['верные'] < 0) {
            throw new Error('В первой строке должны быть колонки: Раздел, Вопрос, Варианты, Верные. Скачайте шаблон и заполните его.');
        }
        for (var r = 1; r < rows.length; r++) {
            var row = rows[r];
            var section = map['раздел'] >= 0 ? String(row[map['раздел']] || '').trim() : '';
            var text = String(row[map['вопрос']] || '').replace(/\s+/g, ' ').trim();
            var rawOptions = String(row[map['варианты']] || '');
            var rawGood = String(row[map['верные']] || '').trim();
            if (!text && !rawOptions.trim() && !rawGood && !section) { continue; }
            col.total++;
            var n = r + 1;
            if (!text) { col.fail(n, 'строка ' + n, 'пустой текст вопроса'); continue; }
            var options = (/\n/.test(rawOptions.trim()) ? rawOptions.split(/\r?\n/) : rawOptions.split(';'))
                .map(function (s) { return s.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
            if (options.length < 2) { col.fail(n, text, 'меньше двух вариантов ответа'); continue; }
            var nums = rawGood.split(/[;,\s]+/).filter(Boolean).map(function (s) { return parseInt(s, 10); });
            var bad = nums.some(function (x) { return !(x >= 1 && x <= options.length); });
            if (!nums.length) { col.fail(n, text, 'нет верного ответа'); continue; }
            if (bad) { col.fail(n, text, 'в колонке «Верные» указан номер, которого нет среди вариантов'); continue; }
            if (nums.length === options.length) { col.fail(n, text, 'все варианты отмечены верными'); continue; }
            col.add(section, {
                type: nums.length === 1 ? 'single' : 'multi',
                text: text,
                options: options.map(function (t, i) {
                    var o = { id: 'o' + (i + 1), text: t };
                    if (nums.indexOf(i + 1) >= 0) { o.correct = true; }
                    return o;
                }),
                explain: '',
                source: 'строка ' + n
            });
        }
        return col.result();
    };

    return F;
})();
