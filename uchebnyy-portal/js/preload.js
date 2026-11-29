/* Предзагрузка шрифта Inter: на хостинге текст сразу рисуется своим шрифтом и не «прыгает».
   С диска (file://) браузер предзагрузку шрифтов не разрешает, там шрифт и так читается мгновенно. */
(function () {
    if (location.protocol.indexOf('http') !== 0) { return; }
    ['inter-cyrillic', 'inter-latin'].forEach(function (name) {
        var link = document.createElement('link');
        link.rel = 'preload';
        link.as = 'font';
        link.type = 'font/woff2';
        link.crossOrigin = 'anonymous';
        link.href = 'fonts/' + name + '.woff2';
        document.head.appendChild(link);
    });
})();
