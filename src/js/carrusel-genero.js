/* =====================================================================================================================
   carrusel-genero.js — Carruseles por GÉNERO del feed de películas (solo celular, ≤768px)

   · Cada película de un carrusel de género (Acción, Comedia, Terror…) se muestra como la tarjeta «Pregunta para vos»:
     fondo con la imagen, título, texto social y botones (Te banco / No te banco / No la vi).
   · Si te quedás quieto mirando una tarjeta ~2 segundos, el fondo pasa del póster a su TRÁILER (muteado, en bucle),
     manteniendo botones y textos. Apenas movés el scroll o arrastrás el carrusel, vuelve el póster.
   · Tráiler elegido: el mismo criterio que el modal (español antes que inglés, oficial antes que no oficial).
   · Los carruseles «Lo que se viene», «Más populares», etc. NO se tocan. Tampoco se modifica feed-films.js:
     se usa la tarjeta de siempre (oculta) para votar, así los votos, puntos y contadores funcionan igual.

   Para desactivarlo sin sacar el archivo:  window.carruselGeneroNuevo = false
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window._carruselGeneroCargado) return;
    window._carruselGeneroCargado = true;

    var ESPERA = window._cgEspera || 1000;     // quieto este tiempo → arranca el tráiler
    var MAX_MS = 45000;                        // un tráiler suena a lo sumo este tiempo seguido
    var REVELAR = (window._cgRevelar !== undefined) ? window._cgRevelar : 2500;   // ms que el video corre «por debajo» del póster antes de mostrarse (deja que YouTube esconda su botón de pausa)
    var UMBRAL = 0.85;                         // cuánto de la tarjeta tiene que verse

    function esMobile() { return !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches); }
    function activo() { return window.carruselGeneroNuevo !== false && esMobile(); }

    // ------------------------------------------------------------------ estilos
    function inyectarCSS() {
        if (document.getElementById('cgEstilos')) return;
        var G = '.fila-genero[id^="fila-genero-"]';
        var css = [
            '@media (max-width: 768px) {',
            '  ' + G + ' .fila-genero-track { gap: 8px !important; padding: 0 12px !important; scroll-padding-left: 12px; scroll-snap-type: x mandatory !important; box-sizing: border-box; }',
            '  ' + G + ' .fila-genero-track { align-items: stretch !important; }',
            '  ' + G + ' .fila-genero-slide.cg-slide { display: flex !important; flex: 0 0 100% !important; width: 100% !important; min-width: 0 !important; max-width: 100% !important; box-sizing: border-box !important; scroll-snap-align: start !important; }',
            '  ' + G + ' .fila-genero-slide.cg-slide > .pelicula-card { display: none !important; }',
            '  .cg-card.pfeed.pfeed-img { position: relative; flex: 1 1 auto; width: auto !important; max-width: none !important; margin: 6px 0 4px; min-height: 250px; padding: 56px 14px 14px; background: #1b1d24 !important; overflow: hidden; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }',
            '  .cg-img, .cg-vid, .cg-grad { position: absolute; inset: 0; }',
            '  .cg-img { background-position: center 18%; background-size: cover; background-repeat: no-repeat; z-index: 0; }',
            '  .cg-vid { z-index: 1; overflow: hidden; opacity: 0; transition: opacity .6s ease; pointer-events: none; }',
            '  .cg-vid.cg-on { opacity: 1; }',
            '  .cg-box { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; transform-origin: 50% 50%; transform: scale(var(--cg-k, 1.4)); }',
            '  .cg-box.cg-hero { left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; transform: none; }',
            '  .cg-box.cg-hero iframe { top: 50% !important; left: 50% !important; width: 300% !important; height: 300% !important; transform: translate(-50%, -50%) !important; }',
            '  .cg-box iframe { position: absolute !important; top: 0 !important; left: 0 !important; width: 100% !important; height: 100% !important; min-width: 0 !important; min-height: 0 !important; max-width: none !important; max-height: none !important; aspect-ratio: auto !important; transform: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; display: block !important; pointer-events: none; }',
            '  .cg-grad { z-index: 2; pointer-events: none; background: linear-gradient(to top, rgba(10, 12, 22, .96) 0%, rgba(10, 12, 22, .84) 42%, rgba(10, 12, 22, .3) 74%, rgba(10, 12, 22, .08) 100%); }',
            '  .cg-card .pfeed-cuerpo, .cg-card .pfeed-botones, .cg-card .pfeed-link { position: relative; z-index: 3; }',
            /* Con el tráiler a la vista se van los textos (queda solo Te banco / No te banco / No la vi) y el degradé se aligera */
            '  .cg-card .pfeed-cuerpo { transition: opacity .4s ease; }',
            '  .cg-card .cg-grad { transition: opacity .4s ease; }',
            '  .cg-card .cg-vid.cg-on ~ .pfeed-cuerpo { opacity: 0; }',
            '  .cg-card .cg-vid.cg-on ~ .cg-grad { opacity: .55; }',
            '  .cg-card .pfeed-link { align-self: flex-start; }',
            '  .cg-sonido { position: absolute; top: 10px; right: 10px; z-index: 4; width: 34px; height: 34px; padding: 0; display: none; align-items: center; justify-content: center; border: 1.5px solid rgba(255, 255, 255, .85); border-radius: 50%; background: rgba(0, 0, 0, .35); color: #fff; font-size: 14px; -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); }',
            '  .cg-card.cg-reproduciendo .cg-sonido { display: flex; }',
            '  .cg-card .pfeed-btn.cg-on-like, .cg-card .pfeed-btn.cg-on-si { background: #2fbf71; border-color: #2fbf71; color: #fff; }',
            '  .cg-card .pfeed-btn.cg-on-dislike, .cg-card .pfeed-btn.cg-on-no { background: #c0392b; border-color: #c0392b; color: #fff; }',
            '}'
        ].join('\n');
        var st = document.createElement('style');
        st.id = 'cgEstilos';
        st.textContent = css;
        document.head.appendChild(st);
    }

    // ------------------------------------------------------------------ tráiler: qué video usar
    var cacheClaves = {};                      // id → Promise<clave|null>
    function claveTrailer(id) {
        if (cacheClaves[id]) return cacheClaves[id];
        var token = localStorage.getItem('token');
        var pedir = function (lang) {
            return fetch(CONFIG.API_URL + '/movies/' + id + '/videos?language=' + lang, { headers: { 'Authorization': 'Bearer ' + token } })
                .then(function (r) { return r.ok ? r.json() : { results: [] }; })
                .then(function (d) {
                    return (d.results || [])
                        .filter(function (v) { return v && v.site === 'YouTube' && v.type === 'Trailer' && /^[A-Za-z0-9_-]{6,20}$/.test(v.key || ''); })
                        .map(function (v) { v.idiomaReal = String(v.iso_639_1 || lang.slice(0, 2)).toLowerCase(); return v; });
                })
                .catch(function () { return []; });
        };
        var esSub = function (n) { return /subtitul|subtitled|\bsubs?\.?[\s:_-]*(?:esp|spa|eng|ing|lat)/i.test(n || ''); };
        cacheClaves[id] = Promise.all(['es-MX', 'es-ES', 'en-US'].map(pedir)).then(function (rs) {
            var ops = [];
            [].concat.apply([], rs).forEach(function (v) {
                if (ops.some(function (o) { return o.key === v.key; })) return;
                var sub = esSub(v.name), idioma;
                if (v.idiomaReal === 'es') idioma = sub ? 'Inglés' : 'Español';
                else if (v.idiomaReal === 'en') idioma = 'Inglés';
                else return;
                ops.push({ key: v.key, idioma: idioma, oficial: v.official === true, sub: sub });
            });
            // mismo orden que el modal: español primero, oficial antes que no oficial
            var peso = function (o) { return (o.idioma === 'Español' ? 0 : 10) + (o.sub ? 0 : 2) + (o.oficial ? 0 : 1); };
            ops.sort(function (a, b) { return peso(a) - peso(b); });
            return ops.length ? ops[0].key : null;
        });
        return cacheClaves[id];
    }

    // ------------------------------------------------------------------ armado de las tarjetas
    function filaDe(el) {
        var f = el.closest ? el.closest('.fila-genero') : null;
        if (!f || !window._filasGenero) return null;
        for (var i = 0; i < window._filasGenero.length; i++) if ('fila-' + window._filasGenero[i].key === f.id) return window._filasGenero[i];
        return null;
    }

    function limpiarRotulo(label) { return String(label || '').replace(/^[^A-Za-zÀ-ÿ0-9]+/, '').trim(); }

    function numero(n) { return Number(n || 0).toLocaleString('es-AR'); }

    function armar(slide) {
        var nat = slide.querySelector('.pelicula-card[data-id]');
        if (!nat) return;
        var id = nat.getAttribute('data-id');
        var fila = filaDe(slide);
        var p = null;
        if (fila && fila.peliculas) for (var i = 0; i < fila.peliculas.length; i++) if (String(fila.peliculas[i].id) === String(id)) { p = fila.peliculas[i]; break; }
        var tEl = nat.querySelector('.pelicula-titulo, h3, h4');
        var titulo = (p && p.title) || (tEl && tEl.textContent.trim()) || '';
        var ruta = p && (p.backdrop_path ? 'w780' + p.backdrop_path : (p.poster_path ? 'w500' + p.poster_path : ''));
        var anio = p && p.release_date ? String(p.release_date).slice(0, 4) : '';
        var proximo = !!nat.querySelector('.card-expectativa');

        var card = document.createElement('div');
        card.className = 'pfeed pfeed-img cg-card';
        card.setAttribute('data-id', id);
        card.innerHTML =
            '<div class="cg-img"></div><div class="cg-vid"></div><div class="cg-grad"></div>' +
            '<button type="button" class="cg-sonido" data-cg="sonido" aria-label="Activar sonido"><i class="fas fa-volume-mute"></i></button>' +
            '<div class="pfeed-cuerpo" data-cg="detalle"><span class="pfeed-rotulo"></span><h4 class="pfeed-titulo"></h4><p class="pfeed-sub"></p><p class="pfeed-social"></p></div>' +
            '<div class="pfeed-botones">' + (proximo
                ? '<button type="button" class="pfeed-btn principal" data-cg="si"><i class="fas fa-check"></i> Sí</button><button type="button" class="pfeed-btn" data-cg="no"><i class="fas fa-times"></i> No</button>'
                : '<button type="button" class="pfeed-btn principal" data-cg="like"><i class="fas fa-thumbs-up"></i> Te banco</button><button type="button" class="pfeed-btn" data-cg="dislike"><i class="fas fa-thumbs-down"></i> No te banco</button>') + '</div>' +
            (proximo ? '' : '<button type="button" class="pfeed-link" data-cg="nola">No la vi</button>');
        card.querySelector('.pfeed-rotulo').textContent = [limpiarRotulo(fila && fila.label), anio].filter(Boolean).join(' · ');
        card.querySelector('.pfeed-titulo').textContent = titulo;
        card.querySelector('.pfeed-sub').textContent = proximo ? '¿La estás esperando?' : '¿Qué te pareció?';
        if (ruta) card.querySelector('.cg-img').style.backgroundImage = 'url("https://image.tmdb.org/t/p/' + ruta + '")';

        card._nat = nat;
        card._titulo = titulo;
        card._proximo = proximo;
        slide.classList.add('cg-slide');
        slide.appendChild(card);

        card.addEventListener('click', function (ev) { alTocar(card, ev); });
        sincronizar(card);
        if (typeof MutationObserver !== 'undefined') {
            var pend = false;
            new MutationObserver(function () {
                if (pend) return;
                pend = true;
                requestAnimationFrame(function () { pend = false; sincronizar(card); });
            }).observe(nat, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
        }
        if (io) io.observe(card);
    }

    // Copia a la tarjeta nueva lo que dice la de siempre (votos, si ya votaste, si la esperás)
    function sincronizar(card) {
        var nat = card._nat;
        if (!nat) return;
        var bL = card.querySelector('[data-cg="like"]'), bD = card.querySelector('[data-cg="dislike"]');
        var bS = card.querySelector('[data-cg="si"]'), bN = card.querySelector('[data-cg="no"]');
        var social = card.querySelector('.pfeed-social');
        if (card._proximo) {
            var act = nat.querySelector('.expectativa-btn.activo');
            var v = act ? act.getAttribute('data-valor') : null;
            if (bS) bS.classList.toggle('cg-on-si', v === 'true');
            if (bN) bN.classList.toggle('cg-on-no', v === 'false');
            var res = nat.querySelector('.card-expectativa-resumen');
            var tx = res && res.textContent.trim();
            social.textContent = tx || 'Todavía nadie la marcó: sé de los primeros';
        } else {
            var nl = nat.querySelector('.btn-like'), nd = nat.querySelector('.btn-dislike');
            if (bL) bL.classList.toggle('cg-on-like', !!(nl && nl.classList.contains('votado')));
            if (bD) bD.classList.toggle('cg-on-dislike', !!(nd && nd.classList.contains('votado')));
            var n = function (b) { return b ? (parseInt((b.textContent || '').replace(/\D/g, ''), 10) || 0) : 0; };
            var total = n(nl) + n(nd);
            social.textContent = total > 0 ? numero(total) + ' persona' + (total === 1 ? '' : 's') + ' ya votaron' : 'Todavía nadie la votó: sé de los primeros';
        }
    }

    // ------------------------------------------------------------------ acciones (las mismas de la tarjeta de siempre)
    function alTocar(card, ev) {
        var b = ev.target.closest ? ev.target.closest('[data-cg]') : null;
        var id = card.getAttribute('data-id');
        var nat = card._nat;
        var falso = function (el) { return { stopPropagation: function () {}, preventDefault: function () {}, target: el || card }; };
        var que = b ? b.getAttribute('data-cg') : 'detalle';
        if (que !== 'detalle') ev.stopPropagation();
        switch (que) {
            case 'like': if (window.votarPelicula) window.votarPelicula(Number(id), 'like', falso(nat.querySelector('.btn-like'))); break;
            case 'dislike': if (window.votarPelicula) window.votarPelicula(Number(id), 'dislike', falso(nat.querySelector('.btn-dislike'))); break;
            case 'si': if (window.calificarExpectativaCard) window.calificarExpectativaCard(Number(id), true, card._titulo); break;
            case 'no': if (window.calificarExpectativaCard) window.calificarExpectativaCard(Number(id), false, card._titulo); break;
            case 'nola': noLaVi(card, id); break;
            case 'sonido': alternarSonido(card); break;
            default: if (window.abrirDetallePelicula) window.abrirDetallePelicula(Number(id));
        }
    }

    function noLaVi(card, id) {
        var slide = card.closest('.fila-genero-slide');
        try { fetch(CONFIG.API_URL + '/reviews/movies/' + id + '/omitir', { method: 'POST', headers: { 'Authorization': 'Bearer ' + localStorage.getItem('token') } }); } catch (e) {}
        if (actual && actual.card === card) detener();
        if (!slide) return;
        slide.style.transition = 'opacity .25s ease';
        slide.style.opacity = '0';
        setTimeout(function () { if (slide.parentNode) slide.parentNode.removeChild(slide); if (io) io.unobserve(card); visibles.delete(card); }, 250);
    }

    // ------------------------------------------------------------------ tráiler en la tarjeta: cuándo empieza y cuándo se va
    var io = null;
    var visibles = new Map();       // tarjeta → cuánto se ve (0 a 1)
    var gen = 0;                    // sube con cada movimiento del usuario
    var timer = null;
    var actual = null;              // { card, frame, vid, maxT, respaldo }

    function modalAbierto() {
        if (document.body && document.body.style.overflow === 'hidden') return true;
        var ids = ['modalPelicula', 'modalSerie'];
        for (var i = 0; i < ids.length; i++) {
            var m = document.getElementById(ids[i]);
            if (m && window.getComputedStyle(m).display !== 'none') return true;
        }
        return !!document.querySelector('.md-tr, .comentarios-sheet-open');
    }

    function habilitado() {
        if (!activo() || document.hidden || !localStorage.getItem('token')) return false;
        var c = navigator.connection;
        if (c && c.saveData) return false;
        return !modalAbierto();
    }

    function programar() {
        clearTimeout(timer);
        timer = null;
        if (actual) return;
        timer = setTimeout(intentar, ESPERA);
    }

    function intentar() {
        timer = null;
        if (actual || !habilitado()) return;
        var mejor = null, dmin = 1e9, cy = window.innerHeight / 2;
        visibles.forEach(function (r, c) {
            if (r < UMBRAL || !c.isConnected || c.classList.contains('cg-sin')) return;
            var b = c.getBoundingClientRect();
            var d = Math.abs(b.top + b.height / 2 - cy);
            if (d < dmin) { mejor = c; dmin = d; }
        });
        if (!mejor) return;
        var g = gen, card = mejor;
        claveTrailer(card.getAttribute('data-id')).then(function (key) {
            if (!key) { card.classList.add('cg-sin'); return; }
            if (g !== gen || actual || (visibles.get(card) || 0) < UMBRAL || !habilitado()) return;
            montar(card, key);
        });
    }

    function mensaje(frame, fn) {
        try { frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: fn, args: [] }), '*'); } catch (e) {}
    }

    // Modo del video: 'hero' (por defecto) es la MISMA forma en que el modal incrusta su tráiler de fondo (mismos parámetros de YouTube,
    // iframe agrandado y centrado); 'px' y 'scale' son variantes con la API de YouTube (localStorage.cgModo).
    function modoVideo() {
        var m = 'hero';
        try { m = localStorage.getItem('cgModo') || 'hero'; } catch (e) {}
        return (m === 'px' || m === 'scale') ? m : 'hero';
    }

    function urlTrailer(key, conSonido, api) {
        return 'https://www.youtube.com/embed/' + key + '?autoplay=1&mute=' + (conSonido ? 0 : 1) +
            '&controls=0&modestbranding=1&showinfo=0&rel=0&playsinline=1' +
            (api ? '&enablejsapi=1&origin=' + encodeURIComponent(location.origin) : '');
    }

    function montar(card, key) {
        var cont = card.querySelector('.cg-vid');
        if (!cont) return;
        var f = document.createElement('iframe');
        f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
        f.setAttribute('playsinline', '');
        f.setAttribute('tabindex', '-1');
        f.setAttribute('aria-hidden', 'true');
        f.setAttribute('title', 'Tráiler');
        var modo = modoVideo(), api = true;   // siempre con la API: manda «origin» (YouTube lo exige) y avisa si reproduce o falla
        f.src = urlTrailer(key, false, api);
        var box = document.createElement('div');
        box.className = 'cg-box' + (modo === 'hero' ? ' cg-hero' : '');
        box.appendChild(f);
        cont.appendChild(box);
        ajustar(card, box);
        var a = { card: card, frame: f, box: box, vid: cont, key: key, api: api, maxT: null, respaldo: null, sonando: false };
        f.addEventListener('load', function () {
            ajustar(card, box);
            if (api) {
                try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch (e) {}
                if (window._cgSonido) { mensaje(f, 'unMute'); a.sonando = true; pintarSonido(card, true); }
            } else {
                // sin la API de YouTube no hay aviso de «ya reproduce»: el fundido se hace un instante después de cargar
                setTimeout(function () { if (actual === a) cont.classList.add('cg-on'); }, 1200);
            }
        });

        card.classList.add('cg-reproduciendo');
        actual = a;
        depurar(card, a);
        // si YouTube no avisa que está reproduciendo, se muestra igual pasado un rato
        a.respaldo = setTimeout(function () {
            if (actual !== a) return;
            if (!a.recibido) { cont.classList.add('cg-on'); return; }          // YouTube no avisa nada: se muestra igual
            setTimeout(function () { if (actual === a && a.estado !== 1) { card.classList.add('cg-sin'); detener(); } }, 4000);   // avisa pero no reproduce: se descarta
        }, 3500);
        a.maxT = setTimeout(function () { if (actual === a) detener(); }, MAX_MS);
    }

    // El video es 16:9: se agranda hasta cubrir toda la tarjeta (como el póster con «cover») y se centra con medidas en píxeles
    function ajustar(card, box) {
        var cv = card.querySelector('.cg-vid');
        var w = (cv && cv.clientWidth) || card.clientWidth || 300, h = (cv && cv.clientHeight) || card.clientHeight || 250;
        var modo = modoVideo();
        if (modo === 'hero') return;
        if (modo === 'scale') {
            // el iframe ocupa la tarjeta y se agranda con scale hasta quitar las franjas del 16:9
            var k = Math.max((h * 16) / (9 * w), (w * 9) / (16 * h), 1) * 1.03;
            box.style.setProperty('--cg-k', String(k));
            return;
        }
        // por defecto: sin transformaciones. El contenedor tiene el tamaño 16:9 que cubre la tarjeta y se centra con left/top negativos
        var ancho = Math.max(w, (h * 16) / 9), alto = (ancho * 9) / 16;
        if (alto < h) { alto = h; ancho = (h * 16) / 9; }
        ancho = Math.ceil(ancho) + 2; alto = Math.ceil(alto) + 2;
        var st = box.style;
        st.setProperty('transform', 'none', 'important');
        st.setProperty('width', ancho + 'px', 'important');
        st.setProperty('height', alto + 'px', 'important');
        st.setProperty('left', Math.round((w - ancho) / 2) + 'px', 'important');
        st.setProperty('top', Math.round((h - alto) / 2) + 'px', 'important');
    }

    // Diagnóstico: abriendo la app con ?cgdebug=1 (o localStorage.cgDebug = '1') se escribe en la tarjeta qué medidas tiene cada capa
    function depurar(card, a) {
        var dbg = false;
        try { dbg = dbg || /[?&]cgdebug/.test(location.search) || localStorage.getItem('cgDebug') === '1'; } catch (e) {}
        if (!dbg) return;
        var t = card.querySelector('.cg-dbg');
        if (!t) {
            t = document.createElement('div');
            t.className = 'cg-dbg';
            t.style.cssText = 'position:absolute;left:0;top:0;z-index:9;font:10px/1.3 monospace;color:#0f0;background:rgba(0,0,0,.75);padding:3px 5px;max-width:100%;pointer-events:none;white-space:pre-wrap';
            card.appendChild(t);
        }
        var r = function (e) { if (!e) return '-'; var b = e.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height) + ' @' + Math.round(b.left) + ',' + Math.round(b.top); };
        var n = function (e) { return e ? e.offsetWidth + 'x' + e.offsetHeight : '-'; };
        var ciclo = setInterval(function () {
            if (actual !== a) { clearInterval(ciclo); t.textContent = 'cg (sin tráiler)'; return; }
            var f = a.frame, cs = window.getComputedStyle(f);
            t.textContent = 'cg dpr=' + window.devicePixelRatio + ' win=' + window.innerWidth + 'x' + window.innerHeight +
                '\ncard ' + r(card) + '\nvid ' + n(a.vid) + ' box ' + n(a.box) + ' k=' + a.box.style.getPropertyValue('--cg-k') +
                '\niframe ' + n(f) + ' real ' + r(f) + '\nmodo ' + modoVideo() + ' estado ' + a.estado + ' vidOn ' + a.vid.classList.contains('cg-on') + '\niframe css ' + cs.width + ' x ' + cs.height + ' zoom=' + cs.zoom + ' tf=' + cs.transform;
        }, 400);
    }

    function pintarSonido(card, con) {
        var b = card.querySelector('.cg-sonido');
        if (!b) return;
        b.innerHTML = '<i class="fas ' + (con ? 'fa-volume-up' : 'fa-volume-mute') + '"></i>';
        b.setAttribute('aria-label', con ? 'Silenciar' : 'Activar sonido');
    }

    function alternarSonido(card) {
        if (!actual || actual.card !== card) return;
        actual.sonando = !actual.sonando;
        window._cgSonido = actual.sonando;
        if (actual.api) mensaje(actual.frame, actual.sonando ? 'unMute' : 'mute');
        else actual.frame.src = urlTrailer(actual.key, actual.sonando, false);      // sin API: se recarga con o sin sonido
        pintarSonido(card, actual.sonando);
    }

    function detener() {
        var a = actual;
        if (!a) return;
        actual = null;
        clearTimeout(a.maxT);
        clearTimeout(a.respaldo);
        clearTimeout(a.tRevelar);
        a.vid.classList.remove('cg-on');
        a.card.classList.remove('cg-reproduciendo');
        setTimeout(function () { if (a.box.parentNode) a.box.parentNode.removeChild(a.box); }, 400);
    }

    // Avisos de YouTube: cuando empieza a reproducir se hace el fundido; si el video no se puede incrustar, se descarta
    window.addEventListener('message', function (e) {
        if (!actual || e.source !== actual.frame.contentWindow) return;
        var d = e.data;
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
        if (!d) return;
        var estado = d.event === 'onStateChange' ? d.info : (d.info && d.info.playerState);
        actual.recibido = true;
        if (estado !== undefined) actual.estado = estado;
        // el video se muestra recién cuando YouTube avisa que está REPRODUCIENDO: así no se ve nunca el botón de pausa/play ni la carga
        if (estado === 1 && !actual.revelando) {
            actual.revelando = true;
            var ar = actual;
            ar.tRevelar = setTimeout(function () { if (actual === ar) ar.vid.classList.add('cg-on'); }, REVELAR);
        }
        // terminó (sin bucle): se vuelve al póster
        if (estado === 0) { detener(); return; }
        // si se pausa solo (el navegador lo frena), se vuelve a lanzar; si sigue parado, se vuelve al póster
        if (estado === 2 && actual.vid.classList.contains('cg-on')) {
            mensaje(actual.frame, 'playVideo');
            var ap = actual;
            setTimeout(function () { if (actual === ap && ap.estado !== 1) detener(); }, 1500);
        }
        if (d.event === 'onError') { actual.card.classList.add('cg-sin'); actual.estado = 'error ' + d.info; detener(); }
    });

    function alMoverse() {
        gen++;
        if (actual) detener();
        programar();
    }

    // ------------------------------------------------------------------ enganche con el feed
    function escanear() {
        if (!activo()) return;
        inyectarCSS();
        var slides = document.querySelectorAll('.fila-genero[id^="fila-genero-"] .fila-genero-slide:not(.cg-slide)');
        for (var i = 0; i < slides.length; i++) {
            try { armar(slides[i]); } catch (e) { if (window.console) console.error(e); }
        }
    }

    var pendiente = false;
    function programarEscaneo() {
        if (pendiente) return;
        pendiente = true;
        requestAnimationFrame(function () { pendiente = false; escanear(); });
    }

    function iniciar() {
        if (typeof IntersectionObserver !== 'undefined') {
            io = new IntersectionObserver(function (entries) {
                entries.forEach(function (en) {
                    if (en.isIntersecting) visibles.set(en.target, en.intersectionRatio); else visibles.delete(en.target);
                    if (en.isIntersecting && en.intersectionRatio >= UMBRAL && habilitado()) claveTrailer(en.target.getAttribute('data-id'));   // se adelanta la búsqueda
                });
                if (actual && (visibles.get(actual.card) || 0) < 0.6) detener();
                programar();
            }, { threshold: [0, 0.3, 0.6, UMBRAL, 1] });
        }
        document.addEventListener('scroll', alMoverse, { capture: true, passive: true });
        document.addEventListener('touchstart', function () { clearTimeout(timer); timer = null; }, { passive: true });
        document.addEventListener('touchend', function () { if (!actual) programar(); }, { passive: true });
        document.addEventListener('touchcancel', function () { if (!actual) programar(); }, { passive: true });
        document.addEventListener('visibilitychange', function () { if (document.hidden) detener(); else programar(); });
        // si se abre un modal (o cambia la pestaña) mientras suena un tráiler, se corta
        setInterval(function () { if (actual && (!habilitado() || !actual.card.isConnected)) detener(); }, 800);
        if (typeof MutationObserver !== 'undefined') new MutationObserver(programarEscaneo).observe(document.body, { childList: true, subtree: true });
        escanear();
    }

    window._carruselGenero = { detener: detener, escanear: escanear, claveTrailer: claveTrailer };

    if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();