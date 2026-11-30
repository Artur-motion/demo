/* Выполняется сразу после верхней строки, до первой отрисовки: гость или вошедший.
   От этого зависит полоска «Смотреть как», имя в шапке и ссылка «Выйти» — так при загрузке ничего не сдвигается. */
(function () {
    var guest = true, name = '';
    try {
        var s = JSON.parse(window.localStorage.getItem('dpo_lms_demo_v1') || 'null');
        if (s && s.v === 4 && s.loggedIn) { guest = false; name = s.userShort || ''; }
    } catch (e) { /* хранилище недоступно — показываем вход */ }
    if (guest) { document.documentElement.className += ' is-guest'; }
    else if (name) { document.getElementById('userName').textContent = name; }
})();
