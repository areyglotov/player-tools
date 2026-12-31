/*!
 * CUB Quiet 0.2.0 — experimental client-side ad filter for Lampa.
 * Reviewed against yumata/lampa-source b42bcd08a5b132d76c3e92d3d818852834d481e6.
 * No dependencies, no telemetry, no account or subscription modification.
 * Disable/remove the extension and fully restart Lampa to undo changes.
 */
(function (w) {
    'use strict';
    var KEY = '__CUB_QUIET__';
    if (w[KEY]) return;
    var L = w.Lampa;
    var state = { version: '0.2.0', active: false, late: Boolean(w.appready || w.app_time_launch),
        build: L && L.Manifest && L.Manifest.app_digital, preroll: 0, banner: 0, renewal: 0,
        noticeFilter: false };
    w[KEY] = state;
    var EMPTY = 'data:application/json;charset=utf-8,%7B%22ad%22%3A%5B%5D%7D';
    var DEFAULT_HOSTS = ['cub.best', 'cub.black', 'durex.monster', 'cubnotrip.top', 'cub.red'];
    var STYLE_ID = 'cub-quiet-promo';
    var nativeOpen, patchedOpen, notice, nativeNotice, patchedNotice;
    function log(message) {
        if (w.console && typeof w.console.log === 'function') w.console.log('[CUB Quiet] ' + message);
    }
    function adKind(method, url) {
        if (String(method).toUpperCase() !== 'GET') return '';
        try {
            var parsed = new w.URL(String(url), w.location.href);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
            var hosts = DEFAULT_HOSTS.slice();
            var manifest = w.Lampa && w.Lampa.Manifest;
            if (manifest && Array.isArray(manifest.cub_mirrors_allowed)) {
                hosts = hosts.concat(manifest.cub_mirrors_allowed);
            }
            if (hosts.indexOf(parsed.hostname.toLowerCase()) === -1) return '';
            if (parsed.pathname === '/api/ad/get/preroll') return 'preroll';
            if (parsed.pathname === '/api/ad/get/banner') return 'banner';
        } catch (e) { /* Unrecognized URLs are always passed through. */ }
        return '';
    }
    function installNotice() {
        notice = w.Lampa && w.Lampa.Notice;
        if (!notice || typeof notice.pushNotice !== 'function' || state.noticeFilter) return;
        nativeNotice = notice.pushNotice;
        patchedNotice = function (group, data, resolve) {
            if (state.active && group === 'lampa' && data && data.from === 'cub' &&
                    /^extend_premium_\d{4}_\d{1,2}$/.test(String(data.id))) {
                state.renewal++;
                log('Renewal promotion filtered');
                if (typeof resolve === 'function') resolve();
                return;
            }
            return nativeNotice.apply(this, arguments);
        };
        notice.pushNotice = patchedNotice;
        state.noticeFilter = true;
    }
    function addStyle() {
        var doc = w.document;
        if (!state.active || !doc || doc.getElementById(STYLE_ID)) return;
        var parent = doc.head || doc.documentElement;
        if (!parent) return;
        var style = doc.createElement('style');
        style.id = STYLE_ID;
        // Only the standalone promotion, not premium details or account settings.
        style.textContent = '.cub-premium:not(.cub-premium--detail){display:none!important}';
        parent.appendChild(style);
    }
    var undoPlayer = function () {};
    function hookPlayer() {
        var bus = L && L.Player && L.Player.listener;
        if (!bus || typeof bus.send !== 'function') return;
        var send = bus.send, pending, android = L.Android, open = android && android.openPlayer;
        function restore() {
            if (!pending) return;
            var p = pending;
            pending = null;
            w.clearTimeout(p.timer);
            try {
                if (p.item.iptv !== true) return;
                if (p.old) Object.defineProperty(p.item, 'iptv', p.old);
                else delete p.item.iptv;
            } catch (ignore) {}
        }
        function wrap(type, event) {
            if (type === 'start' || type === 'external' || type === 'destroy' || type === 'create') restore();
            var value = send.apply(this, arguments);
            if (state.active && type === 'create' && event && event.data) {
                try {
                    var item = event.data, old = Object.getOwnPropertyDescriptor(item, 'iptv');
                    if (!item.iptv && !item.iptv_player && (!old || (old.configurable && 'value' in old))) {
                        Object.defineProperty(item, 'iptv', {value:true, configurable:true, writable:true, enumerable:false});
                        pending = {item:item, old:old};
                        pending.timer = w.setTimeout(restore, 5000);
                    }
                } catch (ignore) { restore(); }
            }
            return value;
        }
        function launch() { restore(); return open.apply(this, arguments); }
        bus.send = wrap;
        if (typeof open === 'function') android.openPlayer = launch;
        undoPlayer = function () {
            restore();
            if (bus.send === wrap) bus.send = send;
            if (android && android.openPlayer === launch) android.openPlayer = open;
        };
        function report() {
            if (state.active && L.Noty && L.Noty.show) L.Noty.show('Player Tools 0.2.0 · Lampa ' + (L.Manifest.app_version || state.build));
        }
        if (w.appready) report();
        else if (L.Listener) L.Listener.follow('app', function (e) { if (e.type === 'ready') report(); });
    }
    state.disable = function () {
        state.active = false;
        undoPlayer();
        var proto = w.XMLHttpRequest && w.XMLHttpRequest.prototype;
        if (proto && proto.open === patchedOpen) proto.open = nativeOpen;
        if (notice && notice.pushNotice === patchedNotice) notice.pushNotice = nativeNotice;
        var style = w.document && w.document.getElementById(STYLE_ID);
        if (style && style.parentNode) style.parentNode.removeChild(style);
        log('Disabled; restart Lampa to reload ad lists.');
    };
    if (!w.XMLHttpRequest || !w.XMLHttpRequest.prototype || !w.URL) {
        log('Unsupported runtime; no changes applied.');
        return;
    }
    nativeOpen = w.XMLHttpRequest.prototype.open;
    patchedOpen = function (method, url) {
        var kind = state.active && adKind(method, url);
        if (!kind) return nativeOpen.apply(this, arguments);
        var args = Array.prototype.slice.call(arguments);
        args[1] = EMPTY;
        var result = nativeOpen.apply(this, args);
        state[kind]++;
        log('Filtered CUB ' + kind + ' list');
        return result;
    };
    try {
        w.XMLHttpRequest.prototype.open = patchedOpen;
        state.active = w.XMLHttpRequest.prototype.open === patchedOpen;
    } catch (e) {
        log('XHR hook unavailable; no changes applied.');
        return;
    }
    if (!state.active) return;
    try { hookPlayer(); } catch (e) { log("Player hook unavailable"); }
    try { installNotice(); } catch (e) { log('Renewal filter unavailable.'); }
    try { addStyle(); } catch (e) { log('Promotion style unavailable.'); }
    if (w.document && w.document.addEventListener && !w.document.documentElement) {
        w.document.addEventListener('DOMContentLoaded', function () {
            if (state.active) addStyle();
        });
    }
    if (L && L.Listener && typeof L.Listener.follow === 'function' && !w.appready) {
        L.Listener.follow('app', function (event) {
            if (state.active && event && event.type === 'ready') {
                try { installNotice(); addStyle(); } catch (e) {}
            }
        });
    }
    log('Loaded, build=' + (state.build || 'unknown') +
        (state.late ? '; installed after startup: fully restart Lampa' : '; early startup'));
    if (state.build && state.build !== 356 && state.build !== 357 && state.build !== 358) {
        log('Build outside reviewed versions; verify before relying on filtering.');
    }
})(window);
