// ==============================================
// feed-cartelera.js - "Lo que se viene": funciones (preventa) de la cartelera dentro de la tarjeta
// ==============================================
// Pieza independiente de feed-films.js. Mira las tarjetas de película (.pelicula-card[data-id]); si la película figura
// en la cartelera de los cines (se cruza por id de TMDb con /cartelera/peliculas), le suma un bloque entre la descripción
// y la votación, con las funciones de la zona de la persona:
//   - Ya se está dando:   "En cartelera"  ·  "Hoy: 3 cines de tu zona: A, B y 1 más · Entradas desde $8.500"
//   - En preventa (todavía no estrenó, funciones más adelante):  "Funciones desde el jue 22/1"  ·  "3 cines de tu zona: ..."
//     [ Ver funciones ]     ← abre el modal de Cartelera (js/cartelera-modal.js), con horarios y precios.
// No cambia nada de lo demás de la tarjeta: votar, comentar o "¿La estás esperando?" siguen como los decida feed-films.js.
// (Compatibilidad: si una tarjeta ya trae un hueco <div class="fc-slot" data-slug="..."> también lo completa.)
// La zona sale del perfil (window._perfilData), igual que el módulo Cartelera.
// Si la tarjeta no tiene slug, o no hay funciones, no se muestra nada. Se desactiva con window.feedCarteleraNuevo = false.
(function () {
    'use strict';
    if (typeof window === 'undefined' || window.feedCarteleraNuevo === false || window._feedCarteleraListo) return;
    window._feedCarteleraListo = true;

    // El backend compara la provincia contra su slug interno: mismo catálogo que js/cartelera.js.
    var PROVINCIAS = [
        ['caba', 'Ciudad Autónoma de Buenos Aires'], ['buenos-aires', 'Buenos Aires'], ['catamarca', 'Catamarca'],
        ['chaco', 'Chaco'], ['chubut', 'Chubut'], ['cordoba', 'Córdoba'], ['corrientes', 'Corrientes'],
        ['entre-rios', 'Entre Ríos'], ['formosa', 'Formosa'], ['jujuy', 'Jujuy'], ['la-pampa', 'La Pampa'],
        ['la-rioja', 'La Rioja'], ['mendoza', 'Mendoza'], ['misiones', 'Misiones'], ['neuquen', 'Neuquén'],
        ['rio-negro', 'Río Negro'], ['salta', 'Salta'], ['san-juan', 'San Juan'], ['san-luis', 'San Luis'],
        ['santa-cruz', 'Santa Cruz'], ['santa-fe', 'Santa Fe'], ['santiago-del-estero', 'Santiago del Estero'],
        ['tierra-del-fuego', 'Tierra del Fuego'], ['tucuman', 'Tucumán']
    ];

    function normalizar(s) {
        return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    }
    function esc(t) {
        return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function slugProvincia(texto) {
        var q = normalizar(texto);
        if (!q) return null;
        for (var i = 0; i < PROVINCIAS.length; i++) {
            if (normalizar(PROVINCIAS[i][0]) === q || normalizar(PROVINCIAS[i][1]) === q) return PROVINCIAS[i][0];
        }
        return null;
    }

    function zona() {
        var p = window._perfilData || {};
        return { provincia: slugProvincia(p.provincia), localidad: p.localidad ? String(p.localidad) : '' };
    }

    // ------- Qué películas están en cartelera (tmdbId → slug) -------
    var mapaPromesa = null, mapaVence = 0;
    function cargarMapa() {
        var ahora = Date.now();
        if (mapaPromesa && ahora < mapaVence) return mapaPromesa;
        mapaVence = ahora + 10 * 60 * 1000;
        var token = localStorage.getItem('token');
        mapaPromesa = fetch(CONFIG.API_URL + '/cartelera/peliculas', { headers: { 'Authorization': 'Bearer ' + token } })
            .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
            .then(function (lista) {
                var m = {};
                (Array.isArray(lista) ? lista : []).forEach(function (p) {
                    var id = parseInt(p && p.tmdbId, 10);          // agendadecine a veces manda "$undefined": no se cruza
                    if (id > 0 && p.slug && !m[id]) m[id] = p.slug;
                });
                return m;
            })
            .catch(function () { mapaVence = ahora + 2 * 60 * 1000; return {}; });   // sin lista: nada se muestra, y se reintenta en 2 minutos
        return mapaPromesa;
    }

    // ------- Datos -------
    var cache = {};   // slug|provincia|localidad → promesa con las funciones

    function pedirFunciones(slug, z) {
        var clave = [slug, z.provincia, normalizar(z.localidad)].join('|');
        if (cache[clave]) return cache[clave];
        var params = 'provincia=' + encodeURIComponent(z.provincia) + (z.localidad ? '&localidad=' + encodeURIComponent(z.localidad) : '');
        var token = localStorage.getItem('token');
        var url = CONFIG.API_URL + '/cartelera/peliculas/' + encodeURIComponent(slug) + '/funciones-por-geografia?' + params;
        cache[clave] = fetch(url, { headers: { 'Authorization': 'Bearer ' + token } })
            .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
            .then(function (lista) { return Array.isArray(lista) ? lista : []; })
            .catch(function (e) { delete cache[clave]; throw e; });
        return cache[clave];
    }

    // ------- Texto -------
    function fechaCorta(iso) {
        var d = new Date(String(iso) + 'T00:00:00');
        if (isNaN(d.getTime())) return '';
        var dia = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
        return dia + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
    }
    // La fecha de hoy en Argentina ("2027-01-02"), igual en cualquier teléfono (ver carteleraFechaHoy en cartelera.js).
    function hoyArgentina() {
        try {
            var partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
            var v = function (t) { return partes.filter(function (p) { return p.type === t; })[0].value; };
            return v('year') + '-' + v('month') + '-' + v('day');
        } catch (e) {
            return new Date().toISOString().slice(0, 10);
        }
    }
    function monto(n) { return '$' + Math.round(n).toLocaleString('es-AR'); }

    // De la lista de funciones: desde qué día hay, en qué cines (los de más funciones primero) y el precio más bajo.
    function resumir(funciones) {
        var desde = null, porCine = {}, minimo = null, hayHoy = false;
        funciones.forEach(function (f) {
            if (f.esHoy) hayHoy = true;
            if (f.dia && (desde === null || f.dia < desde)) desde = f.dia;
            if (f.cineNombre) porCine[f.cineNombre] = (porCine[f.cineNombre] || 0) + 1;
            if (typeof f.precioReferencia === 'number' && (minimo === null || f.precioReferencia < minimo)) minimo = f.precioReferencia;
        });
        var cines = Object.keys(porCine).sort(function (a, b) { return porCine[b] - porCine[a] || a.localeCompare(b); });
        return { desde: desde, cines: cines, minimo: minimo, hayHoy: hayHoy, ampliada: funciones.some(function (f) { return f.zonaAmpliada; }) };
    }

    function textoCines(r) {
        var n = r.cines.length;
        var donde = r.ampliada ? 'en tu provincia' : 'de tu zona';
        var nombres = r.cines.slice(0, 2).map(esc).join(', ');
        var resto = n - 2;
        return n + (n === 1 ? ' cine ' : ' cines ') + donde + ': ' + nombres + (resto > 0 ? ' y ' + resto + ' más' : '');
    }

    // ------- Estilos -------
    function inyectarEstilos() {
        if (document.getElementById('fc-estilos')) return;
        var e = document.createElement('style');
        e.id = 'fc-estilos';
        e.textContent = [
            '.fc-caja { margin: 0 0 10px; padding: 10px 12px; border-radius: 12px; background: #fff5f3; border: 1px solid #f5d2cb; text-align: left; cursor: default; }',
            '.fc-caja.fc-en-curso { background: #f1f8f3; border-color: #cfe6d6; }',
            '.fc-en-curso .fc-tit { color: #1b6b45; }',
            '.fc-tit { font-size: .82rem; font-weight: 800; color: #9c2a1a; }',
            '.fc-tit i { margin-right: 5px; }',
            '.fc-sub { margin-top: 3px; font-size: .75rem; line-height: 1.4; color: #5b4a46; }',
            '.fc-btn { display: block; width: 100%; margin-top: 8px; padding: 9px 12px; border: 0; border-radius: 10px; cursor: pointer; font-size: .82rem; font-weight: 700; color: #fff; background: #c4321f; }',
            '.fc-btn:focus-visible { outline: 2px solid #c4321f; outline-offset: 2px; }',
            '.fc-link { display: inline-block; margin-top: 6px; font-size: .75rem; font-weight: 700; color: #c4321f; text-decoration: underline; }'
        ].join('\n');
        (document.head || document.documentElement).appendChild(e);
    }

    // ------- Modal de Cartelera (se carga la primera vez que hace falta) -------
    var cargando = {};
    function cargarScript(src) {
        if (cargando[src]) return cargando[src];
        cargando[src] = new Promise(function (ok, mal) {
            var s = document.createElement('script');
            s.src = src;
            s.onload = ok;
            s.onerror = function () { delete cargando[src]; mal(new Error('no cargó ' + src)); };
            document.head.appendChild(s);
        });
        return cargando[src];
    }
    function asegurarModal() {
        if (window.CarteleraModal) return Promise.resolve();
        var precio = window.CarteleraPrecio ? Promise.resolve() : cargarScript('js/cartelera-precio.js').catch(function () {});
        return precio.then(function () { return cargarScript('js/cartelera-modal.js'); });
    }

    function sinopsis(titulo) {
        return function () {
            var token = localStorage.getItem('token');
            return fetch(CONFIG.API_URL + '/cartelera/pelicula-info?titulo=' + encodeURIComponent(titulo), { headers: { 'Authorization': 'Bearer ' + token } })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (i) { return (i && i.sinopsis) || ''; });
        };
    }

    function abrirModal(slot, funciones, boton) {
        var card = slot.closest('.pelicula-card');
        var tituloEl = card && card.querySelector('.pelicula-titulo');
        var img = card && card.querySelector('.pelicula-poster img');
        var titulo = (tituloEl && tituloEl.textContent.trim()) || (funciones[0] && funciones[0].peliculaTitulo) || '';
        asegurarModal().then(function () {
            window.CarteleraModal.abrir({
                pelicula: titulo,
                poster: (funciones[0] && funciones[0].poster) || (img && img.getAttribute('src')) || '',
                funciones: funciones,
                genero: funciones[0] && funciones[0].genero,
                duracionMinutos: funciones[0] && funciones[0].duracionMinutos,
                cargarSinopsis: sinopsis(titulo),
                slideInicial: 1
            }, boton);
        }).catch(function () {
            // Si el modal no se pudo cargar, se sigue en el módulo Cartelera.
            window.location.hash = '#cartelera';
        });
    }

    // ------- Una tarjeta -------
    function hidratar(slot) {
        if (slot.getAttribute('data-fc')) return;
        slot.setAttribute('data-fc', '1');
        var slug = slot.getAttribute('data-slug');
        if (!slug) return;
        inyectarEstilos();

        var z = zona();
        if (!z.provincia) {
            slot.innerHTML = '<div class="fc-caja"><div class="fc-tit"><i class="fas fa-ticket-alt" aria-hidden="true"></i>Ya hay funciones cargadas</div>' +
                '<div class="fc-sub">Cargá tu zona y te mostramos qué cines la dan cerca tuyo.</div>' +
                '<a class="fc-link" href="#mi-cuenta">Completar mi zona</a></div>';
            slot.querySelector('.fc-caja').addEventListener('click', function (e) { e.stopPropagation(); });
            return;
        }

        pedirFunciones(slug, z).then(function (funciones) {
            if (!slot.isConnected || !funciones.length) { if (slot.parentNode && !funciones.length) slot.remove(); return; }
            var r = resumir(funciones);
            var cuando = r.desde ? fechaCorta(r.desde) : '';
            var enCurso = !!r.desde && r.desde <= hoyArgentina();     // ya se está dando; si no, es preventa
            var precio = r.minimo !== null ? ' · Entradas desde ' + monto(r.minimo) : '';
            var titulo = enCurso ? 'En cartelera' : (cuando ? 'Funciones desde el ' + cuando : 'Ya hay funciones');
            slot.innerHTML = '<div class="fc-caja' + (enCurso ? ' fc-en-curso' : '') + '">' +
                '<div class="fc-tit"><i class="fas fa-ticket-alt" aria-hidden="true"></i>' + esc(titulo) + '</div>' +
                '<div class="fc-sub">' + (enCurso && r.hayHoy ? 'Hoy: ' : '') + textoCines(r) + esc(precio) + '</div>' +
                '<button type="button" class="fc-btn">Ver funciones</button></div>';
            var caja = slot.querySelector('.fc-caja');
            caja.addEventListener('click', function (e) { e.stopPropagation(); });   // la tarjeta abre el detalle; esto no
            slot.querySelector('.fc-btn').addEventListener('click', function (e) {
                e.stopPropagation();
                abrirModal(slot, funciones, e.currentTarget);
            });
        }).catch(function () {
            if (slot.parentNode) slot.remove();   // sin funciones a la vista: la tarjeta queda como estaba
        });
    }

    // Una tarjeta de película: si su id está en la cartelera, se le pone el hueco entre la descripción y la votación.
    function revisarTarjeta(card) {
        if (card.getAttribute('data-fc-card')) return;
        card.setAttribute('data-fc-card', '1');
        var id = parseInt(card.getAttribute('data-id'), 10);
        if (!(id > 0)) return;
        cargarMapa().then(function (mapa) {
            var slug = mapa[id];
            if (!slug || !card.isConnected || card.querySelector('.fc-slot')) return;
            var votacion = card.querySelector('.votacion-container');
            if (!votacion || !votacion.parentNode) return;
            var slot = document.createElement('div');
            slot.className = 'fc-slot';
            slot.setAttribute('data-slug', slug);
            votacion.parentNode.insertBefore(slot, votacion);
            hidratar(slot);
        });
    }

    function buscar(raiz) {
        if (!raiz.querySelectorAll) return;
        Array.prototype.forEach.call(raiz.querySelectorAll('.pelicula-card[data-id]:not([data-fc-card])'), revisarTarjeta);
        if (raiz.matches && raiz.matches('.pelicula-card[data-id]:not([data-fc-card])')) revisarTarjeta(raiz);
        Array.prototype.forEach.call(raiz.querySelectorAll('.fc-slot:not([data-fc])'), hidratar);
        if (raiz.matches && raiz.matches('.fc-slot:not([data-fc])')) hidratar(raiz);
    }

    var pendiente = false;
    function programar() {
        if (pendiente) return;
        pendiente = true;
        (window.requestAnimationFrame || setTimeout)(function () { pendiente = false; buscar(document); });
    }

    buscar(document);
    new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) { if (muts[i].addedNodes.length) { programar(); return; } }
    }).observe(document.body, { childList: true, subtree: true });

    window.FeedCartelera = { _resumir: resumir, _slugProvincia: slugProvincia, _hoy: hoyArgentina };
})();
