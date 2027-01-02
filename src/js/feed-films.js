// ==============================================
// feed-films.js - Módulo de películas
// ==============================================

// ==============================================
// LIMPIAR MODALES DUPLICADOS
// ==============================================
function limpiarModalesDuplicados() {
    const modales = document.querySelectorAll('#modalPelicula');
    if (modales.length > 1) {
        for (let i = 1; i < modales.length; i++) {
            modales[i].remove();
        }
    }
}

// ==============================================
// VARIABLES GLOBALES
// ==============================================
window.estadoPaginacion = {
    paginaActual: 1,
    totalPaginas: 1,
    totalResultados: 0,
    cargando: false
};

window.modalActualId = null;
window.peliculaActualId = null;
window._comentarioReportandoId = null;
window._replyReportandoId = null;
window._comentarioOcultandoId = null;
window._replyOcultandoId = null;
window._gifSeleccionado = null;

// ==============================================
// FUNCIÓN PARA CARGAR COMPONENTES HTML
// ==============================================
async function cargarComponente(url, contenedorId) {
    try {
        const response = await fetch(url);
        const html = await response.text();
        document.getElementById(contenedorId).innerHTML = html;
    } catch (error) {
    }
}

// ==============================================
// FUNCIÓN PARA GENERAR TARJETAS
// ==============================================

window._pintarContadorComentarios = function(el, count) {
    if (!el) return;
    el.textContent = count;
    el.closest('.btn-comentarios-card')?.classList.toggle('tiene-comentarios', count > 0);

    // Invitación de la tarjeta (mobile): ya se sabe cuántos comentarios hay, se puede mostrar.
    const card = el.closest('.pelicula-card, .serie-card');
    if (card) {
        card.dataset.comentariosListos = '1';
        window._actualizarInvitacionCard(card);
    }
};

// Línea "N votaron hoy" + botón de invitación debajo de los íconos (solo mobile; en escritorio el CSS lo oculta).
// Se muestra recién cuando se conoce la cantidad de comentarios (evita que parpadee "Sé el primero" en una tarjeta que sí tiene).
window._actualizarInvitacionCard = function (card) {
    if (!card) return;
    const caja = card.querySelector('.card-invita');
    if (!caja) return;                                   // p. ej. próximos estrenos: no llevan votación
    if (card.dataset.comentariosListos !== '1') { caja.hidden = true; return; }

    const comentarios = parseInt(card.querySelector('.comentarios-count')?.textContent || '0', 10) || 0;
    const hoy = parseInt(card.dataset.votosHoy || '0', 10) || 0;

    const linea = caja.querySelector('.card-hoy');
    if (linea) {
        linea.hidden = hoy <= 0;
        linea.textContent = hoy === 1 ? '1 votó hoy' : `${hoy} votaron hoy`;
    }
    const boton = caja.querySelector('.card-btn-invita');
    if (boton) {
        boton.textContent = comentarios === 0
            ? 'Sé el primero en comentar'
            : 'Sumá tu comentario';
    }
    caja.hidden = false;
};

// Trae, en un solo pedido por tanda de 100, cuántos votos hubo HOY en cada tarjeta visible.
// tipo: 'peliculas' | 'series'
window.cargarVotosHoy = async function (tipo) {
    const esSerie = tipo === 'series';
    const cards = Array.from(document.querySelectorAll(esSerie ? '.serie-card[data-id]' : '.pelicula-card[data-id]'))
        .filter(c => c.querySelector('.card-invita'));
    if (!cards.length) return;

    const token = localStorage.getItem('token');
    const base = `${CONFIG.API_URL}/public/${esSerie ? 'series' : 'movies'}/votes-today`;
    const ids = [...new Set(cards.map(c => c.dataset.id))];

    for (let i = 0; i < ids.length; i += 100) {
        const lote = ids.slice(i, i + 100);
        try {
            const r = await fetch(`${base}?ids=${lote.join(',')}`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!r.ok) continue;
            const data = await r.json();
            cards.forEach(c => {
                if (!lote.includes(c.dataset.id)) return;
                c.dataset.votosHoy = String(data[c.dataset.id] || 0);
                window._actualizarInvitacionCard(c);
            });
        } catch (e) {}
    }
};

// ==============================================
// PREGUNTAS EN EL FEED — tarjeta "Pregunta para vos" (solo mobile)
// ----------------------------------------------
// Aparece dentro de las filas "Más populares" (películas y series) y de
// "Lo que se viene" (películas) / "Al aire hoy" (series). Elige una
// película o serie con mucha interacción que el usuario todavía no votó,
// ni comentó, ni omitió. Un toque para responder; después viene la
// acción siguiente (comentar, recomendar, compartir) y la próxima pregunta.
// En "Lo que se viene" de películas la pregunta es "¿La estás esperando?".
// Sin tope: se pregunta mientras haya títulos con los que el usuario todavía no interactuó.
// La tarjeta vive DENTRO del nodo de la fila (#fila-<key>), así que viaja
// con ella cuando las pastillas reordenan las filas.
// ==============================================
(function () {
    const A_MIRAR = 8;                       // candidatas que se consultan por fila
    const FILAS = ['fecha', 'proximamente'];
    const eventoFalso = { stopPropagation() {}, preventDefault() {}, target: document.body };

    const TIPOS = {
        peliculas: {
            selFila: key => `#fila-${key}`,
            lista: fila => fila.peliculas || [],
            titulo: p => p.title || '',
            stats: id => `/reviews/movies/${id}/stats`,
            votar: id => `/reviews/movies/${id}`,
            comentarios: id => `/comments/movies/${id}`,
            omitir: id => `/reviews/movies/${id}/omitir`,
            omitidas: '/reviews/movies/omitidas-activas',
            selTarjeta: id => `.pelicula-card[data-id="${id}"]`,
            detalle: id => window.abrirDetallePelicula && window.abrirDetallePelicula(id),
            hojaComentarios: () => window.abrirComentariosSheet && window.abrirComentariosSheet(true),
            compartir: (id, t) => window.compartirPelicula && window.compartirPelicula(id, t),
            recomendar: id => window.abrirPanelRecomendar && window.abrirPanelRecomendar(id, eventoFalso),
            // "Reseñar" = el mismo flujo de publicar que el lápiz del detalle (módulo de comunidad; se carga si hace falta).
            resenar: (id, titulo) => {
                if (typeof window.abrirWorkflowPublicacion === 'function') { window.abrirWorkflowPublicacion(id, titulo); return; }
                if (typeof window.cargarModuloComunidad !== 'function') return;
                window.cargarModuloComunidad();
                const espera = setInterval(() => {
                    if (typeof window.abrirWorkflowPublicacion === 'function') {
                        clearInterval(espera);
                        window.abrirWorkflowPublicacion(id, titulo);
                    }
                }, 100);
                setTimeout(() => clearInterval(espera), 8000);
            }
        },
        series: {
            selFila: key => `#fila-serie-${key}`,
            lista: fila => fila.series || [],
            titulo: p => p.name || '',
            stats: id => `/reviews/series/${id}/stats`,
            votar: id => `/reviews/series/${id}`,
            comentarios: id => `/series-comments/series/${id}`,
            omitir: id => `/reviews/series/${id}/omitir`,
            omitidas: '/reviews/series/omitidas-activas',
            selTarjeta: id => `.serie-card[data-id="${id}"]`,
            detalle: id => window.abrirDetalleSerie && window.abrirDetalleSerie(id),
            hojaComentarios: () => window.abrirComentariosSheetSerie && window.abrirComentariosSheetSerie(true),
            compartir: (id, t) => window.compartirSerie && window.compartirSerie(id, t),
            recomendar: id => window.abrirPanelRecomendarSerie && window.abrirPanelRecomendarSerie(id, eventoFalso),
            resenar: null          // las series todavía no tienen flujo de publicar
        }
    };

    const enUso = { peliculas: new Set(), series: new Set() };
    const omitidasCache = { peliculas: null, series: null };

    // ---------- utilidades ----------
    const api = () => CONFIG.API_URL;
    const token = () => localStorage.getItem('token');
    const auth = () => ({ 'Authorization': `Bearer ${token()}` });
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => Number(n || 0).toLocaleString('es-AR');

    function claveDia() {
        const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
        return `pfeed_${hoy}_${(token() || '').slice(-16)}`;
    }
    function leerEstado() {
        try {
            const e = JSON.parse(localStorage.getItem(claveDia()) || 'null');
            return { hechas: (e && e.hechas) || 0, vistas: (e && e.vistas) || [] };
        } catch (err) { return { hechas: 0, vistas: [] }; }
    }
    function guardarEstado(e) {
        try { localStorage.setItem(claveDia(), JSON.stringify({ hechas: e.hechas, vistas: e.vistas.slice(-60) })); } catch (err) {}
    }

    async function obtenerOmitidas(tipo) {
        if (omitidasCache[tipo]) return omitidasCache[tipo];
        try {
            const r = await fetch(api() + TIPOS[tipo].omitidas, { headers: auth() });
            omitidasCache[tipo] = new Set(r.ok ? await r.json() : []);
        } catch (e) { omitidasCache[tipo] = new Set(); }
        return omitidasCache[tipo];
    }

    // ---------- elegir la candidata ----------
    // Títulos que ya no sirven para esta pregunta (ya votó / ya respondió / ya comentó): no se vuelven a consultar.
    const descartadas = {};
    const descartadasDe = (tipo, modo) => descartadas[tipo + ':' + modo] || (descartadas[tipo + ':' + modo] = new Set());
    const MAX_PAGINAS_EXTRA = 12;            // tope de páginas nuevas que se piden al servidor en una sola búsqueda

    // La pregunta no se agota: si en la lista de la fila no queda ningún título, se piden más páginas de esa fila;
    // y si la fila se termina (ej. "Lo que se viene" es finita), se sigue con los títulos de las filas de siempre.
    async function elegir(tipo, fila, modo) {
        let cand = await buscarEnFila(tipo, fila, modo);
        if (cand) { cand.modo = modo; return cand; }
        const filas = (tipo === 'peliculas' ? window._filasGenero : window._filasSeries) || [];
        for (const key of ['fecha', 'votos']) {
            const alt = filas.find(f => f.key === key && f.cargado);
            if (!alt || alt === fila) continue;
            cand = await buscarEnFila(tipo, alt, 'voto');
            if (cand) { cand.modo = 'voto'; return cand; }
        }
        return null;
    }

    async function buscarEnFila(tipo, fila, modo) {
        for (let pagina = 0; pagina <= MAX_PAGINAS_EXTRA; pagina++) {
            const cand = await elegirEnLista(tipo, fila, modo);
            if (cand) return cand;
            if (fila.finDelCatalogo || !(await cargarMasDeLaFila(tipo, fila))) return null;
        }
        return null;
    }

    // Pide la página siguiente de la fila (la misma función que usa el carrusel al llegar al final; agrega las tarjetas).
    async function cargarMasDeLaFila(tipo, fila) {
        if (fila.cargandoMas) {                                   // el propio carrusel ya está cargando: se espera
            for (let i = 0; i < 30 && fila.cargandoMas; i++) await new Promise(r => setTimeout(r, 200));
            return true;
        }
        const track = document.getElementById(tipo === 'peliculas' ? `filaTrack-${fila.key}` : `filaSerieTrack-${fila.key}`);
        const fn = tipo === 'peliculas'
            ? (typeof cargarMasPeliculasFila === 'function' ? cargarMasPeliculasFila : null)
            : (typeof cargarMasSeriesFila === 'function' ? cargarMasSeriesFila : null);
        if (!fn || !track) return false;
        await fn(fila, track);
        return true;
    }

    async function elegirEnLista(tipo, fila, modo) {
        const cfg = TIPOS[tipo];
        const vistas = new Set(leerEstado().vistas);
        const omitidas = await obtenerOmitidas(tipo);
        const descartadasModo = descartadasDe(tipo, modo);
        const ahora = new Date();

        let pool = cfg.lista(fila).filter(p =>
            p && p.id && p.poster_path && !vistas.has(p.id) && !enUso[tipo].has(p.id) && !omitidas.has(p.id) && !descartadasModo.has(p.id));
        if (modo === 'expectativa') {
            pool = pool.filter(p => p.release_date && new Date(p.release_date) > ahora);
        }
        // Se miran de a A_MIRAR títulos; si en ese grupo no sirve ninguno (ya votados, comentados...), se sigue con el siguiente.
        for (let desde = 0; desde < pool.length; desde += A_MIRAR) {
            const cand = await mejorDelGrupo(cfg, tipo, modo, pool.slice(desde, desde + A_MIRAR));
            if (cand) return cand;
        }
        return null;
    }

    async function mejorDelGrupo(cfg, tipo, modo, grupo) {
        const descartadasModo = descartadasDe(tipo, modo);
        const datos = await Promise.all(grupo.map(async p => {
            try {
                if (modo === 'expectativa') {
                    const r = await fetch(`${api()}/movies/${p.id}/expectation`, { headers: auth() });
                    if (!r.ok) return null;
                    const d = await r.json();
                    if (d.userExpecting !== null && d.userExpecting !== undefined) { descartadasModo.add(p.id); return null; }   // ya respondió
                    return { p, cantidad: d.count || 0, peso: d.count || 0 };
                }
                const r = await fetch(api() + cfg.stats(p.id), { headers: auth() });
                if (!r.ok) return null;
                const s = await r.json();
                if (s.userVoted) { descartadasModo.add(p.id); return null; }                                                      // ya votó
                const votos = (s.likes || 0) + (s.dislikes || 0);
                return { p, cantidad: votos, peso: votos };
            } catch (e) { return null; }
        }));

        let ranking = datos.filter(Boolean).sort((a, b) => b.peso - a.peso);
        if (modo !== 'expectativa' && ranking.length) {
            // Con las 3 más votadas se mira además los comentarios: suman al peso y se descartan las que ya comentó el usuario.
            const top = ranking.slice(0, 3);
            await Promise.all(top.map(async t => {
                try {
                    const r = await fetch(api() + cfg.comentarios(t.p.id), { headers: auth() });
                    if (!r.ok) return;
                    const cs = await r.json();
                    t.peso += cs.length;
                    t.yoComente = cs.some(c => c.ownComment);
                    if (t.yoComente) descartadasModo.add(t.p.id);
                } catch (e) {}
            }));
            const libres = top.filter(t => !t.yoComente).sort((a, b) => b.peso - a.peso);
            ranking = libres.length ? libres : ranking.slice(3);
        }
        return ranking[0] || null;
    }

    // El póster (o, si hay, la imagen horizontal de TMDB) es el fondo de la tarjeta; el CSS le pone un degradé oscuro encima.
    function aplicarFondo(nodo) {
        const p = nodo._pf.cand.p;
        const ruta = p.backdrop_path ? `w780${p.backdrop_path}` : (p.poster_path ? `w500${p.poster_path}` : '');
        if (!ruta) return;
        nodo.style.setProperty('--pf-img', `url("https://image.tmdb.org/t/p/${ruta}")`);
        nodo.classList.add('pfeed-img');
    }
    function quitarFondo(nodo) {
        nodo.style.removeProperty('--pf-img');
        nodo.classList.remove('pfeed-img');
    }

    function pintarPregunta(nodo) {
        const pf = nodo._pf, cfg = TIPOS[pf.tipo], p = pf.cand.p;
        const esExp = pf.modo === 'expectativa';
        const titulo = cfg.titulo(p);
        const social = esExp
            ? (pf.cand.cantidad > 0 ? `${num(pf.cand.cantidad)} persona${pf.cand.cantidad === 1 ? '' : 's'} ${pf.cand.cantidad === 1 ? 'la está' : 'la están'} esperando` : 'Todavía nadie la marcó: sé de los primeros')
            : (pf.cand.cantidad > 0 ? `${num(pf.cand.cantidad)} persona${pf.cand.cantidad === 1 ? '' : 's'} ya votaron` : 'Todavía nadie la votó: sé de los primeros');
        const botones = esExp
            ? `<button type="button" class="pfeed-btn principal" data-pf="si"><i class="fas fa-check"></i> Sí</button>
               <button type="button" class="pfeed-btn" data-pf="no"><i class="fas fa-times"></i> No</button>`
            : `<button type="button" class="pfeed-btn principal" data-pf="like"><i class="fas fa-thumbs-up"></i> Te banco</button>
               <button type="button" class="pfeed-btn" data-pf="dislike"><i class="fas fa-thumbs-down"></i> No te banco</button>`;
        nodo.classList.remove('pfeed-ok');
        aplicarFondo(nodo);
        nodo.innerHTML = `
            <div class="pfeed-cuerpo" data-pf="detalle">
                <span class="pfeed-rotulo">Pregunta para vos</span>
                <h4 class="pfeed-titulo">${esc(titulo)}</h4>
                <p class="pfeed-sub">${esExp ? '¿La estás esperando?' : '¿Qué te pareció?'}</p>
                <p class="pfeed-social">${esc(social)}</p>
            </div>
            <div class="pfeed-botones">${botones}</div>
            ${esExp ? '' : '<button type="button" class="pfeed-link" data-pf="nola">No la vi</button>'}
            <p class="pfeed-error" hidden>No pudimos registrar tu respuesta. Probá de nuevo.</p>`;
    }

    function pintarGracias(nodo) {
        const pf = nodo._pf, p = pf.cand.p, cfg = TIPOS[pf.tipo];
        const titulo = cfg.titulo(p);
        const chip = pf.puntos > 0 ? `<span class="pfeed-puntos">+${num(pf.puntos)} punto${pf.puntos === 1 ? '' : 's'}</span>` : `<span class="pfeed-puntos sin">¡Gracias!</span>`;
        const btnComentar = `<button type="button" class="pfeed-btn principal" data-pf="comentar"><i class="fas fa-comment"></i> Comentar</button>`;
        const btnRecomendar = `<button type="button" class="pfeed-btn" data-pf="recomendar"><i class="fas fa-envelope"></i> Recomendar</button>`;
        const btnResenar = cfg.resenar ? `<button type="button" class="pfeed-btn" data-pf="resenar"><i class="fas fa-pen-alt"></i> Reseñar</button>` : '';
        let frase, acciones;
        if (pf.modo === 'expectativa') {
            frase = pf.voto === 'SI' ? 'Anotado. ¿Se la pasás a alguien?' : 'Anotado, gracias por contarnos.';
            acciones = pf.voto === 'SI' ? btnRecomendar : '';
        } else if (pf.voto === 'LIKE') {
            frase = 'Contá por qué la bancás o pasásela a alguien.';
            acciones = btnComentar + btnRecomendar + btnResenar;
        } else {
            frase = 'Contanos qué no te cerró.';
            acciones = btnComentar + btnResenar;
        }
        nodo.classList.add('pfeed-ok');
        aplicarFondo(nodo);
        nodo.innerHTML = `
            <button type="button" class="pfeed-compartir" data-pf="compartir" aria-label="Compartir" title="Compartir"><i class="fas fa-share-alt"></i></button>
            <div class="pfeed-top">${chip}<span class="pfeed-ya">${esc(titulo)}</span></div>
            <h4 class="pfeed-titulo grande">${esc(frase)}</h4>
            ${acciones ? `<div class="pfeed-botones">${acciones}</div>` : ''}
            <div class="pfeed-pie">
                <span></span>
                <button type="button" class="pfeed-siguiente" data-pf="siguiente">Otra pregunta <i class="fas fa-chevron-right"></i></button>
            </div>`;
    }

    function pintarCierre(nodo) {
        nodo.classList.add('pfeed-ok');
        quitarFondo(nodo);
        nodo.innerHTML = `
            <h4 class="pfeed-titulo grande">¡Listo! Gracias por sumar tu opinión.</h4>
            <p class="pfeed-sub">Cuando haya más títulos para opinar, vuelven las preguntas.</p>`;
        setTimeout(() => quitar(nodo), 5000);
    }

    function quitar(nodo) {
        if (nodo._pf) enUso[nodo._pf.tipo].delete(nodo._pf.cand && nodo._pf.cand.p.id);
        nodo.remove();
    }

    // ---------- acciones ----------
    function bloquear(nodo, si) { nodo.querySelectorAll('button').forEach(b => { b.disabled = si; }); }
    function error(nodo) {
        bloquear(nodo, false);
        const e = nodo.querySelector('.pfeed-error');
        if (e) e.hidden = false;
    }

    function registrarHecha(pf) {
        const e = leerEstado();
        e.hechas += 1;
        e.vistas.push(pf.cand.p.id);
        guardarEstado(e);
        if (pf.tipo === 'peliculas' && window._votoRelampagoVotadas) window._votoRelampagoVotadas.add(pf.cand.p.id);
    }

    function actualizarTarjetas(tipo, id, stats) {
        document.querySelectorAll(TIPOS[tipo].selTarjeta(id)).forEach(card => {
            const bl = card.querySelector('.btn-like'), bd = card.querySelector('.btn-dislike');
            if (bl) bl.innerHTML = `<i class="fas fa-thumbs-up"></i> ${stats.likes}`;
            if (bd) bd.innerHTML = `<i class="fas fa-thumbs-down"></i> ${stats.dislikes}`;
            if (bl) bl.classList.toggle('votado', stats.userVoteType === 'LIKE');
            if (bd) bd.classList.toggle('votado', stats.userVoteType === 'DISLIKE');
        });
    }

    async function votar(nodo, tipoVoto) {
        const pf = nodo._pf, cfg = TIPOS[pf.tipo], id = pf.cand.p.id;
        bloquear(nodo, true);
        try {
            const r = await fetch(api() + cfg.votar(id), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...auth() },
                body: JSON.stringify({ voteType: tipoVoto })
            });
            if (!r.ok) throw new Error(r.status);
            const stats = await r.json();
            pf.voto = tipoVoto;
            pf.puntos = stats.pointsAwarded;
            registrarHecha(pf);
            actualizarTarjetas(pf.tipo, id, stats);
            // Mismo aviso flotante ("Sumaste +10 puntos") que al votar desde la tarjeta del carrusel o el modal.
            if (typeof mostrarPuntosGanados === 'function') mostrarPuntosGanados(stats.pointsAwarded);
            if (window.loadHeaderUserInfo) window.loadHeaderUserInfo();
            if (window.cargarVotosHoy) window.cargarVotosHoy(pf.tipo);
            pintarGracias(nodo);
        } catch (e) { error(nodo); }
    }

    async function esperar(nodo, valor) {
        const pf = nodo._pf, id = pf.cand.p.id;
        bloquear(nodo, true);
        try {
            const r = await fetch(`${api()}/movies/${id}/expectation`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...auth() },
                body: JSON.stringify({ expecting: valor })
            });
            if (!r.ok) throw new Error(r.status);
            const data = await r.json();
            pf.voto = valor ? 'SI' : 'NO';
            pf.puntos = data.pointsAwarded;
            registrarHecha(pf);
            if (window._pintarExpectativaCard) window._pintarExpectativaCard(id, data);
            if (window.loadHeaderUserInfo) window.loadHeaderUserInfo();
            pintarGracias(nodo);
            // Igual que en las tarjetas del carrusel: un "Sí" ofrece el aviso de estreno.
            if (valor === true && !data.notifyOnRelease && window._abrirModalAvisoEstreno) {
                window._abrirModalAvisoEstreno(id, pf.cand.p.title);
            }
        } catch (e) { error(nodo); }
    }

    async function noLaVi(nodo) {
        const pf = nodo._pf, cfg = TIPOS[pf.tipo], id = pf.cand.p.id;
        bloquear(nodo, true);
        try { await fetch(api() + cfg.omitir(id), { method: 'POST', headers: auth() }); } catch (e) {}
        if (omitidasCache[pf.tipo]) omitidasCache[pf.tipo].add(id);
        const e = leerEstado(); e.vistas.push(id); guardarEstado(e);   // no cuenta como respondida
        enUso[pf.tipo].delete(id);
        await cargarSiguiente(nodo);
    }

    async function cargarSiguiente(nodo) {
        const pf = nodo._pf;
        const cand = await elegir(pf.tipo, pf.fila, pf.modoFila);
        if (!cand) { quitar(nodo); return; }     // prácticamente imposible: no quedó ningún título en todo el catálogo cargable
        enUso[pf.tipo].add(cand.p.id);
        pf.cand = cand; pf.modo = cand.modo || pf.modoFila; pf.voto = null; pf.puntos = null;
        pintarPregunta(nodo);
    }

    // Si la persona responde desde otro lado (el modal o la tarjeta del carrusel), la pregunta que sigue mostrando
    // ese mismo título pasa a otro: ya no tiene sentido volver a preguntárselo.
    window.sincronizarPreguntaFeed = function (tipo, id, modo) {
        document.querySelectorAll('.pfeed').forEach(nodo => {
            const pf = nodo._pf;
            if (!pf || pf.tipo !== tipo || !pf.cand || String(pf.cand.p.id) !== String(id)) return;
            if (pf.voto) return;                                   // ya la respondió desde esta misma tarjeta
            descartadasDe(tipo, modo || pf.modo).add(pf.cand.p.id);
            enUso[tipo].delete(pf.cand.p.id);
            bloquear(nodo, true);
            cargarSiguiente(nodo);
        });
    };

    function alTocar(nodo, ev) {
        const b = ev.target.closest('[data-pf]');
        if (!b || b.disabled) return;
        ev.stopPropagation();
        const pf = nodo._pf, cfg = TIPOS[pf.tipo], id = pf.cand.p.id, titulo = cfg.titulo(pf.cand.p);
        switch (b.dataset.pf) {
            case 'like': votar(nodo, 'LIKE'); break;
            case 'dislike': votar(nodo, 'DISLIKE'); break;
            case 'si': esperar(nodo, true); break;
            case 'no': esperar(nodo, false); break;
            case 'nola': noLaVi(nodo); break;
            case 'detalle': cfg.detalle(id); break;
            case 'comentar': cfg.detalle(id); setTimeout(() => cfg.hojaComentarios(), 800); break;
            case 'recomendar': cfg.recomendar(id); break;
            case 'resenar': if (cfg.resenar) cfg.resenar(id, titulo); break;
            case 'compartir': cfg.compartir(id, titulo); break;
            case 'siguiente': bloquear(nodo, true); enUso[pf.tipo].delete(id); cargarSiguiente(nodo); break;
        }
    }

    // ---------- punto de entrada ----------
    // Lo llaman renderCardsFila (películas) y renderCardsFilaSerie (series) cuando la fila termina de pintarse.
    window.montarPreguntaFeed = async function (tipo, fila) {
        try {
            if (!TIPOS[tipo] || !fila || FILAS.indexOf(fila.key) === -1) return;
            if (!window.matchMedia('(max-width: 768px)').matches) return;     // solo mobile por ahora
            if (!token()) return;

            const el = document.querySelector(TIPOS[tipo].selFila(fila.key));
            if (!el || el.dataset.pfeed === '1') return;
            el.dataset.pfeed = '1';

            const modo = (tipo === 'peliculas' && fila.key === 'proximamente') ? 'expectativa' : 'voto';
            const cand = await elegir(tipo, fila, modo);
            if (!cand) return;

            const nodo = document.createElement('div');
            nodo.className = 'pfeed';
            nodo._pf = { tipo, fila, modo: cand.modo || modo, modoFila: modo, cand, voto: null, puntos: null };
            enUso[tipo].add(cand.p.id);
            pintarPregunta(nodo);
            nodo.addEventListener('click', ev => alTocar(nodo, ev));
            el.appendChild(nodo);
        } catch (e) {}
    };
})();

// ==============================================
// DESPLAZAMIENTO AUTOMÁTICO DE LOS CARRUSELES (solo mobile)
// ----------------------------------------------
// Las filas (películas y series) avanzan solas, despacio, para dar movimiento e invitar a deslizar.
// - Solo se mueven las filas que están a la vista (IntersectionObserver).
// - Se frenan apenas el usuario toca/arrastra una fila y retoman tras REANUDAR_TRAS ms sin tocar.
// - Al llegar al final esperan un instante y vuelven suave al principio.
// - Se frenan con la pestaña oculta, con un modal abierto o si el sistema pide menos movimiento.
// - Apagar a mano: window.carruselesAuto = false.
// Mientras avanzan se suspende el scroll-snap (si no, "volvería" a la tarjeta anterior en cada paso);
// se restituye cuando el usuario toca la fila.
// ==============================================
(function () {
    const VELOCIDAD = 22;            // px por segundo
    const PAUSA_EXTREMO = 1400;      // ms quieta al llegar al final (y al volver al principio)
    const VUELTA_MS = 900;           // duración de la vuelta al principio
    const REANUDAR_TRAS = 4000;      // ms sin tocar para que retome
    const RETRASO_INICIAL = 1500;    // ms antes de que arranque una fila que entra a la vista
    const MODALES = ['#modalPelicula', '#modalSerie', '#panelRecomendar', '#modalPublicacion', '#modalAvisoEstreno', '#modalMerecePunto'];

    const mqMobile = window.matchMedia('(max-width: 768px)');
    const mqQuieto = window.matchMedia('(prefers-reduced-motion: reduce)');
    const estado = new WeakMap();    // track -> estado propio
    const visibles = new Set();
    let ultimo = 0, rafId = 0, contador = 0;
    window.carruselesAuto = true;

    function hayModalAbierto() {
        return MODALES.some(sel => {
            const m = document.querySelector(sel);
            return m && getComputedStyle(m).display !== 'none';
        });
    }
    function globalPausa() {
        return window.carruselesAuto === false || !mqMobile.matches || mqQuieto.matches || document.hidden || hayModalAbierto();
    }

    function restaurarSnap(track, e) {
        if (!e.snapSuspendido) return;
        track.style.scrollSnapType = '';
        e.snapSuspendido = false;
    }
    function suspenderSnap(track, e) {
        if (e.snapSuspendido) return;
        track.style.scrollSnapType = 'none';
        e.snapSuspendido = true;
    }

    function alTocar(track, e, ahora) {
        e.tocando = true;
        e.pos = null;
        e.volviendo = null;
        clearTimeout(e.timerSnap);
    }
    function alSoltar(track, e) {
        e.tocando = false;
        e.pos = null;
        e.pausaHasta = performance.now() + REANUDAR_TRAS;
        clearTimeout(e.timerSnap);
        e.timerSnap = setTimeout(() => restaurarSnap(track, e), 900);   // deja terminar el envión del dedo
    }

    function preparar(track) {
        if (estado.has(track)) return estado.get(track);
        const e = { pos: null, pausaHasta: 0, volviendo: null, tocando: false, snapSuspendido: false, timerSnap: 0, factor: 0.85 + (contador++ % 3) * 0.15 };
        estado.set(track, e);
        ['touchstart', 'pointerdown', 'wheel'].forEach(n => track.addEventListener(n, () => alTocar(track, e), { passive: true }));
        ['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach(n => track.addEventListener(n, () => alSoltar(track, e), { passive: true }));
        return e;
    }

    function paso(track, e, ahora, dt) {
        if (e.tocando || ahora < e.pausaHasta) return;
        // Tope: se detiene antes de la zona donde el carrusel pide más páginas al servidor (últimas ~7 tarjetas),
        // si no, la fila crecería sin parar mientras alguien deja la app abierta.
        const ancho = (track.children[0] && track.children[0].offsetWidth) || track.clientWidth || 1;
        const max = Math.min(track.scrollWidth - track.clientWidth, (track.children.length - 7) * (ancho + 10));
        if (max < 8) return;                                   // nada que desplazar (cargando, vacía, o entra todo)
        suspenderSnap(track, e);
        if (e.volviendo) {
            const k = Math.min(1, Math.max(0, (ahora - e.volviendo.t0) / VUELTA_MS));
            e.pos = e.volviendo.desde * Math.pow(1 - k, 3);   // ease-out cúbico hacia 0
            track.scrollLeft = e.pos;
            if (k >= 1) { e.volviendo = null; e.pos = 0; e.pausaHasta = ahora + PAUSA_EXTREMO; }
            return;
        }
        if (e.pos === null) e.pos = track.scrollLeft;
        e.pos += VELOCIDAD * e.factor * dt;
        if (e.pos >= max) {
            e.pos = max;
            track.scrollLeft = max;
            e.pausaHasta = ahora + PAUSA_EXTREMO;
            e.volviendo = { t0: e.pausaHasta, desde: max };
            return;
        }
        track.scrollLeft = e.pos;
    }

    function tick(t) {
        rafId = 0;
        if (!visibles.size) return;
        const dt = Math.min(0.05, Math.max(0, (t - ultimo) / 1000));
        ultimo = t;
        if (!globalPausa()) visibles.forEach(track => { try { paso(track, estado.get(track), t, dt); } catch (err) {} });
        rafId = requestAnimationFrame(tick);
    }
    function arrancar() {
        if (rafId || !visibles.size) return;
        ultimo = performance.now();
        rafId = requestAnimationFrame(tick);
    }

    const io = new IntersectionObserver(entradas => {
        entradas.forEach(en => {
            const track = en.target, e = preparar(track);
            if (en.isIntersecting) {
                if (!visibles.has(track)) e.pausaHasta = performance.now() + RETRASO_INICIAL + (contador % 3) * 500;
                visibles.add(track);
            } else {
                visibles.delete(track);
                restaurarSnap(track, e);
                e.pos = null; e.volviendo = null;
            }
        });
        arrancar();
    }, { threshold: 0.6 });

    // Las filas se crean dinámicamente: cada tanto se buscan las nuevas.
    const vistas = new WeakSet();
    function buscar() {
        document.querySelectorAll('.fila-genero-track').forEach(track => {
            if (vistas.has(track) || track.closest('#fila-busqueda, #fila-busqueda-serie')) return;
            vistas.add(track);
            io.observe(track);
        });
    }
    setInterval(buscar, 1500);
    if (document.readyState !== 'loading') buscar(); else document.addEventListener('DOMContentLoaded', buscar);
})();

// Contadores abreviados de los carruseles mobile (1.2K, 3M). El número real
// queda en el botón (lo leen otras funciones); la versión corta va en data-n
// y la muestra el CSS debajo del ícono. Se actualiza sola cada vez que cambia.
window._numeroCorto = function (n) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (n < 1000) return String(n);
    const corto = (valor, sufijo) => (Math.floor(valor * 10) / 10).toString() + sufijo;
    return n < 1000000 ? corto(n / 1000, 'K') : corto(n / 1000000, 'M');
};
(function () {
    const SELECTOR = '.fila-genero-slide .btn-like, .fila-genero-slide .btn-dislike, .fila-genero-slide .btn-comentarios-card';
    let pendiente = false;
    function sincronizar() {
        pendiente = false;
        document.querySelectorAll(SELECTOR).forEach(boton => {
            const numero = parseInt((boton.textContent || '').replace(/\D/g, ''), 10) || 0;
            const corto = window._numeroCorto(numero);
            if (boton.dataset.n !== corto) boton.dataset.n = corto;
        });
    }
    function programar() {
        if (pendiente) return;
        pendiente = true;
        requestAnimationFrame(sincronizar);
    }
    function iniciar() {
        new MutationObserver(programar).observe(document.body, { childList: true, subtree: true, characterData: true });
        programar();
    }
    if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();

// ==============================================
// "NO ME INTERESA" — solo afecta qué se muestra en
// el feed hacia adelante; no toca votos, comentarios,
// puntos ni notificaciones (decisión tomada explícitamente,
// separado de "ocultar comentario" a propósito).
// ==============================================
window.marcarNoInteresaPelicula = function(movieId, event) {
    if (event) event.stopPropagation();
    const card = document.querySelector(`.pelicula-card[data-id="${movieId}"]`);
    const titulo = card?.querySelector('.pelicula-titulo')?.textContent?.trim()
        || document.getElementById('modalTitulo')?.textContent?.trim()
        || 'esta película';

    _abrirModalNoInteresa(titulo, async () => {
        const token = localStorage.getItem('token');
        try {
            const res = await fetch(`${CONFIG.API_URL}/movies/${movieId}/no-me-interesa`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error();
        } catch (e) {
            alert('No se pudo guardar tu preferencia. Intentá de nuevo.');
            return;
        }

                        // Ocultado inmediato de todas las tarjetas de esta película
                        // que estén en pantalla (puede repetirse en más de un carrusel).
                        // Se borra el .fila-genero-slide entero (el que da el ancho fijo
                        // para el scroll-snap), no solo la .pelicula-card de adentro —
                        // si no, queda el "cascarón" vacío del slide ocupando su lugar.
                        document.querySelectorAll(`.pelicula-card[data-id="${movieId}"]`).forEach(el => {
                            const slide = el.closest('.fila-genero-slide') || el;
                            const track = slide.closest('.fila-genero-track');
                            const indiceEliminado = track ? Array.from(track.children).indexOf(slide) : -1;

                            slide.style.transition = 'opacity 0.25s ease';
                            slide.style.opacity = '0';
                            setTimeout(() => {
                                slide.remove();
                                // Avanza automáticamente: al sacar el slide, todo lo que
                                // venía después se corre un lugar — la que antes era "la
                                // siguiente" ahora ocupa exactamente esta misma posición.
                                if (track && indiceEliminado >= 0) {
                                    const anchoCard = track.children[0]?.offsetWidth || track.clientWidth || 1;
                                    track.scrollLeft = indiceEliminado * anchoCard;
                                }
                            }, 250);
                        });

                        // Si la acción se disparó desde ADENTRO del modal de detalle
                        // (estás viendo justo esta película), no tiene sentido dejarlo
                        // abierto mostrando algo que acabás de decir que no te interesa
                        // — se cierra, y al volver al carrusel de atrás, la tarjeta ya
                        // desapareció con la animación de arriba.
                        if (String(window.peliculaActualId) === String(movieId) && typeof window.cerrarModal === 'function') {
                            window.cerrarModal();
                        }
                    });
                };

function _abrirModalNoInteresa(titulo, onConfirmar) {
    let modal = document.getElementById('modalNoInteresaPelicula');
    if (!modal) {
        document.body.insertAdjacentHTML('beforeend', `
            <div id="modalNoInteresaPelicula" onclick="window._cerrarModalNoInteresaPelicula()" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:999999; align-items:center; justify-content:center; padding:1rem;">
                <div style="background:white; border-radius:16px; padding:2rem; max-width:400px; width:100%;" onclick="event.stopPropagation()">
                    <h3 style="margin:0 0 0.75rem; font-size:1.05rem; color:#333; display:flex; align-items:center; gap:0.5rem;">
                                                <i class="fas fa-minus-circle" style="color:#e50914;"></i> No me interesa
                    </h3>
                    <p id="modalNoInteresaPeliculaTexto" style="margin:0 0 1.5rem; font-size:0.9rem; color:#666; line-height:1.5;"></p>
                    <div style="display:flex; gap:0.75rem;">
                        <button onclick="window._cerrarModalNoInteresaPelicula()" style="flex:1; padding:0.7rem; border:1.5px solid #ddd; background:none; border-radius:8px; color:#666; cursor:pointer; font-size:0.9rem;">Cancelar</button>
                        <button id="btnConfirmarNoInteresaPelicula" style="flex:2; padding:0.7rem; background:#e50914; border:none; border-radius:8px; color:white; font-weight:600; cursor:pointer; font-size:0.9rem;">Sí, no me interesa</button>
                    </div>
                </div>
            </div>`);
        modal = document.getElementById('modalNoInteresaPelicula');
    }

        document.body.style.overflow = 'hidden';

        document.getElementById('modalNoInteresaPeliculaTexto').textContent =
            `No vas a volver a ver "${titulo}" en tu feed. Esta acción no se puede deshacer.`;

        // Reemplaza el botón para limpiar el listener de una tarjeta anterior
        // (si se abrió este modal antes para otra película), Y lo resetea a
        // su estado normal — si la vez anterior quedó en "Guardando..."
        // (disabled), el cloneNode de acá abajo copiaría ese mismo estado
        // roto si no se lo reseteamos primero.
        const btnViejo = document.getElementById('btnConfirmarNoInteresaPelicula');
        btnViejo.disabled = false;
        btnViejo.textContent = 'Sí, no me interesa';
        const btnNuevo = btnViejo.cloneNode(true);
        btnViejo.replaceWith(btnNuevo);
        btnNuevo.onclick = async () => {
            btnNuevo.disabled = true;
            btnNuevo.textContent = 'Guardando...';
            await onConfirmar();
            window._cerrarModalNoInteresaPelicula();
        };

    modal.style.display = 'flex';
}

window._cerrarModalNoInteresaPelicula = function() {
    const modal = document.getElementById('modalNoInteresaPelicula');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
};

// Se carga una sola vez (no por cada fila/carrusel) y se cachea en
// memoria — cada llamada a generarTarjetasHTML la reusa.
window._peliculasNoInteresaIds = null;
async function _cargarPeliculasNoInteresaIds() {
    if (window._peliculasNoInteresaIds !== null) return window._peliculasNoInteresaIds;
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/movies/no-me-interesa/ids`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        window._peliculasNoInteresaIds = res.ok ? await res.json() : [];
    } catch (e) {
        window._peliculasNoInteresaIds = [];
    }
    return window._peliculasNoInteresaIds;
}

window.generarTarjetasHTML = async function(peliculas) {
    try {
         const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;
         const anioActual = new Date().getFullYear();
         const criterio = window._criterioOrden || 'fecha';
         const excluidas = await _cargarPeliculasNoInteresaIds();

          const peliculasFiltradas = peliculas.filter(p => {
              if (excluidas.includes(p.id)) return false;
              if (!p.poster_path) return false;
              if (!p.overview || p.overview.trim() === '') return false;
              if (!p.title || !soloLatinos.test(p.title.trim())) return false;

              // "Lo que se viene": fecha de estreno posterior a HOY —
              // sin importar si es este año o el que viene. Antes solo
              // contaba "año que viene", dejando afuera estrenos
              // legítimos de acá a fin de este año.
              if (criterio === 'proximamente') {
                  return !!p.release_date && new Date(p.release_date) > new Date();
              }

              // Feed normal: excluir películas de años futuros
              const anio = p.release_date ? new Date(p.release_date).getFullYear() : null;
              return !anio || anio <= anioActual;
          });

        const response = await fetch('modules/feed-tarjeta.html');
        let plantilla = await response.text();

        return peliculasFiltradas.map(pelicula => {
            const posterUrl = pelicula.poster_path
                ? `https://image.tmdb.org/t/p/w500${pelicula.poster_path}`
                : 'https://via.placeholder.com/300x450?text=Sin+imagen';

            const year = pelicula.release_date
                ? new Date(pelicula.release_date).getFullYear()
                : 'Próximamente';

                        const overview = pelicula.overview
                            ? pelicula.overview.substring(0, 110) + '...'
                            : 'Sinopsis no disponible';

                        // Fase "Lo que se viene" — si el estreno todavía no pasó,
                        // el bloque de acciones es expectativa (estrellas), no
                        // voto/comentario (mismo criterio que ya usa el modal).
                        const esProximoEstreno = !!pelicula.release_date && new Date(pelicula.release_date) > new Date() && !pelicula.en_cartelera;

                        const accionesVotacion = esProximoEstreno ? `
                            ${pelicula.cartelera_slug ? `<div class="fc-slot" data-slug="${String(pelicula.cartelera_slug).replace(/[^\w-]/g, '')}" data-id="${pelicula.id}"></div>` : ''}
                            <div class="card-expectativa" id="expectativa-${pelicula.id}">
                                <p class="card-expectativa-titulo">¿La estás esperando?</p>
                                <div class="card-expectativa-botones">
                                    <button type="button" class="expectativa-btn expectativa-btn-si" data-valor="true" onclick="event.stopPropagation(); window.calificarExpectativaCard(${pelicula.id}, true, '${pelicula.title.replace(/'/g, "\\'")}')">
                                        <i class="fas fa-check"></i> Sí
                                    </button>
                                    <button type="button" class="expectativa-btn expectativa-btn-no" data-valor="false" onclick="event.stopPropagation(); window.calificarExpectativaCard(${pelicula.id}, false, '${pelicula.title.replace(/'/g, "\\'")}')">
                                        <i class="fas fa-times"></i> No
                                    </button>
                                </div>
                                <p class="card-expectativa-resumen" id="expectativa-resumen-${pelicula.id}"></p>
                            </div>` : `
                            <div class="votacion-buttons">
                                <button class="btn-like" onclick="event.stopPropagation(); window.votarPelicula(${pelicula.id}, 'like', event)" title="Me gusta">
                                    <i class="fas fa-thumbs-up"></i> <span id="likes-${pelicula.id}">0</span>
                                </button>
                                <button class="btn-dislike" onclick="event.stopPropagation(); window.votarPelicula(${pelicula.id}, 'dislike', event)" title="No me gusta">
                                    <i class="fas fa-thumbs-down"></i> <span id="dislikes-${pelicula.id}">0</span>
                                </button>
                                <button class="btn-comentarios-card" onclick="event.stopPropagation(); window.abrirDetallePelicula(${pelicula.id})" title="Comentarios">
                                    <i class="fas fa-comment"></i> <span id="comentarios-card-${pelicula.id}" class="comentarios-count">0</span>
                                </button>
                            </div>
                            <div class="card-invita" hidden>
                                <span class="card-hoy" hidden></span>
                                <button type="button" class="card-btn-invita" onclick="event.stopPropagation(); window.abrirDetallePelicula(${pelicula.id})">Sé el primero en comentar</button>
                            </div>`;

                        // Chips de la tarjeta horizontal (solo mobile): el año y, si corresponde, el estado. Un reestreno usa la
                        // misma etiqueta que el póster ("En cines desde el 8/10" / "Reestreno el 17/10"); un próximo estreno,
                        // "Estreno el 14/11". La fecha se parte como texto (no con Date) para que la zona horaria no corra el día.
                        const partesFecha = pelicula.release_date ? String(pelicula.release_date).split('-') : [];
                        const fechaCorta = partesFecha.length === 3 ? `${parseInt(partesFecha[2], 10)}/${parseInt(partesFecha[1], 10)}` : '';
                        const chipsMobile = `<span class="card-m-chip">${year}</span>` + (pelicula.reestreno
                            ? `<span class="card-m-chip card-m-chip-cine">${window._etiquetaReestreno(pelicula.reestreno)}</span>`
                            : (esProximoEstreno && fechaCorta ? `<span class="card-m-chip">Estreno el ${fechaCorta}</span>` : ''));

                        const tarjeta = plantilla
                            .replace(/{id}/g, pelicula.id)
                            .replace(/{posterUrl}/g, posterUrl)
                            .replace(/{title}/g, pelicula.title)
                            .replace(/{vote_average}/g, pelicula.vote_average.toFixed(1))
                            .replace(/{year}/g, year)
                            .replace(/{overview}/g, overview)
                            .replace(/{popularity}/g, Math.round(pelicula.popularity))
                            .replace(/{vote_count}/g, pelicula.vote_count)
                            .replace(/{chipsMobile}/g, chipsMobile)
                            .replace(/{accionesVotacion}/g, accionesVotacion);
                        return pelicula.reestreno ? window._insertarEtiquetaReestreno(tarjeta, pelicula.reestreno) : tarjeta;
                    }).join('');

    } catch (error) {
        return generarTarjetasFallback(peliculas);
    }
};

// "En cines desde el 8/10" (ya está en cartelera) o "Reestreno el 17/10" (todavía no empezó). `reestreno.fecha` llega como
// 'AAAA-MM-DD' y NO se pasa por Date: con la zona horaria del dispositivo el día correría uno para atrás.
window._etiquetaReestreno = function(reestreno) {
    const partes = String(reestreno.fecha).split('-');
    const corta = `${parseInt(partes[2], 10)}/${parseInt(partes[1], 10)}`;
    const hoyArgentina = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    return String(reestreno.fecha) <= hoyArgentina ? `En cines desde el ${corta}` : `Reestreno el ${corta}`;
};

// Pone la etiqueta sobre el póster de la tarjeta. Si la plantilla no tuviera el contenedor del póster, la tarjeta sale igual, sin etiqueta.
window._insertarEtiquetaReestreno = function(htmlTarjeta, reestreno) {
    const etiqueta = `<span class="reestreno-etiqueta"><i class="fas fa-film"></i> ${window._etiquetaReestreno(reestreno)}</span>`;
    return htmlTarjeta.replace(/(<[^>]*class="[^"]*\bpelicula-poster\b[^"]*"[^>]*>)/, `$1${etiqueta}`);
};

function generarTarjetasFallback(peliculas) {
    const peliculasFiltradas = peliculas.filter(p =>
        p.poster_path && p.overview && p.overview.trim() !== ''
    );

    return peliculasFiltradas.map(pelicula => {
        const posterUrl = `https://image.tmdb.org/t/p/w500${pelicula.poster_path}`;

        const year = pelicula.release_date
            ? new Date(pelicula.release_date).getFullYear()
            : 'Próximamente';

        return `
            <div class="pelicula-card" data-id="${pelicula.id}" onclick="window.abrirDetallePelicula(${pelicula.id})" style="cursor: pointer;">
                <div class="pelicula-poster">
                    <img src="${posterUrl}" alt="${pelicula.title}" onerror="this.src='https://via.placeholder.com/300x450?text=Error+imagen'">
                    <div class="pelicula-overlay">
                        <span class="rating">⭐ ${pelicula.vote_average.toFixed(1)}</span>
                        <span class="año">${year}</span>
                    </div>
                </div>
                <div class="pelicula-info">
                    <h3 class="pelicula-titulo">${pelicula.title}</h3>
                    <p class="pelicula-descripcion">${pelicula.overview.substring(0, 120)}...</p>
                    <div class="pelicula-metadata">
                        <span><i class="fas fa-clock"></i> Popularidad: ${Math.round(pelicula.popularity)}</span>
                    </div>
                    <div class="votacion-container">
                            <button class="btn-donde-verla" onclick="event.stopPropagation(); window.abrirDondeVerla(${pelicula.id}, event)" title="Dónde verla">
                                <i class="fas fa-tv"></i> Dónde verla
                            </button>
                            <div class="votacion-buttons">
                            <button class="btn-like" onclick="window.votarPelicula(${pelicula.id}, 'like')">
                                <i class="fas fa-thumbs-up"></i> ${pelicula.vote_count}
                            </button>
                            <button class="btn-dislike" onclick="window.votarPelicula(${pelicula.id}, 'dislike')">
                                <i class="fas fa-thumbs-down"></i> 0
                            </button>
                            <button class="btn-recomendar" onclick="event.stopPropagation(); window.abrirPanelRecomendar(${pelicula.id}, event)">
                                <i class="fas fa-share"></i> Recomendar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ==============================================
// FUNCIÓN PRINCIPAL PARA CARGAR PELÍCULAS
// ==============================================
window.cargarPeliculasPopulares = async function(pagina = 1) {
    const grid = document.getElementById('peliculasGrid');
    if (!grid) return;
    if (window.estadoPaginacion.cargando) return;

    // Se recarga cada vez que se entra al módulo (el HTML del feed se
        // reinyecta de cero al navegar entre secciones, así que el carrusel
        // también tiene que reconstruirse — no alcanza con cargarlo una sola
        // vez por sesión).
        window.cargarPeliculaDestacada();
                window.cargarVotoRelampago();
                window.cargarTriviaBadge();

                window.estadoPaginacion.cargando = true;
    grid.innerHTML = `
        <div class="buscador-pensando">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
            <span>Cargando películas...</span>
        </div>
    `;

    try {
        const token = localStorage.getItem('token');
        if (!token) {
            grid.innerHTML = '<div class="error">Error de autenticación</div>';
            return;
        }

        const criterioOrden = window._criterioOrden || 'fecha';
                let sortParam = '';
                if (criterioOrden === 'fecha') sortParam = '&sortBy=primary_release_date.desc';
                                if (criterioOrden === 'proximamente') sortParam = '&sortBy=primary_release_date.asc&releaseDateGteExact=' + new Date().toISOString().split('T')[0];
                const response = await fetch(`${CONFIG.API_URL}/movies/popular?page=${pagina}${sortParam}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) throw new Error(`Error ${response.status}`);
        const data = await response.json();

        // Para proximamente: usar página lógica propia, no la de TMDB
        if (criterioOrden !== 'proximamente') {
            window.estadoPaginacion.paginaActual = data.page;
            window.estadoPaginacion.totalPaginas = data.total_pages;
        }
        // Para proximamente el paginaActual lo manejamos manualmente abajo
        window.estadoPaginacion.totalResultados = data.total_results;

        // Acumular páginas hasta tener 20 válidos
                const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;
                const anioActual = new Date().getFullYear();
                const criterio = window._criterioOrden || 'fecha';

                const esValida = (p) => {
                    if (!p.poster_path) return false;
                    // "Próximamente" queda exento de la sinopsis obligatoria —
                    // muchos estrenos lejanos todavía no la tienen cargada en
                    // TMDb, y sumado al filtro de popularidad del backend
                    // dejaba pasar casi nada.
                    if (criterio !== 'proximamente' && (!p.overview || p.overview.trim() === '')) return false;
                    if (!p.title || !soloLatinos.test(p.title.trim())) return false;
                    if (criterio === 'proximamente') {
                        return !!p.release_date && new Date(p.release_date) > new Date();
                    }
                    // No alcanza con comparar el año — una película que
                    // estrena más adelante en el mismo año (ej. diciembre,
                    // si hoy es septiembre) pasaba igual y se colaba en
                    // "Más populares" sin haber estrenado todavía.
                    if (!p.release_date) return true;
                    return new Date(p.release_date) <= new Date();
                };

                let acumulados = [...data.results];
                                let paginaExtra = pagina;
                                window.estadoPaginacion._ultimaPaginaTmdb = pagina;

                                while (acumulados.filter(esValida).length < 18 && paginaExtra < data.total_pages) {
                                    paginaExtra++;
                                    try {
                                        const token2 = localStorage.getItem('token');
                                        const criterioOrden2 = window._criterioOrden || 'fecha';
                                        let sortParam2 = '';
                                        if (criterioOrden2 === 'fecha') sortParam2 = '&sortBy=primary_release_date.desc';
                                                                                if (criterioOrden2 === 'proximamente') sortParam2 = '&sortBy=primary_release_date.asc&releaseDateGteExact=' + new Date().toISOString().split('T')[0];
                                        const resExtra = await fetch(`${CONFIG.API_URL}/movies/popular?page=${paginaExtra}${sortParam2}`, {
                                            headers: { 'Authorization': `Bearer ${token2}` }
                                        });
                                        if (!resExtra.ok) break;
                                        const dataExtra = await resExtra.json();
                                        acumulados = [...acumulados, ...dataExtra.results];
                                        window.estadoPaginacion.totalPaginas = dataExtra.total_pages;
                                        window.estadoPaginacion._ultimaPaginaTmdb = paginaExtra;
                                    } catch(e) { break; }
                                }

                                const validos = acumulados.filter(esValida).slice(0, 18);

                                if (criterio === 'proximamente') {
                                    // paginaActual lógica — se incrementa desde cambiarPagina
                                    // totalPaginas estimado: si acumulamos hasta paginaExtra y aún hay más,
                                    // no sabemos cuántas páginas lógicas quedan, así que ponemos un valor
                                    // que permita seguir navegando y se actualiza dinámicamente
                                    const hayMasEnTmdb = paginaExtra < data.total_pages;
                                    window.estadoPaginacion.totalPaginas = hayMasEnTmdb
                                        ? window.estadoPaginacion.paginaActual + 1  // al menos una más
                                        : window.estadoPaginacion.paginaActual;      // esta es la última
                                }

                grid.innerHTML = await window.generarTarjetasHTML(validos);

                const peliculasMostradas = grid.querySelectorAll('.pelicula-card').length;
                const countEl = document.getElementById('resultadosCount');
                if (countEl) countEl.textContent = peliculasMostradas;

                if (peliculasMostradas === 0 && data.page < data.total_pages) {
                    window.estadoPaginacion.cargando = false;
                    await window.cargarPeliculasPopulares(data.page + 1);
                    return;
                }

                limpiarModalesDuplicados();

                if (typeof window.cargarEstadisticasVotacion === 'function') {
                    window.cargarEstadisticasVotacion();
                }
                window.actualizarBotonesPaginacion();

    } catch (error) {
        grid.innerHTML = `<div class="error">Error: ${error.message}</div>`;
    } finally {
        window.estadoPaginacion.cargando = false;
    }
};

// ==============================================
// CARRUSEL DESTACADO (película + premios, configurado por el admin
// desde Gestión Feed). Funciona igual en mobile y desktop.
// ==============================================
// Cancela el timer de rotación que haya quedado corriendo de la
// carga ANTERIOR de este mismo script — sin depender de ningún
// evento (a diferencia del hashchange, esto cubre también el caso
// de re-entrar a Inicio estando ya en Inicio, que no dispara
// hashchange porque el hash no cambia). window._carruselDestacado
// es global y sobrevive hasta esta línea de abajo, así que todavía
// tenemos la referencia al timer viejo en el momento justo antes
// de pisarlo.
if (window._carruselDestacado && window._carruselDestacado.timer) {
    clearInterval(window._carruselDestacado.timer);
}
window._carruselDestacado = { items: [], actual: 0, timer: null };

// ==============================================
// FILAS POR GÉNERO (mobile) — un carrusel por pill/género
// ==============================================
window._filasGenero = [];
window._filasGeneroCargadas = false;

function esMobileFilas() {
    return window.innerWidth <= 768;
}

window.cargarFilasGenero = async function() {
    window.cargarPeliculaDestacada();
    window.cargarVotoRelampago();
    window.cargarTriviaBadge();

    const grid = document.getElementById('peliculasGrid');
    const filasCont = document.getElementById('filasGeneroContainer');
    // Solo se muestra si el tab activo es Películas (o todavía no se
    // definió ninguno, caso de la carga inicial) — así se puede precargar
    // en segundo plano estando en otro tab sin que se vea nada.
    if (window._tabActivo === 'peliculas' || !window._tabActivo) {
        if (grid) grid.style.display = 'none';
        if (filasCont) filasCont.style.display = 'block';
    }

        if (window._filasGeneroCargadas) {
            // Los datos (window._filasGenero) sobreviven en memoria entre
            // navegaciones dentro de la SPA, pero el DOM del feed se
            // recarga de cero cada vez — con los 4 pills viejos
            // hardcodeados en el HTML. Sin este renderPillsFilas(), esa
            // fila nunca se actualizaba al volver al feed, aunque los
            // carruseles de abajo sí lo hacían (por eso el bug era
            // intermitente y "silencioso": todo lo demás funcionaba bien).
            renderPillsFilas();
            renderFilasGenero();
            return;
        }

    const fijas = [
        { key: 'fecha', label: '🔥 Más populares', tipo: 'fijo' },
        { key: 'proximamente', label: '🎬 Lo que se viene', tipo: 'fijo' },
        { key: 'reestrenos', label: '📽️ Reestrenos', tipo: 'fijo' },
        { key: 'votos', label: '👍 Más votadas', tipo: 'fijo' }
    ];

    let generos = [];
    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${CONFIG.API_URL}/movies/genres`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            const iconosPorGenero = {
                            'Acción': '💥', 'Aventura': '🗺️', 'Animación': '🎨', 'Comedia': '😂',
                            'Crimen': '🔪', 'Documental': '🎥', 'Drama': '🎭', 'Familia': '👨‍👩‍👧',
                            'Fantasía': '🧙', 'Historia': '📜', 'Terror': '👻', 'Música': '🎵',
                            'Misterio': '🔎', 'Romance': '💕', 'Ciencia ficción': '🚀',
                            'Película de TV': '📺', 'Suspense': '😰', 'Bélica': '⚔️', 'Western': '🤠'
                        };

                        generos = (data.genres || [])
                            .slice()
                            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
                            .map(g => ({
                                key: `genero-${g.id}`,
                                label: `${iconosPorGenero[g.name] || '🎞️'} ${g.name}`,
                                tipo: 'genero',
                                generoId: g.id
                            }));
        }
    } catch (e) {}

    window._filasGenero = [...fijas, ...generos].map(f => ({ ...f, peliculas: [], cargado: false, pagina: 1, finDelCatalogo: false, cargandoMas: false }));
    window._filasGeneroCargadas = true;

    renderPillsFilas();
    renderFilasGenero();
};

function renderPillsFilas() {
    const pillsCont = document.getElementById('ordenarPills');
    if (!pillsCont) return;
    pillsCont.innerHTML = window._filasGenero.map((f, i) => {
        const partes = f.label.split(' ');
        const icono = partes[0];
        const texto = partes.slice(1).join(' ');
        return `<button class="pill-orden${i === 0 ? ' active' : ''}" data-key="${f.key}" onclick="window.priorizarFilaGenero('${f.key}', this)">
            <span class="pill-orden-icono">${window.iconoPill3D ? window.iconoPill3D(icono) : icono}</span>
            <span class="pill-orden-label">${texto}</span>
        </button>`;
    }).join('');
    activarDragScrollPills(pillsCont);
}

// Drag horizontal con mouse — solo aplica en desktop (mousedown/mousemove
// nunca compiten con el swipe táctil de mobile, que usa eventos touch*
// aparte). Reutilizable para cualquier fila de pills.
function activarDragScrollPills(cont) {
    if (!cont || cont._dragInit) return;
    cont._dragInit = true;

    let arrastrando = false;
    let startX = 0;
    let scrollInicial = 0;
    let huboDrag = false;

    cont.addEventListener('mousedown', (e) => {
        arrastrando = true;
        huboDrag = false;
        cont.classList.add('arrastrando');
        startX = e.pageX;
        scrollInicial = cont.scrollLeft;
    });

    window.addEventListener('mousemove', (e) => {
        if (!arrastrando) return;
        const delta = e.pageX - startX;
        if (Math.abs(delta) > 4) huboDrag = true;
        cont.scrollLeft = scrollInicial - delta;
    });

    window.addEventListener('mouseup', () => {
        if (!arrastrando) return;
        arrastrando = false;
        cont.classList.remove('arrastrando');
    });

    // Si hubo drag real, cancelamos el click del botón que quedó debajo
    // del mouse al soltar — si no, un simple click dispararía también
    // priorizarFilaGenero sin que el usuario lo haya elegido a propósito.
    cont.addEventListener('click', (e) => {
        if (huboDrag) {
            e.stopPropagation();
            e.preventDefault();
        }
    }, true);
}

window.priorizarFilaGenero = function(key, btn) {
    document.querySelectorAll('#ordenarPills .pill-orden').forEach(p => p.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const idx = window._filasGenero.findIndex(f => f.key === key);
    if (idx > 0) {
        const [fila] = window._filasGenero.splice(idx, 1);
        window._filasGenero.unshift(fila);
    }
    renderFilasGenero();

        const cont = document.getElementById('filasGeneroContainer');
            if (cont) {
                // En mobile el header de arriba (menú, logo, puntos y campanita) queda siempre visible; lo que se oculta al
                // bajar es solo su extensión (ver header-nav.js). Por eso el margen es el alto de ese header más un respiro:
                // frena en el título de la fila y no detrás del header.
                const esMobile = window.innerWidth <= 768;
                let offset;
                if (esMobile) {
                    offset = 12 + (typeof window._alturaHeaderMobile === 'function' ? window._alturaHeaderMobile() : 0);
                } else {
                    const header = document.querySelector('header');
                    offset = (header ? header.offsetHeight : 70) + 16;
                }
                const top = cont.getBoundingClientRect().top + window.scrollY - offset;
                window.scrollTo({ top, behavior: 'smooth' });
            }
};

// ==============================================
// COLA DE CARGA DE FILAS — máximo 2 filas pidiendo datos a la vez.
// Compartida entre Películas y Series (misma variable global) para que
// el límite sea real independientemente de qué tab dispare más filas.
// Sin esto, un scroll rápido mete 4-5 filas en rango del observer casi
// juntas y todas compiten por banda al mismo tiempo — sobre todo notorio
// en mobile con conexión limitada.
// ==============================================
window._filaCargaEnCurso = window._filaCargaEnCurso || 0;
window._filaCargaCola = window._filaCargaCola || [];
var FILA_CARGA_MAX_CONCURRENTE = 2;

function procesarColaFilas() {
    while (window._filaCargaEnCurso < FILA_CARGA_MAX_CONCURRENTE && window._filaCargaCola.length > 0) {
        const fn = window._filaCargaCola.shift();
        window._filaCargaEnCurso++;
        Promise.resolve(fn()).finally(() => {
            window._filaCargaEnCurso--;
            procesarColaFilas();
        });
    }
}

// fila.cargado se marca ACÁ, al encolar — no cuando arranca a ejecutarse
// de verdad — así el observer no vuelve a encolar la misma fila mientras
// espera su turno en la cola.
function cargarFilaConCola(fila, fnCargar) {
    if (fila.cargado) return;
    fila.cargado = true;
    window._filaCargaCola.push(fnCargar);
    procesarColaFilas();
}

function skeletonFilaHTML() {
    // 3 cards fantasma — suficiente para llenar el ancho visible en
    // desktop y dar sensación de fila real, sin exagerar el DOM temporal.
    return Array(3).fill(0).map(() => `
        <div class="fila-genero-skeleton">
            <div class="sk-poster"></div>
            <div class="sk-linea"></div>
            <div class="sk-linea corta"></div>
        </div>
    `).join('');
}

function renderFilasGenero() {
    const cont = document.getElementById('filasGeneroContainer');
    if (!cont) return;

    // Solo crea el HTML la primera vez que aparece cada fila — si ya
    // existía, reutiliza el nodo (con sus películas ya cargadas) y
    // simplemente lo reordena en el DOM.
    window._filasGenero.forEach(f => {
        let el = document.getElementById(`fila-${f.key}`);
        if (!el) {
                    el = document.createElement('div');
                    el.className = 'fila-genero';
                    el.id = `fila-${f.key}`;
                    el.dataset.key = f.key;
                    el.innerHTML = `
                                    <p class="fila-genero-titulo">${f.label}</p>
                                    <div class="fila-genero-viewport">
                                        <button class="fila-genero-nav fila-genero-nav-prev" onclick="window.moverFilaGenero('${f.key}', -1)" aria-label="Anterior"><i class="fas fa-chevron-left"></i></button>
                                        <div class="fila-genero-track" id="filaTrack-${f.key}">
                                            ${skeletonFilaHTML()}
                                        </div>
                                        <button class="fila-genero-nav fila-genero-nav-next" onclick="window.moverFilaGenero('${f.key}', 1)" aria-label="Siguiente"><i class="fas fa-chevron-right"></i></button>
                                    </div>`;
                    const trackNuevo = el.querySelector('.fila-genero-track');
                                activarSwipeManual(trackNuevo);
                                configurarScrollFila(f, trackNuevo);
                                trackNuevo.addEventListener('click', () => fijarPosicionActual(trackNuevo), true); // true = fase de captura, no la frena el stopPropagation del botón
                            }
        cont.appendChild(el); // appendChild sobre un nodo existente lo MUEVE, no lo duplica

        // Volver al feed desde otro módulo: el DOM se armó de cero (con esqueleto) pero la fila ya tiene sus películas en memoria
        // (fila.cargado quedó en true de la visita anterior y nadie las vuelve a pedir). Se pintan sus tarjetas de una, sin red.
        if (f.cargado && f.peliculas && f.peliculas.length > 0 && el.querySelector('.fila-genero-skeleton')) renderCardsFila(f);
    });

    configurarLazyLoadFilas();

        if (window._filasGenero[0] && !window._filasGenero[0].cargado) {
            cargarFilaConCola(window._filasGenero[0], () => cargarPeliculasFila(window._filasGenero[0]));
        }
}

var _observerFilas = null;
function configurarLazyLoadFilas() {
    if (_observerFilas) _observerFilas.disconnect();
    _observerFilas = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const fila = window._filasGenero.find(f => f.key === entry.target.dataset.key);
                if (!fila) return;

                if (entry.isIntersecting) {
                    if (!fila.cargado) cargarFilaConCola(fila, () => cargarPeliculasFila(fila));
                    const track = document.getElementById(`filaTrack-${fila.key}`);
                    if (track) iniciarGuinoIntermitente(fila, track);
                } else {
                    detenerGuinoIntermitente(fila);
                }
            });
        }, { rootMargin: '200px' });

    document.querySelectorAll('.fila-genero').forEach(el => _observerFilas.observe(el));
}

function activarSwipeManual(track) {
    // El navegador maneja el gesto entero de forma nativa:
    // - scroll-snap-stop:always impide saltear más de una card por gesto,
    //   sin importar qué tan fuerte sea el drag.
    // - touch-action:pan-y le deja el scroll vertical a la página, así que
    //   nunca hace falta calcular a mano si el gesto es horizontal o no.
    // Acá solo cancelamos el guiño si el usuario toca de verdad.
    track.addEventListener('touchstart', () => {
            track.dataset.dragging = '1';
            track._scrollToken = (track._scrollToken || 0) + 1;
            if (track._guinoTimeouts) {
                track._guinoTimeouts.forEach(id => clearTimeout(id));
                track._guinoTimeouts = [];
            }
            // El guiño puede haber dejado esto en 'none' para poder animar
            // libremente — si el usuario empieza a draguear justo en ese
            // instante, el timeout que lo iba a restaurar queda cancelado
            // arriba, así que lo restauramos acá mismo, al toque.
            track.style.scrollSnapType = 'x mandatory';
        }, { passive: true });

    track.addEventListener('touchend', () => {
        track.dataset.dragging = '0';
    }, { passive: true });
}

window.moverFilaGenero = function(key, direccion) {
    const track = document.getElementById(`filaTrack-${key}`);
    if (!track) return;
    track.scrollBy({ left: direccion * track.clientWidth * 0.9, behavior: 'smooth' });
};

async function cargarPeliculasFila(fila) {
    fila.cargado = true; // redundante si vino de cargarFilaConCola (ya lo marcó al encolar), pero se deja por si se llama directo
    const token = localStorage.getItem('token');
    const anioActual = new Date().getFullYear();
    const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;

            const esValida = (p, esProximamente) => {
                if (!p.poster_path) return false;
                if (!esProximamente && (!p.overview || p.overview.trim() === '')) return false;
                if (!p.title || !soloLatinos.test(p.title.trim())) return false;
                if (esProximamente) {
                    return !!p.release_date && new Date(p.release_date) > new Date();
                }
                if (!p.release_date) return true;
                return new Date(p.release_date) <= new Date();
            };

            try {
                let resultados = [];

                if (fila.key === 'fecha') {
                    const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=1&sortBy=primary_release_date.desc`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    const data = await res.json();
                    resultados = (data.results || []).filter(p => esValida(p, false));

                } else if (fila.key === 'proximamente') {
                    // A diferencia de las otras filas, acá suele hacer falta más
                    // de 1 página para juntar suficientes tarjetas — las películas
                    // de próximo estreno suelen tener menos datos completos en
                    // TMDb todavía (sinopsis/poster vacíos hasta acercarse la
                    // fecha), así que el filtro descarta más de lo normal.
                    const hoy = new Date().toISOString().split('T')[0];
                    let pagina = 1;
                    const maxPaginas = 5; // resguardo — no pedir de más si genuinamente hay poco contenido
                    let totalPaginasTmdb = 1;
                    while (resultados.length < 15 && pagina <= maxPaginas && pagina <= totalPaginasTmdb) {
                        const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=${pagina}&sortBy=primary_release_date.asc&releaseDateGteExact=${hoy}`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                        const data = await res.json();
                        totalPaginasTmdb = data.total_pages || 1;
                        const nuevos = (data.results || []).filter(p => esValida(p, true) && !resultados.some(r => r.id === p.id));
                        resultados = resultados.concat(nuevos);
                        pagina++;
                    }
                    fila.pagina = pagina - 1; // así la paginación por scroll sigue desde acá, sin repetir páginas ya consumidas

                } else if (fila.key === 'reestrenos') {
                    // Películas que ya existen y vuelven a cines en Argentina (en cartelera ahora o anunciadas). El backend las
                    // detecta con las fechas de estreno por país de TMDb y manda en cada una `reestreno: { fecha, nota }`.
                    // Es una lista acotada: no hay paginación por scroll.
                    const res = await fetch(`${CONFIG.API_URL}/movies/reestrenos`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!res.ok) throw new Error('status ' + res.status);
                    const data = await res.json();
                    resultados = (data.results || []).filter(p => esValida(p, false));
                    fila.finDelCatalogo = true;

                        } else if (fila.key === 'votos') {
                    const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=1`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    const data = await res.json();
                    // Se muestra de una con el orden que ya trae TMDb (populares),
                    // sin esperar los 15 fetches de votos — evita que esta fila en
                    // particular tarde mucho más que las demás. El orden real "por
                    // más votadas" se corrige solo, en segundo plano, apenas esos
                    // datos llegan (ver reordenarFilaPorVotos más abajo).
                    resultados = (data.results || []).filter(p => esValida(p, false)).slice(0, 15);
                    fila._votosPendientes = true;

                } else if (fila.tipo === 'genero') {
            const res = await fetch(`${CONFIG.API_URL}/movies/search?withGenres=${fila.generoId}&page=1`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            resultados = (data.results || []).filter(p => esValida(p, false));
        }

        // Evitar que el primer poster de esta fila ya haya sido "primero"
                // en otra fila — sensación de contenido siempre nuevo, sobre todo
                // en mobile donde solo se ve una card a la vez por fila.
                window._primerosPeliculasUsados = window._primerosPeliculasUsados || new Set();
                if (resultados.length > 1 && window._primerosPeliculasUsados.has(resultados[0].id)) {
                    const idxAlternativo = resultados.findIndex(p => !window._primerosPeliculasUsados.has(p.id));
                    if (idxAlternativo > 0) {
                        const [elegido] = resultados.splice(idxAlternativo, 1);
                        resultados.unshift(elegido);
                    }
                }
                if (resultados.length > 0) {
                    window._primerosPeliculasUsados.add(resultados[0].id);
                }

                                fila.peliculas = resultados.slice(0, fila.key === 'reestrenos' ? 30 : 15);
                                await renderCardsFila(fila);

                                if (fila._votosPendientes) {
                                    fila._votosPendientes = false;
                                    reordenarFilaPorVotos(fila, token); // no se espera — corrige el orden en segundo plano
                                }

                    } catch (e) {
                        const track = document.getElementById(`filaTrack-${fila.key}`);
                        if (track) track.innerHTML = '<div class="fila-genero-vacia">No pudimos cargar esta sección.</div>';
                    }
                }

                async function reordenarFilaPorVotos(fila, token) {
                    try {
                        const conVotos = await Promise.all(fila.peliculas.map(async p => {
                            try {
                                const r = await fetch(`${CONFIG.API_URL}/reviews/movies/${p.id}/stats`, {
                                    headers: { 'Authorization': `Bearer ${token}` }
                                });
                                const stats = r.ok ? await r.json() : { likes: 0, dislikes: 0 };
                                return { ...p, _totalVotos: (stats.likes || 0) + (stats.dislikes || 0) };
                            } catch (e) {
                                return { ...p, _totalVotos: 0 };
                            }
                        }));
                        fila.peliculas = conVotos.sort((a, b) => b._totalVotos - a._totalVotos);
                        await renderCardsFila(fila);
                    } catch (e) {}
                }

async function renderCardsFila(fila) {
    const track = document.getElementById(`filaTrack-${fila.key}`);
    if (!track) return;

    if (fila.peliculas.length === 0) {
        track.innerHTML = '<div class="fila-genero-vacia">' + (fila.key === 'reestrenos'
            ? 'Por ahora no hay reestrenos en cartelera ni anunciados.'
            : 'No encontramos películas acá todavía.') + '</div>';
        return;
    }

    // generarTarjetasHTML vuelve a filtrar internamente según
    // window._criterioOrden (variable del sistema viejo de desktop) — se la
    // seteamos acá para que ese segundo filtro coincida con lo que esta
    // fila ya filtró, en vez de descartarle las películas futuras.
    const criterioPrevio = window._criterioOrden;
    window._criterioOrden = fila.key === 'proximamente' ? 'proximamente' : 'fecha';
    const html = await window.generarTarjetasHTML(fila.peliculas);
    window._criterioOrden = criterioPrevio;
    const temp = document.createElement('div');
    temp.innerHTML = html;

    track.innerHTML = '';
        temp.querySelectorAll('.pelicula-card').forEach(card => {
            const slide = document.createElement('div');
            slide.className = 'fila-genero-slide';
            slide.appendChild(card);

            track.appendChild(slide);
        });

                                renderDotsFila(fila);

                                    if (typeof window.cargarEstadisticasVotacion === 'function') {
                                        window.cargarEstadisticasVotacion();
                                    }
                                    if (typeof window.cargarEstadisticasExpectativa === 'function') {
                                        window.cargarEstadisticasExpectativa();
                                    }
                                    if (typeof window.montarPreguntaFeed === 'function') {
                                        window.montarPreguntaFeed('peliculas', fila);
                                    }
                }

window.calificarExpectativaCard = async function(id, valor, titulo) {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/movies/${id}/expectation`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expecting: valor })
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        window._pintarExpectativaCard(id, data);
        if (window.sincronizarPreguntaFeed) window.sincronizarPreguntaFeed('peliculas', id, 'expectativa');

        // Ahora que es Sí/No en vez de estrellas, "Sí" siempre dispara
        // el aviso de estreno — no hace falta filtrar por un valor alto,
        // decir que sí YA ES la señal fuerte.
        if (valor === true && !data.notifyOnRelease) {
            window._abrirModalAvisoEstreno(id, titulo);
        }
    } catch (e) {}
};

window._pintarExpectativaCard = function(id, data) {
    const cont = document.getElementById(`expectativa-${id}`);
    if (!cont) return;
    cont.querySelectorAll('.expectativa-btn').forEach(btn => {
        const esEsteBoton = btn.dataset.valor === String(data.userExpecting);
        btn.classList.toggle('activo', data.userExpecting !== null && data.userExpecting !== undefined && esEsteBoton);
    });

    const resumen = document.getElementById(`expectativa-resumen-${id}`);
    if (!resumen) return;
    resumen.textContent = data.count > 0
        ? `${data.count.toLocaleString('es-AR')} persona${data.count === 1 ? '' : 's'} la ${data.count === 1 ? 'está' : 'están'} esperando`
        : '';
};

window.cargarEstadisticasExpectativa = async function() {
    const token = localStorage.getItem('token');
    const cards = document.querySelectorAll('.card-expectativa[id^="expectativa-"]');
    for (const card of cards) {
        const id = card.id.replace('expectativa-', '');
        try {
            const res = await fetch(`${CONFIG.API_URL}/movies/${id}/expectation`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) continue;
            window._pintarExpectativaCard(id, await res.json());
        } catch (e) {}
    }
};

function reiniciarGuinoTimer(fila, track) {
    if (fila.guinoTimeout) clearTimeout(fila.guinoTimeout);
    fila.guinoTimeout = setTimeout(() => {
        dispararGuino(track);
        reiniciarGuinoTimer(fila, track); // sigue repitiendo cada 4s mientras te quedes en esta misma película
    }, 5000);
}

function iniciarGuinoIntermitente(fila, track) {
    // Mobile: la fila se navega solo con el dedo (varias tarjetas por pantalla, sin movimiento automático).
    if (window.matchMedia('(max-width: 768px)').matches) return;
    if (fila.guinoTimeout) return; // ya está corriendo, no duplicar
    reiniciarGuinoTimer(fila, track);
}

function detenerGuinoIntermitente(fila) {
    if (fila.guinoTimeout) {
        clearTimeout(fila.guinoTimeout);
        fila.guinoTimeout = null;
    }
}

function animarScrollTrack(track, destino, duracion) {
    track._scrollToken = (track._scrollToken || 0) + 1;
    const miToken = track._scrollToken;
    const inicio = track.scrollLeft;
    const delta = destino - inicio;
    const t0 = performance.now();
    function paso(t) {
        if (track._scrollToken !== miToken) return; // se canceló — arrancó un drag real
        const p = Math.min((t - t0) / duracion, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        track.scrollLeft = inicio + delta * ease;
        if (p < 1) requestAnimationFrame(paso);
    }
    requestAnimationFrame(paso);
}

function dispararGuino(track) {
    // Mobile: la fila se navega solo con el dedo (varias tarjetas por pantalla, sin movimiento automático).
    if (window.matchMedia('(max-width: 768px)').matches) return;
    if (track.dataset.dragging === '1') return;
    if (track.scrollWidth <= track.clientWidth + 2) return;

    const base = track.scrollLeft;
    const distancia = 46;
    track.style.scrollSnapType = 'none';

    animarScrollTrack(track, base + distancia, 500);

    const t1 = setTimeout(() => {
        animarScrollTrack(track, base, 500);
        const t2 = setTimeout(() => {
            if (track.dataset.dragging !== '1') track.style.scrollSnapType = 'x mandatory';
        }, 550);
        track._guinoTimeouts.push(t2);
    }, 1100);

    track._guinoTimeouts = track._guinoTimeouts || [];
    track._guinoTimeouts.push(t1);
}

function fijarPosicionActual(track) {
    // Mobile: esta función supone UNA tarjeta por pantalla (redondea el scroll a un múltiplo del ancho de la pantalla). Con
    // varias tarjetas a la vez movería la fila en cada toque; ahí el scroll-snap del CSS alcanza.
    if (window.matchMedia('(max-width: 768px)').matches) return;
    track._scrollToken = (track._scrollToken || 0) + 1;// corta cualquier animación de guiño en curso
    if (track._guinoTimeouts) {
        track._guinoTimeouts.forEach(id => clearTimeout(id));
        track._guinoTimeouts = [];
    }
    const ancho = track.clientWidth || 1;
    const indiceCercano = Math.round(track.scrollLeft / ancho);
    track.style.scrollSnapType = 'x mandatory';
    track.scrollLeft = indiceCercano * ancho; // corte abrupto, sin animación — vuelve a la que estabas viendo
}

function renderDotsFila(fila) {
    const el = document.getElementById(`fila-${fila.key}`);
    if (!el) return;
    let dotsEl = el.querySelector('.fila-genero-dots');
    if (!dotsEl) {
        dotsEl = document.createElement('div');
        dotsEl.className = 'fila-genero-dots';
        el.appendChild(dotsEl);
    }
    const total = Math.min(fila.peliculas.length, 8); // tope visual, no tiene sentido pintar 15 puntitos
    dotsEl.innerHTML = Array.from({ length: total }, (_, i) =>
        `<span class="fila-genero-dot${i === 0 ? ' activo' : ''}"></span>`
    ).join('');
}

function configurarScrollFila(fila, track) {
    let ultimoIndice = -1;
    track.addEventListener('scroll', () => {
        // El ancho de UNA card, no el de toda la ventana visible — en mobile
        // coinciden (una card = una pantalla), pero en desktop se ven varias
        // cards a la vez, así que había que medir la card real para saber
        // cuántas se recorrieron, no cuántas "pantallas" se scrollearon.
        const anchoCard = track.children[0]?.offsetWidth || track.clientWidth || 1;
        const indice = Math.round(track.scrollLeft / anchoCard);
        if (indice === ultimoIndice) return;
        ultimoIndice = indice;
        track._indiceActual = indice;

        if (fila.guinoTimeout) reiniciarGuinoTimer(fila, track);
        actualizarDotActivo(fila, indice);

        if (!fila.cargandoMas && !fila.finDelCatalogo && indice >= track.children.length - (window.matchMedia('(max-width: 768px)').matches ? 6 : 3)) {
            cargarMasPeliculasFila(fila, track);
        }
    });
}

function actualizarDotActivo(fila, indice) {
    const el = document.getElementById(`fila-${fila.key}`);
    if (!el) return;
    const dots = el.querySelectorAll('.fila-genero-dot');
    if (dots.length === 0) return;
    const tope = dots.length - 1;
    const activo = Math.min(indice, tope);
    dots.forEach((d, i) => d.classList.toggle('activo', i === activo));
}

async function cargarMasPeliculasFila(fila, track) {
    fila.cargandoMas = true;
    fila.pagina = (fila.pagina || 1) + 1;
    const token = localStorage.getItem('token');
    const anioActual = new Date().getFullYear();
    const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;
    const esValida = (p, esProximamente) => {
        if (!p.poster_path) return false;
        if (!esProximamente && (!p.overview || p.overview.trim() === '')) return false;
        if (!p.title || !soloLatinos.test(p.title.trim())) return false;
        if (esProximamente) {
            // Por fecha completa, no por año: con el orden cronológico, las
            // tandas siguientes traen estrenos de fines de este mismo año,
            // y comparar solo el año los descartaba a todos.
            return !!p.release_date && new Date(p.release_date) > new Date();
        }
        if (!p.release_date) return true;
        return new Date(p.release_date) <= new Date();
    };

    try {
        let nuevos = [];
        let totalPaginas = 1;

        if (fila.key === 'fecha') {
            const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=${fila.pagina}&sortBy=primary_release_date.desc`, { headers: { 'Authorization': `Bearer ${token}` } });
            const data = await res.json();
            nuevos = (data.results || []).filter(p => esValida(p, false));
            totalPaginas = data.total_pages || 1;

        } else if (fila.key === 'proximamente') {
                        const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=${fila.pagina}&sortBy=primary_release_date.asc&releaseDateGteExact=${new Date().toISOString().split('T')[0]}`, { headers: { 'Authorization': `Bearer ${token}` } });
            const data = await res.json();
            nuevos = (data.results || []).filter(p => esValida(p, true));
            totalPaginas = data.total_pages || 1;

        } else if (fila.key === 'votos') {
            const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=${fila.pagina}`, { headers: { 'Authorization': `Bearer ${token}` } });
            const data = await res.json();
            const pool = (data.results || []).filter(p => esValida(p, false));
            nuevos = await Promise.all(pool.map(async p => {
                try {
                    const r = await fetch(`${CONFIG.API_URL}/reviews/movies/${p.id}/stats`, { headers: { 'Authorization': `Bearer ${token}` } });
                    const stats = r.ok ? await r.json() : { likes: 0, dislikes: 0 };
                    return { ...p, _totalVotos: (stats.likes || 0) + (stats.dislikes || 0) };
                } catch (e) { return { ...p, _totalVotos: 0 }; }
            }));
            totalPaginas = data.total_pages || 1;

        } else if (fila.tipo === 'genero') {
            const res = await fetch(`${CONFIG.API_URL}/movies/search?withGenres=${fila.generoId}&page=${fila.pagina}`, { headers: { 'Authorization': `Bearer ${token}` } });
            const data = await res.json();
            nuevos = (data.results || []).filter(p => esValida(p, false));
            totalPaginas = data.total_pages || 1;
        }

        if (fila.pagina >= totalPaginas) fila.finDelCatalogo = true;

        const idsExistentes = new Set(fila.peliculas.map(p => p.id));
        nuevos = nuevos.filter(p => !idsExistentes.has(p.id));

        if (nuevos.length > 0) {
            fila.peliculas = [...fila.peliculas, ...nuevos];
            await agregarCardsAFila(fila, track, nuevos);
        }
    } catch (e) {
    } finally {
        fila.cargandoMas = false;
    }
}

async function agregarCardsAFila(fila, track, nuevasPeliculas) {
    const criterioPrevio = window._criterioOrden;
    window._criterioOrden = fila.key === 'proximamente' ? 'proximamente' : 'fecha';
    const html = await window.generarTarjetasHTML(nuevasPeliculas);
    window._criterioOrden = criterioPrevio;

    const temp = document.createElement('div');
    temp.innerHTML = html;
    temp.querySelectorAll('.pelicula-card').forEach(card => {
            const slide = document.createElement('div');
            slide.className = 'fila-genero-slide';
            slide.appendChild(card);
            track.appendChild(slide);
        });

        if (typeof window.cargarEstadisticasVotacion === 'function') {
            window.cargarEstadisticasVotacion();
        }
    }

window.cargarPeliculaDestacada = async function() {
    const contenedor = document.getElementById('destacadaContainer');
    if (!contenedor) return;

    // Pintar instantáneo desde caché de sesión (si hay), mientras se
    // revalida contra el servidor en paralelo más abajo — evita la
    // demora visible al volver de otro módulo del dashboard.
    try {
        const cache = sessionStorage.getItem('cm_destacada_cache');
        if (cache && window._tabActivo === 'peliculas') {
            const items = JSON.parse(cache);
            if (items && items.length > 0) {
                window._carruselDestacado.items = items;
                window._carruselDestacado.actual = 0;
                contenedor.style.display = 'block';
                renderSlideDestacado(0);
                iniciarRotacionDestacado();
                iniciarSwipeDestacado();
            }
        }
    } catch (e) {}

    try {
        const token = localStorage.getItem('token');
        const response = await fetch(`${CONFIG.API_URL}/feed/carrusel`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!response.ok) throw new Error();

        let items = await response.json();

        // Si el carrusel está vacío, caemos al fallback: la Película
        // destacada fija (si el admin configuró una desde el módulo
        // superior), igual que se comportaba antes de que existiera el
        // carrusel. Solo si tampoco hay destacada fija, se oculta todo.
        if (!items || items.length === 0) {
            const resDestacada = await fetch(`${CONFIG.API_URL}/feed/destacada`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (resDestacada.status === 204 || !resDestacada.ok) {
                // Sin tarjetas del admin: en mobile igual queda la de puntos, así que no se corta acá.
                items = [];
            } else {
                const { movieId } = await resDestacada.json();
                items = [{ tipo: 'PELICULA_DESTACADA', movieId }];
            }
        }

        // Resolvemos cada ítem en paralelo (película o premio según tipo)
        const resueltos = await Promise.all(items.map(async (item) => {
                            try {
                                if (item.tipo === 'PELICULA_DESTACADA' || item.tipo === 'PELICULA_CARRUSEL') {
                                    const res = await fetch(`${CONFIG.API_URL}/movies/${item.movieId}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) return null;
                            return { tipo: 'PELICULA', data: await res.json() };
                        } else if (item.tipo === 'RANKING_TRIVIA') {
                            // No resuelve nada externo — el modal pide el ranking
                            // real recién cuando se abre, no hace falta acá.
                            return { tipo: 'RANKING_TRIVIA', data: null };
                        } else {
                            const urlBase = item.tipo === 'PREMIO_COMUN' ? '/rewards/' : '/premium/rewards/';
                            const res = await fetch(`${CONFIG.API_URL}${urlBase}${item.rewardId}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) return null;
                            return { tipo: item.tipo, data: await res.json() };
                        }
                    } catch {
                        return null;
                    }
                }));

        const validos = resueltos.filter(Boolean);
        // Mobile: la primera diapositiva es siempre la de puntos (los datos los pide la propia tarjeta).
        if (typeof window._renderTarjetaMisPuntos === 'function' && window._esMobileInicio()) {
            validos.unshift({ tipo: 'MIS_PUNTOS', data: null });
        }
        if (validos.length === 0) {
            contenedor.style.display = 'none';
            return;
        }

        // Guardar en caché de sesión para que la próxima vez (incluso
                // volviendo de otro módulo del dashboard) pinte instantáneo.
const _cachePrevio = sessionStorage.getItem('cm_destacada_cache');
                const _cacheNuevo = JSON.stringify(validos);
                try { sessionStorage.setItem('cm_destacada_cache', _cacheNuevo); } catch (e) {}

                // Si para cuando este fetch (async) termina el usuario ya cambió
                // a otra tab, no mostramos nada — evita que el carrusel de
                // Película "aparezca de la nada" encima de Series por una
                // respuesta tardía de red.
                if (window._tabActivo !== 'peliculas') {
                    return;
                }

                // Si el carrusel ya está pintado (desde la caché) con exactamente lo mismo, no se vuelve a pintar: re-pintar reiniciaba
                // la rotación y parpadeaba justo cuando el resto de la pantalla terminaba de cargar.
                if (_cachePrevio === _cacheNuevo && contenedor.style.display === 'block' && window._carruselDestacado.items.length > 0) return;

                window._carruselDestacado.items = validos;
                window._carruselDestacado.actual = 0;
                contenedor.style.display = 'block';

                renderSlideDestacado(0);
                iniciarRotacionDestacado();
                iniciarSwipeDestacado();
            } catch (error) {
                contenedor.style.display = 'none';
            }
        };

        // Swipe táctil sobre la card destacada — mobile únicamente (los eventos
        // touch* simplemente no disparan en desktop con mouse). No reemplaza la
        // rotación automática, conviven: swipear reinicia el timer de 3s vía
        // irASlideDestacado, igual que ya hace el click en los dots.
        function iniciarSwipeDestacado() {
            const card = document.getElementById('destacadaCard');
            if (!card || card._swipeInit) return;
            card._swipeInit = true;

            let startX = 0;
            let startY = 0;
            let dragueando = false;

            card.addEventListener('touchstart', (e) => {
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                dragueando = true;
            }, { passive: true });

            card.addEventListener('touchend', (e) => {
                if (!dragueando) return;
                dragueando = false;

                const diffX = startX - e.changedTouches[0].clientX;
                const diffY = Math.abs(startY - e.changedTouches[0].clientY);

                // Solo swipe horizontal — si el movimiento vertical predomina,
                // era scroll de página, no un swipe del carrusel.
                if (Math.abs(diffX) < 40 || diffY > Math.abs(diffX)) return;

                const state = window._carruselDestacado;
                if (!state.items || state.items.length < 2) return;

                const siguiente = diffX > 0
                    ? (state.actual + 1) % state.items.length
                    : (state.actual - 1 + state.items.length) % state.items.length;

                window.irASlideDestacado(siguiente);
            }, { passive: true });
        }

function iniciarRotacionDestacado() {
    const state = window._carruselDestacado;
    if (state.timer) clearInterval(state.timer);

    const dotsEl = document.getElementById('destacadaDots');
    if (state.items.length < 2) {
        dotsEl.style.display = 'none';
        return;
    }

    dotsEl.style.display = 'flex';
    dotsEl.innerHTML = state.items.map((_, i) =>
        `<span class="destacada-dot${i === 0 ? ' activo' : ''}" onclick="irASlideDestacado(${i})"></span>`
    ).join('');

    state._ticks = 0;
    state.timer = setInterval(() => {
            // La tarjeta de puntos es la propuesta de valor: se queda el doble de tiempo que las demás (6 s en vez de 3).
            if (state.items[state.actual] && state.items[state.actual].tipo === 'MIS_PUNTOS') {
                state._ticks = (state._ticks || 0) + 1;
                if (state._ticks < 2) return;
            }
            state._ticks = 0;
            const siguiente = (state.actual + 1) % state.items.length;
            renderSlideDestacado(siguiente);
        }, 3000);
}

window.irASlideDestacado = function(idx) {
    renderSlideDestacado(idx);
    iniciarRotacionDestacado(); // reinicia el conteo de 6s al navegar a mano
};

function renderSlideDestacado(idx) {
    const state = window._carruselDestacado;
    const card = document.getElementById('destacadaCard');
    const label = document.getElementById('destacadaLabel');

    // El módulo se pudo haber desmontado (navegaste a otra sección) sin que
    // el setInterval de rotación llegara a limpiarse — si el DOM ya no está,
    // cortamos el timer acá en vez de romper contra elementos null.
    if (!card || !label) {
        if (state.timer) clearInterval(state.timer);
        return;
    }

    state.actual = idx;
    const item = state.items[idx];

    document.querySelectorAll('.destacada-dot').forEach((d, i) => d.classList.toggle('activo', i === idx));

    if (item.tipo === 'MIS_PUNTOS') {
        window._renderTarjetaMisPuntos(card, label, () => {
            const st = window._carruselDestacado;
            if (st.items[st.actual] && st.items[st.actual].tipo === 'MIS_PUNTOS') renderSlideDestacado(st.actual);
        });
        return;
    }

    if (item.tipo === 'RANKING_TRIVIA') {
            label.textContent = '🏆 Ranking de cinéfilos';
            card.onclick = () => window.abrirRankingTrivia();
            card.innerHTML = `
                            <div class="destacada-img-real" style="position:relative; overflow:hidden; display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#a4070f,#e50914);">
                                <i class="fas fa-clapperboard ranking-bg-icon" style="top:8%; left:6%; font-size:44px; transform:rotate(-18deg);"></i>
                                <i class="fas fa-film ranking-bg-icon" style="bottom:10%; left:14%; font-size:34px; transform:rotate(14deg);"></i>
                                <i class="fas fa-star ranking-bg-icon" style="top:14%; right:20%; font-size:24px; transform:rotate(-10deg);"></i>
                                <i class="fas fa-video ranking-bg-icon" style="bottom:12%; right:8%; font-size:38px; transform:rotate(16deg);"></i>
                                <i class="fas fa-ticket-alt ranking-bg-icon" style="top:36%; right:6%; font-size:26px; transform:rotate(-12deg);"></i>
                                <i class="fas fa-star ranking-bg-icon" style="bottom:34%; left:8%; font-size:20px; transform:rotate(8deg);"></i>
                                <i class="fas fa-popcorn ranking-bg-icon" style="top:44%; left:42%; font-size:30px; transform:rotate(-6deg);"></i>
                                <i class="fas fa-film ranking-bg-icon" style="top:4%; right:38%; font-size:22px; transform:rotate(20deg);"></i>
                                <i class="fas fa-clapperboard ranking-bg-icon" style="bottom:6%; right:32%; font-size:26px; transform:rotate(10deg);"></i>
                                <i class="fas fa-star ranking-bg-icon" style="top:60%; left:22%; font-size:16px; transform:rotate(-15deg);"></i>
                                <i class="fas fa-video ranking-bg-icon" style="top:64%; right:16%; font-size:20px; transform:rotate(8deg);"></i>
                                <i class="fas fa-ticket-alt ranking-bg-icon" style="bottom:38%; left:36%; font-size:18px; transform:rotate(-20deg);"></i>
                                <i class="fas fa-trophy" style="font-size:56px;color:#f5a623;position:relative;z-index:1;"></i>
                            </div>
                <div class="destacada-overlay">
                    <div class="destacada-titulo">Los que más aciertan</div>
                    <div class="destacada-meta">Tocá para ver el ranking completo</div>
                </div>`;
            return;
        }

        if (item.tipo === 'PELICULA') {
        const p = item.data;
        window._destacadaMovieId = p.id;
        label.textContent = '⭐ Película destacada';

        const backdrop = p.backdrop_path
            ? `https://image.tmdb.org/t/p/original${p.backdrop_path}`
            : (p.poster_path ? `https://image.tmdb.org/t/p/w500${p.poster_path}` : '');
        const anio = p.release_date ? new Date(p.release_date).getFullYear() : '—';
        const generos = (p.genres || []).map(g => g.name).slice(0, 2).join(', ');
        const duracion = p.runtime ? `${p.runtime} min` : '';
        const meta = [anio, generos, duracion].filter(Boolean).join(' · ');
        const score = p.vote_average ? `${Math.round(p.vote_average * 10)}%` : '—';

        card.onclick = () => window.abrirDetallePelicula(p.id);
        card.innerHTML = `
            <img class="destacada-img-real" src="${backdrop}" alt="${p.title || ''}">
            <div class="destacada-badge">🔥 Tendencia</div>
            <div class="destacada-overlay">
                <div class="destacada-titulo">${p.title || ''}</div>
                <div class="destacada-meta">${meta}</div>
                <div class="destacada-acciones">
                    <button class="btn-dest-votar" onclick="event.stopPropagation(); window.votarPelicula(${p.id}, 'like')">👍 Votar</button>
                    <button class="btn-dest-comentar" onclick="event.stopPropagation(); window.abrirDetallePelicula(${p.id})">💬 Comentar</button>
                    <span class="destacada-score">${score}</span>
                </div>
            </div>`;
    } else {
        const esEspecial = item.tipo === 'PREMIO_ESPECIAL';
        const r = item.data;
        label.textContent = esEspecial ? '⭐ Premio especial' : '🎁 Premio';

        const imagen = r.imageUrl
            ? `https://images.weserv.nl/?url=${encodeURIComponent(r.imageUrl.replace(/^https?:\/\//, ''))}` // fallback simple si la imagen no es absoluta ya servible
            : '';
        const img = r.imageUrl || ''; // usamos la url directa, ya viene absoluta desde el backend

        const puntosHtml = r.pointsRequired
            ? `<span class="destacada-puntos"><span class="destacada-puntos-numero">${r.pointsRequired}</span><span class="destacada-puntos-label">Puntos</span></span>`
            : '';

        // Común siempre es canje directo. Especial puede ser sorteo (inscripción)
        // o canje directo — mismo criterio que ya usa el modal de mis-premios.js.
        const textoBoton = !esEspecial
            ? 'Canjearlo'
            : (r.type === 'SORTEO' ? 'Inscribirme' : 'Canjearlo');

        card.onclick = () => abrirPremioDesdeCarrusel(r.id, item.tipo);
        card.innerHTML = `
            <img class="destacada-img-real" src="${img}" alt="${r.name || ''}" style="object-fit:contain;background:#111;">
            <div class="destacada-premio-badge${esEspecial ? ' especial' : ''}">${esEspecial ? '⭐ Exclusivo Premium' : '🎁 Premio'}</div>
            <div class="destacada-overlay">
                <div class="destacada-titulo">${r.name || ''}</div>
                <div class="destacada-acciones">
                    <button class="btn-dest-ver" onclick="event.stopPropagation(); abrirPremioDesdeCarrusel(${r.id}, '${item.tipo}')">${textoBoton}</button>
                    ${puntosHtml}
                </div>
            </div>`;
    }
}

    // ==============================================
    // VOTO RELÁMPAGO (like/dislike rápido encadenado por similitud)
    // ==============================================
    window._votoRelampago = { movieId: null, chainFromId: null, streak: 0, vistas: [] };
        window._votoRelampagoVotadas = null; // Set<Long> en memoria, se recarga por sesión de módulo (no se persiste)
        window._votoRelampagoOmitidas = null; // Set<Long> — películas "No la vi" todavía en cooldown de 20 días

    async function vrObtenerVotadas() {
            if (window._votoRelampagoVotadas) return window._votoRelampagoVotadas;
            const token = localStorage.getItem('token');
            try {
                const res = await fetch(`${CONFIG.API_URL}/reviews/movies/voted-ids`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const ids = res.ok ? await res.json() : [];
                window._votoRelampagoVotadas = new Set(ids);
            } catch (e) {
                window._votoRelampagoVotadas = new Set();
            }
            return window._votoRelampagoVotadas;
        }

        async function vrObtenerOmitidas() {
            if (window._votoRelampagoOmitidas) return window._votoRelampagoOmitidas;
            const token = localStorage.getItem('token');
            try {
                const res = await fetch(`${CONFIG.API_URL}/reviews/movies/omitidas-activas`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const ids = res.ok ? await res.json() : [];
                window._votoRelampagoOmitidas = new Set(ids);
            } catch (e) {
                window._votoRelampagoOmitidas = new Set();
            }
            return window._votoRelampagoOmitidas;
        }

    function vrStorageKey() {
        const token = localStorage.getItem('token') || '';
        return 'vrEstado_' + token;
    }

    window.cargarVotoRelampago = async function() {
        const contenedor = document.getElementById('votoRelampagoContainer');
        if (!contenedor) return;

        const token = localStorage.getItem('token');
        if (!token) { contenedor.style.display = 'none'; return; }

        try {
            const guardado = JSON.parse(localStorage.getItem(vrStorageKey()) || 'null');
            if (guardado && guardado.movieId) {
                window._votoRelampago = guardado;
                const res = await fetch(`${CONFIG.API_URL}/movies/${guardado.movieId}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
            if (res.ok) {
                // Solo se muestra si el tab activo es Películas — evita que
                // una carga lenta termine mostrándose encima de Series.
                if (window._tabActivo === 'peliculas' || !window._tabActivo) {
                    contenedor.style.display = 'block';
                }
                renderVotoRelampago(await res.json());
                return;
            }
            }
        } catch (e) {}

        await window.vrCargarSiguiente();
    };

    window.vrCargarSiguiente = async function() {
        const contenedor = document.getElementById('votoRelampagoContainer');
        if (!contenedor) return;
        const token = localStorage.getItem('token');
        if (!token) { contenedor.style.display = 'none'; return; }

        const state = window._votoRelampago;
        const romperCadena = !state.chainFromId || state.streak >= 4 || Math.random() < 0.25;

        try {
            let candidatos = [];
            if (!romperCadena && state.chainFromId) {
                const res = await fetch(`${CONFIG.API_URL}/movies/${state.chainFromId}/similar`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) candidatos = await res.json();
            }
            if (!candidatos || !candidatos.length) {
                state.chainFromId = null;
                state.streak = 0;
                const pagina = Math.floor(Math.random() * 10) + 1;
                const res = await fetch(`${CONFIG.API_URL}/movies/popular?page=${pagina}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) candidatos = await res.json();
            }

            const votadas = await vrObtenerVotadas();
                        const omitidas = await vrObtenerOmitidas();

                                candidatos = (candidatos.results || candidatos || []).filter(p =>
                                    p.poster_path && p.overview && !state.vistas.includes(p.id) && !votadas.has(p.id) && !omitidas.has(p.id)
                                );

                    if (!candidatos.length) {
                        contenedor.style.display = 'none'; // no encontramos candidatos sin votar por ahora
                        return;
                    }

                    const elegido = candidatos[0];
                    const detalleRes = await fetch(`${CONFIG.API_URL}/movies/${elegido.id}`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!detalleRes.ok) { contenedor.style.display = 'none'; return; }
                    const pelicula = await detalleRes.json();

                    state.movieId = pelicula.id;
                    state.vistas = [...state.vistas.slice(-19), pelicula.id];
                    localStorage.setItem(vrStorageKey(), JSON.stringify(state));

                    if (window._tabActivo === 'peliculas' || !window._tabActivo) {
                        contenedor.style.display = 'block';
                    }
                    renderVotoRelampago(pelicula);
        } catch (e) {
            contenedor.style.display = 'none';
        }
    };

    function renderVotoRelampago(p) {
        const card = document.getElementById('vrCard');
        if (!card) return;

        const backdrop = p.backdrop_path
            ? `https://image.tmdb.org/t/p/original${p.backdrop_path}`
            : (p.poster_path ? `https://image.tmdb.org/t/p/w500${p.poster_path}` : '');
        const anio = p.release_date ? new Date(p.release_date).getFullYear() : '—';
        const generos = (p.genres || []).map(g => g.name).slice(0, 2).join(', ');
        const duracion = p.runtime ? `${p.runtime} min` : '';
        const meta = [anio, generos, duracion].filter(Boolean).join(' · ');
        const score = p.vote_average ? `${Math.round(p.vote_average * 10)}%` : '—';

        card.onclick = () => window.abrirDetallePelicula(p.id);
        card.innerHTML = `
            <img class="vr-img-real" src="${backdrop}" alt="${p.title || ''}">
            <div class="vr-overlay">
                <div class="vr-score">${score}</div>
                <div class="vr-titulo">${p.title || ''}</div>
                <div class="vr-meta">${meta}</div>
            </div>`;
    }

    window.votoRelampagoVotar = async function(tipo) {
                if (window._votoRelampagoProcesando) return; // ignora clicks mientras hay un voto en curso
                window._votoRelampagoProcesando = true;

                const state = window._votoRelampago;
                const movieId = state.movieId;
                if (!movieId) { window._votoRelampagoProcesando = false; return; }

                vrDispararRayo();

                if (tipo === 'like' || tipo === 'dislike') {
                    const token = localStorage.getItem('token');
                    try {
                        const res = await fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                            body: JSON.stringify({ voteType: tipo.toUpperCase() })
                        });
                        if (res.ok) {
                            const stats = await res.json();
                            mostrarPuntosGanados(stats.pointsAwarded);
                        }
                    } catch (e) {}

                    if (window._votoRelampagoVotadas) window._votoRelampagoVotadas.add(movieId);

                                    if (tipo === 'like') {
                                        state.chainFromId = movieId;
                                        state.streak = (state.streak || 0) + 1;
                                    } else {
                                        state.chainFromId = null;
                                        state.streak = 0;
                                    }
                                } else if (tipo === 'skip') {
                                    // "No la vi" — no toca la cadena, pero sí queda
                                    // registrado en el backend (cooldown de 20 días).
                                    const token = localStorage.getItem('token');
                                    try {
                                        await fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}/omitir`, {
                                            method: 'POST',
                                            headers: { 'Authorization': `Bearer ${token}` }
                                        });
                                    } catch (e) {}
                                    if (window._votoRelampagoOmitidas) window._votoRelampagoOmitidas.add(movieId);
                                }

                        setTimeout(async () => {
                            await window.vrCargarSiguiente();
                            window._votoRelampagoProcesando = false;
                        }, 320);
                    };

    function mostrarPuntosGanados(puntos) {
        if (!puntos) return; // null, 0 o undefined: no corresponde animar

        const el = document.createElement('div');
        el.className = 'puntos-flotantes' + (puntos < 0 ? ' puntos-flotantes-neg' : '');
        el.textContent = (puntos > 0 ? 'Sumaste +' : 'Perdiste ') + Math.abs(puntos) + ' puntos';
        document.body.appendChild(el);

        setTimeout(() => el.remove(), 1700);
    }

    function vrDispararRayo() {
        const flash = document.getElementById('vrFlash');
        const bolt = document.getElementById('vrBolt');
        if (!flash || !bolt) return;
        flash.style.transition = 'none';
        bolt.style.transition = 'none';
        flash.style.opacity = '0.55';
        bolt.style.opacity = '1';
        bolt.style.transform = 'translate(-50%,-50%) scale(1.1) rotate(0deg)';
        requestAnimationFrame(() => {
            flash.style.transition = 'opacity .5s ease';
            bolt.style.transition = 'opacity .5s ease, transform .5s ease';
            flash.style.opacity = '0';
            bolt.style.opacity = '0';
            bolt.style.transform = 'translate(-50%,-50%) scale(1.6) rotate(6deg)';
        });
    }

// "mis-premios" (módulo viejo) fue reemplazado por "club-beneficios".
// Navega ahí y abre el modal del premio puntual apenas el módulo
// termina de cargar (polling corto, sin tocar el router).
function abrirPremioDesdeCarrusel(rewardId, tipo) {
    window.location.hash = 'club-beneficios';
    const esPremium = tipo === 'PREMIO_ESPECIAL';

    let tabPremiumForzada = false;
    let intentos = 0;
    const esperar = setInterval(() => {
        intentos++;

        // El catálogo Premium carga lazy recién al activar esa pestaña
        // (window.cambiarTabClubBeneficios) — a diferencia de Free, que
        // ya carga solo con entrar al módulo. Si el premio es Premium,
        // forzamos el cambio de tab una sola vez.
        if (esPremium && !tabPremiumForzada && typeof window.cambiarTabClubBeneficios === 'function') {
            const btnPremium = document.getElementById('clubTabPremium');
            if (btnPremium) {
                tabPremiumForzada = true;
                window.cambiarTabClubBeneficios('premium', btnPremium);
            }
        }

        const cache = esPremium ? window._clubPremiumCache : window._clubFreeCache;
        const listo = typeof window._abrirModalPremioClub === 'function' && Array.isArray(cache) && cache.length > 0;

        if (listo) {
            clearInterval(esperar);
            const p = cache.find(x => x.id === rewardId);
            if (p) window._abrirModalPremioClub(rewardId, esPremium ? 'premium' : 'free');
        } else if (intentos > 25) { // ~5s de margen, después desistimos en silencio
            clearInterval(esperar);
        }
    }, 200);
}

// ==============================================
// FUNCIONES DE PAGINACIÓN
// ==============================================
window.actualizarBotonesPaginacion = function() {
    const esMobile = window.innerWidth <= 768;

    const btnAnterior    = document.getElementById('btnAnterior');
    const btnSiguiente   = document.getElementById('btnSiguiente');
    const infoPagina     = document.getElementById('infoPagina');
    const paginacionDesk = document.querySelector('.paginacion-container');
    const cargarMasCont  = document.getElementById('cargarMasContainer');

    if (esMobile) {
        // Mobile: ocultar paginación desktop, mostrar "Cargar más"
        if (paginacionDesk) paginacionDesk.style.display = 'none';
        if (cargarMasCont) {
            const hayMas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
            cargarMasCont.style.display = hayMas ? 'block' : 'none';
        }
    } else {
        // Desktop: paginación normal
        if (paginacionDesk) paginacionDesk.style.display = '';
        if (cargarMasCont) cargarMasCont.style.display = 'none';

        if (btnAnterior) btnAnterior.disabled = window.estadoPaginacion.paginaActual <= 1;
        if (btnSiguiente) btnSiguiente.disabled = window.estadoPaginacion.paginaActual >= window.estadoPaginacion.totalPaginas;
        if (infoPagina) infoPagina.textContent = `Página ${window.estadoPaginacion.paginaActual} de ${window.estadoPaginacion.totalPaginas}`;
    }
};

window.cargarMas = async function() {
    if (window.estadoPaginacion.cargando) return;
    if (window.estadoPaginacion.paginaActual >= window.estadoPaginacion.totalPaginas) return;

    const btn = document.getElementById('btnCargarMas');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Cargando...'; }

    const siguientePagina = window.estadoPaginacion.paginaActual + 1;
    const grid = document.getElementById('peliculasGrid');

    try {
            const token = localStorage.getItem('token');
            const busqueda    = document.getElementById('busquedaInput')?.value.trim() || '';
            const genero      = document.getElementById('filtroGenero')?.value || 'todos';
            const anio        = document.getElementById('filtroAnio')?.value || 'todos';
            const idioma      = document.getElementById('filtroIdioma')?.value || 'todos';
            const popularidad = document.getElementById('filtroPopularidad')?.value || 'todas';
            const duracion    = document.getElementById('filtroDuracion')?.value || 'todos';
            const director    = window._directorSeleccionadoId || '';

            const hayFiltros = busqueda || genero !== 'todos' || anio !== 'todos' ||
                               idioma !== 'todos' || popularidad !== 'todas' ||
                               duracion !== 'todos' || director;

            let data;
            if (hayFiltros) {
                const params = new URLSearchParams();
                params.append('page', siguientePagina);
                if (busqueda)           params.append('query', busqueda);
                if (genero !== 'todos') params.append('withGenres', genero);
                if (anio !== 'todos')   params.append('year', anio);
                if (idioma !== 'todos') params.append('language', idioma);
                if (director)           params.append('withCrew', director);
                if (popularidad === 'alta')  { params.append('voteAverageGte', '7.5'); }
                if (popularidad === 'media') { params.append('voteAverageGte', '5'); params.append('voteAverageLte', '7.4'); }
                if (popularidad === 'baja')  { params.append('voteAverageLte', '4.9'); }
                if (duracion === 'corta')  params.append('withRuntimeLte', '89');
                if (duracion === 'media')  { params.append('withRuntimeGte', '90'); params.append('withRuntimeLte', '120'); }
                if (duracion === 'larga')  params.append('withRuntimeGte', '121');

                const response = await fetch(`${CONFIG.API_URL}/movies/search?${params.toString()}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error(`Error ${response.status}`);
                data = await response.json();

                window.estadoPaginacion.paginaActual = data.page;
                window.estadoPaginacion.totalPaginas = data.total_pages;
                window.estadoPaginacion.totalResultados = data.total_results;

                const nuevoHTML = await window.generarTarjetasHTML(data.results);
                grid.insertAdjacentHTML('beforeend', nuevoHTML);

            } else {
                const criterioOrden = window._criterioOrden || 'fecha';
                let sortParam = '';
                if (criterioOrden === 'fecha') sortParam = '&sortBy=primary_release_date.desc';
                                if (criterioOrden === 'proximamente') sortParam = '&sortBy=primary_release_date.asc&releaseDateGteExact=' + new Date().toISOString().split('T')[0];

                const cursorTmdb = criterioOrden === 'proximamente'
                    ? (window.estadoPaginacion._ultimaPaginaTmdb || 1) + 1
                    : siguientePagina;

                const response = await fetch(`${CONFIG.API_URL}/movies/popular?page=${cursorTmdb}${sortParam}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error(`Error ${response.status}`);
                data = await response.json();

                if (criterioOrden === 'proximamente') {
                    const anioActual = new Date().getFullYear();
                    const esValida = (p) => {
                        if (!p.poster_path) return false;
                        // Ya estamos dentro del bloque exclusivo de "proximamente" —
                        // acá la sinopsis nunca se exige.
                        const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;
                        if (!p.title || !soloLatinos.test(p.title.trim())) return false;
                        return !!p.release_date && new Date(p.release_date) > new Date();
                    };

                    let acumulados = [...data.results];
                    let paginaExtra = cursorTmdb;

                    while (acumulados.filter(esValida).length < 6 && paginaExtra < data.total_pages) {
                        paginaExtra++;
                        try {
                            const token2 = localStorage.getItem('token');
                            const resExtra = await fetch(`${CONFIG.API_URL}/movies/popular?page=${paginaExtra}${sortParam}`, {
                                headers: { 'Authorization': `Bearer ${token2}` }
                            });
                            if (!resExtra.ok) break;
                            const dataExtra = await resExtra.json();
                            acumulados = [...acumulados, ...dataExtra.results];
                        } catch(e) { break; }
                    }

                    window.estadoPaginacion._ultimaPaginaTmdb = paginaExtra;
                    window.estadoPaginacion.paginaActual = window.estadoPaginacion.paginaActual + 1;
                    window.estadoPaginacion.totalPaginas = paginaExtra < data.total_pages
                        ? window.estadoPaginacion.paginaActual + 1
                        : window.estadoPaginacion.paginaActual;
                    window.estadoPaginacion.totalResultados = data.total_results;

                    const nuevoHTML = await window.generarTarjetasHTML(acumulados);
                    grid.insertAdjacentHTML('beforeend', nuevoHTML);

                } else {
                    window.estadoPaginacion.paginaActual = data.page;
                    window.estadoPaginacion.totalPaginas = data.total_pages;
                    window.estadoPaginacion.totalResultados = data.total_results;

                    const nuevoHTML = await window.generarTarjetasHTML(data.results);
                    grid.insertAdjacentHTML('beforeend', nuevoHTML);
                }
            }

            if (typeof window.cargarEstadisticasVotacion === 'function') {
                window.cargarEstadisticasVotacion();
            }

            window.actualizarBotonesPaginacion();

        } catch (error) {
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-plus"></i> Cargar más'; }
        }
    };

window.cambiarPagina = async function(direccion) {
    if (window.estadoPaginacion.cargando) return;
    let nuevaPagina = direccion === 'siguiente' ? window.estadoPaginacion.paginaActual + 1 : window.estadoPaginacion.paginaActual - 1;
    if (nuevaPagina < 1 || nuevaPagina > window.estadoPaginacion.totalPaginas) return;

    const busqueda    = document.getElementById('busquedaInput')?.value.trim() || '';
    const genero      = document.getElementById('filtroGenero')?.value || 'todos';
    const anio        = document.getElementById('filtroAnio')?.value || 'todos';
    const idioma      = document.getElementById('filtroIdioma')?.value || 'todos';
    const popularidad = document.getElementById('filtroPopularidad')?.value || 'todas';
    const duracion    = document.getElementById('filtroDuracion')?.value || 'todos';
    const director    = window._directorSeleccionadoId || '';

    const hayFiltros = busqueda || genero !== 'todos' || anio !== 'todos' ||
                       idioma !== 'todos' || popularidad !== 'todas' ||
                       duracion !== 'todos' || director;

    if (hayFiltros) {
            await window.aplicarFiltros(nuevaPagina);
        } else {
                const criterioOrden = window._criterioOrden || 'fecha';
                if (criterioOrden === 'proximamente') {
                    const paginaLogicaAnterior = window.estadoPaginacion.paginaActual;
                    const cursorTmdb = direccion === 'siguiente'
                        ? (window.estadoPaginacion._ultimaPaginaTmdb || 1) + 1
                        : Math.max(1, (window.estadoPaginacion._ultimaPaginaTmdb || 1) - 1);

                    // Setear página lógica ANTES de cargar
                    window.estadoPaginacion.paginaActual = direccion === 'siguiente'
                        ? paginaLogicaAnterior + 1
                        : Math.max(1, paginaLogicaAnterior - 1);

                    await window.cargarPeliculasPopulares(cursorTmdb);

                } else if (criterioOrden === 'fecha') {
                    const ultimaTmdb = window.estadoPaginacion._ultimaPaginaTmdb || window.estadoPaginacion.paginaActual;
                    const cursorPagina = direccion === 'siguiente' ? ultimaTmdb + 1 : Math.max(1, ultimaTmdb - 1);
                    await window.cargarPeliculasPopulares(cursorPagina);
                } else {
                    await window.cargarPeliculasPopulares(nuevaPagina);
                }
            }
    if (window.innerWidth > 768) {
            document.getElementById('ordenarPills')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
};

// ==============================================
// ORDENAR PELÍCULAS
// ==============================================
window._criterioOrden = 'fecha';

window.seleccionarOrden = async function(criterio, btn) {
    document.querySelectorAll('.pill-orden').forEach(p => p.classList.remove('active'));
    if (btn) btn.classList.add('active');
    window._criterioOrden = criterio;

    // Resetear estado de paginación al cambiar criterio
    window.estadoPaginacion.paginaActual = 1;
    window.estadoPaginacion.totalPaginas = 1;
    window.estadoPaginacion._ultimaPaginaTmdb = 1;

    if (criterio === 'fecha' || criterio === 'proximamente') {
        await window.cargarPeliculasPopulares(1);
    } else {
        // Asegurar que las estadísticas estén cargadas antes de ordenar
        if (typeof window.cargarEstadisticasVotacion === 'function') {
            await window.cargarEstadisticasVotacion();
        }
        await window.ordenarPeliculas();
    }
};

window.ordenarPeliculas = async function() {
    const criterio = window._criterioOrden || 'fecha';
    const grid = document.getElementById('peliculasGrid');
    if (!grid) return;

    const cards = Array.from(grid.querySelectorAll('.pelicula-card'));
    if (cards.length === 0) return;

    const token = localStorage.getItem('token');
    const statsMap = {};

    await Promise.all(cards.map(async card => {
        const movieId = card.dataset.id;
        if (!movieId) return;

        try {
            const response = await fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}/stats`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!response.ok) {
                statsMap[movieId] = { likes: 0, dislikes: 0, totalVotos: 0, porcentaje: 0, comentarios: 0 };
                return;
            }

            const stats = await response.json();
            const totalVotos = (stats.likes || 0) + (stats.dislikes || 0);
            const porcentaje = totalVotos > 0 ? Math.round((stats.likes / totalVotos) * 100) : 0;

            let comentarios = 0;
            try {
                const commResponse = await fetch(`${CONFIG.API_URL}/comments/movies/${movieId}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (commResponse.ok) {
                    const comentariosData = await commResponse.json();
                    comentarios = comentariosData.length || 0;
                }
            } catch (ce) {}

            statsMap[movieId] = { likes: stats.likes || 0, dislikes: stats.dislikes || 0, totalVotos, porcentaje, comentarios };

        } catch (e) {
            statsMap[movieId] = { likes: 0, dislikes: 0, totalVotos: 0, porcentaje: 0, comentarios: 0 };
        }
    }));

    cards.sort((a, b) => {
        const idA = a.dataset.id;
        const idB = b.dataset.id;
        const statsA = statsMap[idA] || { totalVotos: 0, porcentaje: 0, comentarios: 0 };
        const statsB = statsMap[idB] || { totalVotos: 0, porcentaje: 0, comentarios: 0 };

        switch(criterio) {
            case 'fecha':
                const yearA = parseInt(a.querySelector('.año')?.textContent || '0');
                const yearB = parseInt(b.querySelector('.año')?.textContent || '0');
                return yearB - yearA;
            case 'titulo':
                const tA = (a.querySelector('.pelicula-titulo')?.textContent || '').trim().toLowerCase();
                const tB = (b.querySelector('.pelicula-titulo')?.textContent || '').trim().toLowerCase();
                return tA.localeCompare(tB, 'es');
            case 'votos':
                return statsB.totalVotos - statsA.totalVotos;
            default:
                return 0;
        }
    });

    cards.forEach(card => grid.appendChild(card));

    cards.forEach(card => {
            const movieId = card.dataset.id;
            const stats = statsMap[movieId];
            if (stats) {
            const btnLike = card.querySelector('.btn-like');
            const btnDislike = card.querySelector('.btn-dislike');
            if (btnLike) btnLike.innerHTML = `<i class="fas fa-thumbs-up"></i> ${stats.likes}`;
            if (btnDislike) btnDislike.innerHTML = `<i class="fas fa-thumbs-down"></i> ${stats.dislikes}`;

            const porcentajeEl = card.querySelector(`#totalVotos-${movieId}`);
            if (porcentajeEl) {
                porcentajeEl.textContent = stats.totalVotos === 0 ? '0%' : `${stats.porcentaje}%`;
            }

            const comentariosEl = card.querySelector(`#comentarios-card-${movieId}`);
                      window._pintarContadorComentarios(comentariosEl, stats.comentarios);
                    }
                });

                // Marcar estado watchlist en todas las cards recién insertadas
                if (typeof window.marcarWatchlistEnFeed === 'function') {
                    window.marcarWatchlistEnFeed();
                }
            };

// ==============================================
// VOTAR PELÍCULA
// ==============================================
window.votarPelicula = async function(movieId, tipo, event) {
    if (event) event.stopPropagation();

    if (!movieId) {
        return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
        alert('Debés iniciar sesión para votar');
        return;
    }

    const voteType = tipo.toUpperCase();

    try {
        const response = await fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ voteType })
        });

        if (!response.ok) {
            if (response.status === 401) {
                alert('Sesión expirada. Por favor iniciá sesión nuevamente.');
                window.location.href = 'login.html';
                return;
            }
            throw new Error(`Error ${response.status}`);
        }

        const stats = await response.json();
                mostrarPuntosGanados(stats.pointsAwarded);
                window.cargarVotosHoy('peliculas');

                if (typeof window.loadHeaderUserInfo === 'function') {
                    window.loadHeaderUserInfo();
                }

        const totalVotos = (stats.likes || 0) + (stats.dislikes || 0);
        const porcentaje = totalVotos > 0 ? Math.round((stats.likes / totalVotos) * 100) : 0;

        if (event && event.target) {
            const card = event.target.closest('.pelicula-card');
            if (card) {
                const btnLike    = card.querySelector('.btn-like');
                const btnDislike = card.querySelector('.btn-dislike');
                if (btnLike)    btnLike.innerHTML    = `<i class="fas fa-thumbs-up"></i> ${stats.likes}`;
                if (btnDislike) btnDislike.innerHTML = `<i class="fas fa-thumbs-down"></i> ${stats.dislikes}`;
                btnLike?.classList.toggle('votado', stats.userVoteType === 'LIKE');
                btnDislike?.classList.toggle('votado', stats.userVoteType === 'DISLIKE');

                const porcentajeEl = card.querySelector(`#totalVotos-${movieId}`);
                if (porcentajeEl) {
                    porcentajeEl.textContent = totalVotos === 0 ? '0%' : `${porcentaje}%`;
                }
            }
        }

        if (window.peliculaActualId == movieId) {
            const modalLikes    = document.getElementById('modalLikes');
            const modalDislikes = document.getElementById('modalDislikes');
            const modalRating   = document.getElementById('modalRating');
            if (modalLikes)    modalLikes.textContent    = stats.likes;
            if (modalDislikes) modalDislikes.textContent = stats.dislikes;
          const totalVotosModal = (stats.likes || 0) + (stats.dislikes || 0);
          const porcentajeModal = totalVotosModal === 0 ? 0 : Math.round((stats.likes / totalVotosModal) * 100);
          if (modalRating)   modalRating.innerHTML   = `👍 <span class="modal-rating-num">${porcentajeModal}%</span><span class="modal-rating-label"></span>`;

            const btnLike    = document.querySelector('#modalPelicula .btn-like');
            const btnDislike = document.querySelector('#modalPelicula .btn-dislike');
            btnLike?.classList.toggle('votado', stats.userVoteType === 'LIKE');
            btnDislike?.classList.toggle('votado', stats.userVoteType === 'DISLIKE');
        }

    } catch (error) {
        alert('Error al registrar el voto. Intentá de nuevo.');
    }
};

// ==============================================
// CARGAR ESTADÍSTICAS DE VOTACIÓN
// ==============================================
window.cargarEstadisticasVotacion = async function() {
    const token = localStorage.getItem('token');
    if (!token) return;

    const cards = document.querySelectorAll('.pelicula-card[data-id]');
    if (!cards.length) return;

    const promesas = Array.from(cards).map(async card => {
        const movieId = card.dataset.id;
        try {
            const response = await fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}/stats`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) return;

            const stats = await response.json();
            const btnLike    = card.querySelector('.btn-like');
            const btnDislike = card.querySelector('.btn-dislike');
            if (btnLike)    btnLike.innerHTML    = `<i class="fas fa-thumbs-up"></i> ${stats.likes}`;
            if (btnDislike) btnDislike.innerHTML = `<i class="fas fa-thumbs-down"></i> ${stats.dislikes}`;
            btnLike?.classList.toggle('votado', stats.userVoteType === 'LIKE');
            btnDislike?.classList.toggle('votado', stats.userVoteType === 'DISLIKE');

            const totalVotos = (stats.likes || 0) + (stats.dislikes || 0);
            const porcentajeEl = card.querySelector(`#totalVotos-${movieId}`);
            if (porcentajeEl) {
                if (totalVotos === 0) {
                    porcentajeEl.textContent = '0%';
                } else {
                    const porcentaje = Math.round((stats.likes / totalVotos) * 100);
                    porcentajeEl.textContent = `${porcentaje}%`;
                }
            }

            try {
                const commResponse = await fetch(`${CONFIG.API_URL}/comments/movies/${movieId}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (commResponse.ok) {
                                    const comentarios = await commResponse.json();
                                    const contadorEl = card.querySelector(`#comentarios-card-${movieId}`);
                                    window._pintarContadorComentarios(contadorEl, comentarios.length);
                                }
            } catch (ce) {}
        } catch (e) {
        }
    });

    await Promise.all(promesas);
    window.cargarVotosHoy('peliculas');
};

// ==============================================
// FUNCIONES DE FILTROS
// ==============================================
window.toggleFiltros = function() {
    const content = document.getElementById('filtrosContent');
    const toggle  = document.getElementById('filtrosToggle');
    if (!content) return;

    const estaVisible = content.style.display !== 'none';
    content.style.display = estaVisible ? 'none' : 'block';

    if (toggle) {
        toggle.style.transform = estaVisible ? 'rotate(0deg)' : 'rotate(180deg)';
    }
};

function construirTextoCriterio() {
    const partes = [];
    const busqueda = document.getElementById('busquedaInput')?.value.trim();
    if (busqueda) partes.push(`"${busqueda}"`);

    const anioSel = document.getElementById('filtroAnio');
    if (anioSel && anioSel.value !== 'todos') partes.push(anioSel.value);

    const duracionSel = document.getElementById('filtroDuracion');
    if (duracionSel && duracionSel.value !== 'todos') partes.push(duracionSel.options[duracionSel.selectedIndex].text);

    const directorNombre = document.getElementById('busquedaDirector')?.value.trim();
    if (directorNombre) partes.push(directorNombre);

    return partes.length > 0 ? partes.join(' · ') : 'Resultados de búsqueda';
}

window.mostrarVistaResultados = function() {
    const filaBusqueda = document.getElementById('fila-busqueda');
    const resultadosHeader = document.getElementById('resultadosHeader');
    const criterioTexto = document.getElementById('criterioBusquedaTexto');

    const filasCont = document.getElementById('filasGeneroContainer');
    const ordenarPills = document.getElementById('ordenarPills');
    const destacada = document.getElementById('destacadaContainer');
    const votoRelampago = document.getElementById('votoRelampagoContainer');
    const triviaBadge = document.getElementById('triviaBadgeContainer');
    const grid = document.getElementById('peliculasGrid');
    const paginacion = document.getElementById('paginacion-container');

    if (filasCont) filasCont.style.display = 'none';
    if (ordenarPills) ordenarPills.style.display = 'none';
    if (destacada) destacada.style.display = 'none';
    if (votoRelampago) votoRelampago.style.display = 'none';
    if (triviaBadge) triviaBadge.style.display = 'none';
    if (grid) grid.style.display = 'none';
    if (paginacion) paginacion.style.display = 'none';

    // Excluyente con la vista de resultados de Serie — si estaba
    // mostrándose, se apaga para que no queden las dos apiladas.
    const filaBusquedaSerie = document.getElementById('fila-busqueda-serie');
    const resultadosHeaderSerie = document.getElementById('resultadosHeaderSerie');
    if (filaBusquedaSerie) filaBusquedaSerie.style.display = 'none';
    if (resultadosHeaderSerie) resultadosHeaderSerie.style.display = 'none';

    if (filaBusqueda) filaBusqueda.style.display = 'block';
    if (resultadosHeader) resultadosHeader.style.display = 'flex';
    if (criterioTexto) criterioTexto.textContent = construirTextoCriterio();

    inicializarFilaBusqueda();
};

window.ocultarVistaResultados = function() {
    const filaBusqueda = document.getElementById('fila-busqueda');
    const resultadosHeader = document.getElementById('resultadosHeader');

    const filasCont = document.getElementById('filasGeneroContainer');
    const ordenarPills = document.getElementById('ordenarPills');
    const destacada = document.getElementById('destacadaContainer');
    const votoRelampago = document.getElementById('votoRelampagoContainer');
    const triviaBadge = document.getElementById('triviaBadgeContainer');

    if (filaBusqueda) filaBusqueda.style.display = 'none';
    if (resultadosHeader) resultadosHeader.style.display = 'none';

    if (filasCont) filasCont.style.display = 'block';
    if (ordenarPills) ordenarPills.style.display = '';
    if (destacada && window._destacadaMovieId) destacada.style.display = 'block';
    if (votoRelampago && window._votoRelampago && window._votoRelampago.movieId) votoRelampago.style.display = 'block';
    if (triviaBadge && window._triviaEstadoCargado) triviaBadge.style.display = 'block';

    if (window._filasGeneroCargadas) renderPillsFilas();
};

window.mostrarVistaResultadosSerie = function() {
    const filaBusquedaSerie = document.getElementById('fila-busqueda-serie');
    const resultadosHeaderSerie = document.getElementById('resultadosHeaderSerie');
    const criterioTexto = document.getElementById('criterioBusquedaTextoSerie');

    const filasCont = document.getElementById('filasSeriesContainer');
    const ordenarPills = document.getElementById('ordenarPillsSerie');
    const destacadaSerie = document.getElementById('destacadaContainerSerie');

    if (filasCont) filasCont.style.display = 'none';
    if (ordenarPills) ordenarPills.style.display = 'none';
    if (destacadaSerie) destacadaSerie.style.display = 'none';

    // Excluyente con la vista de resultados de Película — mismo criterio
    // a la inversa.
    const filaBusqueda = document.getElementById('fila-busqueda');
    const resultadosHeader = document.getElementById('resultadosHeader');
    if (filaBusqueda) filaBusqueda.style.display = 'none';
    if (resultadosHeader) resultadosHeader.style.display = 'none';

    if (filaBusquedaSerie) filaBusquedaSerie.style.display = 'block';
    if (resultadosHeaderSerie) resultadosHeaderSerie.style.display = 'flex';
    if (criterioTexto) criterioTexto.textContent = construirTextoCriterioSerie();

    inicializarFilaBusquedaSerie();
};

window.ocultarVistaResultadosSerie = function() {
    const filaBusquedaSerie = document.getElementById('fila-busqueda-serie');
    const resultadosHeaderSerie = document.getElementById('resultadosHeaderSerie');

    const filasCont = document.getElementById('filasSeriesContainer');
    const ordenarPills = document.getElementById('ordenarPillsSerie');
    const destacadaSerie = document.getElementById('destacadaContainerSerie');

    if (filaBusquedaSerie) filaBusquedaSerie.style.display = 'none';
    if (resultadosHeaderSerie) resultadosHeaderSerie.style.display = 'none';

    if (filasCont) filasCont.style.display = 'block';
    if (ordenarPills && window._filasSeriesCargadas) ordenarPills.style.display = '';
    // Mismo criterio que Película: solo mostrar si efectivamente hay una
    // serie destacada cargada — si nunca hubo (204) o falló, seguir oculto.
    if (destacadaSerie && window._destacadaSeriesId) destacadaSerie.style.display = 'block';
};

function construirTextoCriterioSerie() {
    const partes = [];
    const busqueda = document.getElementById('busquedaInput')?.value.trim();
    if (busqueda) partes.push(`"${busqueda}"`);

    const anioSel = document.getElementById('filtroAnio');
    if (anioSel && anioSel.value !== 'todos') partes.push(anioSel.value);

    const temporadasSel = document.getElementById('filtroTemporadas');
    if (temporadasSel && temporadasSel.value !== 'todos') partes.push(temporadasSel.options[temporadasSel.selectedIndex].text);

    const directorNombre = document.getElementById('busquedaDirector')?.value.trim();
    if (directorNombre) partes.push(directorNombre);

    return partes.length > 0 ? partes.join(' · ') : 'Resultados de búsqueda';
}

window._filaBusqueda = { key: 'busqueda', peliculas: [] };
window._filaBusquedaInit = false;

window._filaBusquedaSerie = { key: 'busqueda-serie', series: [] };
window._filaBusquedaSerieInit = false;
window.estadoPaginacionSerie = { cargando: false, paginaActual: 1, totalPaginas: 1, totalResultados: 0 };

function inicializarFilaBusquedaSerie() {
    if (window._filaBusquedaSerieInit) return;
    window._filaBusquedaSerieInit = true;

    const track = document.getElementById('filaSerieTrack-busqueda-serie');
    if (!track) return;

    activarSwipeManualSerie(track);
    configurarScrollFilaSerie(window._filaBusquedaSerie, track);
    track.addEventListener('click', () => fijarPosicionActualSerie(track), true);

        track.addEventListener('scroll', () => {
            if (window.estadoPaginacionSerie.cargando) return;
            const hayMas = window.estadoPaginacionSerie.paginaActual < window.estadoPaginacionSerie.totalPaginas;
            if (!hayMas) return;
            const restante = track.scrollWidth - (track.scrollLeft + track.clientWidth);
            if (restante < track.clientWidth * 2) {
                const siguiente = window.estadoPaginacionSerie.paginaActual + 1;
                if (typeof window._buscadorPaginaSiguienteFn === 'function') {
                    window._buscadorPaginaSiguienteFn(siguiente);
                } else {
                    window.aplicarFiltros(siguiente, true);
                }
            }
        });
    }

async function appendCardsFilaSerie(fila, nuevasSeries) {
    const track = document.getElementById(`filaSerieTrack-${fila.key}`);
    if (!track) return;

    // Mismo filtro que renderCardsFilaSerie — esta función arma
    // tarjetas de forma independiente (scroll infinito), así que
    // necesita su propia exclusión, no la hereda de la otra.
    if (typeof _cargarSeriesNoInteresaIds === 'function') {
        const excluidas = await _cargarSeriesNoInteresaIds();
        nuevasSeries = nuevasSeries.filter(s => !excluidas.includes(s.id));
    }

    if (nuevasSeries.length === 0) return;

    nuevasSeries.forEach(serie => {
        const slide = document.createElement('div');
        slide.className = 'fila-genero-slide';
        slide.innerHTML = generarTarjetaSerieHTML(serie);
        track.appendChild(slide);
    });

    renderDotsFilaSerie(fila);
    if (typeof window.cargarEstadisticasVotacionSeries === 'function') {
        window.cargarEstadisticasVotacionSeries();
    }
}

function inicializarFilaBusqueda() {
    if (window._filaBusquedaInit) return;
    window._filaBusquedaInit = true;

    const track = document.getElementById('filaTrack-busqueda');
    if (!track) return;

    activarSwipeManual(track);
    configurarScrollFila(window._filaBusqueda, track);
    track.addEventListener('click', () => fijarPosicionActual(track), true);

    // Scroll infinito: al acercarse al final del carrusel, si hay más
    // páginas de resultados, las va pidiendo solas — así el carrusel
    // se comporta igual que cualquier otro, sin botón de "cargar más".
        track.addEventListener('scroll', () => {
            if (window.estadoPaginacion.cargando) return;
            const hayMas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
            if (!hayMas) return;
            const restante = track.scrollWidth - (track.scrollLeft + track.clientWidth);
            if (restante < track.clientWidth * 2) {
                const siguiente = window.estadoPaginacion.paginaActual + 1;
                // Si el buscador asistido dejó registrada su propia función de
                // "página siguiente" (año, característica), se usa esa — si no,
                // cae al comportamiento viejo (filtro tradicional).
                if (typeof window._buscadorPaginaSiguienteFn === 'function') {
                    window._buscadorPaginaSiguienteFn(siguiente);
                } else {
                    window.aplicarFiltros(siguiente, true);
                }
            }
        });
    }

    async function appendCardsFila(fila, nuevasPeliculas) {
    const track = document.getElementById(`filaTrack-${fila.key}`);
    if (!track || nuevasPeliculas.length === 0) return;

    const criterioPrevio = window._criterioOrden;
    window._criterioOrden = 'fecha';
    const html = await window.generarTarjetasHTML(nuevasPeliculas);
    window._criterioOrden = criterioPrevio;

    const temp = document.createElement('div');
    temp.innerHTML = html;
    temp.querySelectorAll('.pelicula-card').forEach(card => {
        const slide = document.createElement('div');
        slide.className = 'fila-genero-slide';
        slide.appendChild(card);
        track.appendChild(slide);
    });

    renderDotsFila(fila);
    if (typeof window.cargarEstadisticasVotacion === 'function') {
        window.cargarEstadisticasVotacion();
    }
}

window.aplicarFiltros = async function(pagina = 1, append = false) {
    if (window._filtroTipoActivo === 'serie') {
        return window.aplicarFiltrosSerie(pagina, append);
    }

    // Leer los campos ANTES de tocar la tab — mismo motivo que en
    // aplicarFiltrosSerie: cambiar de tab puede disparar
    // window.limpiarFiltros() como efecto secundario.
    const busqueda    = document.getElementById('busquedaInput')?.value.trim() || '';
        const anio        = document.getElementById('filtroAnio')?.value || 'todos';
        const duracion    = document.getElementById('filtroDuracion')?.value || 'todos';
        const director    = window._directorSeleccionadoId || '';

        // Si el filtro se aplica en modo Película pero la tab activa es otra
        // (por ejemplo, estabas en Series), nos movemos a Películas primero —
        // como si hubieras hecho click en esa tab vos mismo. Mismo cierre
        // defensivo del modal que en aplicarFiltrosSerie.
        if (!append && window._tabActivo !== 'peliculas') {
            if (typeof cerrarFiltrosModal === 'function') cerrarFiltrosModal();
            window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
        }

    const hayFiltros = busqueda || anio !== 'todos' || duracion !== 'todos' || director;

        if (!hayFiltros) {
            alert('Por favor completá al menos un criterio de búsqueda antes de aplicar filtros.');
            return;
        }

        if (window.estadoPaginacion.cargando) return;
    window.estadoPaginacion.cargando = true;

    if (!append) {
        window.mostrarVistaResultados();
        window._filaBusqueda.peliculas = [];
        const track = document.getElementById('filaTrack-busqueda');
if (track) track.innerHTML = '<div class="buscador-pensando-mini"><img src="assets/images/icon-512.png" alt="Cinemarketer pensando"></div>';
    }

    try {
        const token = localStorage.getItem('token');
        if (!token) {
            const track = document.getElementById('filaTrack-busqueda');
            if (track) track.innerHTML = '<div class="fila-genero-vacia">Error de autenticación</div>';
            return;
        }

        const params = new URLSearchParams();
        params.append('page', pagina);

        if (busqueda)           params.append('query', busqueda);
                if (anio !== 'todos')   params.append('year', anio);
                if (director)           params.append('withCrew', director);

                if (duracion === 'corta')  params.append('withRuntimeLte', '89');
        if (duracion === 'media')  { params.append('withRuntimeGte', '90'); params.append('withRuntimeLte', '120'); }
        if (duracion === 'larga')  params.append('withRuntimeGte', '121');

        const response = await fetch(`${CONFIG.API_URL}/movies/search?${params.toString()}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) throw new Error(`Error ${response.status}`);
        const data = await response.json();

        window.estadoPaginacion.paginaActual = pagina;
        window.estadoPaginacion.totalPaginas = data.total_pages;
        window.estadoPaginacion.totalResultados = data.total_results;

        const countEl = document.getElementById('resultadosCount');
        if (countEl) countEl.textContent = data.total_results || 0;

        if (!data.results || data.results.length === 0) {
            if (!append) {
                const track = document.getElementById('filaTrack-busqueda');
                if (track) track.innerHTML = '<div class="fila-genero-vacia">No se encontraron películas con esos filtros.</div>';
            }
        } else {
            window._filaBusqueda.peliculas = append
                ? window._filaBusqueda.peliculas.concat(data.results)
                : data.results;

            if (append) {
                await appendCardsFila(window._filaBusqueda, data.results);
            } else {
                await renderCardsFila(window._filaBusqueda);
            }

            limpiarModalesDuplicados();
            if (typeof window.cargarEstadisticasVotacion === 'function') {
                window.cargarEstadisticasVotacion();
            }
        }

    } catch (error) {
        if (!append) {
            const track = document.getElementById('filaTrack-busqueda');
            if (track) track.innerHTML = `<div class="fila-genero-vacia">Error: ${error.message}</div>`;
        }
    } finally {
            window.estadoPaginacion.cargando = false;
        }
    };

    window.aplicarFiltrosSerie = async function(pagina = 1, append = false) {
        // Leer los campos ANTES de tocar la tab — cambiar de tab puede
        // disparar window.limpiarFiltros() como efecto secundario (si el
        // header de resultados de Película seguía visible), y eso borraría
        // estos valores si los leyéramos después.
        const busqueda    = document.getElementById('busquedaInput')?.value.trim() || '';
            const anio        = document.getElementById('filtroAnio')?.value || 'todos';
            const temporadas  = document.getElementById('filtroTemporadas')?.value || 'todos';
            const director    = window._directorSeleccionadoId || '';

            // Mismo criterio a la inversa
            // pero la tab activa es Películas, nos movemos a Series primero.
            // Cerramos el modal de filtros ANTES, de forma defensiva — si quedó
            // abierto (con sus clases active/force-show pegadas) justo cuando
            // #filtros-container se oculta por el cambio de tab, se queda
            // atrapado invisible con el scroll del body bloqueado para siempre.
            if (!append && window._tabActivo !== 'series') {
                if (typeof cerrarFiltrosModal === 'function') cerrarFiltrosModal();
                window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
            }

        const hayFiltros = busqueda || anio !== 'todos' || temporadas !== 'todos' || director;

            if (!hayFiltros) {
                alert('Por favor completá al menos un criterio de búsqueda antes de aplicar filtros.');
                return;
            }

            if (window.estadoPaginacionSerie.cargando) return;
        window.estadoPaginacionSerie.cargando = true;

        if (!append) {
            window.mostrarVistaResultadosSerie();
            window._filaBusquedaSerie.series = [];
            const track = document.getElementById('filaSerieTrack-busqueda-serie');
            if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
        }

        try {
            const token = localStorage.getItem('token');
            if (!token) {
                const track = document.getElementById('filaSerieTrack-busqueda-serie');
                if (track) track.innerHTML = '<div class="fila-genero-vacia">Error de autenticación</div>';
                return;
            }

            const params = new URLSearchParams();
            params.append('page', pagina);

            if (busqueda)           params.append('query', busqueda);
                    if (anio !== 'todos')   params.append('year', anio);
                    if (director)           params.append('withCrew', director);
                    if (temporadas !== 'todos') params.append('temporadas', temporadas);

                    const response = await fetch(`${CONFIG.API_URL}/series/search?${params.toString()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!response.ok) throw new Error(`Error ${response.status}`);
            const data = await response.json();

            window.estadoPaginacionSerie.paginaActual = pagina;
            window.estadoPaginacionSerie.totalPaginas = data.total_pages;
            window.estadoPaginacionSerie.totalResultados = data.total_results;

            const countEl = document.getElementById('resultadosCountSerie');
            if (countEl) countEl.textContent = data.total_results || 0;

            if (!data.results || data.results.length === 0) {
                if (!append) {
                    const track = document.getElementById('filaSerieTrack-busqueda-serie');
                    if (track) track.innerHTML = '<div class="fila-genero-vacia">No se encontraron series con esos filtros.</div>';
                }
            } else {
                window._filaBusquedaSerie.series = append
                    ? window._filaBusquedaSerie.series.concat(data.results)
                    : data.results;

                if (append) {
                    await appendCardsFilaSerie(window._filaBusquedaSerie, data.results);
                } else {
                    await renderCardsFilaSerie(window._filaBusquedaSerie);
                }

                if (typeof window.cargarEstadisticasVotacionSeries === 'function') {
                    window.cargarEstadisticasVotacionSeries();
                }
            }

        } catch (error) {
            if (!append) {
                const track = document.getElementById('filaSerieTrack-busqueda-serie');
                if (track) track.innerHTML = `<div class="fila-genero-vacia">Error: ${error.message}</div>`;
            }
        } finally {
            window.estadoPaginacionSerie.cargando = false;
        }
    };

    window.limpiarFiltros = function() {
        ['busquedaInput', 'busquedaDirector'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        ['filtroAnio', 'filtroDuracion', 'filtroTemporadas'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.selectedIndex = 0;
            });

        ['busquedaResultados', 'directorResultados'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        window._directorSeleccionadoId = '';

        if (window._filtroTipoActivo === 'serie') {
            window.ocultarVistaResultadosSerie();
        } else {
            window.ocultarVistaResultados();
        }
    };

// ==============================================
// FUNCIONES DEL MODAL
// ==============================================
window.abrirDetallePelicula = function(id) {
    window.peliculaActualId = id;
    window.modalActualId = id;

    // Si venís de otra película (por ejemplo desde "similares"), no se hereda su caja de comentarios
    window.resetComentariosSheet();

    limpiarModalesDuplicados();

    const modal = document.getElementById('modalPelicula');
    if (!modal) {
        return;
    }

    setTimeout(() => {
            window.cargarDatosPelicula(id);
            window.cargarComentariosPelicula(id);
            if (window._atrasModal) window._atrasModal.alAbrirModal('modalPelicula');   // suma la entrada de «atrás» (solo si estaba cerrado)
            modal.style.display = 'flex';
            document.body.classList.add('modal-open');
            if (window._modalHero) window._modalHero.abrir('pelicula');
            inicializarContadorCaracteres();
            inicializarCarrusel();
            irASlide(0);

            // Al navegar de película en película dentro del mismo modal,
            // siempre arrancar viendo el detalle desde arriba.
            // El scroll real vive en .modal-body, no en #modalPelicula.
            const modalBody = modal.querySelector('.modal-body');
            if (modalBody && typeof modalBody.scrollTo === 'function') {
                modalBody.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (modalBody) {
                modalBody.scrollTop = 0;
            }
        }, 200);
};

function igualarAlturaSlides() {
    if (window.innerWidth > 768) return;

    const slidePoster = document.querySelector('#modalPelicula .carrusel-slide:first-child');
    const slideDatos = document.querySelector('#modalPelicula .carrusel-slide:last-child');

    if (!slidePoster || !slideDatos) return;

    const img = slidePoster.querySelector('.modal-poster img');

    const aplicarAltura = () => {
        slidePoster.style.height = 'auto';
        slideDatos.style.height = 'auto';
        if (img) img.style.height = 'auto';

        setTimeout(() => {
            const alturaDatos = slideDatos.scrollHeight;
            const alturaPoster = slidePoster.scrollHeight;
            const alturaMaxima = Math.max(alturaDatos, alturaPoster);

            slidePoster.style.height = alturaMaxima + 'px';
            slideDatos.style.height = alturaMaxima + 'px';

            const posterContainer = slidePoster.querySelector('.modal-poster');
            if (posterContainer) {
                posterContainer.style.width = '100%';
                posterContainer.style.height = alturaMaxima + 'px';
                posterContainer.style.maxWidth = '100%';
                posterContainer.style.margin = '0';
                posterContainer.style.borderRadius = '10px';
                posterContainer.style.overflow = 'hidden';
            }

            if (img) {
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.objectFit = 'cover';
                img.style.display = 'block';
            }
        }, 50);
    };

    if (img && !img.complete) {
        img.addEventListener('load', aplicarAltura, { once: true });
    } else {
        aplicarAltura();
    }
}

window.cerrarModal = function() {
    const modal = document.getElementById('modalPelicula');
    if (modal) {
        modal.style.display = 'none';
        modal.style.display = 'none';
        document.body.classList.remove('modal-open');

        // Cada película arranca independiente: la caja de comentarios no queda abierta
        window.resetComentariosSheet();

        // Reset modo spoiler
        activarModoSpoiler(false);

        const iframe = modal.querySelector('iframe');
        if (iframe) iframe.src = iframe.src;
        const movieId = window.peliculaActualId;
        if (movieId) {
            const card = document.querySelector(`.pelicula-card[data-id="${movieId}"]`);
            if (card) {
                const token = localStorage.getItem('token');
                fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}/stats`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                })
                .then(r => r.ok ? r.json() : null)
                .then(stats => {
                    if (!stats) return;
                    const btnLike    = card.querySelector('.btn-like');
                    const btnDislike = card.querySelector('.btn-dislike');
                    if (btnLike)    btnLike.innerHTML    = `<i class="fas fa-thumbs-up"></i> ${stats.likes}`;
                    if (btnDislike) btnDislike.innerHTML = `<i class="fas fa-thumbs-down"></i> ${stats.dislikes}`;
                    btnLike?.classList.toggle('votado', stats.userVoteType === 'LIKE');
                    btnDislike?.classList.toggle('votado', stats.userVoteType === 'DISLIKE');

                    const totalVotos = (stats.likes || 0) + (stats.dislikes || 0);
                    const porcentajeEl = card.querySelector(`#totalVotos-${movieId}`);
                    if (porcentajeEl) {
                        porcentajeEl.textContent = totalVotos === 0 ? '0%'
                            : `${Math.round((stats.likes / totalVotos) * 100)}%`;
                    }
                })
                .catch(() => {});
            }
        }

        // Sincronización con Voto Relámpago: si el usuario votó desde el
                // modal (en vez de los botones del segmento), avanzamos solo,
                // sin volver a pedirle el voto que ya emitió.
                if (window._votoRelampago && window._votoRelampago.movieId == movieId) {
                    fetch(`${CONFIG.API_URL}/reviews/movies/${movieId}/stats`, {
                        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                    })
                    .then(r => r.ok ? r.json() : null)
                    .then(stats => {
                        if (!stats || !stats.userVoteType) return; // no votó, no tocamos nada
                        if (stats.userVoteType === 'LIKE') {
                            window._votoRelampago.chainFromId = movieId;
                            window._votoRelampago.streak = (window._votoRelampago.streak || 0) + 1;
                        } else {
                            window._votoRelampago.chainFromId = null;
                            window._votoRelampago.streak = 0;
                        }
                        setTimeout(() => window.vrCargarSiguiente(), 200);
                    })
                    .catch(() => {});
                }

                window.peliculaActualId = null;
                window.modalActualId = null;
                window.cancelarComentario();
            }
        };

window.abrirWorkflowDesdeModal = function() {
    const movieId = window.peliculaActualId;
    const titulo = document.getElementById('modalTitulo')?.textContent || '';

    // Cargar comunidad.js si no está cargado aún
    if (typeof window.abrirWorkflowPublicacion !== 'function') {
        window.cargarModuloComunidad();
        // Esperar a que cargue y luego abrir
        const intervalo = setInterval(() => {
            if (typeof window.abrirWorkflowPublicacion === 'function') {
                clearInterval(intervalo);
                window.abrirWorkflowPublicacion(movieId, titulo);
            }
        }, 100);
    } else {
        window.abrirWorkflowPublicacion(movieId, titulo);
    }
};

window.cargarExpectativaPelicula = async function(id) {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/movies/${id}/expectation`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        window._pintarExpectativa(data);
    } catch (e) {}
};

window._pintarExpectativa = function(data) {
    const botones = document.querySelectorAll('#modalExpectativaBotones .expectativa-btn');
    botones.forEach(btn => {
        const esEsteBoton = btn.dataset.valor === String(data.userExpecting);
        btn.classList.toggle('activo', data.userExpecting !== null && data.userExpecting !== undefined && esEsteBoton);
    });

    const resumen = document.getElementById('modalExpectativaResumen');
    if (!resumen) return;
    resumen.textContent = data.count > 0
        ? `${data.count.toLocaleString('es-AR')} persona${data.count === 1 ? '' : 's'} la ${data.count === 1 ? 'está' : 'están'} esperando`
        : '';
};

window.calificarExpectativa = async function(id, valor) {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/movies/${id}/expectation`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expecting: valor })
        });
                if (!res.ok) throw new Error();
                const data = await res.json();
                window._pintarExpectativa(data);
                // Sincroniza también la tarjeta del carrusel de atrás — si no,
                // se ve como si nunca hubieras calificado hasta refrescar.
                if (typeof window._pintarExpectativaCard === 'function') {
                    window._pintarExpectativaCard(id, data);
                }
                if (window.sincronizarPreguntaFeed) window.sincronizarPreguntaFeed('peliculas', id, 'expectativa');

                // Aviso de estreno — "Sí" siempre lo dispara ahora, ya no
                // hace falta filtrar por un puntaje alto.
                if (valor === true && !data.notifyOnRelease) {
                    window._abrirModalAvisoEstreno(id);
                }
            } catch (e) {}
        };

window._abrirModalAvisoEstreno = function(movieId, tituloParam) {
    window._avisoEstrenoMovieId = movieId;
    let titulo = tituloParam;
    if (!titulo) {
        const tituloEl = document.getElementById('modalTitulo');
        titulo = tituloEl ? tituloEl.textContent : 'esta película';
    }
    document.getElementById('modalAvisoEstrenoTitulo').textContent = titulo;
    document.getElementById('modalAvisoEstreno').style.display = 'flex';
    document.body.style.overflow = 'hidden';
};

window._cerrarModalAvisoEstreno = function() {
    document.getElementById('modalAvisoEstreno').style.display = 'none';
    document.body.style.overflow = '';
};

window._confirmarAvisoEstreno = async function() {
    const id = window._avisoEstrenoMovieId;
    window._cerrarModalAvisoEstreno();
    if (!id) return;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/movies/${id}/expectation/notify`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        // Antes un error acá pasaba en silencio: la persona creía que el aviso quedaba pedido y no se había guardado.
        if (!res.ok) {
            // El backend explica el motivo en { "error": "..." } (por ejemplo, un 400): queda en la consola.
            let motivo = '';
            try { motivo = (await res.json()).error || ''; } catch (e2) {}
            throw new Error('status ' + res.status + (motivo ? ' — ' + motivo : ''));
        }
        window.mostrarToast('Listo, te avisamos cuando se estrene.', 'success');
    } catch (e) {
        console.error('No se pudo activar el aviso de estreno de la película', id, e);
        window.mostrarToast('No pudimos activar el aviso de estreno. Intentá de nuevo.', 'error');
    }
};

        window.cargarDatosPelicula = async function(id) {
    const token = localStorage.getItem('token');

    document.getElementById('modalTitulo').textContent = 'Cargando...';
    document.getElementById('modalSinopsis').textContent = 'Cargando información...';

    try {
        const response = await fetch(`${CONFIG.API_URL}/movies/${id}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) throw new Error('Error al cargar película');
        const pelicula = await response.json();

        document.getElementById('modalTitulo').textContent = pelicula.title || 'Título no disponible';
        if (window._modalHero) window._modalHero.titulo('pelicula', id, pelicula.title);
        const tituloComentarios = document.getElementById('comentariosTitulo');
                if (tituloComentarios) tituloComentarios.textContent = `💬 Comentarios`;
        const posterEl = document.getElementById('modalPoster');
        const posterSrc = pelicula.poster_path
            ? `https://image.tmdb.org/t/p/w500${pelicula.poster_path}`
            : 'https://via.placeholder.com/300x450?text=Sin+imagen';
        posterEl.src = posterSrc;
        if (window._modalHero) window._modalHero.poster('pelicula', pelicula.poster_path);
        posterEl.onload = () => igualarAlturaSlides();
        posterEl.onerror = () => igualarAlturaSlides();
        document.getElementById('modalSinopsis').textContent = pelicula.overview || 'Sinopsis no disponible';

        const fecha       = document.getElementById('modalFecha');
        const duracion    = document.getElementById('modalDuracion');
        const idioma      = document.getElementById('modalIdioma');
        const popularidad = document.getElementById('modalPopularidad');
        const votos       = document.getElementById('modalVotos');
        const generos     = document.getElementById('modalGeneros');

                if (fecha)       fecha.textContent       = (pelicula.release_date ? new Date(pelicula.release_date).toLocaleDateString('es-ES') : 'N/A') + (pelicula.en_cartelera ? ' · En cartelera' : '');
                if (duracion)    duracion.textContent    = pelicula.runtime || 'N/A';

                // Fase "Lo que se viene" — si el estreno todavía no pasó, se
                // reemplaza Te banco/No te banco + comentarios por el widget
                // de expectativa. Recomendar se mantiene en ambos casos.
                const esProximoEstreno = !!pelicula.release_date && new Date(pelicula.release_date) > new Date() && !pelicula.en_cartelera;
                const elExpectativa  = document.getElementById('modalExpectativa');
                const elBtnLike      = document.querySelector('#modalPelicula .btn-like');
                const elBtnDislike   = document.querySelector('#modalPelicula .btn-dislike');
                const elComentarios  = document.querySelector('#modalPelicula .modal-fila-comentarios');

                if (elExpectativa) elExpectativa.style.display = esProximoEstreno ? 'block' : 'none';
                                // .btn-like/.btn-dislike tienen "display: flex !important"
                                // en el CSS — un !important de hoja de estilos le gana a un
                                // estilo inline normal, así que hay que setearlo también
                                // como !important desde acá (setProperty es la única forma).
                                if (elBtnLike) {
                                    if (esProximoEstreno) elBtnLike.style.setProperty('display', 'none', 'important');
                                    else elBtnLike.style.removeProperty('display');
                                }
                                if (elBtnDislike) {
                                    if (esProximoEstreno) elBtnDislike.style.setProperty('display', 'none', 'important');
                                    else elBtnDislike.style.removeProperty('display');
                                }
                if (elComentarios) elComentarios.style.display = esProximoEstreno ? 'none'  : '';

                if (esProximoEstreno) {
                    window.cargarExpectativaPelicula(id);
                }
        var TMDB_IDIOMAS = {
            'af': 'Afrikáans', 'ar': 'Árabe', 'bg': 'Búlgaro', 'bn': 'Bengalí',
            'ca': 'Catalán', 'cs': 'Checo', 'da': 'Danés', 'de': 'Alemán',
            'el': 'Griego', 'en': 'Inglés', 'es': 'Español', 'et': 'Estonio',
            'fa': 'Persa', 'fi': 'Finlandés', 'fr': 'Francés', 'gu': 'Gujarati',
            'he': 'Hebreo', 'hi': 'Hindi', 'hr': 'Croata', 'hu': 'Húngaro',
            'id': 'Indonesio', 'it': 'Italiano', 'ja': 'Japonés', 'kn': 'Canarés',
            'ko': 'Coreano', 'lt': 'Lituano', 'lv': 'Letón', 'ml': 'Malabar',
            'mr': 'Maratí', 'ms': 'Malayo', 'nb': 'Noruego', 'nl': 'Neerlandés',
            'pa': 'Punjabi', 'pl': 'Polaco', 'pt': 'Portugués', 'ro': 'Rumano',
            'ru': 'Ruso', 'sk': 'Eslovaco', 'sl': 'Esloveno', 'sr': 'Serbio',
            'sv': 'Sueco', 'sw': 'Suajili', 'ta': 'Tamil', 'te': 'Telugu',
            'th': 'Tailandés', 'tl': 'Filipino', 'tr': 'Turco', 'uk': 'Ucraniano',
            'ur': 'Urdu', 'vi': 'Vietnamita', 'zh': 'Chino', 'zu': 'Zulú'
        };
        if (idioma) idioma.textContent = TMDB_IDIOMAS[pelicula.original_language] || (pelicula.original_language || 'N/A').toUpperCase();
        if (popularidad) popularidad.textContent = Math.round(pelicula.popularity || 0);
        if (votos)       votos.textContent       = pelicula.vote_count || 0;
        var TMDB_GENEROS = {
            28: 'Acción', 12: 'Aventura', 16: 'Animación', 35: 'Comedia',
            80: 'Crimen', 99: 'Documental', 18: 'Drama', 10751: 'Familia',
            14: 'Fantasía', 36: 'Historia', 27: 'Terror', 10402: 'Música',
            9648: 'Misterio', 10749: 'Romance', 878: 'Ciencia Ficción',
            10770: 'Película de TV', 53: 'Suspenso', 10752: 'Bélica', 37: 'Western'
        };

        if (generos) {
                    const ids = pelicula.genre_ids || (pelicula.genres?.map(g => g.id)) || [];
                    generos.innerHTML = ids.length > 0
                        ? ids.map(id => `<span class="genero-chip">${TMDB_GENEROS[id] || id}</span>`).join('')
                        : '<span class="genero-chip">No especificado</span>';
                }

        // Verificar estado watchlist
                window.verificarEstadoWatchlist(id);

                const statsResponse = await fetch(`${CONFIG.API_URL}/reviews/movies/${id}/stats`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

        if (statsResponse.ok) {
            const stats = await statsResponse.json();
            const totalVotosModal = (stats.likes || 0) + (stats.dislikes || 0);
            const porcentajeModal = totalVotosModal > 0 ? Math.round((stats.likes / totalVotosModal) * 100) : 0;
            document.getElementById('modalRating').innerHTML    = `👍 <span class="modal-rating-num">${porcentajeModal}%</span><span class="modal-rating-label"></span>`;
            document.getElementById('modalLikes').textContent    = stats.likes || 0;
            document.getElementById('modalDislikes').textContent = stats.dislikes || 0;
            const leyendaEl = document.getElementById('modalLeyendaPorcentaje');
            if (leyendaEl) {
                leyendaEl.textContent = porcentajeModal > 0
                    ? `Al ${porcentajeModal}% de los usuarios les gustó esta película`
                    : '';
            }

            const btnLike    = document.querySelector('#modalPelicula .btn-like');
            const btnDislike = document.querySelector('#modalPelicula .btn-dislike');
            btnLike?.classList.remove('votado');
            btnDislike?.classList.remove('votado');

            if (stats.userVoted) {
                if (stats.userVoteType === 'LIKE')    btnLike?.classList.add('votado');
                if (stats.userVoteType === 'DISLIKE') btnDislike?.classList.add('votado');
            }
        }
                if (typeof window.cargarTrailerPelicula === 'function') {
                                    window.cargarTrailerPelicula(id, pelicula.backdrop_path);
                                }
                window.cargarPeliculasSimilares(id);
                    window.cargarElenco(id);
                } catch (error) {
                    document.getElementById('modalTitulo').textContent = 'Error al cargar';
                }
        };

        // ==============================================
        // PELÍCULAS SIMILARES
        // ==============================================
        window.cargarPeliculasSimilares = async function(movieId) {
            const contenedor = document.getElementById('similares-container');
            if (!contenedor) return;

    contenedor.innerHTML = '<div class="buscador-pensando-mini"><img src="assets/images/icon-512.png" alt="Cinemarketer pensando"></div>';

            try {
                const token = localStorage.getItem('token');
                const response = await fetch(`${CONFIG.API_URL}/movies/${movieId}/similar`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error();

                const data = await response.json();
                const soloLatinos = /^[\p{Script=Latin}0-9\p{No}\p{P}\p{S}\p{Z}\p{M}\s]+$/u;

                const peliculas = (data.results || [])
                        .filter(p => p.poster_path && p.title && soloLatinos.test(p.title.trim()))
                        .slice(0, 30);

                if (peliculas.length === 0) {
                    contenedor.closest('.similares-seccion').style.display = 'none';
                    return;
                }

                contenedor.closest('.similares-seccion').style.display = 'block';
                contenedor.innerHTML = peliculas.map(p => {
                    const poster = `https://image.tmdb.org/t/p/w185${p.poster_path}`;
                    const anio = p.release_date ? new Date(p.release_date).getFullYear() : '';
                    return `
                        <div class="similar-card" onclick="window.abrirDetallePelicula(${p.id}); setTimeout(() => { const mb = document.querySelector('#modalPelicula .modal-body'); if(mb) mb.scrollTo({ top: 0, behavior: 'smooth' }); }, 250);" title="${p.title}">
                            <img src="${poster}" alt="${p.title}" onerror="this.src='https://via.placeholder.com/100x150?text=Sin+imagen'">
                            <div class="similar-card-info">
                                <span class="similar-titulo">${p.title}</span>
                                ${anio ? `<span class="similar-anio">${anio}</span>` : ''}
                            </div>
                        </div>
                    `;
                }).join('');

            } catch (e) {
                    const seccion = contenedor.closest('.similares-seccion');
                    if (seccion) seccion.style.display = 'none';
                }
            };

            window.scrollSimilares = function(direccion) {
                const track = document.getElementById('similares-container');
                if (!track) return;
                const card = track.querySelector('.similar-card');
                const cardWidth = card ? card.offsetWidth + 14 : 130; // ancho + gap
                track.scrollBy({ left: direccion * cardWidth * 3, behavior: 'smooth' });
            };

// ==============================================
// CARGAR TRÁILER DE LA PELÍCULA
// ==============================================
window.cargarTrailerPelicula = async function(movieId, backdropPath) {
    const container = document.getElementById('modalTrailerContainer');
    if (!container) return;
    const versionesEl = document.getElementById('trailerVersiones');

    // Cada carga lleva su número: si se abre otro título mientras este todavía busca, la respuesta atrasada se
    // descarta (si no, el tráiler o las pastillas del título anterior pisarían a los del nuevo).
    const peticion = (window._trailerPeliculaPeticion = (window._trailerPeliculaPeticion || 0) + 1);
    const vigente = () => peticion === window._trailerPeliculaPeticion;

    container.innerHTML = `
        <div class="buscador-pensando">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
            <span>Cargando tráiler...</span>
        </div>
    `;
    if (versionesEl) versionesEl.innerHTML = '';

    const token = localStorage.getItem('token');

    // Tráilers de YouTube de un idioma. Si el pedido falla, ese idioma simplemente no aporta videos.
    // La clave se valida porque va a parar a una URL: tiene que ser un id de YouTube. Cada video queda con su
    // idioma real (el que trae él mismo en iso_639_1); solo si no lo trajera se usa el del pedido.
    const pedirTrailers = async (lang) => {
        try {
            const response = await fetch(
                `${CONFIG.API_URL}/movies/${movieId}/videos?language=${lang}`,
                { headers: { 'Authorization': `Bearer ${token}` } }
            );
            if (!response.ok) return [];
            const data = await response.json();
            return (data.results || [])
                .filter(v => v && v.site === 'YouTube' && v.type === 'Trailer' && /^[A-Za-z0-9_-]{6,20}$/.test(v.key || ''))
                .map(v => ({ ...v, idiomaReal: String(v.iso_639_1 || lang.slice(0, 2)).toLowerCase() }));
        } catch (e) {
            return [];
        }
    };

    // Español se pide en sus dos variantes (es-MX y es-ES) porque cada una trae videos distintos: la que tiene
    // solo uno subtitulado puede no tener el doblado, que está en la otra. Los tres pedidos van a la vez.
    const respuestas = await Promise.all(['es-MX', 'es-ES', 'en-US'].map(pedirTrailers));
    if (!vigente()) return;

    // TMDB marca como "español" a los tráilers subtitulados, que en realidad tienen el audio en inglés. El único
    // dato que lo delata es el nombre del video.
    const esSubtitulado = (nombre) => /subtitul|subtitled|\bsubs?\.?[\s:_-]*(?:esp|spa|eng|ing|lat)/i.test(nombre || '');

    // Cada video se clasifica por lo que dice él mismo, no por el pedido en que llegó:
    //  - Español: está en español y NO es subtitulado (o sea, doblado, o hablado originalmente en español).
    //  - Inglés: está en inglés, y también los subtitulados aunque vengan etiquetados como español.
    //  - Cualquier otro idioma no se muestra.
    const opciones = [];
    [].concat(...respuestas).forEach(v => {
        if (opciones.some(o => o.key === v.key)) return;   // el mismo video no se repite
        const subtitulado = esSubtitulado(v.name);
        let idioma;
        if (v.idiomaReal === 'es') idioma = subtitulado ? 'Inglés' : 'Español';
        else if (v.idiomaReal === 'en') idioma = 'Inglés';
        else return;
        opciones.push({
            key: v.key,
            name: (v.name || '') + (v.iso_3166_1 ? ' (' + v.iso_3166_1 + ')' : ''),
            idioma,
            oficial: v.official === true,
            subtitulado
        });
    });

    // Orden: primero el Español (el oficial antes), después los subtitulados al español (los más útiles para
    // quien no entiende inglés) y por último el Inglés, siempre con el oficial primero. El primero es el que
    // se muestra al abrir.
    const peso = (o) => (o.idioma === 'Español' ? 0 : 10) + (o.subtitulado ? 0 : 2) + (o.oficial ? 0 : 1);
    opciones.sort((a, b) => peso(a) - peso(b));

    // Texto de cada pastilla: "Español", "Inglés · Oficial", "Inglés · Subtitulado". Si dos tuvieran el mismo, se numeran.
    opciones.forEach(o => { o.etiqueta = o.idioma + (o.oficial ? ' · Oficial' : '') + (o.subtitulado ? ' · Subtitulado' : ''); });
    const total = {};
    opciones.forEach(o => { total[o.etiqueta] = (total[o.etiqueta] || 0) + 1; });
    const contados = {};
    opciones.forEach(o => {
        const base = o.etiqueta;
        if (total[base] > 1) {
            contados[base] = (contados[base] || 0) + 1;
            o.etiqueta = base + ' ' + contados[base];
        }
    });

    const escapar = (t) => String(t == null ? '' : t)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const pintarVideo = (key, conAutoplay) => {
        container.innerHTML = `
            <div class="trailer-embed">
                <iframe
                    width="100%"
                    height="100%"
                    src="https://www.youtube.com/embed/${key}${conAutoplay ? '?autoplay=1' : ''}"
                    title="Tráiler"
                    frameborder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowfullscreen>
                </iframe>
            </div>
        `;
    };

    if (opciones.length > 0) {
        pintarVideo(opciones[0].key, false);
    } else {
        container.innerHTML = `
            <div class="sin-trailer">
                <i class="fas fa-video-slash"></i>
                <p>Tráiler no disponible</p>
            </div>
        `;
    }

    // Selector de versión: un solo botón que abre una hojita con las opciones; con una sola versión no se muestra nada.
    window._montarVersionesTrailer(versionesEl, opciones, (key) => {
        if (!vigente()) return;
        pintarVideo(key, true);   // la persona lo pidió: arranca solo
    });

    // Hero de fondo detrás de la ficha de datos — solo desktop. Usa siempre el video inicial: no cambia al
    // elegir otra versión con las pastillas.
    if (window.innerWidth > 768 && typeof window._aplicarHeroModalPelicula === 'function') {
        window._aplicarHeroModalPelicula(opciones[0]?.key || null, backdropPath);
    }
};

// ==============================================
// SELECTOR DE VERSIÓN DEL TRÁILER (modales de película y de serie)
// Con más de una versión muestra UN solo botón «Versión del tráiler»; al tocarlo se abre una hojita con las opciones.
// Con una sola (o ninguna) no muestra nada. Es la misma función para las dos: la define el primer archivo que cargue.
// cont: el contenedor de las versiones · opciones: [{ key, name, etiqueta }] · alElegir(key): se llama solo si eligió otra versión.
// ==============================================
window._montarVersionesTrailer = window._montarVersionesTrailer || function(cont, opciones, alElegir) {
    const hojaVieja = document.getElementById('tvHoja');
    if (hojaVieja) hojaVieja.remove();
    if (!cont) return;
    cont.innerHTML = '';
    if (!opciones || opciones.length < 2) return;

    if (!document.getElementById('tvEstilos')) {
        const estilo = document.createElement('style');
        estilo.id = 'tvEstilos';
        estilo.textContent = `
            .tv-boton { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0.6rem auto 0; padding: 0.5rem 1.1rem; background: #fff; border: 1.5px solid #d6dae4; border-radius: 999px; color: #16264d; font-size: 0.78rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; cursor: pointer; }
            .tv-boton i { font-size: 0.8rem; }
            .tv-boton .fa-chevron-down { font-size: 0.65rem; opacity: 0.7; }
            .tv-fondo { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: flex-end; justify-content: center; background: rgba(0, 0, 0, 0.55); }
            .tv-panel { width: 100%; max-width: 440px; max-height: 70vh; display: flex; flex-direction: column; background: #fff; border-radius: 18px 18px 0 0; box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.3); }
            .tv-cabecera { display: flex; align-items: center; justify-content: space-between; padding: 0.9rem 1rem 0.6rem; }
            .tv-titulo { font-size: 0.95rem; font-weight: 800; color: #16264d; }
            .tv-cerrar { width: 32px; height: 32px; border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.06); color: #555; font-size: 1.1rem; line-height: 1; cursor: pointer; }
            .tv-lista { overflow-y: auto; padding: 0 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.4rem; }
            .tv-opcion { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 0.75rem 0.9rem; background: #f6f7fa; border: 1.5px solid transparent; border-radius: 12px; color: #1b1d24; font-size: 0.9rem; font-weight: 600; text-align: left; cursor: pointer; }
            .tv-opcion.activa { background: #eaf0fb; border-color: #16264d; color: #16264d; }
            .tv-opcion i { color: #16264d; }
            @media (min-width: 769px) { .tv-fondo { align-items: center; } .tv-panel { border-radius: 18px; } }`;
        document.head.appendChild(estilo);
    }

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let activa = opciones[0].key;

    cont.innerHTML = '<button type="button" class="tv-boton" aria-haspopup="dialog"><i class="fas fa-film"></i> Versión del tráiler <i class="fas fa-chevron-down"></i></button>';

    const cerrar = () => { const h = document.getElementById('tvHoja'); if (h) h.remove(); document.removeEventListener('keydown', alTeclado); };
    function alTeclado(e) { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } }

    cont.querySelector('.tv-boton').addEventListener('click', (e) => {
        e.stopPropagation();
        cerrar();
        const hoja = document.createElement('div');
        hoja.id = 'tvHoja';
        hoja.className = 'tv-fondo';
        hoja.setAttribute('role', 'dialog');
        hoja.setAttribute('aria-label', 'Versión del tráiler');
        hoja.innerHTML = `
            <div class="tv-panel">
                <div class="tv-cabecera"><span class="tv-titulo">Versión del tráiler</span><button type="button" class="tv-cerrar" aria-label="Cerrar">×</button></div>
                <div class="tv-lista">
                    ${opciones.map(o => `<button type="button" class="tv-opcion${o.key === activa ? ' activa' : ''}" data-key="${esc(o.key)}" title="${esc(o.name)}"><span>${esc(o.etiqueta)}</span>${o.key === activa ? '<i class="fas fa-check"></i>' : ''}</button>`).join('')}
                </div>
            </div>`;
        hoja.addEventListener('click', (ev) => { if (ev.target === hoja) cerrar(); });
        hoja.querySelector('.tv-cerrar').addEventListener('click', cerrar);
        hoja.querySelectorAll('.tv-opcion').forEach(btn => btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            cerrar();
            if (key === activa) return;
            activa = key;
            alElegir(key);
        }));
        document.body.appendChild(hoja);
        document.addEventListener('keydown', alTeclado);
    });
};

    window._aplicarHeroModalPelicula = function(videoKey, backdropPath) {
        const hero = document.getElementById('modalHeroFondo');
        if (!hero) return;

        // Saca el video/imagen/overlay de una película anterior antes de
        // poner el nuevo — si no, se queda pegado el de la vez pasada.
        hero.querySelectorAll('.modal-hero-media, .modal-hero-video-wrap, .modal-hero-overlay').forEach(el => el.remove());

        const frag = document.createDocumentFragment();

        if (backdropPath) {
            const img = document.createElement('img');
            img.className = 'modal-hero-media';
            img.src = `https://image.tmdb.org/t/p/original${backdropPath}`;
            img.alt = '';
            frag.appendChild(img);
        } else if (videoKey) {
            const wrap = document.createElement('div');
            wrap.className = 'modal-hero-video-wrap';
            wrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${videoKey}?autoplay=1&mute=1&loop=1&playlist=${videoKey}&controls=0&modestbranding=1&showinfo=0&rel=0&playsinline=1" allow="autoplay; encrypted-media" frameborder="0"></iframe>`;
            frag.appendChild(wrap);
        }
        // Si no hay ninguno de los dos, el fondo oscuro liso del CSS
        // (#14161f) ya cubre ese caso — no hace falta agregar nada más.

        const overlay = document.createElement('div');
        overlay.className = 'modal-hero-overlay';
        frag.appendChild(overlay);

        hero.insertBefore(frag, hero.firstChild);
    };

// ==============================================
// CARGAR COMENTARIOS — con botón reportar
// ==============================================
window.cargarComentariosPelicula = async function(id) {
    window.cargarSpoilerCount(id);

    let lista = document.getElementById('comentariosLista');
    let intentos = 0;

    while (!lista && intentos < 10) {
        await new Promise(resolve => setTimeout(resolve, 100));
        lista = document.getElementById('comentariosLista');
        intentos++;
    }

    if (!lista) {
        return;
    }

    lista.innerHTML = '<div class="sin-comentarios">Cargando comentarios...</div>';

    try {
        const token = localStorage.getItem('token');
        const response = await fetch(`${CONFIG.API_URL}/comments/movies/${id}?spoiler=${modoSpoilerActivo}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

        if (!response.ok) throw new Error('Error al cargar comentarios');
        const comentarios = await response.json();

        const modalComentariosCount = document.getElementById('modalComentariosCount');
                if (modalComentariosCount) modalComentariosCount.innerHTML = `💬 <span class="modal-rating-num">${comentarios.length}</span><span class="modal-rating-label"></span>`;

                const btnComentarios = document.getElementById('modalComentariosBtn');
                if (btnComentarios) btnComentarios.textContent = comentarios.length;

                const verMasCount = document.getElementById('verMasCount');
                if (verMasCount) verMasCount.textContent = comentarios.length;

                const sheetCount = document.getElementById('comentariosSheetCount');
                if (sheetCount) sheetCount.textContent = comentarios.length;

                const verMas = document.getElementById('verMasComentarios');
                                if (verMas) {
                                    if (comentarios.length === 0) {
                                        verMas.style.setProperty('display', 'none', 'important');
                                    } else {
                                        verMas.style.removeProperty('display');
                                    }
                                }

        lista.innerHTML = '';
        if (comentarios.length === 0) {
            lista.innerHTML = '<div class="sin-comentarios">No hay comentarios aún. ¡Sé el primero en comentar!</div>';
        } else {
            comentarios.forEach(c => {
                // ownComment: true → es un comentario propio → mostrar botón ocultar
                // ownComment: false → comentario ajeno → mostrar botón reportar
                const mostrarBoton = !c.ownComment;

                const btnReporte = mostrarBoton ? `
                    <button
                        onclick="${c.reportedByMe ? '' : `window.abrirModalReporte(${c.id})`}"
                        style="background:none;border:none;cursor:${c.reportedByMe ? 'default' : 'pointer'};
                               color:${c.reportedByMe ? '#e50914' : '#ccc'};
                               font-size:0.75rem;padding:0.2rem 0.4rem;border-radius:4px;
                               display:flex;align-items:center;gap:0.3rem;flex-shrink:0;
                               transition:color 0.2s;"
                        ${c.reportedByMe ? 'disabled title="Ya reportaste este comentario"' : `
                            onmouseover="this.style.color='#e50914'"
                            onmouseout="this.style.color='#ccc'"
                            title="Reportar comentario"`}>
                        <i class="fas fa-flag"></i>
                    </button>` : '';

                // Botón ocultar — solo para comentarios propios
                const esMioOcultar = c.ownComment;
                const btnOcultar = esMioOcultar ? `
                    <button
                        onclick="window.abrirModalOcultar(${c.id})"
                        style="background:none;border:none;cursor:pointer;color:#ccc;
                               font-size:0.75rem;padding:0.2rem 0.4rem;border-radius:4px;
                               display:flex;align-items:center;gap:0.3rem;flex-shrink:0;
                               transition:color 0.2s;"
                        onmouseover="this.style.color='#e50914'"
                        onmouseout="this.style.color='#ccc'"
                        title="Ocultar mi comentario">
                        <i class="fas fa-ban"></i>
                    </button>` : '';

                const item = document.createElement('div');
                item.className = 'comentario-item';
                item.id = `comment-${c.id}`;
                item.style.cssText = 'display:flex; gap:0.75rem; padding:0.75rem 0; border-bottom:1px solid #f0f0f0; align-items:flex-start;';
                item.innerHTML = `
                    <div class="comentario-avatar" style="flex-shrink:0;">
                        ${c.avatarUrl
                            ? `<img src="${c.avatarUrl}" alt="${c.userName}" style="width:36px;height:36px;object-fit:cover;border-radius:50%;cursor:pointer;" onclick="event.stopPropagation(); window.cerrarModal(); window.abrirPerfilUsuario(${c.userId})">`
                            : `<div style="width:36px;height:36px;background:#1a3a6b;border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-weight:600;font-size:0.85rem;cursor:pointer;" onclick="event.stopPropagation(); window.cerrarModal(); window.abrirPerfilUsuario(${c.userId})">${c.userName?.charAt(0) || 'U'}</div>`
                        }
                    </div>
                    <div class="comentario-contenido" style="flex:1;min-width:0;width:100%;">
                        <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
                            <span class="comentario-autor" style="font-weight:600;font-size:0.85rem;color:#333;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;"
                                  onclick="event.stopPropagation(); window.cerrarModal(); window.abrirPerfilUsuario(${c.userId})">${c.userName || 'Usuario'}</span>
                            <div style="display:flex;align-items:center;gap:0.2rem;flex-shrink:0;">
                                ${btnReporte}
                                ${btnOcultar}
                            </div>
                        </div>
                        <div class="comentario-texto" id="comentario-texto-${c.id}" style="font-size:0.9rem;color:#444;margin:0.25rem 0;word-break:break-word;">${c.content}</div>
                        ${c.hasGif && c.gifUrl ? `<img id="comentario-gif-${c.id}" src="${c.gifUrl}" alt="GIF" style="max-width:100%;max-height:200px;border-radius:8px;margin-top:0.4rem;display:block;">` : ''}
                        ${c.ownComment ? `
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:0.4rem;flex-wrap:wrap;gap:0.4rem;">
                            <div style="display:flex;align-items:center;gap:0.75rem;">
                                <button onclick="window.toggleBanco(${c.id}, this)"
                                    data-active="${c.bancadoByMe}"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:${c.bancadoByMe ? '#1a3a6b' : '#999'};padding:0;transition:color 0.2s;"
                                    title="Te banco">
                                    <i class="fas fa-thumbs-up"></i>
                                    <span class="banco-count-${c.id}">${c.bancoCount || 0}</span>
                                    <span style="font-size:0.75rem;">Te banco</span>
                                </button>
                                <button onclick="window.toggleRespuestas(${c.id}, this, true)"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:#999;padding:0;transition:color 0.2s;"
                                    title="Responder">
                                    <i class="fas fa-reply"></i>
                                    <span class="btn-responder-label" style="font-size:0.75rem;">Responder</span>
                                </button>
                                ${(c.replyCount || 0) > 0 ? `
                                <button onclick="window.toggleRespuestas(${c.id}, this, false)"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:#1a3a6b;padding:0;transition:color 0.2s;"
                                    title="Ver respuestas">
                                    <span style="font-size:0.75rem;">— Ver respuestas (<span class="reply-count-btn-${c.id}">${c.replyCount}</span>)</span>
                                </button>` : `<span class="reply-count-${c.id}" style="display:none;">${c.replyCount || 0}</span>`}
                            </div>
                            <div style="display:flex;align-items:center;gap:0.5rem;">
                                    <div class=\"comentario-fecha\" style=\"font-size:0.75rem;color:#999;\">${new Date(c.createdAt).toLocaleString('es-ES', {
                                                                                                          day: '2-digit', month: '2-digit', year: 'numeric',
                                                                                                          hour: '2-digit', minute: '2-digit',
                                                                                                          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
                                                                                                      })}${c.editedAt ? ' <span style="font-size:0.7rem;color:#bbb;">(editado)</span>' : ''}</div>
                                    ${c.canEdit ? `
                                    <button onclick="window.editarComentario(${c.id}, this)"
                                        style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.75rem;color:#aaa;padding:0;transition:color 0.2s;"
                                        title="Editar comentario">
                                        <i class="fas fa-pencil-alt"></i>
                                        <span class="editar-label">Editar</span>
                                    </button>` : ''}
                                </div>
                            </div>
                            ` : `
                        <div style="margin-top:0.4rem;">
                            <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.35rem;">
                                <button onclick="window.toggleBanco(${c.id}, this)"
                                    data-active="${c.bancadoByMe}"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:${c.bancadoByMe ? '#1a3a6b' : '#999'};padding:0;transition:color 0.2s;"
                                    title="Te banco">
                                    <i class="fas fa-thumbs-up"></i>
                                    <span class="banco-count-${c.id}">${c.bancoCount || 0}</span>
                                    <span style="font-size:0.75rem;">Te banco</span>
                                </button>
                                <button onclick="window.toggleMerecePunto(${c.id}, this, '${c.userName}')"
                                    data-active="${c.merecePuntoByMe}"
                                    data-locked="${c.merecePuntoLocked}"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:${c.merecePuntoByMe ? '#e8a800' : '#999'};padding:0;transition:color 0.2s;"
                                    title="¡Merecés un punto!">
                                    <i class="fas fa-star"></i>
                                    <span class="merece-count-${c.id}">${c.merecePuntoCount || 0}</span>
                                    <span style="font-size:0.75rem;">¡Merecés un punto!</span>
                                </button>
                                <button onclick="window.toggleRespuestas(${c.id}, this, true)"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:#999;padding:0;transition:color 0.2s;"
                                    title="Responder">
                                    <i class="fas fa-reply"></i>
                                        <span class="btn-responder-label" style="font-size:0.75rem;">Responder</span>
                                    </button>
                                </div>
                                <div style="display:flex;align-items:center;justify-content:space-between;">
                                <div class="comentario-fecha" style="font-size:0.75rem;color:#999;">${new Date(c.createdAt).toLocaleString('es-ES', {
                                                                                                          day: '2-digit', month: '2-digit', year: 'numeric',
                                                                                                          hour: '2-digit', minute: '2-digit',
                                                                                                          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
                                                                                                      })}</div>
                                ${(c.replyCount || 0) > 0 ? `
                                <button onclick="window.toggleRespuestas(${c.id}, this, false)"
                                    style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.8rem;color:#1a3a6b;padding:0;transition:color 0.2s;"
                                    title="Ver respuestas">
                                    <span style="font-size:0.75rem;">— Ver respuestas (<span class="reply-count-btn-${c.id}">${c.replyCount}</span>)</span>
                                </button>` : `<span class="reply-count-${c.id}" style="display:none;">${c.replyCount || 0}</span>`}
                            </div>
                        </div>
                        `}
                                                <div class="replies-container-${c.id}" style="display:none;margin-top:0.75rem;padding-left:1rem;border-left:2px solid #f0f0f0;"></div>
                    </div>
                `;
                lista.appendChild(item);
                });

                // Aplicar color de borde según modo spoiler activo
                if (modoSpoilerActivo) {
                    const items = document.querySelectorAll('#modalPelicula .comentario-item');
                    items.forEach(i => { i.style.borderLeftColor = '#6c63ff'; });
                }
            }
        } catch (error) {
            if (lista) lista.innerHTML = '<div class="sin-comentarios">Error al cargar comentarios</div>';
        }
    };

    window.cargarSpoilerCount = async function(id) {
        const badge = document.getElementById('spoilerCountBadge');
        if (!badge) return;
        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`${CONFIG.API_URL}/comments/movies/${id}/spoiler-count`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) { badge.textContent = ''; return; }
            const data = await res.json();
            badge.textContent = data.count > 0 ? `(${data.count}) ` : '';
        } catch (e) {
            badge.textContent = '';
        }
    };

// ==============================================
// MODAL REPORTAR COMENTARIO
// ==============================================
window.abrirModalReporte = function(commentId) {
    window._comentarioReportandoId = commentId;

    // Reset
    document.querySelectorAll('input[name="reportReason"]').forEach(r => r.checked = false);
    const desc = document.getElementById('reportDescription');
    if (desc) desc.value = '';

    const modal = document.getElementById('modalReportarComentario');
    if (modal) modal.style.display = 'flex';
};

window.cerrarModalReporte = function() {
    const modal = document.getElementById('modalReportarComentario');
    if (modal) modal.style.display = 'none';
    window._comentarioReportandoId = null;
};

window.enviarReporte = async function() {
    const commentId = window._comentarioReportandoId;
        const replyId = window._replyReportandoId;
        if (!commentId && !replyId) return;

    const reasonEl = document.querySelector('input[name="reportReason"]:checked');
    if (!reasonEl) {
        alert('Por favor seleccioná un motivo para el reporte.');
        return;
    }

    const description = document.getElementById('reportDescription')?.value.trim() || '';

    const btn = document.getElementById('btnEnviarReporte');
    if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }

    try {
        const token = localStorage.getItem('token');
        const endpoint = replyId
                    ? `${CONFIG.API_URL}/comments/replies/${replyId}/report`
                    : `${CONFIG.API_URL}/comments/${commentId}/report`;
                const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                reason: reasonEl.value,
                description: description || null
            })
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.error || 'Error al enviar el reporte.');
            return;
        }

        window.cerrarModalReporte();
        alert('Reporte enviado. Nuestro equipo lo revisara a la brevedad.');

    } catch (error) {
        alert('Error al enviar el reporte. Intentá de nuevo.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Enviar reporte'; }
    }
};

// ==============================================
// MODAL OCULTAR COMENTARIO PROPIO
// ==============================================
window.abrirModalOcultar = function(commentId) {
    window._comentarioOcultandoId = commentId;
    const modal = document.getElementById('modalOcultarComentario');
    if (modal) {
        const titulo = modal.querySelector('h3');
        const texto  = modal.querySelector('p');
        if (titulo) titulo.textContent = 'Ocultar comentario';
        if (texto)  texto.innerHTML = 'Tu comentario dejará de ser visible para otros usuarios. Esta acción es <strong>irreversible</strong>. Si el comentario tiene puntos ganados, reacciones o respuestas tuyas, todo se perderá al ocultarlo.';
        modal.style.display = 'flex';
    }
};

window.cerrarModalOcultar = function() {
    const modal = document.getElementById('modalOcultarComentario');
    if (modal) modal.style.display = 'none';
    window._comentarioOcultandoId = null;
};

window.confirmarOcultar = async function() {
    const commentId = window._comentarioOcultandoId;
    if (!commentId) return;

    const btn = document.getElementById('btnConfirmarOcultar');
    if (btn) { btn.disabled = true; btn.textContent = 'Ocultando...'; }

    try {
        const token = localStorage.getItem('token');
        const response = await fetch(`${CONFIG.API_URL}/comments/${commentId}/hide`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        const data = await response.json().catch(() => ({}));

        if (response.status === 422) {
            window.cerrarModalOcultar();
            window.mostrarToast(data.error || 'Alcanzaste el límite de 3 ocultamientos para esta película.', 'error');
            return;
        }

        if (!response.ok) {
            window.cerrarModalOcultar();
            window.mostrarToast(data.error || 'Error al ocultar el comentario.', 'error');
            return;
        }

        window.cerrarModalOcultar();
        window.mostrarToast('Tu comentario fue ocultado correctamente.', 'success');

        // Recargar comentarios para reflejar el cambio
        const movieId = window.peliculaActualId;
        if (movieId) await window.cargarComentariosPelicula(movieId);

    } catch (error) {
        window.cerrarModalOcultar();
        window.mostrarToast('Error al ocultar el comentario. Intentá de nuevo.', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Sí, ocultar'; }
    }
};

window.mostrarToast = function(mensaje, tipo = 'success') {
    // Toast propio para el feed
    const existente = document.getElementById('feedToast');
    if (existente) existente.remove();

    const t = document.createElement('div');
    t.id = 'feedToast';
    t.textContent = mensaje;
    t.style.cssText = `
        position:fixed; bottom:2rem; left:50%; transform:translateX(-50%);
        background:${tipo === 'error' ? '#e50914' : '#2e7d32'};
        color:white; padding:0.75rem 1.5rem; border-radius:24px;
        font-size:0.9rem; font-weight:600; z-index:9999999;
        box-shadow:0 4px 16px rgba(0,0,0,0.2);
    `;
    document.body.appendChild(t);
    setTimeout(() => { if (t.parentNode) t.remove(); }, 3500);
};

// ==============================================
// REACCIONES: TE BANCO
// ==============================================
window.toggleBanco = async function(commentId, btn) {
    const token = localStorage.getItem('token');
    const counter = document.querySelector(`.banco-count-${commentId}`);

    // Estado previo (para revertir si el request falla)
    const estabaActivo = btn.dataset.active === 'true';
    const countPrevio = counter ? (parseInt(counter.textContent, 10) || 0) : 0;

    // --- Actualización optimista: se ve al instante del clic ---
    const nuevoActivo = !estabaActivo;
    btn.dataset.active = nuevoActivo;
    btn.style.color = nuevoActivo ? '#1a3a6b' : '#999';
    if (counter) counter.textContent = countPrevio + (nuevoActivo ? 1 : -1);

    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/banco`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Respuesta no OK');
        const data = await res.json();

        // Confirmar con el valor real del servidor
        btn.dataset.active = data.active;
        btn.style.color = data.active ? '#1a3a6b' : '#999';
        if (counter) counter.textContent = data.count;
    } catch (e) {
        // Revertir el cambio optimista si falló
        btn.dataset.active = estabaActivo;
        btn.style.color = estabaActivo ? '#1a3a6b' : '#999';
        if (counter) counter.textContent = countPrevio;
        console.error(e);
    }
};

// ==============================================
// REACCIONES: ¡MERECÉS UN PUNTO!
// ==============================================
window._merecePuntoCommentId = null;
window._merecePuntoBtn = null;
window._merecePuntoAuthorName = null;

window.cerrarModalMerecePunto = function() {
    const modal = document.getElementById('modalMerecePunto');
    if (modal) modal.style.display = 'none';
    window._merecePuntoCommentId = null;
    window._merecePuntoBtn = null;
    window._merecePuntoAuthorName = null;
};

window.confirmarMerecePunto = async function() {
    const commentId = window._merecePuntoCommentId;
    const btn = window._merecePuntoBtn;
    const authorName = window._merecePuntoAuthorName;
    if (!commentId) return;

    const btnConfirmar = document.getElementById('btnConfirmarMerecePunto');
    if (btnConfirmar) { btnConfirmar.disabled = true; btnConfirmar.textContent = 'Enviando...'; }

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/merece-punto`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();

        window.cerrarModalMerecePunto();

        if (res.status === 409 && data.alreadyGiven) {
            window.mostrarToast('Ya le diste un punto a este comentario.', 'info');
            if (btn) { btn.dataset.active = 'true'; btn.style.color = '#e8a800'; }
            return;
        }
        if (!res.ok) return;

        if (btn) { btn.dataset.active = 'true'; btn.style.color = '#e8a800'; }
        const counter = document.querySelector(`.merece-count-${commentId}`);
        if (counter) counter.textContent = data.count;
        window.mostrarToast(`Le avisamos a ${authorName} que su comentario vale un punto extra este mes.`, 'success');

    } catch(e) {
        window.cerrarModalMerecePunto();
        console.error(e);
    } finally {
        if (btnConfirmar) { btnConfirmar.disabled = false; btnConfirmar.textContent = 'Sí, dar punto'; }
    }
};

window._merecePuntoCommentId = null;
window._merecePuntoBtn = null;
window._merecePuntoAuthorName = null;

window.cerrarModalMerecePunto = function() {
    const modal = document.getElementById('modalMerecePunto');
    if (modal) modal.style.display = 'none';
    window._merecePuntoCommentId = null;
    window._merecePuntoBtn = null;
    window._merecePuntoAuthorName = null;
};

window.confirmarMerecePunto = async function() {
    const commentId = window._merecePuntoCommentId;
    const btn = window._merecePuntoBtn;
    const authorName = window._merecePuntoAuthorName;
    if (!commentId) return;

    const btnConfirmar = document.getElementById('btnConfirmarMerecePunto');
    if (btnConfirmar) { btnConfirmar.disabled = true; btnConfirmar.textContent = 'Enviando...'; }

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/merece-punto`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();

        window.cerrarModalMerecePunto();

        if (res.status === 409 && data.alreadyGiven) {
            window.mostrarToast('Ya le diste un punto a este comentario.', 'info');
            if (btn) { btn.dataset.active = 'true'; btn.style.color = '#e8a800'; }
            return;
        }
        if (!res.ok) return;

        if (btn) { btn.dataset.active = 'true'; btn.style.color = '#e8a800'; }
        const counter = document.querySelector(`.merece-count-${commentId}`);
        if (counter) counter.textContent = data.count;
        window.mostrarToast(`Le avisamos a ${authorName} que su comentario vale un punto extra este mes.`, 'success');

    } catch(e) { console.error(e); } finally {
        if (btnConfirmar) { btnConfirmar.disabled = false; btnConfirmar.textContent = 'Sí, dar punto'; }
    }
};

window.toggleMerecePunto = async function(commentId, btn, authorName) {
    if (btn.dataset.active === 'true') {
        window.mostrarToast('Ya le diste un punto a este comentario. Esta acción es irreversible.', 'info');
        return;
    }
    window._merecePuntoCommentId = commentId;
    window._merecePuntoBtn = btn;
    window._merecePuntoAuthorName = authorName;
    const nombreEl = document.getElementById('merecePuntoAutorNombre');
    if (nombreEl) nombreEl.textContent = authorName;
    const modal = document.getElementById('modalMerecePunto');
    if (modal) modal.style.display = 'flex';
};

// ==============================================
// RESPUESTAS: TOGGLE + CARGA + ENVÍO
// ==============================================
window.toggleRespuestas = async function(commentId, btn, focusInput = false) {
    const container = document.querySelector(`.replies-container-${commentId}`);
    if (!container) return;

    if (container.style.display !== 'none' && !focusInput) {
            container.style.display = 'none';
            return;
        }

        container.style.display = 'block';
        // Solo recargar si el container está vacío o solo tiene el loader
        const soloLoader = container.innerHTML.trim() === '' ||
                           container.innerHTML.includes('Cargando...');
        if (soloLoader) {
            container.innerHTML = '<div style="font-size:0.8rem;color:#999;">Cargando...</div>';
            await window.cargarRespuestas(commentId, 0);
        }

    if (focusInput) {
            setTimeout(() => window.abrirFormRespuesta(commentId, null), 150);
        }
};

window.cargarRespuestas = async function(commentId, offset) {
    const container = document.querySelector(`.replies-container-${commentId}`);
    if (!container) return;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/replies?offset=${offset}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const replies = await res.json();
        const hasMore = res.headers.get('X-Has-More') === 'true';
        const total = res.headers.get('X-Total-Replies') || '0';

        // Actualizar contador
        document.querySelectorAll(`.reply-count-${commentId}, .reply-count-btn-${commentId}`)
                    .forEach(el => el.textContent = total);

        if (offset === 0) container.innerHTML = '';

        if (replies.length === 0 && offset === 0) {
            container.innerHTML = '<div style="font-size:0.8rem;color:#999;">Sin respuestas aún.</div>';
        }

        replies.forEach(r => {
                    const div = document.createElement('div');
                    div.style.cssText = 'display:flex;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid #f8f8f8;align-items:flex-start;';

                    // Respuesta ocultada por el propio usuario
                                        if (r.moderationStatus === 'HIDDEN_BY_USER') {
                                            div.innerHTML = `
                                                <div style="flex:1;padding:0.3rem 0.5rem;border-left:2px solid #e0e0e0;">
                                                    <em style="font-size:0.8rem;color:#bbb;">
                                                        Esta respuesta fue ocultada por ${r.userName}.
                                                    </em>
                                                </div>`;
                                            container.appendChild(div);
                                            return;
                                        }

                                        // Respuesta eliminada por moderación
                                        if (r.moderationStatus === 'REMOVED') {
                        div.innerHTML = `
                            <div style="flex:1;padding:0.3rem 0.5rem;border-left:2px solid #e0e0e0;">
                                <em style="font-size:0.8rem;color:#bbb;">
                                    Cinemarketer eliminó esta respuesta por infringir nuestras normas de convivencia.
                                </em>
                            </div>`;
                        container.appendChild(div);
                        return;
                    }

                    div.innerHTML = `
                        <div style="flex-shrink:0;">
                            ${r.avatarUrl
                                ? `<img src="${r.avatarUrl}" style="width:28px;height:28px;object-fit:cover;border-radius:50%;">`
                                : `<div style="width:28px;height:28px;background:#1a3a6b;border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-weight:600;font-size:0.75rem;">${r.userName?.charAt(0)||'U'}</div>`
                            }
                        </div>
                        <div style="flex:1;min-width:0;">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px;">
                                <span style="font-weight:600;font-size:0.8rem;color:#333;cursor:pointer;" onclick="event.stopPropagation(); window.cerrarModal(); window.abrirPerfilUsuario(${r.userId})">${r.userName}</span>
                                <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                                    ${!r.ownReply ? `
                                    <button onclick="window.abrirModalReporteReply(${r.id})"
                                        style="background:none;border:none;cursor:pointer;font-size:0.75rem;
                                               color:#ccc;padding:2px 4px;transition:color 0.2s;"
                                        onmouseover="this.style.color='#e50914'"
                                        onmouseout="this.style.color='#ccc'"
                                        title="Reportar respuesta">
                                        <i class="fas fa-flag"></i>
                                    </button>` : `
                                    <button onclick="window.abrirModalOcultarReply(${r.id})"
                                        style="background:none;border:none;cursor:pointer;font-size:0.75rem;
                                               color:#ccc;padding:2px 4px;transition:color 0.2s;"
                                        onmouseover="this.style.color='#e50914'"
                                        onmouseout="this.style.color='#ccc'"
                                        title="Ocultar mi respuesta">
                                        <i class="fas fa-ban"></i>
                                    </button>`}
                                </div>
                            </div>
                            <div class="respuesta-texto" id="respuesta-texto-${r.id}" style="font-size:0.85rem;color:#444;margin:0.2rem 0;word-break:break-word;">${r.content}</div>
                                    ${r.hasGif && r.gifUrl ? `<img id="respuesta-gif-${r.id}" src="${r.gifUrl}" alt="GIF" style="max-width:100%;max-height:160px;border-radius:8px;margin-top:0.3rem;display:block;">` : ''}
                                    <div style="display:flex;align-items:center;gap:0.75rem;margin-top:0.3rem;">
                                        <button onclick="window.toggleReplyBanco(${r.id}, this)"
                                            data-active="${r.bancadoByMe}"
                                            style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;
                                                   font-size:0.75rem;color:${r.bancadoByMe ? '#1a3a6b' : '#999'};padding:0;">
                                            <i class="fas fa-thumbs-up"></i>
                                            <span class="reply-banco-count-${r.id}">${r.bancoCount || 0}</span>
                                            <span>Te banco</span>
                                        </button>
                                        <button onclick="window.abrirFormRespuesta(${commentId}, this, ${r.id})"
                                            style="background:none;border:none;cursor:pointer;font-size:0.75rem;color:#999;padding:0;">
                                            <i class="fas fa-reply"></i> Responder
                                        </button>
                                    </div>
                                    <div style="display:flex;align-items:center;gap:0.5rem;margin-top:5px;">
                                        <div class="respuesta-fecha" id="respuesta-fecha-${r.id}" style="font-size:0.7rem;color:#bbb;">${new Date(r.createdAt).toLocaleString('es-ES', {
                                                                                         day: '2-digit', month: '2-digit', year: 'numeric',
                                                                                         hour: '2-digit', minute: '2-digit',
                                                                                         timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
                                                                                     })}${r.editedAt ? ' <span class="editado-label" style="color:#bbb;">(editado)</span>' : ''}</div>
                                        ${r.canEdit ? `
                                        <button onclick="window.editarRespuesta(${r.id}, this)"
                                            style="background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:0.3rem;font-size:0.7rem;color:#aaa;padding:0;">
                                            <i class="fas fa-pencil-alt"></i>
                                            <span>Editar</span>
                                        </button>` : ''}
                                    </div>
                                </div>
                            `;
                    container.appendChild(div);
                });

        // Botón "Ver más"
        const existingVerMas = container.querySelector('.ver-mas-btn');
        if (existingVerMas) existingVerMas.remove();

        if (hasMore) {
            const verMas = document.createElement('button');
            verMas.className = 'ver-mas-btn';
            verMas.style.cssText = 'background:none;border:none;color:#1a3a6b;font-size:0.8rem;cursor:pointer;padding:0.4rem 0;width:100%;text-align:left;';
            verMas.textContent = 'Ver más respuestas...';
            verMas.onclick = () => window.cargarRespuestas(commentId, offset + 5);
            container.appendChild(verMas);
        }

    } catch (e) {
        container.innerHTML = '<div style="font-size:0.8rem;color:#999;">Error al cargar respuestas.</div>';
    }
};

window.enviarRespuesta = async function(commentId) {
    const input = document.getElementById(`reply-input-${commentId}`);
    if (!input) return;
    const content = input.value.trim();
    if (!content && !window._gifSeleccionadoReply) return;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/replies`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                            content,
                            parentReplyId: window._replyingToReplyId || null,
                            gifUrl: window._gifSeleccionadoReply || null
                        })
        });
        const data = await res.json();
        if (res.status === 422 && data.rejected) {
            window.mostrarToast('Tu respuesta no cumple con nuestras políticas de convivencia.', 'error');
            return;
        }
        if (!res.ok) {
            window.mostrarToast(data.message || 'Error al enviar la respuesta.', 'error');
            return;
        }
        input.value = '';
        window._gifSeleccionadoReply = null;
        await window.cargarRespuestas(commentId, 0);
    } catch (e) {
        window.mostrarToast('Error de conexión.', 'error');
    }
};

window.toggleReplyBanco = async function(replyId, btn) {
    const token = localStorage.getItem('token');
    const counter = document.querySelector(`.reply-banco-count-${replyId}`);

    const estabaActivo = btn.dataset.active === 'true';
    const countPrevio = counter ? (parseInt(counter.textContent, 10) || 0) : 0;

    // --- Actualización optimista ---
    const nuevoActivo = !estabaActivo;
    btn.dataset.active = nuevoActivo;
    btn.style.color = nuevoActivo ? '#1a3a6b' : '#999';
    if (counter) counter.textContent = countPrevio + (nuevoActivo ? 1 : -1);

    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/replies/${replyId}/banco`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Respuesta no OK');
        const data = await res.json();

        btn.dataset.active = data.active;
        btn.style.color = data.active ? '#1a3a6b' : '#999';
        if (counter) counter.textContent = data.count;
    } catch (e) {
        btn.dataset.active = estabaActivo;
        btn.style.color = estabaActivo ? '#1a3a6b' : '#999';
        if (counter) counter.textContent = countPrevio;
        console.error(e);
    }
};

window.abrirModalReporteReply = function(replyId) {
    window._replyReportandoId = replyId;
    window._comentarioReportandoId = null; // asegura que no use el de comentario

    document.querySelectorAll('input[name="reportReason"]').forEach(r => r.checked = false);
    const desc = document.getElementById('reportDescription');
    if (desc) desc.value = '';

    const modal = document.getElementById('modalReportarComentario');
    if (modal) modal.style.display = 'flex';
};

window.abrirFormRespuesta = function(commentId, btn, replyId = null) {
    window._replyingToReplyId = replyId;

    // Cerrar área de comentario principal si está abierta
    window.cancelarComentario();

    // Cerrar cualquier edición abierta (de comentario o de respuesta)
    document.querySelectorAll('#modalPelicula [data-texto-original]').forEach(el => {
        el.textContent = el.dataset.textoOriginal;
        delete el.dataset.textoOriginal;
    });

    const container = document.querySelector(`.replies-container-${commentId}`);
    if (!container) return;

    // Si ya hay un form abierto EN ESTE MISMO comentario, actúa como
    // toggle: lo cerramos y listo (no se vuelve a abrir).
    const existing = container.querySelector('.reply-form');
    if (existing) {
        existing.remove();
        return;
    }

    // Si había un form de respuesta abierto en OTRO comentario distinto,
    // lo cerramos — solo puede haber uno abierto a la vez en todo el modal.
    document.querySelectorAll('#modalPelicula .reply-form').forEach(f => f.remove());

    const form = document.createElement('div');
    form.className = 'reply-form';
    form.style.cssText = 'margin-top:0.5rem;display:flex;gap:0.5rem;';
        form.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:0.3rem;flex:1;">
                <textarea placeholder="Escribí tu respuesta..."
                style="flex:1;border:1px solid #e0e0e0;border-radius:12px;padding:0.4rem 0.75rem;font-size:0.85rem;outline:none;width:100%;box-sizing:border-box;resize:none;min-height:60px;font-family:inherit;"
                id="reply-input-${commentId}"
                maxlength="2000"
                onkeydown="if(event.key==='Enter' && window.innerWidth > 768 && !event.shiftKey) { event.preventDefault(); const val=this.value; const start=this.selectionStart; const end=this.selectionEnd; this.value=val.substring(0,start)+'\n'+val.substring(end); this.selectionStart=this.selectionEnd=start+1; } else if(event.key==='Enter' && window.innerWidth <= 768) { event.preventDefault(); window.enviarRespuesta(${commentId}); }"></textarea>
                <div style="display:flex;gap:0.4rem;align-items:center;justify-content:flex-end;">
                    <button type="button" id="emoji-trigger-reply-${commentId}"
                        class="cep-trigger-btn" title="Insertar emoji">😊</button>
                    <button type="button" id="gif-trigger-reply-${commentId}"
                        class="cep-trigger-btn gif-trigger-btn"
                        style="font-size:0.7rem;font-weight:700;color:#888;letter-spacing:-0.5px;"
                        title="Insertar GIF">GIF</button>
                    <button onclick="window.cerrarCajaRespuesta(${commentId})" style="background:none;border:1px solid #ddd;border-radius:20px;padding:0.4rem 0.9rem;font-size:0.8rem;cursor:pointer;color:#888;display:flex;align-items:center;gap:0.4rem;" title="Cancelar"><span class="reply-cancelar-label">Cancelar</span><span class="reply-cancelar-x">✕</span></button>
                    <button onclick="window.enviarRespuesta(${commentId})" style="background:#1a3a6b;color:white;border:none;border-radius:20px;padding:0.4rem 0.9rem;font-size:0.8rem;cursor:pointer;display:flex;align-items:center;gap:0.4rem;" title="Enviar"><i class="fas fa-paper-plane"></i> <span class="reply-enviar-label">Enviar</span></button>
                </div>
                <div id="gifPreviewReply-${commentId}" style="display:none;position:relative;padding:0.2rem 0;">
                    <img id="gifPreviewImgReply-${commentId}" src="" alt="GIF"
                         style="max-height:100px;border-radius:6px;display:block;">
                    <button onclick="window.quitarGifReply(${commentId})"
                        style="position:absolute;top:0;right:0;background:rgba(0,0,0,0.6);color:white;border:none;border-radius:50%;width:18px;height:18px;font-size:0.7rem;cursor:pointer;line-height:1;padding:0;">✕</button>
                </div>
            </div>
        `;
        container.appendChild(form);
        setTimeout(() => {
        const replyInput = document.getElementById(`reply-input-${commentId}`);
        const emojiBtn   = document.getElementById(`emoji-trigger-reply-${commentId}`);
        const gifBtn     = document.getElementById(`gif-trigger-reply-${commentId}`);
        if (replyInput) replyInput.focus();
        if (replyInput && emojiBtn && typeof window.initEmojiPicker === 'function') {
            window.initEmojiPicker(replyInput, emojiBtn);
        }
        if (gifBtn && typeof window.initGifPicker === 'function') {
            window.initGifPicker(gifBtn, 'reply', commentId);
        }
    }, 50);
};

// ── Modo Spoiler ──────────────────────────────────────────────
var modoSpoilerActivo = false;

async function spoilerYaAceptado(movieId) {
    try {
        const token = localStorage.getItem('token');
        if (!token) return false;
        const res = await fetch(`${CONFIG.API_URL}/comments/spoiler-accepted/${movieId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return false;
        const data = await res.json();
        return data.accepted === true;
    } catch { return false; }
}

async function guardarSpoilerAceptado(movieId) {
    try {
        const token = localStorage.getItem('token');
        if (!token) return;
        await fetch(`${CONFIG.API_URL}/comments/spoiler-accepted/${movieId}`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
    } catch {}
}

window.toggleModoSpoiler = async function() {
    if (!modoSpoilerActivo) {
        const yaAceptado = await spoilerYaAceptado(window.peliculaActualId);
        if (yaAceptado) {
            activarModoSpoiler(true);
            return;
        }
        const checkbox = document.getElementById('spoilerNoAdvertir');
        if (checkbox) checkbox.checked = false;
        const modal = document.getElementById('modalSpoilerWarning');
        if (modal) modal.style.display = 'flex';
        return;
    }
    activarModoSpoiler(false);
};

window.confirmarSpoilerWarning = async function() {
    const modal    = document.getElementById('modalSpoilerWarning');
    const checkbox = document.getElementById('spoilerNoAdvertir');
    if (modal) modal.style.display = 'none';
    if (checkbox?.checked && window.peliculaActualId) {
        await guardarSpoilerAceptado(window.peliculaActualId);
    }
    activarModoSpoiler(true);
};

window.cancelarSpoilerWarning = function() {
    const modal = document.getElementById('modalSpoilerWarning');
    if (modal) modal.style.display = 'none';
};

window.activarModoSpoiler = function activarModoSpoiler(activar) {
    modoSpoilerActivo = activar;

    const toggle   = document.getElementById('spoilerToggle');
    const label    = document.getElementById('spoilerSwitchLabel');
    const textarea = document.getElementById('nuevoComentario');
    const aviso    = document.getElementById('spoilerAviso');
    const btnCom   = document.querySelector('.comentario-teaser');
    const header   = document.querySelector('#modalPelicula .modal-header');

    toggle?.classList.toggle('activo', modoSpoilerActivo);
    label?.classList.toggle('activo', modoSpoilerActivo);
    textarea?.classList.toggle('spoiler-mode', modoSpoilerActivo);
    if (aviso) aviso.style.display = modoSpoilerActivo ? 'block' : 'none';
    if (btnCom) btnCom.classList.toggle('spoiler-mode', modoSpoilerActivo);
    header?.classList.toggle('spoiler-mode', modoSpoilerActivo);

    // Cambiar color de bordes de comentarios según modo spoiler
        const items = document.querySelectorAll('#modalPelicula .comentario-item');
        items.forEach(item => {
            item.style.borderLeftColor = modoSpoilerActivo ? '#6c63ff' : '#e50914';
        });

    // Cambiar fondo sección comentarios y botón según modo spoiler
        const filaComentarios = document.querySelector('#modalPelicula .modal-fila-comentarios');
        const filaBoton = document.querySelector('#modalPelicula .modal-fila-boton');
        if (filaComentarios) filaComentarios.classList.toggle('spoiler-mode', modoSpoilerActivo);
        if (filaBoton) filaBoton.classList.toggle('spoiler-mode', modoSpoilerActivo);

    if (textarea) {
        textarea.placeholder = modoSpoilerActivo
            ? 'Escribí tu spoiler... (máx 2000 caracteres)'
            : 'Escribe tu comentario... (máx 2000 caracteres)';
    }

    if (window.peliculaActualId) {
        window.cargarComentariosPelicula(window.peliculaActualId);
    }
}

// ==============================================
// FUNCIONES DE COMENTARIOS EN MODAL
// ==============================================
window.mostrarAreaComentario = function(sinFoco) {
    // Cerrar cualquier form de respuesta abierto
    document.querySelectorAll('.reply-form').forEach(f => f.remove());

    // Cerrar cualquier edición abierta (de comentario o de respuesta —
    // ambas usan el mismo atributo data-texto-original), restaurando el
    // texto original sin guardar nada.
    document.querySelectorAll('#modalPelicula [data-texto-original]').forEach(el => {
        el.textContent = el.dataset.textoOriginal;
        delete el.dataset.textoOriginal;
    });

    const teaser = document.getElementById('comentarioTeaser');
        if (teaser) teaser.style.setProperty('display', 'none', 'important');

        const area = document.getElementById('areaEscritura');
        if (area) {
            area.style.display = 'block';
        const textarea = document.getElementById('nuevoComentario');
        if (textarea) {
            if (!sinFoco) textarea.focus();   // al «ver» los comentarios no se levanta el teclado
            const restantes = document.getElementById('caracteresRestantes');
            if (restantes) restantes.textContent = `${textarea.value.length}/2000`;

            // Inicializar emoji picker si no está ya
            if (!textarea._emojiPickerInit) {
                textarea._emojiPickerInit = true;
                const triggerBtn = document.getElementById('emojiTriggerMain');
                if (triggerBtn && typeof window.initEmojiPicker === 'function') {
                    window.initEmojiPicker(textarea, triggerBtn);
                }
                if (typeof window.initGifPickerMain === 'function') {
                    window.initGifPickerMain();
                }
            }
        }
    }
};

// Deja la caja de comentarios del modal de película como recién abierta: cerrada y sin texto a medias.
// Se usa al cerrar el modal y al abrir otra película, para que cada película arranque independiente.
window.resetComentariosSheet = function() {
    const fila = document.querySelector('#modalPelicula .modal-fila-comentarios');
    if (fila) fila.classList.remove('comentarios-sheet-open', 'comentarios-sheet-fixed');
    const modal = document.getElementById('modalPelicula');
    if (modal) modal.classList.remove('comentarios-abiertos');
    if (typeof window.cancelarComentario === 'function') window.cancelarComentario();
};

window.abrirComentariosSheet = function(enfocarEscritura) {
    const fila = document.querySelector('#modalPelicula .modal-fila-comentarios');
    if (!fila) return;

    if (window._atrasModal) window._atrasModal.alAbrirHoja(fila);   // suma la entrada de «atrás» (solo si la hoja estaba cerrada)
    fila.classList.add('comentarios-sheet-fixed');
    fila.offsetHeight;
    fila.classList.add('comentarios-sheet-open');
    const modal = document.getElementById('modalPelicula');
    if (modal) modal.classList.add('comentarios-abiertos');   // el header de la película se oculta mientras la hoja está abierta

    // Es la misma vista para ver y para escribir: la caja siempre está disponible.
    // Si entró con «Escribí un comentario» queda enfocada y lista; si entró con «Ver los comentarios», visible pero sin teclado.
    window.mostrarAreaComentario(!enfocarEscritura);
};

window.cerrarComentariosSheet = function() {
    const fila = document.querySelector('#modalPelicula .modal-fila-comentarios');
    if (!fila) return;

    fila.classList.remove('comentarios-sheet-open');
    const modal = document.getElementById('modalPelicula');
    if (modal) modal.classList.remove('comentarios-abiertos');   // vuelve el header de la película

    // Al volver, el modal queda como estaba: la caja se esconde y vuelve la barra «Escribí un comentario...».
    // El texto escrito se conserva (solo «Cancelar» lo borra).
    const area = document.getElementById('areaEscritura');
    if (area) area.style.display = 'none';
    const teaser = document.getElementById('comentarioTeaser');
    if (teaser) teaser.style.removeProperty('display');

    setTimeout(() => {
        fila.classList.remove('comentarios-sheet-fixed');
    }, 300);
};

window.cancelarComentario = function() {
    const teaser = document.getElementById('comentarioTeaser');
        if (teaser) teaser.style.removeProperty('display');

        const area = document.getElementById('areaEscritura');
        if (area) area.style.display = 'none';

    const input = document.getElementById('nuevoComentario');
    if (input) input.value = '';

    const restantes = document.getElementById('caracteresRestantes');
    if (restantes) restantes.textContent = '0/2000';

    // Limpiar GIF
    window._gifSeleccionado = null;
    const preview = document.getElementById('gifPreviewMain');
    const img     = document.getElementById('gifPreviewImgMain');
    if (preview) preview.style.display = 'none';
    if (img)     img.src = '';

    // Cerrar pickers si están abiertos
    if (typeof window.cerrarEmojiPicker === 'function') window.cerrarEmojiPicker();
    if (typeof window.cerrarGifPicker   === 'function') window.cerrarGifPicker();
};

window.enviarComentario = async function() {
    const input = document.getElementById('nuevoComentario');
    if (!input) {
        alert('Error: No se pudo encontrar el campo de comentario');
        return;
    }

    const texto   = input.value.trim();
    const movieId = window.peliculaActualId;

    if (!movieId) { alert('Error: No hay película seleccionada'); return; }
    if (!texto && !window._gifSeleccionado) { alert('Por favor escribe un comentario o seleccioná un GIF'); input.focus(); return; }

    if (texto.length > 2000) {
        alert(`El comentario excede el límite de 2000 caracteres.`);
        input.focus();
        return;
    }

    const btnEnviar = document.querySelector('.btn-enviar');
    const originalText = btnEnviar.textContent;
    btnEnviar.disabled = true;
    btnEnviar.textContent = 'Enviando...';

    try {
        const token = localStorage.getItem('token');
        if (!token) {
            alert('Debes iniciar sesión para comentar');
            window.location.href = 'login.html';
            return;
        }

        const response = await fetch(`${CONFIG.API_URL}/comments/movies/${movieId}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                    content: texto,
                    gifUrl: window._gifSeleccionado || null,
                    spoiler: modoSpoilerActivo
                })
        });

        if (!response.ok) {
            if (response.status === 401) {
                alert('Sesión expirada. Por favor inicia sesión nuevamente.');
                window.location.href = 'login.html';
                return;
            }

            // Comentario rechazado por moderación
            if (response.status === 422) {
                const data = await response.json();
                showToast('error', data.error || 'Tu comentario no pudo publicarse por no cumplir con nuestras políticas de convivencia.');
                return;
            }

            throw new Error(`Error ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
                const comentarioCreado = data.comment || data;
                mostrarPuntosGanados(comentarioCreado.pointsAwarded);

                input.value = '';
                window._gifSeleccionado = null;
                window.cancelarComentario();

                // Si la hoja de comentarios sigue abierta, la caja queda disponible para escribir otro comentario
                if (document.querySelector('#modalPelicula .modal-fila-comentarios.comentarios-sheet-open')) window.mostrarAreaComentario(true);

        const contadorCard = document.getElementById(`comentarios-card-${movieId}`);
                if (contadorCard) {
                    window._pintarContadorComentarios(contadorCard, parseInt(contadorCard.textContent || '0') + 1);
                }

        await window.cargarComentariosPelicula(movieId);

        if (data.comentarioDuplicado) {
            showToast('info', 'Los comentarios repetidos no suman puntos.');
        } else if (data.limiteDiarioAlcanzado) {
            mostrarMensajeLimiteDiario();
        } else {
            showToast('success', '¡Comentario enviado con éxito!');
        }

    } catch (error) {
        showToast('error', 'No se pudo enviar el comentario. Intentá de nuevo.');
    } finally {
        btnEnviar.disabled = false;
        btnEnviar.textContent = originalText;
    }
};

function inicializarContadorCaracteres() {
    const textarea  = document.getElementById('nuevoComentario');
    const restantes = document.getElementById('caracteresRestantes');

    if (textarea && restantes) {
        const nuevoTextarea = textarea.cloneNode(true);
        textarea.parentNode.replaceChild(nuevoTextarea, textarea);

        nuevoTextarea.addEventListener('input', function() {
            const longitud = this.value.length;
            restantes.textContent = `${longitud}/2000`;
            if (longitud > 1800) {
                restantes.style.color = '#e50914';
                restantes.style.fontWeight = 'bold';
            } else {
                restantes.style.color = '#666';
                restantes.style.fontWeight = 'normal';
            }
        });

        restantes.textContent = '0/2000';
    }
}

// ==============================================
// SWITCH TIPO DE CONTENIDO (Película / Serie) — Filtros avanzados
// ==============================================
window._filtroTipoActivo = 'pelicula';

window.toggleFiltroTipo = function(tipo) {
    window._filtroTipoActivo = tipo;
    const esSerie = tipo === 'serie';

    ['filtroSwitchPelicula', 'filtroSwitchPeliculaMobile'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.toggle('activo', !esSerie);
    });
    ['filtroSwitchSerie', 'filtroSwitchSerieMobile'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.toggle('activo', esSerie);
    });

    const mostrarOcultar = (id, mostrar) => {
        const el = document.getElementById(id);
        if (el) el.style.display = mostrar ? '' : 'none';
    };

    mostrarOcultar('filtroDuracionPeliculaGrupo', !esSerie);
    mostrarOcultar('filtroDuracionPeliculaGrupoMobile', !esSerie);
    mostrarOcultar('filtroTemporadasSerieGrupo', esSerie);
    mostrarOcultar('filtroTemporadasSerieGrupoMobile', esSerie);

    ['filtroBusquedaLabel', 'filtroBusquedaLabelMobile'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = esSerie ? 'Buscar serie' : 'Buscar película';
    });

    // Limpiar los campos específicos del tipo que se deja de usar, para
        // que no queden filtros "fantasma" aplicándose sin que el usuario
        // los vea.
        if (esSerie) {
            ['filtroDuracion', 'filtroDuracionMobile'].forEach(id => { const el = document.getElementById(id); if (el) el.selectedIndex = 0; });
        } else {
            ['filtroTemporadas', 'filtroTemporadasMobile'].forEach(id => { const el = document.getElementById(id); if (el) el.selectedIndex = 0; });
        }
    };

// ==============================================
// AUTOCOMPLETADO DE PERSONALIDAD (director/actor/creador)
// Compartido entre Película y Serie — el endpoint que consulta depende
// de window._filtroTipoActivo en el momento exacto de la búsqueda.
// ==============================================
window._directorSeleccionadoId = '';

function inicializarAutocompletadoDirector() {
    configurarAutocompletado(
        document.getElementById('busquedaDirector'),
        document.getElementById('directorResultados')
    );
    configurarAutocompletado(
        document.getElementById('busquedaDirectorMobile'),
        document.getElementById('directorResultadosMobile')
    );
}

function configurarAutocompletado(input, resultados) {
    if (!input || !resultados) return;

    let timeoutDirector = null;

    input.addEventListener('input', function() {
        clearTimeout(timeoutDirector);
        const query = this.value.trim();

        if (query.length < 2) {
            resultados.style.display = 'none';
            window._directorSeleccionadoId = '';
            return;
        }

        timeoutDirector = setTimeout(async () => {
            try {
                const token = localStorage.getItem('token');
                const base = window._filtroTipoActivo === 'serie' ? 'series' : 'movies';
                const response = await fetch(
                    `${CONFIG.API_URL}/${base}/people/search?query=${encodeURIComponent(query)}`,
                    { headers: { 'Authorization': `Bearer ${token}` } }
                );
                if (!response.ok) return;
                const data = await response.json();
                const personas = data.results?.slice(0, 5) || [];

                if (personas.length === 0) {
                    resultados.style.display = 'none';
                    return;
                }

                resultados.innerHTML = personas.map(p => `
                    <div class="autocomplete-item" data-id="${p.id}" data-name="${p.name}">
                        <i class="fas fa-user"></i> ${p.name}
                        ${p.known_for_department ? `<small>(${p.known_for_department})</small>` : ''}
                    </div>
                `).join('');

                resultados.style.display = 'block';

                resultados.querySelectorAll('.autocomplete-item').forEach(item => {
                    item.addEventListener('click', function() {
                        input.value = this.dataset.name;
                        window._directorSeleccionadoId = this.dataset.id;
                        resultados.style.display = 'none';
                    });
                });

            } catch (e) {
            }
        }, 400);
    });

    document.addEventListener('click', function(e) {
        if (!input.contains(e.target) && !resultados.contains(e.target)) {
            resultados.style.display = 'none';
        }
    });
}

function poblarFiltroAnio() {
    const select = document.getElementById('filtroAnio');
    if (!select) return;

    const anioActual = new Date().getFullYear();
    const anioMinimo = 1874;

    let options = '<option value="todos">Todos los años</option>';
    for (let anio = anioActual; anio >= anioMinimo; anio--) {
        options += `<option value="${anio}">${anio}</option>`;
    }
    select.innerHTML = options;
}

// ==============================================
// INICIALIZACIÓN
// ==============================================
window['init_feed-films'] = async function() {
    limpiarModalesDuplicados();

    // El módulo siempre arranca renderizando Películas por defecto (grid,
        // filtros, etc. se cargan igual más abajo) — pero si el usuario tenía
        // otra tab elegida antes del refresh, la restauramos al final de este
        // init (ver el bloque de restauración cerca del cierre de esta función).
        window._tabActivo = 'peliculas';

    await cargarComponente('modules/feed-filtros.html', 'filtros-container');
    await cargarComponente('modules/feed-paginacion.html', 'paginacion-container');

    setTimeout(() => {
            const content = document.getElementById('filtrosContent');
            if (content) content.style.display = 'none';
            poblarFiltroAnio();
            inicializarAutocompletadoDirector();

            // Enter en cualquier input de filtros desktop dispara aplicar
            const filtrosDesktop = document.querySelector('.filtros-desktop');
            if (filtrosDesktop) {
                filtrosDesktop.addEventListener('keydown', function(e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        window.aplicarFiltros();
                    }
                });
            }
        }, 200);

        // Se lee ANTES de decidir qué se muestra — así se evita el flash de
        // Películas que aparecía brevemente antes de pasar a Series/Comunidad,
        // y las dos cargas (Películas/Series) arrancan en paralelo desde el
        // arranque en vez de una atrás de la otra.
        const tabGuardada = localStorage.getItem('feedTabActivo');

                if (tabGuardada && tabGuardada !== 'peliculas') {
                    const idsPorTab = { series: 'tabSeries', comunidad: 'tabComunidad' };
                    const btnGuardado = document.getElementById(idsPorTab[tabGuardada]);
                    console.log('[diag-tab] tabGuardada:', tabGuardada, '| btnGuardado encontrado:', !!btnGuardado, '| _tabActivo antes:', window._tabActivo); // TEMPORAL
                    if (btnGuardado) {
                // Fija window._tabActivo antes de que cargarFilasGenero corra,
                // así el guard de arriba ya sabe que no debe mostrarse.
                window.seleccionarTabFeed(tabGuardada, btnGuardado);
            }
        }

        window.cargarFilasGenero();
                    inicializarContadorCaracteres();
                window.addEventListener('resize', window.actualizarBotonesPaginacion);

                // Precarga silenciosa de Series en segundo plano cuando Películas
                // es la tab activa — para que ya esté lista si el usuario cambia
                // de tab más tarde. Si la tab guardada YA era Series, no hace
                // falta: seleccionarTabFeed ya la disparó arriba.
                if ((!tabGuardada || tabGuardada === 'peliculas') && typeof window.cargarFilasSeries === 'function') {
                    window.cargarFilasSeries();
                }
            };

// ==============================================
// MODAL OCULTAR RESPUESTA PROPIA
// ==============================================
window.abrirModalOcultarReply = function(replyId) {
    window._replyOcultandoId = replyId;
    const btn = document.getElementById('btnConfirmarOcultar');
    if (btn) btn.onclick = window.confirmarOcultarReply;
    const modal = document.getElementById('modalOcultarComentario');
    if (modal) {
        const titulo = modal.querySelector('h3');
        const texto  = modal.querySelector('p');
        if (titulo) titulo.textContent = 'Ocultar respuesta';
        if (texto)  texto.innerHTML = 'Tu respuesta dejará de ser visible para otros usuarios. Esta acción es <strong>irreversible</strong>. Si la respuesta tiene puntos ganados o reacciones, todo se perderá al ocultarla.';
        modal.style.display = 'flex';
    }
};

window.cerrarModalOcultarReply = function() {
    window._replyOcultandoId = null;
    const btn = document.getElementById('btnConfirmarOcultar');
    if (btn) btn.onclick = window.confirmarOcultar;
    const modal = document.getElementById('modalOcultarComentario');
    if (modal) {
        const titulo = modal.querySelector('h3');
        const texto  = modal.querySelector('p');
        if (titulo) titulo.textContent = 'Ocultar comentario';
        if (texto)  texto.innerHTML = 'Tu comentario dejará de ser visible para otros usuarios. Esta acción es <strong>irreversible</strong>. Si el comentario tiene puntos ganados, reacciones o respuestas tuyas, todo se perderá al ocultarlo.';
        modal.style.display = 'none';
    }
};

window.confirmarOcultarReply = async function() {
    const replyId = window._replyOcultandoId;
    if (!replyId) return;

    const btn = document.getElementById('btnConfirmarOcultar');
    if (btn) { btn.disabled = true; btn.textContent = 'Ocultando...'; }

    try {
        const token = localStorage.getItem('token');
        const response = await fetch(`${CONFIG.API_URL}/comments/replies/${replyId}/hide`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            window.cerrarModalOcultarReply();
            window.mostrarToast(data.error || 'Error al ocultar la respuesta.', 'error');
            return;
        }

        window.cerrarModalOcultarReply();
        window.mostrarToast('Tu respuesta fue ocultada correctamente.', 'success');

        // Recargar el hilo del comentario padre que está abierto
        const containers = document.querySelectorAll('[class*="replies-container-"]');
        for (const c of containers) {
            if (c.style.display !== 'none') {
                const match = c.className.match(/replies-container-(\d+)/);
                if (match) await window.cargarRespuestas(match[1], 0);
                break;
            }
        }

    } catch (error) {
        window.cerrarModalOcultarReply();
        window.mostrarToast('Error al ocultar la respuesta. Intentá de nuevo.', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Sí, ocultar'; btn.onclick = window.confirmarOcultar; }
    }
};

// Cerrar modal con ESC
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        window.cerrarModal();
        window.cerrarModalReporte();
        window.cerrarModalOcultar();
    }
});

// ========== FILTROS MODAL MÓVIL ==========
function abrirFiltrosModal() {
    const anioMobile  = document.getElementById('filtroAnioMobile');
    const anioDesktop = document.getElementById('filtroAnio');
    if (anioMobile && anioDesktop && anioMobile.options.length === 0) {
        anioMobile.innerHTML = anioDesktop.innerHTML;
    }

    // El switch del panel se sincroniza con la tab en la que estás parado
    // al momento de abrirlo — si estás en Series, arranca en Series.
    const tipoSegunTab = window._tabActivo === 'series' ? 'serie' : 'pelicula';
    if (window._filtroTipoActivo !== tipoSegunTab && typeof window.toggleFiltroTipo === 'function') {
        window.toggleFiltroTipo(tipoSegunTab);
    }

    const overlay = document.getElementById('filtrosModalOverlay');
    const sheet = document.getElementById('filtrosModalSheet');
    if (overlay) {
        overlay.classList.add('active', 'force-show');
    }
    if (sheet) {
        sheet.classList.add('active', 'force-show');
    }
    document.body.style.overflow = 'hidden';
}

function cerrarFiltrosModal() {
    const overlay = document.getElementById('filtrosModalOverlay');
    const sheet = document.getElementById('filtrosModalSheet');
    if (overlay) {
        overlay.classList.remove('active', 'force-show');
        overlay.style.display = 'none';
    }
    if (sheet) {
        sheet.classList.remove('active', 'force-show');
        sheet.style.display = 'none';
    }
    document.body.style.overflow = '';
}

function aplicarFiltrosMobile() {
    // Todo el bloque de sincronización va en un try/catch — si CUALQUIER
    // getElementById de acá adentro devuelve null y tira error, antes
    // cortaba la función entera y nunca se llegaba a cerrarFiltrosModal(),
    // dejando document.body.style.overflow='hidden' pegado para siempre
    // (pantalla congelada, pase lo que pase con la búsqueda después).
    try {
        const busquedaInput = document.getElementById('busquedaInput');
        const busquedaInputMobile = document.getElementById('busquedaInputMobile');
        if (busquedaInput && busquedaInputMobile) busquedaInput.value = busquedaInputMobile.value;

        const filtroAnio = document.getElementById('filtroAnio');
        const filtroAnioMobile = document.getElementById('filtroAnioMobile');
        if (filtroAnio && filtroAnioMobile) filtroAnio.value = filtroAnioMobile.value;

        const filtroDuracion = document.getElementById('filtroDuracion');
        const filtroDuracionMobile = document.getElementById('filtroDuracionMobile');
        if (filtroDuracion && filtroDuracionMobile) filtroDuracion.value = filtroDuracionMobile.value;

        const temporadasMobile = document.getElementById('filtroTemporadasMobile');
        const temporadasDesktop = document.getElementById('filtroTemporadas');
        if (temporadasMobile && temporadasDesktop) temporadasDesktop.value = temporadasMobile.value;

        // Sincronizar director mobile → desktop
        const directorMobile = document.getElementById('busquedaDirectorMobile');
        const directorDesktop = document.getElementById('busquedaDirector');
        if (directorMobile && directorDesktop) {
            directorDesktop.value = directorMobile.value;
        }
    } catch (e) {
        console.error('Error sincronizando filtros mobile→desktop:', e);
    }

    // Fuera del try — se ejecuta SIEMPRE, haya pasado lo que haya pasado
    // arriba. Es la garantía real de que la pantalla nunca queda trabada.
    cerrarFiltrosModal();
    window.aplicarFiltros();
}

function limpiarFiltrosMobile() {
    document.getElementById('busquedaInputMobile').value      = '';
    document.getElementById('filtroAnioMobile').value         = 'todos';
    document.getElementById('filtroDuracionMobile').value     = 'todos';
    const temporadasMobile = document.getElementById('filtroTemporadasMobile');
    if (temporadasMobile) temporadasMobile.selectedIndex = 0;
    const dirMobile = document.getElementById('busquedaDirectorMobile');
    if (dirMobile) dirMobile.value = '';
    window._directorSeleccionadoId = '';
}

window.abrirFiltrosModal   = abrirFiltrosModal;
window.cerrarFiltrosModal  = cerrarFiltrosModal;
window.aplicarFiltrosMobile = aplicarFiltrosMobile;
window.limpiarFiltrosMobile = limpiarFiltrosMobile;

// ========== CARRUSEL MODAL MÓVIL ==========
function irASlide(index) {
    const carrusel = document.getElementById('modalCarrusel');
    if (!carrusel) return;
    carrusel.scrollTo({ left: index * carrusel.offsetWidth, behavior: 'smooth' });
    actualizarDots(index);
}

function actualizarDots(index) {
    document.querySelectorAll('.carrusel-dot').forEach((dot, i) => {
        dot.classList.toggle('active', i === index);
    });
}

function inicializarCarrusel() {
    const carrusel = document.getElementById('modalCarrusel');
    if (!carrusel) return;

    carrusel.addEventListener('scroll', function() {
        const index = Math.round(carrusel.scrollLeft / carrusel.offsetWidth);
        actualizarDots(index);
    });
}

window.irASlide          = irASlide;
window.inicializarCarrusel = inicializarCarrusel;

window._tabActivo = 'peliculas';

window.seleccionarTabFeed = function(tab, el) {
    // Cualquier búsqueda del buscador asistido (o del filtro viejo) se
    // limpia siempre al cambiar de tab, sin excepción — nunca debe
    // persistir de un tab a otro.
    if (typeof window.ocultarVistaResultados === 'function') window.ocultarVistaResultados();
    if (typeof window.ocultarVistaResultadosSerie === 'function') window.ocultarVistaResultadosSerie();
    const mismoTab = window._tabActivo === tab;
    window._tabActivo = tab;
    localStorage.setItem('feedTabActivo', tab);

    // Cualquier búsqueda activa (Película o Serie) se descarta apenas te
    // movés a otra tab — sin importar a cuál vayas, incluida la misma
    // categoría de contenido. Chequeamos los dos headers, no solo el de
    // Película como antes.
    if (!mismoTab) {
        const resultadosHeaderActivo = document.getElementById('resultadosHeader')?.style.display === 'flex';
        const resultadosHeaderSerieActivo = document.getElementById('resultadosHeaderSerie')?.style.display === 'flex';
        if (resultadosHeaderActivo || resultadosHeaderSerieActivo) {
            window.limpiarFiltros();
        }
    }

        // Reinicializar igual aunque ya estuvieras en este tab — no solo
        // para Comunidad. window._tabActivo puede sobrevivir a una
        // navegación entre menús (variable JS) mientras el DOM se
        // reconstruye vacío; sin este exit temprano quitado, volver al
        // feed con Series como tab "recordado" podía saltearse por
        // completo la llamada a cargarSerieDestacada() (y sus pares) y
        // dejar el carrusel colgado hasta un refresh completo. Cada
        // rama de abajo ya es idempotente por su cuenta (cachean en
        // sessionStorage / window._destacadaMovieId), así que reintentar
        // no duplica trabajo real, solo revalida el estado visual.

    // Actualizar estado visual de los tabs — incluye .inicio-switch-btn
    // (el switch Películas/Series de Inicio en mobile) además de los
    // .feed-tab originales, así ninguno de los dos queda "activo" a la
    // vez cuando el cambio de tab viene de nuestro switch nuevo.
    document.querySelectorAll('.feed-tab, .inicio-switch-btn').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');

    const gridPeliculas = document.getElementById('peliculasGrid');
        const paginacion = document.getElementById('paginacion-container');
        const pills = document.getElementById('ordenarPills');
        const filtros = document.getElementById('filtros-container');
        const btnFiltrosAvanzados = document.querySelector('.feed-tab-filtro');
        let comunidadContainer = document.getElementById('comunidad-container');

                const destacada = document.getElementById('destacadaContainer');
                                        const votoRelampago = document.getElementById('votoRelampagoContainer');
                                        const votoRelampagoSerie = document.getElementById('votoRelampagoSeriesContainer');
                                        const triviaBadge = document.getElementById('triviaBadgeContainer');
                                        const triviaSeriesBadge = document.getElementById('triviaSeriesBadgeContainer');
                                        const filasGenero = document.getElementById('filasGeneroContainer');
                                        const filasSeries = document.getElementById('filasSeriesContainer');
                                        const pillsSerie = document.getElementById('ordenarPillsSerie');

                                    if (tab === 'peliculas') {
                                        if (gridPeliculas) gridPeliculas.style.display = '';
                                        // Resabio del paginado viejo (pre-carruseles) — ya no hace nada
                                        // útil, el grid al que apunta queda siempre vacío y oculto por
                                        // cargarFilasGenero(). Se deja explícitamente oculto acá para
                                        // que no persista si venías de otro tab donde se mostró.
                                        if (paginacion) paginacion.style.display = 'none';
                                    if (pills) pills.style.display = '';
                                    if (filtros) filtros.style.display = '';
                                    if (btnFiltrosAvanzados) btnFiltrosAvanzados.style.visibility = 'visible';
                                    if (comunidadContainer) comunidadContainer.style.display = 'none';
                                    if (filasSeries) filasSeries.style.display = 'none';
                                    if (pillsSerie) pillsSerie.style.display = 'none';
                                    if (triviaSeriesBadge) triviaSeriesBadge.style.display = 'none';
                                    if (votoRelampagoSerie) votoRelampagoSerie.style.display = 'none';
                                    const destacadaSerieOculta = document.getElementById('destacadaContainerSerie');
                                    if (destacadaSerieOculta) destacadaSerieOculta.style.display = 'none';
                                    // Si ya se cargó antes, mostrarla directo. Si todavía no (por
                                    // ejemplo, el primer intento se frenó porque en ese momento la
                                    // tab activa era otra), reintentar ahora en vez de quedar roto
                                    // hasta el próximo refresh completo.
                                    if (window._destacadaMovieId) {
                                        if (destacada) destacada.style.display = 'block';
                                    } else if (typeof window.cargarPeliculaDestacada === 'function') {
                                        window.cargarPeliculaDestacada();
                                    }
                                    // Mismo criterio para Voto Relámpago: solo si hay película cargada.
                                    if (votoRelampago && window._votoRelampago && window._votoRelampago.movieId) votoRelampago.style.display = 'block';
                                                        if (triviaBadge && window._triviaEstadoCargado) triviaBadge.style.display = 'block';
                                                        // Mismo criterio: solo si ya se llegaron a armar las filas.
                                                        if (filasGenero && window._filasGeneroCargadas) filasGenero.style.display = 'block';

                                                    } else if (tab === 'comunidad') {
                                                        // Si había una búsqueda con filtros activa, se descarta al salir de Películas
                                                        if (document.getElementById('resultadosHeader')?.style.display === 'flex') {
                                                            window.limpiarFiltros();
                                                        }
                                                        if (gridPeliculas) gridPeliculas.style.display = 'none';
                                    if (paginacion) paginacion.style.display = 'none';
                                    if (pills) pills.style.display = 'none';
                                    if (filtros) filtros.style.display = 'none';
                                    if (btnFiltrosAvanzados) btnFiltrosAvanzados.style.visibility = 'hidden';
                                    if (destacada) destacada.style.display = 'none';
                                    const destacadaSerieOcultaComunidad = document.getElementById('destacadaContainerSerie');
                                    if (destacadaSerieOcultaComunidad) destacadaSerieOcultaComunidad.style.display = 'none';
                                    if (votoRelampago) votoRelampago.style.display = 'none';
                                    if (votoRelampagoSerie) votoRelampagoSerie.style.display = 'none';
                                    if (triviaBadge) triviaBadge.style.display = 'none';
                                    if (triviaSeriesBadge) triviaSeriesBadge.style.display = 'none';
                                    if (filasGenero) filasGenero.style.display = 'none';
                                    if (filasSeries) filasSeries.style.display = 'none';
                                    if (pillsSerie) pillsSerie.style.display = 'none';

                                            // Crear contenedor si no existe
        if (!comunidadContainer) {
            comunidadContainer = document.createElement('div');
            comunidadContainer.id = 'comunidad-container';
            gridPeliculas.parentNode.insertBefore(comunidadContainer, gridPeliculas.nextSibling);
        }
        comunidadContainer.style.display = '';

        // Cargar JS y CSS de comunidad si no están cargados aún
        window.cargarModuloComunidad();

    } else if (tab === 'series') {
            if (document.getElementById('resultadosHeader')?.style.display === 'flex') {
                window.limpiarFiltros();
            }
            if (gridPeliculas) gridPeliculas.style.display = 'none';
                    if (paginacion) paginacion.style.display = 'none';
                    if (pills) pills.style.display = 'none';
                    // El panel de filtros ahora es compartido (switch Película/Serie
                    // adentro), no exclusivo de Película — ya no se oculta acá.
                    if (btnFiltrosAvanzados) btnFiltrosAvanzados.style.visibility = 'visible';
                if (destacada) destacada.style.display = 'none';
                        const destacadaSerie = document.getElementById('destacadaContainerSerie');
                        if (destacadaSerie) destacadaSerie.style.display = 'block';
                        if (typeof window.cargarSerieDestacada === 'function') {
                            window.cargarSerieDestacada();
                        }
                        if (votoRelampago) votoRelampago.style.display = 'none';
                        if (triviaBadge) triviaBadge.style.display = 'none';
                        // Mismo criterio que Voto Relámpago de Películas: solo si ya
                        // hay una serie cargada. Se dispara directo acá también, no
                        // solo desde cargarFilasSeries, mismo motivo que Trivia.
                        if (votoRelampagoSerie && window._votoRelampagoSerie && window._votoRelampagoSerie.seriesId) votoRelampagoSerie.style.display = 'block';
                        if (typeof window.cargarVotoRelampagoSerie === 'function') window.cargarVotoRelampagoSerie();
                        // Se dispara acá directamente (no solo confiando en la cadena
                        // interna de cargarFilasSeries) — así cada entrada al tab
                        // Series siempre reintenta cargar el badge, sin depender de
                        // en qué estado de caché haya quedado feed-series.js.
                if (triviaSeriesBadge && window._triviaSeriesEstadoCargado) triviaSeriesBadge.style.display = 'block';
                if (typeof window.cargarTriviaSeriesBadge === 'function') window.cargarTriviaSeriesBadge();
                if (filasGenero) filasGenero.style.display = 'none';
                if (comunidadContainer) comunidadContainer.style.display = 'none';

                                if (filasSeries) filasSeries.style.display = 'block';
                                // Se muestran siempre al entrar a Series, sin depender de si los
                                // datos ya estaban cacheados en ese instante exacto — antes, si
                                // no estaban cacheados todavía, esta línea no hacía nada y
                                // quedaba en manos de renderPillsFilasSerie() (adentro de la
                                // carga async) volver a mostrarlos por su cuenta más tarde; si
                                // esa segunda verificación fallaba por cualquier timing, los
                                // pills quedaban ocultos hasta recargar la página.
                                if (pillsSerie) pillsSerie.style.display = '';
                                if (typeof window.cargarFilasSeries === 'function') {
                                    window.cargarFilasSeries();
                                }
            }
        };

window.cargarModuloComunidad = function() {
    // CSS
    if (!document.getElementById('css-comunidad')) {
        const link = document.createElement('link');
        link.id = 'css-comunidad';
        link.rel = 'stylesheet';
        link.href = `css/comunidad.css?v=${Date.now()}`;
        document.head.appendChild(link);
    }

    // JS
    if (!document.getElementById('js-comunidad')) {
        const script = document.createElement('script');
        script.id = 'js-comunidad';
        script.src = `js/comunidad.js?v=${Date.now()}`;
        script.onload = () => {
            if (typeof window.initComunidad === 'function') {
                window.initComunidad();
            }
        };
        document.head.appendChild(script);
    } else {
        // Ya cargado, solo reinicializar
        if (typeof window.initComunidad === 'function') {
            window.initComunidad();
        }
    }
};

window.abrirFiltrosMobile = function() {
    window.abrirBuscadorAsistido();
};

window._buscadorNombreUsuario = null;

window._buscadorSetBurbuja = function(texto) {
    const bubble = document.getElementById('buscadorBubbleTexto');
    if (bubble) bubble.textContent = texto;
};

// Primer nombre nomás (no el apellido completo) — más natural en una
// frase corta tipo "¡Hola, Ana!" que el nombre completo.
function _buscadorPrimerNombre() {
    if (!window._buscadorNombreUsuario) return '';
    return window._buscadorNombreUsuario.split(' ')[0];
}

// Titileo al tocar cualquier opción del buscador, solo en mobile —
// listener único y delegado, no hace falta tocar cada onclick del
// HTML uno por uno. Intercepta el click, hace titilar, y recién
// después ejecuta el onclick real que cada botón ya tenía puesto.
document.addEventListener('click', function(event) {
    if (window.innerWidth > 768) return;

    const el = event.target.closest('.buscador-opcion, .buscador-criterio, .buscador-pastilla-grande, .buscador-genero-chip, .buscador-plataforma-btn');
    if (!el) return;
    if (!el.closest('#buscadorModalSheet')) return;
    if (el.classList.contains('buscador-titilando')) return;
    if (typeof el.onclick !== 'function') return;

    event.preventDefault();
    event.stopImmediatePropagation();

    el.classList.add('buscador-titilando');
    setTimeout(() => {
        el.classList.remove('buscador-titilando');
        el.onclick.call(el, event);
    }, 500);
}, true);

window.abrirBuscadorAsistido = async function() {
    const overlay = document.getElementById('buscadorModalOverlay');
    const sheet = document.getElementById('buscadorModalSheet');
    if (overlay) overlay.classList.add('active');
    if (sheet) {
        sheet.classList.add('active');
        // Reset obligatorio al abrir desde cero — cualquiera de estos
        // modificadores puede haber quedado pegado de la sesión anterior
        // del modal si se salió por un camino que no pasaba por su
        // "Volver" puntual (cerrando con la X, por ejemplo). Cada
        // pantalla que necesite alguno lo vuelve a agregar por su cuenta
        // al abrirse.
        sheet.classList.remove('buscador-sheet-ancho', 'buscador-sheet-alto', 'buscador-sheet-recomendacion', 'buscador-sheet-salida');
    }
    document.body.style.overflow = 'hidden';

    // Frase neutra mientras carga el nombre (por si tarda), no bloquea
    // la apertura del modal.
    window._buscadorSetBurbuja('¿Qué querés buscar hoy?');

    if (window._buscadorNombreUsuario === null) {
        try {
            const profile = await API.getProfile();
            window._buscadorNombreUsuario = profile.name || '';
        } catch (e) {
            window._buscadorNombreUsuario = '';
        }
    }

    // Si mientras tanto un atajo ya abrió un paso interno (el menú principal quedó oculto), ese paso
    // tiene su propio mensaje: no se lo pisa con el saludo.
    const nivel1 = document.getElementById('buscadorNivel1');
    if (nivel1 && nivel1.style.display === 'none') return;

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre ? `¡Hola, ${nombre}! ¿Qué hacemos hoy?` : '¿Qué hacemos hoy?');
};

window.cerrarBuscadorAsistido = function() {
    const overlay = document.getElementById('buscadorModalOverlay');
    const sheet = document.getElementById('buscadorModalSheet');
    if (overlay) overlay.classList.remove('active');
    if (sheet) sheet.classList.remove('active');
    document.body.style.overflow = '';
    window._buscadorResetear();
};

// Vuelve todo a cero: Nivel 1 visible, cualquier paso interno oculto,
// campo de título y resultados vacíos. Se llama siempre que se
// cierra el buscador (elegiste algo, tocaste la X, o el overlay) —
// así la próxima vez que se abra arranca desde el principio, nunca
// donde quedó la vez anterior.
var BUSCADOR_PROXIMAMENTE = {
    persona_premios: {
        titulo: 'Próximamente Premios y nominaciones',
        texto: '',
        volverA: 'buscadorNivel2Persona',
    },
        cartelera_que_hay: {
            titulo: 'Próximamente ¿Qué hay para ver?',
            texto: '',
            volverA: 'buscadorNivel2Cartelera',
        },
    cartelera_cadena: {
        titulo: 'Próximamente Por cadena de cine',
        texto: '',
        volverA: 'buscadorNivel2Cartelera',
    },
};

window._buscadorAbrirProximamente = function(criterio) {
    const info = BUSCADOR_PROXIMAMENTE[criterio];
    if (!info) return;

    if (criterio === 'persona_premios') {
        const nombrePremios = _buscadorPrimerNombre();
        window._buscadorSetBurbuja(nombrePremios
            ? `Todavía estamos armando esta parte, ${nombrePremios} — pronto vas a poder ver qué ganó o estuvo nominada cada persona.`
            : 'Todavía estamos armando esta parte — pronto vas a poder ver qué ganó o estuvo nominada cada persona.');
    }

    // Oculta cualquier pantalla de Nivel 2 que esté abierta (puede venir
    // de más de una rama distinta) antes de mostrar esta.
    document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
    document.getElementById('buscadorNivel3Proximamente').style.display = 'block';

    document.getElementById('buscadorProximamenteTitulo').textContent = info.titulo;
    const textoEl = document.getElementById('buscadorProximamenteTexto');
    textoEl.textContent = info.texto;
    textoEl.style.display = info.texto ? 'block' : 'none';

    const volverBtn = document.getElementById('buscadorProximamenteVolverBtn');
    volverBtn.onclick = () => {
        document.getElementById('buscadorNivel3Proximamente').style.display = 'none';
        document.getElementById(info.volverA).style.display = 'block';
    };
};

window._buscadorResetear = function() {
    window._buscadorVolverNivel1(); // ya resetea la burbuja a la frase de bienvenida
    document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-ancho');

    const input = document.getElementById('buscadorInputTitulo');
    if (input) input.value = '';
    const resultados = document.getElementById('buscadorResultadosTitulo');
    if (resultados) {
        resultados.innerHTML = '';
        resultados.style.display = 'none';
    }

    const inputPersona = document.getElementById('buscadorInputPersona');
    if (inputPersona) inputPersona.value = '';
    const resultadosPersona = document.getElementById('buscadorResultadosPersona');
    if (resultadosPersona) {
        resultadosPersona.innerHTML = '';
        resultadosPersona.style.display = 'none';
    }
};

window._buscadorTipoContenido = 'pelicula'; // default al abrir cada Nivel 2

// Rutas a los logos de cada cadena — poné el archivo en
// assets/images/cadenas/{nombre}.png y sumalo acá. Las que no estén
// mapeadas usan el ícono genérico de edificio como fallback.
// Encuentra el logo para un cine puntual: primero intenta el nombre
// exacto (independientes, ej. "Cinema Devoto"), y si no, busca si el
// nombre del cine CONTIENE alguna cadena conocida (ej. "Cinemark
// Palermo" contiene "Cinemark") — mismo criterio que ya usa el backend
// para derivar la cadena.
window._buscadorLogoParaCine = function(nombreCine) {
    if (window._LOGOS_PROPIOS && window._LOGOS_PROPIOS[nombreCine]) return window._LOGOS_PROPIOS[nombreCine];
    if (CADENA_LOGOS[nombreCine]) return CADENA_LOGOS[nombreCine];
    const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const nombreNorm = normalizar(nombreCine);
    for (const key in CADENA_LOGOS) {
        if (nombreNorm.includes(normalizar(key))) return CADENA_LOGOS[key];
    }
    return null;
};

var CADENA_LOGOS = {
    'Cinemark': 'assets/images/cadenas/cinemark.png',
    'Hoyts': 'assets/images/cadenas/hoyts.png',
    'Cinépolis': 'assets/images/cadenas/cinepolis.png',
    'Atlas': 'assets/images/cadenas/atlas.png',
    'Multiplex': 'assets/images/cadenas/multiplex.png',
    'Showcase': 'assets/images/cadenas/showcase.png',
    'Cinemacenter': 'assets/images/cadenas/cinemacenter.png',
    'Dinosaurio': 'assets/images/cadenas/dinosaurio.png',
    'Cines Dino': 'assets/images/cadenas/dinosaurio.png',
    'Las Tipas': 'assets/images/cadenas/tipas.png',
    'Cinema Devoto': 'assets/images/cadenas/devoto.png',
    'Complejo Cinerama': 'assets/images/cadenas/cinerama.png',
    'Tadicor': 'assets/images/cadenas/tadicor.png',
    'Play Cinema': 'assets/images/cadenas/playcinema.png',
    'Nuevo Monumental': 'assets/images/cadenas/monumental.png',
    'Cine Gran Pampa': 'assets/images/cadenas/granpampa.png',
    'Cines Pixel Adrogué': 'assets/images/cadenas/pixel.png',
    'Cines Pixel': 'assets/images/cadenas/pixel.png',
    'Santa Rosa': 'assets/images/cadenas/santarosa.png',
    'Cines del Solar': 'assets/images/cadenas/solar.png',
    'Cine Opera Salta': 'assets/images/cadenas/opera3d.png',
    'Cine Gran Rex': 'assets/images/cadenas/granrex.png',
    'IMAX del Conocimiento': 'assets/images/cadenas/imax.png',

    // Logos de las demás cadenas y cines. Los nombres de archivo van EXACTOS, con sus mayúsculas: en el
    // servidor (Linux) "CAMPANA.jpg" y "campana.jpg" son archivos distintos. La clave puede ser parte del
    // nombre ("Sunstar", "INCAA"): sirve para la cadena y para sus sucursales.
    'Cinema Adrogué': 'assets/images/cadenas/adrogue.png',
    'Annuar Shopping Cines': 'assets/images/cadenas/annuar.jpg',
    'Cine Arte Cacodelphia': 'assets/images/cadenas/cacodelphia.jpg',
    'Cine El Cairo': 'assets/images/cadenas/cairo.png',
    'Cine Campana': 'assets/images/cadenas/CAMPANA.jpg',
    'Cinema Concept': 'assets/images/cadenas/cinemaconcept.png',
    'Cinema La Plata': 'assets/images/cadenas/cinemalaplata.png',
    'Cine París': 'assets/images/cadenas/cineparis.png',
    'Cine Círculo': 'assets/images/cadenas/circulo.jpg',
    'Cine Cosmos UBA': 'assets/images/cadenas/cosmosuba.jpg',
    'De la Costa': 'assets/images/cadenas/delacosta.png',
    'Cines La Costa': 'assets/images/cadenas/lacosta.png',
    'Cine Fantasio': 'assets/images/cadenas/fantasio.jpg',
    'Cines Fénix': 'assets/images/cadenas/fenix.jpg',
    'Flix Cinema': 'assets/images/cadenas/flixcinema.png',
    'INCAA': 'assets/images/cadenas/INCAA.png',
    'Cine Lorca': 'assets/images/cadenas/lorca.jpg',
    'MALBA': 'assets/images/cadenas/malba.svg',
    'Nuevo Cine Rex': 'assets/images/cadenas/nuevocinerex.png',
    'Cines Ocean': 'assets/images/cadenas/ocean.jpg',
    'SudCinemas': 'assets/images/cadenas/sudcinemas.png',
    'Sunstar': 'assets/images/cadenas/sunstar.png',
    'Centro Cultural Cine Zurro': 'assets/images/cadenas/zurro.jpg',
    'Cineclub Center': 'assets/images/cadenas/cineclubcenter.png',
    'Cine Gaumont': 'assets/images/cadenas/gaumont.jpg',
    'Centro Cultural Cotesma': 'assets/images/cadenas/cotesma.png',
    'Centro Cultural Florencio Constantino': 'assets/images/cadenas/florencioconstantino.png',
    'Cine Teatro Tapalqué': 'assets/images/cadenas/tapalque.png',
};


// Logos de los cines cargados a mano (cartelera propia): nombre del cine → URL. Los sube el admin.
window._LOGOS_PROPIOS = window._LOGOS_PROPIOS || {};
(function cargarLogosPropios() {
    const token = localStorage.getItem('token');
    if (!token || typeof CONFIG === 'undefined') return;
    fetch(`${CONFIG.API_URL}/cartelera/logos-propios`, { headers: { 'Authorization': `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : {})
        .then(m => { window._LOGOS_PROPIOS = m || {}; })
        .catch(() => {});
})();

// Agendadecine agrupa algunas cadenas con el nombre de la empresa dueña y no con
// el que conoce el usuario (ej. los Showcase figuran como "NAI"). Esto es lo que
// se MUESTRA: al pedir sucursales y funciones se sigue usando el nombre original.
var CADENA_NOMBRE_VISIBLE = {
    'NAI': 'Showcase',
};

window._buscadorNombreCadena = function(cadena) {
    return CADENA_NOMBRE_VISIBLE[cadena] || cadena;
};

// Cadenas que todavía no se pueden abrir: se ven en la grilla con un ícono genérico de cine, pero
// al tocarlas solo sale el aviso "Próximamente". "Otros cines" es el grupo que junta a los cines
// que no son una cadena. El nombre es el que manda el backend.
var CADENAS_PROXIMAMENTE = ['Otros cines'];

window._buscadorCadenaProximamente = function() {
    if (typeof showToast === 'function') {
        showToast('info', 'Próximamente');
    } else {
        alert('Próximamente');
    }
};

// Estilos de la grilla de cadenas (se inyectan una sola vez): logos más grandes, y las cadenas
// "Próximamente" apagadas y sin reaccionar al hover.
function buscadorInyectarEstilosCadenas() {
    if (document.getElementById('buscador-cadenas-estilos')) return;
    const estilo = document.createElement('style');
    estilo.id = 'buscador-cadenas-estilos';
    estilo.textContent = [
        // Logos más grandes. Con 140px, en el modal angosto el segundo recuadro queda cortado a propósito:
        // eso avisa que se puede deslizar.
        '#buscadorCadenasGrid .buscador-cine-item { flex: 0 0 140px; }',
        '#buscadorCadenasGrid .buscador-cine-logo-wrap { padding: .4rem; }',
        '#buscadorCadenasGrid .buscador-cine-sinlogo { font-size: 2.8rem; }',
        '#buscadorCadenasGrid .buscador-cine-item span { font-size: .85rem; }',
        // Cadenas "Próximamente"
        '.buscador-cine-item.buscador-cine-proximamente { cursor: default; }',
        '.buscador-cine-item.buscador-cine-proximamente .buscador-cine-logo-wrap { opacity: .55; background: #f6f6f6; }',
        '.buscador-cine-item.buscador-cine-proximamente:hover .buscador-cine-logo-wrap { border-color: #eee; transform: none; }',
        '.buscador-cine-item.buscador-cine-proximamente span { color: #999; }'
    ].join('\n');
    document.head.appendChild(estilo);
}

// Buscador de la grilla de cadenas: filtra en el momento, igual que el de "Ya sé qué quiero ver" (sin
// distinguir mayúsculas ni tildes, y por cualquier parte del nombre). Busca por el nombre que ve el
// usuario ("Showcase", no "NAI").
window._buscadorFiltrarCadenas = function(texto) {
    const grid = document.getElementById('buscadorCadenasGrid');
    if (!grid) return;
    const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const consulta = normalizar((texto || '').trim());

    let coinciden = 0;
    grid.querySelectorAll('.buscador-cine-item').forEach(item => {
        const coincide = normalizar(item.dataset.nombre || '').includes(consulta);
        item.style.display = coincide ? '' : 'none';
        if (coincide) coinciden++;
    });

    // Si nada coincide se avisa; en cuanto vuelve a haber resultados, el aviso se saca.
    let aviso = grid.querySelector('.buscador-cadenas-sin-resultados');
    if (!coinciden && grid.querySelector('.buscador-cine-item')) {
        if (!aviso) {
            aviso = document.createElement('div');
            aviso.className = 'buscador-predictor-vacio buscador-cadenas-sin-resultados';
            aviso.textContent = 'No encontramos esa cadena.';
            grid.appendChild(aviso);
        }
    } else if (aviso) {
        aviso.remove();
    }

    // Los resultados arrancan desde el principio del carrusel, y el movimiento automático se pausa un rato
    // para que no se los lleve mientras se escribe.
    grid.scrollLeft = 0;
    if (grid._buscadorPausarCarrusel) grid._buscadorPausarCarrusel(7000);
};

// Logo de una cadena tal como la informa el backend: "Atlas Cines" y "Cines
// Multiplex" contienen el nombre con que está cargado el logo ("Atlas",
// "Multiplex"), y "NAI" se resuelve por su nombre visible ("Showcase").
window._buscadorLogoParaCadena = function(cadena) {
    return window._buscadorLogoParaCine(window._buscadorNombreCadena(cadena));
};

var BUSCADOR_NIVEL2_IDS = {
    pelicula_serie: 'buscadorTipoEleccion', // acá entra primero por el paso de elegir tipo
    persona:        'buscadorNivel2Persona',
    donde_ver:      'buscadorNivel2DondeVer',
    mi_actividad:   'buscadorNivel2MiActividad',
    plataforma:     'buscadorNivel2Plataforma',
    cartelera:      'buscadorNivel2Cartelera',
};

// Todas las pantallas que puede haber "adentro" de una rama — se usa
// para ocultar todo de un saque al volver al menú principal, sin
// importar en qué paso interno estabas parado.
var BUSCADOR_TODAS_LAS_PANTALLAS = [
    ...Object.values(BUSCADOR_NIVEL2_IDS),
    'buscadorNivel2PeliculaSerie', // paso 2 de esta rama, no está en el mapa de arriba
    'buscadorNivel3Titulo',        // Nivel 3 de "Por título"
    'buscadorNivel3Genero',        // Nivel 3 de "Por género"
    'buscadorNivel3EpocaTipo',       // Nivel 3 de "Por año o década" — bifurcación
    'buscadorNivel3AnioEspecifico',  // Nivel 3 de "Por año o década" — año específico
    'buscadorNivel3Decada',          // Nivel 3 de "Por año o década" — década
    'buscadorNivel3Caracteristica', // Nivel 3 de "Por característica"
    'buscadorNivel3Saga',          // Sub-nivel de "Por característica" — grilla de sagas
    'buscadorNivel3Persona',       // Nivel 3 de "Actor/actriz/director" — buscar por nombre
    'buscadorNivel3Cruce1',        // Nivel 3 de "Trabajaron juntos" — paso 1
    'buscadorNivel3Cruce2',        // Nivel 3 de "Trabajaron juntos" — paso 2
    'buscadorNivel3CarteleraTitulo', // Cartelera — "Ya sé qué quiero ver"
    'buscadorNivel3CarteleraFunciones', // Cartelera — funciones de la película elegida
    'buscadorNivel3CarteleraRecomendacion', // Cartelera — "¿Alguna recomendación?"
    'buscadorNivel3CarteleraArgentino', // Cartelera — "Cine argentino": películas de los Espacios INCAA
    'buscadorNivel3CarteleraSorteos', // Cartelera — "Sorteos": cadenas con sorteos (Integraciones)
    'buscadorNivel3CarteleraPromos', // Cartelera — "Promos y bancos": por cadena o por banco/billetera
    'buscadorNivel3CarteleraPromosCadena', // Cartelera — "Promos y bancos" › por cadena (Integraciones)
    'buscadorNivel3CarteleraDonde', // Cartelera — "¿Qué hay para ver?" Paso 1: ¿Dónde?
    'buscadorNivel3CarteleraDondeResultado', // Cartelera — resultado de "¿Dónde estás?"
    'buscadorNivel3CarteleraProvinciaLocalidad', // Organizar salida — Paso 1b: combos
    'buscadorNivel3CarteleraCuando', // Organizar salida — Paso 2: ¿Cuándo?
    'buscadorNivel3CarteleraPresupuesto', // Organizar salida — Paso 3: ¿Presupuesto?
    'buscadorNivel3CarteleraResultadoSalida', // Organizar salida — Resultado final
    'buscadorNivel3CarteleraCadena', // Cartelera — "Por cadena de cine"
    'buscadorNivel3CarteleraSucursales', // Cartelera — sucursales de la cadena elegida
    'buscadorNivel3CarteleraCadenaFunciones', // Cartelera — funciones de la sucursal elegida
    'buscadorDondeVerTipo',        // Dónde ver — paso de elegir tipo
    'buscadorDondeVerTitulo',      // Dónde ver — opción A
    'buscadorDondeVerPlataforma',  // Dónde ver — opción B
    'buscadorNivel3Aprovechar',    // Mi actividad — ¿Qué puedo aprovechar este mes?
    'buscadorNivel3ProximoPremio', // Mi actividad — ¿Cuánto me falta para el próximo premio?
    'buscadorNivel3ReforzarPremium', // Mi actividad — ¿Cuánto estoy ganando por ser Premium? (solo Premium)
    'buscadorNivel3ValePremium',     // Mi actividad — ¿Vale la pena pasarme a Premium? (solo FREE)
    'buscadorNivel3Insignias',       // Mi actividad — ¿Qué son las insignias? ¿Cuál es la mía?
    'buscadorNivel3Plataforma',      // Sobre la plataforma — pantalla compartida de texto fijo
    'buscadorNivel3Proximamente',    // Pantalla compartida para criterios todavía no desarrollados
];
var BUSCADOR_FRASES_NIVEL2 = {
    pelicula_serie: (n) => n ? `¿Buscás algo para ver, ${n}? Contame si es película o serie y seguimos.` : '¿Es película o serie? Seguimos por ahí.',
    persona:        (n) => n ? `¿A quién buscamos, ${n}? Un actor, una actriz, un director...` : '¿A quién buscamos? Un actor, una actriz, un director...',
    donde_ver:      (n) => n ? `Decime qué querés ver, ${n}, y te digo dónde encontrarlo.` : 'Decime qué querés ver y te digo dónde encontrarlo.',
    mi_actividad:   (n) => n ? `Vamos a ver cómo venís este mes, ${n} — tus puntos, tus premios, todo.` : 'Vamos a ver cómo venís este mes — tus puntos, tus premios, todo.',
    plataforma:     (n) => n ? `¿Querés saber más de cómo funciona todo esto, ${n}? Te cuento.` : '¿Querés saber más de cómo funciona todo esto? Te cuento.',
    cartelera:      (n) => n ? `Che ${n}, decime dónde estás y te muestro qué hay cerca.` : 'Decime dónde estás y te muestro qué hay cerca.',
};

window._buscadorIrANivel2 = function(rama) {
    const idNivel2 = BUSCADOR_NIVEL2_IDS[rama];
    if (!idNivel2) return;
    document.getElementById('buscadorNivel1').style.display = 'none';
    document.getElementById(idNivel2).style.display = 'block';

    const generarFrase = BUSCADOR_FRASES_NIVEL2[rama];
    if (generarFrase) window._buscadorSetBurbuja(generarFrase(_buscadorPrimerNombre()));

    if (rama === 'mi_actividad') {
        window._buscadorConfigurarBotonPremium();
    }
    if (rama === 'plataforma' || rama === 'mi_actividad') {
        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-alto');
    }
};

// El botón "¿Vale la pena pasarme a Premium?" solo tiene sentido para
// usuarios FREE — si ya sos Premium, se reemplaza por una pregunta que
// refuerza el valor de la suscripción en vez de venderte algo que ya
// tenés. Se consulta fresco cada vez (no se cachea) para reflejar
// cambios de plan sin recargar la página.
window._buscadorConfigurarBotonPremium = async function() {
    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${CONFIG.API_URL}/users/me/points/resumen`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return;
        const resumen = await res.json();

        const btn = document.getElementById('buscadorBtnPremiumDinamico');
        const icono = document.getElementById('buscadorBtnPremiumIcono');
        const titulo = document.getElementById('buscadorBtnPremiumTitulo');
        const subtitulo = document.getElementById('buscadorBtnPremiumSubtitulo');
        if (!btn) return;

        if (resumen.premium) {
            icono.className = 'fas fa-crown';
            titulo.textContent = '¿Cuánto estoy ganando por ser Premium?';
            subtitulo.textContent = 'Lo que tu suscripción te dio este mes';
            btn.onclick = () => window._buscadorCriterioSeleccionado('actividad_reforzar_premium');
        } else {
            icono.className = 'fas fa-star';
            titulo.textContent = '¿Vale la pena pasarme a Premium?';
            subtitulo.textContent = 'Según cómo usaste la plataforma este mes';
            btn.onclick = () => window._buscadorCriterioSeleccionado('actividad_vale_premium');
        }
    } catch (e) {}
};

window._buscadorVolverNivel1 = function() {
    window._buscadorCriterioTrasTipo = null; // al volver al menú se descarta lo que había pedido un atajo
    BUSCADOR_TODAS_LAS_PANTALLAS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    // Sin valor fijo acá — se limpia el inline style para que decida
    // el CSS solo (grid en desktop, flex en mobile, cada uno con su
    // propia regla). Fijar 'grid' a mano rompía el layout de boleto
    // en mobile cada vez que volvías a Nivel 1.
    document.getElementById('buscadorNivel1').style.display = '';
    document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-alto');

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre ? `¡Hola, ${nombre}! ¿Qué hacemos hoy?` : '¿Qué hacemos hoy?');
};

// Paso 1 → paso 2 de "Película o serie": guarda el tipo elegido y
// avanza directo a la lista de criterios (son los mismos 4 para
// ambos casos, solo cambia el texto del subtítulo).

// Criterio que pidió un atajo de Inicio antes de elegir el tipo (hoy solo 'titulo'). Si hay uno, al
// elegir película o serie se sigue directo con ese criterio, sin pasar por la lista de criterios.
window._buscadorCriterioTrasTipo = null;

window._buscadorSetTipoYAvanzar = function(tipo) {
    window._buscadorTipoContenido = tipo;
    document.getElementById('buscadorTipoEleccion').style.display = 'none';
    document.getElementById('buscadorNivel2PeliculaSerieTitulo').textContent =
        tipo === 'pelicula' ? 'Buscando una película' : 'Buscando una serie';

    const criterioPendiente = window._buscadorCriterioTrasTipo;
    if (criterioPendiente) {
        window._buscadorCriterioTrasTipo = null;
        window._buscadorCriterioSeleccionado(criterioPendiente);
        return;
    }

    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'block';

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre
        ? `Elegí el criterio de búsqueda que más te parezca, ${nombre}, y continuamos.`
        : 'Elegí el criterio de búsqueda que más te parezca y continuamos.');
};

// Volver desde la lista de criterios va un paso atrás (a elegir
// tipo de nuevo), no directo al menú principal.
window._buscadorVolverATipoEleccion = function() {
    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'none';
    document.getElementById('buscadorTipoEleccion').style.display = 'block';
};

// Atajos de Inicio que primero preguntan si es película o serie (Por título, Por género, Año o década):
// muestra el mismo paso 1 de la puerta principal y, elegido el tipo, sigue directo con ese criterio,
// sin pasar por la lista de criterios.
window._buscadorAbrirTipoParaCriterio = function(criterio) {
    window._buscadorCriterioTrasTipo = criterio;
    document.getElementById('buscadorTipoEleccion').style.display = 'block';
    window._buscadorSetBurbuja(BUSCADOR_FRASES_NIVEL2.pelicula_serie(_buscadorPrimerNombre()));
};

// Atajo de Inicio "Sagas": las sagas son exclusivas de películas (TMDb no tiene colecciones de series),
// así que no se pregunta el tipo. Se arma el camino normal (película → criterios → característica → saga)
// para que "Volver" lleve a pantallas completas y no vacías.
window._buscadorAbrirSagasDirecto = function() {
    window._buscadorTipoContenido = 'pelicula';
    document.getElementById('buscadorNivel2PeliculaSerieTitulo').textContent = 'Buscando una película';
    window._buscadorAbrirNivel3Caracteristica();   // llena la lista de características que muestra el "Volver"
    window._buscadorAbrirNivel3Saga();

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre
        ? `Elegí una saga, ${nombre}, y te muestro todas sus películas.`
        : 'Elegí una saga y te muestro todas sus películas.');
};

// Atajo de Inicio "Remake": en películas es la característica "Remake" de la lista. Busca directo y
// muestra los resultados abajo en Inicio, igual que al elegirla desde "Por característica".
// (En series el equivalente es "Reboot", con otro id: este atajo es solo de películas.)
window._buscadorAbrirRemakeDirecto = function() {
    window._buscadorTipoContenido = 'pelicula';
    const remake = BUSCADOR_CARACTERISTICAS_PELICULA.find(c => c.nombre === 'Remake');
    if (remake) window._buscadorBuscarPorCaracteristica(remake.id, remake.nombre);
};
window._buscadorSetTipo = function(tipo, btn) {
    window._buscadorTipoContenido = tipo;
    document.querySelectorAll('#buscadorNivel2PeliculaSerie .filtro-switch-btn').forEach(b => b.classList.remove('activo'));
    btn.classList.add('activo');
};

// Nivel 3 del resto de los criterios (género/época/característica y
// las demás ramas) se arma en los próximos pasos — placeholder.
window._buscadorCriterioSeleccionado = function(criterio) {
    if (criterio === 'titulo') {
        window._buscadorAbrirNivel3Titulo();
        return;
    }
    // Atajos de Inicio que primero preguntan película o serie: titulo_con_tipo, genero_con_tipo, epoca_con_tipo.
    if (String(criterio).endsWith('_con_tipo')) {
        window._buscadorAbrirTipoParaCriterio(criterio.slice(0, -'_con_tipo'.length));
        return;
    }
    if (criterio === 'caracteristica_saga') {
        window._buscadorAbrirSagasDirecto();
        return;
    }
    if (criterio === 'caracteristica_remake') {
        window._buscadorAbrirRemakeDirecto();
        return;
    }
        if (criterio === 'genero') {
            window._buscadorAbrirNivel3Genero();
            return;
        }
            if (criterio === 'epoca') {
                window._buscadorAbrirNivel3EpocaTipo();
                return;
            }
                if (criterio === 'caracteristica') {
                    window._buscadorAbrirNivel3Caracteristica();
                    return;
                }
                    if (criterio === 'persona_nombre') {
                        window._buscadorAbrirNivel3Persona();
                        return;
                    }
                        if (criterio === 'persona_cruce') {
                            window._buscadorAbrirNivel3Cruce1();
                            return;
                        }
                        if (criterio === 'donde_ver_titulo' || criterio === 'donde_ver_plataforma') {
                            window._buscadorAbrirDondeVerTipo(criterio);
                            return;
                        }
                        if (criterio === 'cartelera_ya_se_que_ver') {
                            window._buscadorAbrirCarteleraTitulo();
                            return;
                        }
                           if (criterio === 'cartelera_que_hay') {
                               window._buscadorAbrirCarteleraDonde();
                               return;
                           }
                           if (criterio === 'cartelera_cadena') {
                               window._buscadorAbrirCarteleraCadena();
                               return;
                           }
                           if (criterio === 'cartelera_recomendacion') {
                               window._buscadorAbrirCarteleraRecomendacion();
                               return;
                           }
                           if (criterio === 'cartelera_modo_ahorro') {
                               window._buscadorAbrirCarteleraAhorro();
                               return;
                           }
                           if (criterio === 'cartelera_argentino') {
                               window._buscadorAbrirCarteleraArgentino();
                               return;
                           }
                           if (criterio === 'cartelera_sorteos') {
                               window._buscadorAbrirCarteleraSorteos();
                               return;
                           }
                           if (criterio === 'cartelera_promos') {
                               window._buscadorAbrirCarteleraPromos();
                               return;
                           }
                            if (criterio === 'donde_ver_estrenos') {
                                window._buscadorProximosEstrenos();
                                return;
                            }
                                if (criterio === 'actividad_aprovechar') {
                                    window._buscadorAbrirAprovechar();
                                    return;
                                }
                                    if (criterio === 'actividad_proximo_premio') {
                                        window._buscadorAbrirProximoPremio();
                                        return;
                                    }
                                        if (criterio === 'actividad_reforzar_premium') {
                                            window._buscadorAbrirReforzarPremium();
                                            return;
                                        }
                                            if (criterio === 'actividad_vale_premium') {
                                                window._buscadorAbrirValePremium();
                                                return;
                                            }
                                            if (criterio === 'actividad_insignias') {
                                                window._buscadorAbrirInsignias();
                                                return;
                                            }
                                            if (BUSCADOR_TEXTOS_PLATAFORMA[criterio]) {
                                                window._buscadorAbrirTextoPlataforma(criterio);
                                                return;
                                            }
                                            if (BUSCADOR_PROXIMAMENTE[criterio]) {
                                                window._buscadorAbrirProximamente(criterio);
                                                return;
                                            }
                                            alert('Nivel 3 de "' + criterio + '" (' + window._buscadorTipoContenido + ') — próximo paso.');
                                            };

                                            // ==============================================
                                            // NIVEL 3 — Sobre la plataforma Cinemarketer.
                                            // Texto fijo, sin personalización — una sola pantalla compartida,
                                            // el contenido cambia según qué criterio se haya tocado.
                                            // ==============================================
                                            var BUSCADOR_TEXTOS_PLATAFORMA = {
                                                plataforma_que_es: {
                                                    titulo: '¿Qué es Cinemarketer?',
                                                    texto: 'Cinemarketer es la primera y única red social de cine dedicada por completo a construir tu identidad cinéfila — tu tótem, el símbolo que te representa como cinéfilo, armado a partir de lo que votás, comentás y recomendás. No es una lista de películas vistas: es un perfil vivo que refleja quién sos como amante del cine. Y por el simple hecho de ir construyendo ese perfil, también sos parte del Club de Beneficios: cada interacción tuya suma puntos que después canjeás por premios reales.'
                                                },
                                                plataforma_como_funciona: {
                                                    titulo: '¿Cómo funciona?',
                                                    texto: 'A medida que vayas construyendo tu perfil cinéfilo (votando, comentando, recomendando, publicando) y que podés visualizar en Mi Sala, automáticamente vas sumando puntos en el Club de Beneficios. Esos puntos se acumulan durante el mes y el 1° de cada mes se liberan como disponibles, listos para canjear por premios reales. Todo lo que hacés como cinéfilo tiene su recompensa: ya sos parte de él por elegirnos.'
                                                },
                                                plataforma_comunidad: {
                                                    titulo: '¿Cómo se cuida la comunidad?',
                                                    texto: 'Cinemarketer es un espacio de respeto entre gente que ama el cine — la diversidad de opiniones suma, la agresión y la discriminación no tienen lugar. Hay moderación automática que actúa en tiempo real, y un equipo humano atento a lo que se reporta. Si algo te molesta, podés bloquear o reportar a un usuario, o un comentario puntual, en dos clics.'
                                                },
                                                plataforma_eliminar_cuenta: {
                                                    titulo: '¿Qué pasa si elimino mi cuenta?',
                                                    texto: 'Podés hacerlo cuando quieras desde Configuración, pero es importante que lo sepas antes: perdés todos tus puntos (acumulados y disponibles), los códigos de canje sin usar quedan sin efecto, tus publicaciones en Comunidad se eliminan, y si tenés Premium y/o Creador activos, se cancelan al instante sin reembolso. Es una acción irreversible — no hay vuelta atrás.'
                                                },
                                                    plataforma_premium_vs_creador: {
                                                        titulo: 'Premium vs Creador, ¿en qué se diferencian?',
                                                        texto: 'Son dos suscripciones totalmente independientes, y podés tener las dos, una sola, o ninguna. Premium es sobre puntos: te los duplica, sin tope mensual, nunca vencen, sin límite diario, y te da acceso a premios y sorteos exclusivos. Creador es sobre herramientas de publicación: hasta 10 imágenes o video en tus publicaciones de Comunidad, más bloques interactivos (votaciones, trivias, countdowns). Uno no reemplaza al otro — se complementan.'
                                                    },
                                                };

                                                // Mensaje del header para cada una de las 5 — con nombre y sin
                                                // nombre, mismo criterio del resto del Buscador.
                                                var BUSCADOR_BURBUJA_PLATAFORMA = {
                                                    plataforma_que_es: (n) => n
                                                        ? `Te cuento qué es Cinemarketer, ${n}, en pocas palabras.`
                                                        : 'Te cuento qué es Cinemarketer en pocas palabras.',
                                                    plataforma_como_funciona: (n) => n
                                                        ? `Te explico cómo funciona todo, de punta a punta, ${n}.`
                                                        : 'Te explico cómo funciona todo, de punta a punta.',
                                                    plataforma_comunidad: (n) => n
                                                        ? `Te cuento cómo cuidamos la convivencia acá adentro, ${n}.`
                                                        : 'Te cuento cómo cuidamos la convivencia acá adentro.',
                                                    plataforma_eliminar_cuenta: (n) => n
                                                        ? `Antes de que decidas, te cuento bien qué pasa si eliminás tu cuenta, ${n}.`
                                                        : 'Antes de que decidas, te cuento bien qué pasa si eliminás tu cuenta.',
                                                    plataforma_premium_vs_creador: (n) => n
                                                        ? `Te muestro en qué se diferencian Premium y Creador, ${n}, para que elijas mejor.`
                                                        : 'Te muestro en qué se diferencian Premium y Creador, para que elijas mejor.',
                                                };

                                                window._buscadorAbrirTextoPlataforma = function(criterio) {
                                                    document.getElementById('buscadorNivel2Plataforma').style.display = 'none';
                                                    document.getElementById('buscadorNivel3Plataforma').style.display = 'block';

                                                    const generarFrasePlataforma = BUSCADOR_BURBUJA_PLATAFORMA[criterio];
                                                    if (generarFrasePlataforma) window._buscadorSetBurbuja(generarFrasePlataforma(_buscadorPrimerNombre()));

                                                    const info = BUSCADOR_TEXTOS_PLATAFORMA[criterio];
                                                    document.getElementById('buscadorPlataformaContenido').innerHTML = `
                                                        <p class="buscador-subtitulo">${info.titulo}</p>
                                                        <div class="buscador-resumen-card"><p style="display:block;">${info.texto}</p></div>
                                                    `;
                                                };

                                                window._buscadorVolverNivel2Plataforma = function() {
                                                    document.getElementById('buscadorNivel3Plataforma').style.display = 'none';
                                                    document.getElementById('buscadorNivel2Plataforma').style.display = 'block';
                                                    // Sin sacar la clase acá — la lista de 6 preguntas (a la que
                                                    // volvés) también la necesita. Solo se saca al volver del
                                                    // todo a Nivel 1 (ver _buscadorVolverNivel1).
                                                };

                                        // ==============================================
                                        // NIVEL 3 — ¿Qué son las insignias? ¿Cuál es la mía?
                                        // Reusa la base real de mi-cuenta.js (mismos criterios/umbrales por
                                        // nivel que ya usa "Ver progreso" en Configuración), pero en vez de
                                        // la lista cruda de checks, la sintetiza: cuántos te faltan en total
                                        // y cuál es el más cerca de cumplirse.
                                        // ==============================================
                                        var BUSCADOR_NIVELES_INFO = {
                                            AMATEUR:         { nombre: 'Amateur',         emoji: '🟢', siguiente: 'COLABORADOR' },
                                            COLABORADOR:     { nombre: 'Colaborador',     emoji: '🔵', siguiente: 'CRITICO' },
                                            CRITICO:         { nombre: 'Crítico',         emoji: '🟣', siguiente: 'JURADO_EXPERTO' },
                                            JURADO_EXPERTO:  { nombre: 'Jurado Experto',  emoji: '🏆', siguiente: null },
                                        };

                                        // Mismos criterios/umbrales exactos que _renderProgresoBody en
                                        // mi-cuenta.js — cada uno devuelve { cumple, texto, actual, meta }.
                                        function _buscadorCriteriosProximoNivel(nivel, p) {
                                            if (nivel === 'AMATEUR') {
                                                return [
                                                    { cumple: p.emailVerified || !!p.googleId, texto: 'Email verificado' },
                                                    { cumple: !!(p.name && p.dni && p.phone && p.avatarUrl && p.provincia && p.localidad), texto: 'Perfil completo al 100%' },
                                                    { cumple: (p.reviewsCount || 0) >= 100, texto: '100 películas únicas votadas', actual: p.reviewsCount || 0, meta: 100 },
                                                    { cumple: (p.commentsUniqueMoviesCount || 0) >= 50, texto: '50 comentarios en películas distintas', actual: p.commentsUniqueMoviesCount || 0, meta: 50 },
                                                    { cumple: !!(p.bioTitulo && p.bioTexto), texto: 'Bio completada en Mi Sala' },
                                                ];
                                            }
                                            if (nivel === 'COLABORADOR') {
                                                return [
                                                    { cumple: (p.reviewsCount || 0) >= 200, texto: '200 películas únicas votadas', actual: p.reviewsCount || 0, meta: 200 },
                                                    { cumple: (p.commentsUniqueMoviesCount || 0) >= 100, texto: '100 comentarios en películas distintas', actual: p.commentsUniqueMoviesCount || 0, meta: 100 },
                                                    { cumple: (p.publicationsCount || 0) >= 50, texto: '50 publicaciones en Comunidad', actual: p.publicationsCount || 0, meta: 50 },
                                                    { cumple: (p.usuariosSeguidosCount || 0) >= 25, texto: '25 usuarios seguidos', actual: p.usuariosSeguidosCount || 0, meta: 25 },
                                                    { cumple: (p.diasActivos || 0) >= 60, texto: '60 días activos en la plataforma', actual: p.diasActivos || 0, meta: 60 },
                                                    { cumple: (p.recommendationsCount || 0) >= 30, texto: '30 recomendaciones enviadas', actual: p.recommendationsCount || 0, meta: 30 },
                                                    { cumple: (p.teBancoRecibidosCount || 0) >= 20, texto: '20 "Te banco" de usuarios distintos', actual: p.teBancoRecibidosCount || 0, meta: 20 },
                                                    { cumple: (p.totalRedeemedPoints || 0) >= 4000, texto: '4.000 puntos canjeados', actual: p.totalRedeemedPoints || 0, meta: 4000 },
                                                ];
                                            }
                                            if (nivel === 'CRITICO') {
                                                return [
                                                    { cumple: !!p.isPremium, texto: 'Suscripción Premium activa' },
                                                    { cumple: (p.reviewsCount || 0) >= 500, texto: '500 películas únicas votadas', actual: p.reviewsCount || 0, meta: 500 },
                                                    { cumple: (p.commentsUniqueMoviesCount || 0) >= 300, texto: '300 comentarios en películas distintas', actual: p.commentsUniqueMoviesCount || 0, meta: 300 },
                                                    { cumple: (p.publicationsCount || 0) >= 200, texto: '200 publicaciones en Comunidad', actual: p.publicationsCount || 0, meta: 200 },
                                                    { cumple: (p.usuariosSeguidosCount || 0) >= 100, texto: '100 usuarios seguidos', actual: p.usuariosSeguidosCount || 0, meta: 100 },
                                                    { cumple: (p.diasActivos || 0) >= 120, texto: '120 días activos en la plataforma', actual: p.diasActivos || 0, meta: 120 },
                                                    { cumple: (p.recommendationsCount || 0) >= 200, texto: '200 recomendaciones enviadas', actual: p.recommendationsCount || 0, meta: 200 },
                                                    { cumple: (p.teBancoRecibidosCount || 0) >= 100, texto: '100 "Te banco" de usuarios distintos', actual: p.teBancoRecibidosCount || 0, meta: 100 },
                                                    { cumple: (p.merecePuntosCount || 0) >= 100, texto: '100 "Merecés un punto" recibidos', actual: p.merecePuntosCount || 0, meta: 100 },
                                                    { cumple: (p.seguidoresGanadosCount || 0) >= 100, texto: '100 seguidores ganados', actual: p.seguidoresGanadosCount || 0, meta: 100 },
                                                    { cumple: (p.totalRedeemedPoints || 0) >= 20000, texto: '20.000 puntos canjeados', actual: p.totalRedeemedPoints || 0, meta: 20000 },
                                                ];
                                            }
                                            return [];
                                        }

                                        window._buscadorAbrirInsignias = async function() {
                                            window._buscadorOcultarNivel3MiActividad();
                                            document.getElementById('buscadorNivel2MiActividad').style.display = 'none';
                                            document.getElementById('buscadorNivel3Insignias').style.display = 'block';

                                            const nombreInsignias = _buscadorPrimerNombre();
                                            window._buscadorSetBurbuja(nombreInsignias
                                                ? `Te muestro tu nivel actual, ${nombreInsignias}, y qué te falta para el próximo.`
                                                : 'Te muestro tu nivel actual y qué te falta para el próximo.');

                                            const cont = document.getElementById('buscadorInsigniasContenido');
                                            cont.innerHTML = `
                                                <div class="buscador-pensando">
                                                    <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                                    <span>Calculando...</span>
                                                </div>
                                            `;

                                                try {
                                                    const profile = await API.getProfile();
                                                    const nivelActual = profile.level || 'AMATEUR';
                                                    const info = BUSCADOR_NIVELES_INFO[nivelActual] || BUSCADOR_NIVELES_INFO.AMATEUR;

                                                    let html = '';

                                                    if (!info.siguiente) {
                                                        html = `
                                                            <div class="buscador-stat-hero">
                                                                <div class="num">${info.emoji}</div>
                                                                <div class="lbl">Sos ${info.nombre} — nivel máximo</div>
                                                            </div>
                                                            <div class="buscador-tarjetas">
                                                                <div class="buscador-tarjeta"><div class="buscador-tarjeta-icono oro"><i class="fas fa-trophy"></i></div><p>Llegaste al nivel más alto — no hay más para subir, ¡disfrutalo!</p></div>
                                                            </div>`;
                                                    } else {
                                                        const criterios = _buscadorCriteriosProximoNivel(nivelActual, profile);
                                                        const faltantes = criterios.filter(c => !c.cumple);
                                                        const siguienteInfo = BUSCADOR_NIVELES_INFO[info.siguiente];

                                                        if (faltantes.length === 0) {
                                                            html = `
                                                                <div class="buscador-stat-hero">
                                                                    <div class="num verde">¡Listo!</div>
                                                                    <div class="lbl">Cumplís todo para ${siguienteInfo.nombre} ${siguienteInfo.emoji}</div>
                                                                </div>
                                                                <div class="buscador-tarjetas">
                                                                    <div class="buscador-tarjeta"><div class="buscador-tarjeta-icono verde"><i class="fas fa-check"></i></div><p>Se actualiza automáticamente en la próxima verificación nocturna.</p></div>
                                                                </div>`;
                                                        } else {
                                                            const listaFaltantes = faltantes
                                                                .map(c => `<li>${c.texto}${c.meta != null ? ` (vos llevás ${c.actual})` : ''}</li>`)
                                                                .join('');

                                                            html = `
                                                                <div class="buscador-stat-hero">
                                                                    <div class="num rojo">${faltantes.length}</div>
                                                                    <div class="lbl">Requisitos te faltan para ${siguienteInfo.nombre} ${siguienteInfo.emoji}</div>
                                                                </div>
                                                                <div class="buscador-tarjetas">
                                                                    <div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-id-badge"></i></div><p>Hoy sos ${info.emoji} <strong>${info.nombre}</strong>.</p></div>
                                                                </div>
                                                                <details style="font-size:0.85rem;color:#666;margin-top:0.8rem;"><summary style="cursor:pointer;font-weight:600;color:#333;">Ver los ${faltantes.length} requisitos faltantes</summary><ul style="margin:0.5rem 0 0 1.2rem;">${listaFaltantes}</ul></details>`;
                                                        }
                                                    }

                                                    cont.innerHTML = html;
                                            } catch (e) {
                                                cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos calcular esto. Intentá de nuevo.</div>';
                                            }
                                        };

                                    // ==============================================
                                    // NIVEL 3 — ¿Vale la pena pasarme a Premium? (solo FREE)
                                    // Comparación con datos reales del usuario, no un genérico de venta.
                                    // ==============================================
                                    window._buscadorAbrirValePremium = async function() {
                                        window._buscadorOcultarNivel3MiActividad();
                                        document.getElementById('buscadorNivel2MiActividad').style.display = 'none';
                                        document.getElementById('buscadorNivel3ValePremium').style.display = 'block';
                                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-salida');

                                        const nombreValePremium = _buscadorPrimerNombre();
                                        window._buscadorSetBurbuja(nombreValePremium
                                            ? `Te cuento si vale la pena pasarte a Premium, ${nombreValePremium}, según cómo usaste la plataforma este mes.`
                                            : 'Te cuento si vale la pena pasarte a Premium según cómo usaste la plataforma este mes.');

                                        const cont = document.getElementById('buscadorValePremioContenido');
                                        cont.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Calculando...</div>';

                                        try {
                                            const token = localStorage.getItem('token');
                                            const res = await fetch(`${CONFIG.API_URL}/users/me/points/resumen`, {
                                                headers: { 'Authorization': `Bearer ${token}` }
                                            });
                                            if (!res.ok) throw new Error();
                                            const resumen = await res.json();

                                            const comoPremiumHubieraSido = resumen.earnedThisMonth * 2;
                                            const diferencia = comoPremiumHubieraSido - resumen.earnedThisMonth;

                                            const tocóTopeComentarios = resumen.dailyCommentsUsed >= resumen.dailyCommentsLimit;
                                            const tocóTopeRecomendaciones = resumen.dailyRecommendationsUsed >= resumen.dailyRecommendationsLimit;

                                            let html = `
                                                <div class="buscador-stat-hero">
                                                    <div class="num rojo">+${diferencia}</div>
                                                    <div class="lbl">Pts que te perdiste este mes por no ser Premium</div>
                                                </div>
                                                <div class="buscador-tarjetas">
                                                    <div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-chart-line"></i></div><p>Generaste <strong>${resumen.earnedThisMonth} pts</strong> — como Premium hubieran sido <strong>${comoPremiumHubieraSido} pts</strong>.</p></div>`;

                                            if (resumen.accumulatedPoints > (resumen.monthlyCap || 5000)) {
                                                html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-exclamation-triangle"></i></div><p>Ya superaste el tope mensual de <strong>${resumen.monthlyCap || 5000} pts</strong> — el excedente recién se libera el próximo ciclo. Premium no tiene tope.</p></div>`;
                                            }

                                            if (tocóTopeComentarios || tocóTopeRecomendaciones) {
                                                html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-comment-slash"></i></div><p>Hoy ya llegaste al límite diario de ${tocóTopeComentarios ? 'comentarios' : ''}${tocóTopeComentarios && tocóTopeRecomendaciones ? ' y ' : ''}${tocóTopeRecomendaciones ? 'recomendaciones' : ''} con puntos — Premium no tiene ese límite.</p></div>`;
                                            }

                                            html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono azul"><i class="fas fa-infinity"></i></div><p>Tus puntos hoy vencen a los 6 meses — con <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window.cerrarBuscadorAsistido(); window.location.hash='mi-cuenta'; setTimeout(() => { if (typeof window.abrirDetallePlan === 'function') window.abrirDetallePlan(); }, 400);">Premium</a>, <strong>nunca vencen</strong>.</p></div>
                                            </div>`;

                                                                                        cont.innerHTML = html;
                                        } catch (e) {
                                            cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos calcular esto. Intentá de nuevo.</div>';
                                        }
                                    };

                                // ==============================================
                                // NIVEL 3 — ¿Cuánto estoy ganando por ser Premium? (solo Premium)
                                // Refuerzo con números reales del mes: el x2 de puntos, comparado
                                // contra lo que hubiera sido como FREE.
                                // ==============================================
                                window._buscadorAbrirReforzarPremium = async function() {
                                    window._buscadorOcultarNivel3MiActividad();
                                    document.getElementById('buscadorNivel2MiActividad').style.display = 'none';
                                    document.getElementById('buscadorNivel3ReforzarPremium').style.display = 'block';

                                    const nombreReforzar = _buscadorPrimerNombre();
                                    window._buscadorSetBurbuja(nombreReforzar
                                        ? `Te muestro cuánto te está dando Premium este mes, ${nombreReforzar}.`
                                        : 'Te muestro cuánto te está dando Premium este mes.');

                                    const cont = document.getElementById('buscadorReforzarPremioContenido');
                                    cont.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Calculando...</div>';

                                    try {
                                        const token = localStorage.getItem('token');
                                        const [resResumen, resPremium] = await Promise.all([
                                            fetch(`${CONFIG.API_URL}/users/me/points/resumen`, { headers: { 'Authorization': `Bearer ${token}` } }),
                                            fetch(`${CONFIG.API_URL}/premium/rewards`, { headers: { 'Authorization': `Bearer ${token}` } })
                                        ]);
                                        if (!resResumen.ok) throw new Error();
                                        const resumen = await resResumen.json();
                                        const premiosPremium = resPremium.ok ? await resPremium.json() : [];

                                        // El x2 ya está adentro de earnedThisMonth (Premium gana el
                                        // doble por cada acción) — la mitad es lo que hubieras generado
                                        // como FREE con las mismas acciones.
                                        const comoFreeHubieraSido = Math.round(resumen.earnedThisMonth / 2);
                                        const diferencia = resumen.earnedThisMonth - comoFreeHubieraSido;

                                                const sorteosActivos = premiosPremium.filter(p => p.type === 'SORTEO' && p.drawExecuted !== true);

                                                let html = `
                                                    <div class="buscador-stat-hero">
                                                        <div class="num">+${diferencia}</div>
                                                        <div class="lbl">Pts de más este mes, por ser Premium</div>
                                                    </div>
                                                    <div class="buscador-tarjetas">
                                                        <div class="buscador-tarjeta"><div class="buscador-tarjeta-icono azul"><i class="fas fa-infinity"></i></div><p>Tus puntos <strong>nunca vencen</strong> y no tenés límite diario de comentarios ni recomendaciones.</p></div>`;

                                                if (sorteosActivos.length === 1) {
                                                    const s = sorteosActivos[0];
                                                    html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-ticket-alt"></i></div><p>Tenés acceso a <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window._buscadorAbrirPremioDesdeResumen(${s.id}, 'premium');">${s.name || 'un sorteo exclusivo'}</a>, que un usuario FREE no puede acceder.</p></div>`;
                                                } else if (sorteosActivos.length > 1) {
                                                    const links = sorteosActivos
                                                        .map(s => `<a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window._buscadorAbrirPremioDesdeResumen(${s.id}, 'premium');">${s.name || 'un sorteo'}</a>`)
                                                        .join(', ');
                                                    html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-ticket-alt"></i></div><p>Tenés acceso a ${sorteosActivos.length} sorteos exclusivos que un usuario FREE no puede ver: ${links}.</p></div>`;
                                                }

                                                html += `</div>`;
                                                cont.innerHTML = html;
                                    } catch (e) {
                                        cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos calcular esto. Intentá de nuevo.</div>';
                                    }
                                };

                            // ==============================================
                            // NIVEL 3 — ¿Cuánto me falta para el próximo premio?
                            // Lista completa (no solo el más barato) de todo lo que todavía no
                            // alcanzás, ordenado del más cerca al más lejos, cada uno linkeado
                            // a su modal real.
                            // ==============================================
                            window._buscadorAbrirProximoPremio = async function() {
                                window._buscadorOcultarNivel3MiActividad();
                                document.getElementById('buscadorNivel2MiActividad').style.display = 'none';
                                document.getElementById('buscadorNivel3ProximoPremio').style.display = 'block';
                                document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-alto');

                                const nombreProximoPremio = _buscadorPrimerNombre();
                                window._buscadorSetBurbuja(nombreProximoPremio
                                    ? `Te cuento qué premios tenés a tu alcance este mes, ${nombreProximoPremio}, y cuánto te falta para cada uno.`
                                    : 'Te cuento qué premios tenés a tu alcance este mes y cuánto te falta para cada uno.');

                                const cont = document.getElementById('buscadorProximoPremioContenido');
                                cont.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Calculando...</div>';

                                try {
                                    const token = localStorage.getItem('token');
                                    const [resResumen, resFree] = await Promise.all([
                                        fetch(`${CONFIG.API_URL}/users/me/points/resumen`, { headers: { 'Authorization': `Bearer ${token}` } }),
                                        fetch(`${CONFIG.API_URL}/rewards/all`, { headers: { 'Authorization': `Bearer ${token}` } })
                                    ]);
                                    if (!resResumen.ok) throw new Error();
                                    const resumen = await resResumen.json();
                                    const premiosFree = (resFree.ok ? await resFree.json() : []).map(p => ({ ...p, _origen: 'free' }));

                                    let premiosPremium = [];
                                    if (resumen.premium) {
                                        const resPremium = await fetch(`${CONFIG.API_URL}/premium/rewards`, { headers: { 'Authorization': `Bearer ${token}` } });
                                        if (resPremium.ok) premiosPremium = (await resPremium.json()).map(p => ({ ...p, _origen: 'premium' }));
                                    }

                                    const todosLosPremios = [...premiosFree, ...premiosPremium];

                                    // Solo vigentes (con stock, sin vencer — y si es sorteo, todavía
                                    // no ejecutado) y que todavía NO alcanzás.
                                    const pendientes = todosLosPremios
                                        .filter(p => {
                                            const vigente = p.hasStock && !p.isExpired && (p.type !== 'SORTEO' || p.drawExecuted !== true);
                                            return vigente && !p.canRedeem;
                                        })
                                        .sort((a, b) => a.pointsRequired - b.pointsRequired);

                                    if (pendientes.length === 0) {
                                        cont.innerHTML = `<div class="buscador-resumen-card">
                                                                                        <p><i class="fas fa-party-horn" style="color:#2e7d32;"></i> ¡Ya te alcanzan los puntos para todos los premios vigentes! Andá a <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window.cerrarBuscadorAsistido(); window.location.hash='club-beneficios';">Club de Beneficios</a> y elegí el tuyo.</p>
                                        </div>`;
                                        return;
                                    }

                                   const nombrePremio = (p) => p.name || 'un premio';

                                   // El más cercano (el primero, ya viene ordenado ascendente) es el
                                   // stat protagonista (cuenta como el 1er ítem) — hasta 2 tarjetas
                                   // más debajo (2do y 3er ítem). Si sobran más, en vez de seguir
                                   // agregando tarjetas (y desbordar el modal en mobile), el lugar
                                   // del 4to ítem lo ocupa una leyenda invitando a Club de Beneficios.
                                   const [masCercano, ...resto] = pendientes;
                                   const faltanCercano = masCercano.pointsRequired - resumen.availablePoints;
                                   const restoVisible = resto.slice(0, 2);
                                   const hayMasPremios = resto.length > 2;

                                                                           let html = `
                                                                               <div class="buscador-stat-hero">
                                                                                   <div class="num rojo">${faltanCercano}</div>
                                                                                   <div class="lbl">Pts para <a href="#" class="buscador-premio-link" style="text-transform:none;font-size:0.85rem;font-weight:600;" onclick="event.preventDefault(); window._buscadorAbrirPremioDesdeResumen(${masCercano.id}, '${masCercano._origen}');">${nombrePremio(masCercano)}</a></div>
                                                                               </div>`;

                                                                              if (restoVisible.length > 0 || hayMasPremios || !resumen.premium) {
                                                                                  html += `<div class="buscador-tarjetas">`;
                                                                                  html += restoVisible.map(p => {
                                                                                      const faltan = p.pointsRequired - resumen.availablePoints;
                                                                                      return `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-hourglass-half"></i></div><p>Te faltan <strong>${faltan} pts</strong> para <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window._buscadorAbrirPremioDesdeResumen(${p.id}, '${p._origen}');">${nombrePremio(p)}</a>.</p></div>`;
                                                                                  }).join('');
                                                                                  if (hayMasPremios) {
                                                                                      html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-gift"></i></div><p>Mirá en <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window.cerrarBuscadorAsistido(); window.location.hash='club-beneficios';">Club de Beneficios</a> todo lo que te podés llevar.</p></div>`;
                                                                                  }
                                                                                  // Mismo formato que las tarjetas de arriba — ya no es un
                                                                                  // banner aparte, es un ítem más de la lista.
                                                                                 if (!resumen.premium) {
                                                                                     html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-star"></i></div><p>Con <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window.cerrarBuscadorAsistido(); window.location.hash='mi-cuenta'; setTimeout(() => { if (typeof window.abrirDetallePlan === 'function') window.abrirDetallePlan(); }, 400);">Premium</a> tus puntos valen el doble y no tenés límite diario.</p></div>`;
                                                                                 }
                                                                                  html += `</div>`;
                                                                              }

                                                                                   cont.innerHTML = html;
                                } catch (e) {
                                    cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos calcular esto. Intentá de nuevo.</div>';
                                }
                            };

                            window._buscadorVolverNivel2MiActividad = function() {
                                window._buscadorOcultarNivel3MiActividad();
                                document.getElementById('buscadorNivel2MiActividad').style.display = 'block';
                                // La lista de 4 opciones también necesita el modal alto
                                // (se sumó hace poco), así que ya no hay que sacarle la
                                // clase acá — solo se saca al volver del todo a Nivel 1.
                            };

                        // Las 4 pantallas de Nivel 3 de "Mi actividad" no se ocultaban entre
                        // sí al abrir una nueva — solo escondían el menú de Nivel 2. Si
                        // navegabas de una a otra, quedaban todas visibles apiladas.
                        window._buscadorOcultarNivel3MiActividad = function() {
                            ['buscadorNivel3Aprovechar', 'buscadorNivel3ProximoPremio', 'buscadorNivel3ValePremium', 'buscadorNivel3ReforzarPremium', 'buscadorNivel3Insignias'].forEach(id => {
                                const el = document.getElementById(id);
                                if (el) el.style.display = 'none';
                            });
                        };

                        // ==============================================
                        // NIVEL 3 — ¿Qué puedo aprovechar este mes?
                        // Cruza el resumen de puntos (endpoint nuevo) con el catálogo de
                        // premios — no es un carrusel de resultados, es una respuesta
                        // textual que combina varios datos que hoy nadie arma junta.
                        // ==============================================
                        // Mismo mecanismo que abrirPremioDesdeCarrusel (novedades.js): el
                        // modal de premio depende de window._clubFreeCache/_clubPremiumCache,
                        // que solo existen una vez que el módulo Club de Beneficios cargó su
                        // catálogo real — acá se navega ahí primero y se espera.
                        window._buscadorAbrirPremioDesdeResumen = function(rewardId, origen) {
                            window.cerrarBuscadorAsistido();
                            window.location.hash = 'club-beneficios';
                            const esPremium = origen === 'premium';

                            let tabPremiumForzada = false;
                            let intentos = 0;
                            const esperar = setInterval(() => {
                                intentos++;

                                if (esPremium && !tabPremiumForzada && typeof window.cambiarTabClubBeneficios === 'function') {
                                    const btnPremium = document.getElementById('clubTabPremium');
                                    if (btnPremium) {
                                        tabPremiumForzada = true;
                                        window.cambiarTabClubBeneficios('premium', btnPremium);
                                    }
                                }

                                const cache = esPremium ? window._clubPremiumCache : window._clubFreeCache;
                                const listo = typeof window._abrirModalPremioClub === 'function' && Array.isArray(cache) && cache.length > 0;

                                if (listo) {
                                    clearInterval(esperar);
                                    const p = cache.find(x => x.id === rewardId);
                                    if (p) window._abrirModalPremioClub(rewardId, origen);
                                } else if (intentos > 25) {
                                    clearInterval(esperar);
                                }
                            }, 200);
                        };

                            window._buscadorAbrirAprovechar = async function() {
                                window._buscadorOcultarNivel3MiActividad();
                                document.getElementById('buscadorNivel2MiActividad').style.display = 'none';
                                document.getElementById('buscadorNivel3Aprovechar').style.display = 'block';

                            const nombreAprovechar = _buscadorPrimerNombre();
                            window._buscadorSetBurbuja(nombreAprovechar
                                ? `Te muestro tu resumen del mes, ${nombreAprovechar}: puntos, acumulados y cupos.`
                                : 'Te muestro tu resumen del mes: puntos, acumulados y cupos.');

                            const cont = document.getElementById('buscadorAprovecharContenido');
                            cont.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Calculando...</div>';

                            try {
                                const token = localStorage.getItem('token');
                                const [resResumen, resFree] = await Promise.all([
                                    fetch(`${CONFIG.API_URL}/users/me/points/resumen`, { headers: { 'Authorization': `Bearer ${token}` } }),
                                    fetch(`${CONFIG.API_URL}/rewards/all`, { headers: { 'Authorization': `Bearer ${token}` } })
                                ]);
                                if (!resResumen.ok) throw new Error();
                                const resumen = await resResumen.json();
                                const premiosFree = resFree.ok ? await resFree.json() : [];

                                let premiosPremium = [];
                                if (resumen.premium) {
                                    const resPremium = await fetch(`${CONFIG.API_URL}/premium/rewards`, { headers: { 'Authorization': `Bearer ${token}` } });
                                    if (resPremium.ok) premiosPremium = await resPremium.json();
                                }

                                        // Solo premios vigentes (con stock y sin vencer) — canRedeem ya
                                        // viene calculado por el backend (RewardDto), no hace falta
                                        // rearmar esa lógica acá.
                                        const disponibles = premiosFree.filter(p => p.hasStock && !p.isExpired);

                                        // El más caro que YA podés pagar — canRedeem ya contempla
                                        // disponibilidad + si te alcanzan los puntos.
                                        const alAlcance = disponibles
                                            .filter(p => p.canRedeem)
                                            .sort((a, b) => b.pointsRequired - a.pointsRequired)[0];

                                        // El más barato que todavía NO alcanza — "te falta poco para este".
                                        const masCercano = disponibles
                                            .filter(p => !p.canRedeem)
                                            .sort((a, b) => a.pointsRequired - b.pointsRequired)[0];

                                                // Mismo criterio que usa Club de Beneficios (_clubEstaResueltoEspecial):
                                                // un sorteo está resuelto cuando drawExecuted es true, no por stock.
                                                const sorteosActivos = premiosPremium.filter(p => p.type === 'SORTEO' && p.drawExecuted !== true).length;

                                        const nombrePremio = (p) => p.name || 'un premio';

                                        // Fecha del próximo 1° del mes, en formato dd/mm/aaaa.
                                        const hoy = new Date();
                                        const proximoPrimero = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
                                        const fechaLiberacion = proximoPrimero.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

                                        let html = `
                                            <div class="buscador-stat-hero">
                                                <div class="num">${resumen.availablePoints}</div>
                                                <div class="lbl">Puntos disponibles hoy</div>
                                            </div>
                                            <div class="buscador-tarjetas">`;
                                        if (resumen.accumulatedPoints > 0) {
                                            // El tope mensual FREE limita cuánto se libera realmente —
                                            // mostrar accumulatedPoints "a secas" acá mentía cuando ya
                                            // superaste el tope (mismo dato que ya calcula bien la
                                            // pantalla de "¿Vale la pena Premium?").
                                            const superoTope = resumen.monthlyCap != null && resumen.accumulatedPoints > resumen.monthlyCap;
                                            const aLiberar = superoTope ? resumen.monthlyCap : resumen.accumulatedPoints;

                                            html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-calendar-check"></i></div><p>El <strong>${fechaLiberacion}</strong> vas a cobrar los <strong>${aLiberar} pts</strong> acumulados${superoTope ? ` (tocaste el tope mensual de ${resumen.monthlyCap})` : ''}.${superoTope ? ` Con <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window.cerrarBuscadorAsistido(); window.location.hash='mi-cuenta'; setTimeout(() => { if (typeof window.abrirDetallePlan === 'function') window.abrirDetallePlan(); }, 400);">Premium</a> hubieras cobrado los ${resumen.accumulatedPoints} pts completos.` : ''}</p></div>`;
                                        }

                                      if (alAlcance) {
                                          html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono verde"><i class="fas fa-check"></i></div><p>Ya podés canjear <a href="#" class="buscador-premio-link" onclick="event.preventDefault(); window._buscadorAbrirPremioDesdeResumen(${alAlcance.id}, 'free');">${nombrePremio(alAlcance)}</a> (${alAlcance.pointsRequired} pts).</p></div>`;
                                      }
                                       if (!alAlcance && !masCercano) {
                                           html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-info-circle"></i></div><p>No hay premios activos con costo en puntos ahora mismo.</p></div>`;
                                       }

                                if (!resumen.premium) {
                                    const comentariosRestantes = resumen.dailyCommentsLimit - resumen.dailyCommentsUsed;
                                    const recomendacionesRestantes = resumen.dailyRecommendationsLimit - resumen.dailyRecommendationsUsed;

                                    let mensajeCupo = null;
                                    if (resumen.dailyCommentsUsed === 0 && resumen.dailyRecommendationsUsed === 0) {
                                        // Sin actividad hoy — no se muestra ninguna tarjeta acá, para no
                                        // sobrecargar la pantalla con un aviso de "no hiciste nada".
                                    } else if (comentariosRestantes <= 0 && recomendacionesRestantes <= 0) {
                                        mensajeCupo = 'Ya usaste todos tus comentarios y recomendaciones con puntos de hoy — mañana se renueva el cupo.';
                                    } else {
                                        const partes = [];
                                        if (comentariosRestantes > 0) partes.push(`${comentariosRestantes} comentario${comentariosRestantes > 1 ? 's' : ''} con puntos`);
                                        if (recomendacionesRestantes > 0) partes.push(`${recomendacionesRestantes} recomendación${recomendacionesRestantes > 1 ? 'es' : ''} con puntos`);
                                        mensajeCupo = `Todavía te quedan ${partes.join(' y ')} para hoy — aprovechalos.`;
                                    }

                                    if (mensajeCupo) {
                                        html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono gris"><i class="fas fa-comment"></i></div><p>${mensajeCupo}</p></div>`;
                                    }
                                    }
                                    if (resumen.premium && sorteosActivos > 0) {
                                        html += `<div class="buscador-tarjeta"><div class="buscador-tarjeta-icono rojo"><i class="fas fa-ticket-alt"></i></div><p>Tenés <strong>${sorteosActivos} sorteo${sorteosActivos > 1 ? 's' : ''} exclusivo${sorteosActivos > 1 ? 's' : ''}</strong> activo${sorteosActivos > 1 ? 's' : ''} para vos.</p></div>`;
                                    }

                                                                       html += `</div>`;

                                                                   cont.innerHTML = html;
                            } catch (e) {
                                cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos calcular tu resumen. Intentá de nuevo.</div>';
                            }
                        };

                    // ==============================================
                    // NIVEL 3 — Dónde/cuándo verla
                    // ==============================================
                    // La lista fija de 4 plataformas se reemplazó por la dinámica
                    // completa (ver _buscadorMostrarPlataformas) — ya no hace falta
                    // mantener IDs a mano acá.

                    window._buscadorDondeVerCriterio = null; // 'donde_ver_titulo' | 'donde_ver_plataforma'
                    window._buscadorDondeVerPlataformaElegida = null; // { id, nombre }

                    window._buscadorAbrirDondeVerTipo = function(criterio) {
                        window._buscadorDondeVerCriterio = criterio;
                        document.getElementById('buscadorNivel2DondeVer').style.display = 'none';
                        document.getElementById('buscadorDondeVerPlataforma').style.display = 'none';
                        document.getElementById('buscadorDondeVerTitulo').style.display = 'none';
                        document.getElementById('buscadorDondeVerTipo').style.display = 'block';

                        const nombreDondeVer = _buscadorPrimerNombre();
                        const mensaje = criterio === 'donde_ver_titulo'
                            ? (nombreDondeVer ? `Decime si es película o serie, ${nombreDondeVer}, y te muestro en qué plataformas está.` : 'Decime si es película o serie y te muestro en qué plataformas está.')
                            : (nombreDondeVer ? `Decime si es película o serie, ${nombreDondeVer}, y vemos qué hay en cada plataforma.` : 'Decime si es película o serie y vemos qué hay en cada plataforma.');
                        window._buscadorSetBurbuja(mensaje);
                    };

                        window._buscadorVolverANivel2DondeVer = function() {
                            ['buscadorDondeVerTipo', 'buscadorDondeVerTitulo', 'buscadorDondeVerPlataforma'].forEach(id => {
                                document.getElementById(id).style.display = 'none';
                            });
                            document.getElementById('buscadorNivel2DondeVer').style.display = 'block';
                            document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-ancho');
                        };

                    window._buscadorDondeVerSetTipo = function(tipo) {
                        window._buscadorTipoContenido = tipo;
                        document.getElementById('buscadorDondeVerTipo').style.display = 'none';

                        if (window._buscadorDondeVerCriterio === 'donde_ver_titulo') {
                            document.getElementById('buscadorDondeVerTitulo').style.display = 'block';
                            document.getElementById('buscadorDondeVerTituloSubtitulo').textContent =
                                tipo === 'pelicula' ? 'Escribí el título de la película' : 'Escribí el título de la serie';

                            const nombreDondeVerTitulo = _buscadorPrimerNombre();
                            const loQueEs = tipo === 'pelicula' ? 'esa película' : 'esa serie';
                            window._buscadorSetBurbuja(nombreDondeVerTitulo
                                ? `Escribí el título, ${nombreDondeVerTitulo}, y te muestro en qué plataformas está ${loQueEs}.`
                                : `Escribí el título y te muestro en qué plataformas está ${loQueEs}.`);

                            const input = document.getElementById('buscadorInputDondeVer');
                            input.value = '';
                            document.getElementById('buscadorResultadosDondeVer').style.display = 'none';
                            window._buscadorInicializarPredictorDondeVer();
                            input.focus();
                        } else {
                            window._buscadorMostrarPlataformas();
                        }
                    };

                    // Opción A: predictor de título → abre el panel de disponibilidad
                    // directo (abrirDondeVerla / abrirDondeVerlaSerie ya existen y ya
                    // contemplan abrirse sin evento de click — centran el panel solo).
                    window._buscadorInicializarPredictorDondeVer = function() {
                        const input = document.getElementById('buscadorInputDondeVer');
                        const resultados = document.getElementById('buscadorResultadosDondeVer');
                        if (!input || input.dataset.predictorInit) return;
                        input.dataset.predictorInit = '1';

                        let timeoutId = null;

                        input.addEventListener('input', function() {
                            clearTimeout(timeoutId);
                            const query = this.value.trim();

                            if (query.length < 2) {
                                resultados.style.display = 'none';
                                return;
                            }

                            timeoutId = setTimeout(async () => {
                                try {
                                    const token = localStorage.getItem('token');
                                    const base = window._buscadorTipoContenido === 'serie' ? 'series' : 'movies';
                                    const res = await fetch(`${CONFIG.API_URL}/${base}/search?query=${encodeURIComponent(query)}`, {
                                        headers: { 'Authorization': `Bearer ${token}` }
                                    });
                                    if (!res.ok) return;
                                    const data = await res.json();
                                    const items = (data.results || []).slice(0, 6);

                                    if (items.length === 0) {
                                        resultados.innerHTML = '<div class="buscador-predictor-vacio">No encontramos nada con ese título</div>';
                                        resultados.style.display = 'block';
                                        return;
                                    }

                                    resultados.innerHTML = items.map(item => {
                                        const titulo = item.title || item.name || 'Sin título';
                                        const fecha = item.release_date || item.first_air_date || '';
                                        const anio = fecha ? fecha.substring(0, 4) : '';
                                        const poster = item.poster_path
                                            ? `<img src="https://image.tmdb.org/t/p/w92${item.poster_path}" alt="${titulo}">`
                                            : `<div class="buscador-predictor-poster-vacio"><i class="fas fa-film"></i></div>`;
                                        return `
                                        <div class="buscador-predictor-item" data-id="${item.id}">
                                            ${poster}
                                            <div>
                                                <strong>${titulo}</strong>
                                                ${anio ? `<span>${anio}</span>` : ''}
                                            </div>
                                        </div>`;
                                    }).join('');

                                    resultados.style.display = 'block';

                                    resultados.querySelectorAll('.buscador-predictor-item').forEach(el => {
                                        el.addEventListener('click', function() {
                                            const id = this.dataset.id;
                                            window.cerrarBuscadorAsistido();
                                            if (window._buscadorTipoContenido === 'serie') {
                                                window.abrirDondeVerlaSerie(id);
                                            } else {
                                                window.abrirDondeVerla(id);
                                            }
                                        });
                                    });

                                } catch (e) {}
                            }, 400);
                        });
                    };

                    // Opción B: elegir plataforma
                    // Lista dinámica completa — nada hardcodeado. Se pide la
                    // lista real de TMDb (películas o series, según lo que se
                    // esté buscando), se sacan los "canales" (Amazon Channel,
                    // Apple TV Channel — son add-ons, no plataformas en sí) y
                    // se ordena por display_priority (relevancia real de TMDb).
                    window._buscadorMostrarPlataformas = async function() {
                        document.getElementById('buscadorDondeVerPlataforma').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-ancho');

                        const nombrePlataformas = _buscadorPrimerNombre();
                        const queTiene = window._buscadorTipoContenido === 'serie' ? 'series' : 'películas';
                        window._buscadorSetBurbuja(nombrePlataformas
                            ? `Elegí la plataforma, ${nombrePlataformas}, y te muestro qué ${queTiene} tiene.`
                            : `Elegí la plataforma y te muestro qué ${queTiene} tiene.`);

                        const grid = document.getElementById('buscadorPlataformasGrid');
                        grid.className = 'buscador-plataformas-grid';
                        grid.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Cargando...</span>
                            </div>
                        `;

                        try {
                            const token = localStorage.getItem('token');
                            const base = window._buscadorTipoContenido === 'serie' ? 'series' : 'movies';
                            const res = await fetch(`${CONFIG.API_URL}/${base}/watch-providers/list`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error();
                            const data = await res.json();

                            const plataformas = (data.results || [])
                                .filter(p => !/channel/i.test(p.provider_name || ''))
                                .sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999));

                            if (plataformas.length === 0) {
                                grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las plataformas.</div>';
                                return;
                            }

                                                        grid.innerHTML = plataformas.map(p => `
                                                            <button class="buscador-plataforma-btn" onclick="window._buscadorBuscarPorPlataforma(${p.provider_id}, '${(p.provider_name || '').replace(/'/g, "\\'")}')" title="${p.provider_name}">
                                                                ${p.logo_path
                                                                    ? `<img src="https://image.tmdb.org/t/p/original${p.logo_path}" alt="${p.provider_name}">`
                                                                    : `<div class="buscador-plataforma-sinlogo"><i class="fas fa-tv"></i></div>`}
                                                            </button>
                                                        `).join('');

                                                        window._buscadorInicializarDotsPlataformas();
                                                    } catch (e) {
                                                        grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las plataformas. Intentá de nuevo.</div>';
                                                    }
                                                };

                                                // Dots del carrusel de plataformas — solo tienen sentido en
                                                // mobile (donde el grid pagina por tandas con scroll-snap);
                                                // en desktop el grid usa flex-wrap normal, sin páginas.
                                                window._buscadorInicializarDotsPlataformas = function() {
                                                    const dotsCont = document.getElementById('buscadorPlataformasDots');
                                                    const grid = document.getElementById('buscadorPlataformasGrid');
                                                    dotsCont.innerHTML = '';

                                                    if (window.innerWidth > 768) return;

                                                    requestAnimationFrame(() => {
                                                        const totalPaginas = Math.round(grid.scrollWidth / grid.clientWidth);
                                                        if (totalPaginas <= 1) return;

                                                        dotsCont.innerHTML = Array.from({ length: totalPaginas }, (_, i) =>
                                                            `<span class="buscador-dot${i === 0 ? ' activo' : ''}" data-pagina="${i}"></span>`
                                                        ).join('');

                                                        dotsCont.querySelectorAll('.buscador-dot').forEach(dot => {
                                                            dot.addEventListener('click', () => {
                                                                grid.scrollTo({ left: Number(dot.dataset.pagina) * grid.clientWidth, behavior: 'smooth' });
                                                            });
                                                        });

                                                        grid.addEventListener('scroll', () => {
                                                            const paginaActual = Math.round(grid.scrollLeft / grid.clientWidth);
                                                            dotsCont.querySelectorAll('.buscador-dot').forEach((dot, i) => {
                                                                dot.classList.toggle('activo', i === paginaActual);
                                                            });
                                                        }, { passive: true });
                                                    });
                                                };

                    window._buscadorBuscarPorPlataforma = function(plataformaId, nombre) {
                        window.cerrarBuscadorAsistido();
                        if (window._buscadorTipoContenido === 'serie') {
                            if (window._tabActivo !== 'series') {
                                window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
                            }
                            window._buscadorEjecutarPlataformaSerie(plataformaId, nombre);
                        } else {
                            if (window._tabActivo !== 'peliculas') {
                                window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                            }
                            window._buscadorEjecutarPlataformaPelicula(plataformaId, nombre);
                        }
                    };

                    window._buscadorEjecutarPlataformaPelicula = async function(plataformaId, nombre, pagina = 1, append = false) {
                        if (window.estadoPaginacion.cargando) return;
                        window.estadoPaginacion.cargando = true;
                        window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarPlataformaPelicula(plataformaId, nombre, p, true);

                        const track = document.getElementById('filaTrack-busqueda');
                        if (!append) {
                            window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', `En ${nombre}`);
                            window._filaBusqueda.peliculas = [];
                            if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                        }

                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/movies/search?withWatchProviders=${plataformaId}&page=${pagina}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error(`Error ${res.status}`);
                            const data = await res.json();

                            window.estadoPaginacion.paginaActual = pagina;
                            window.estadoPaginacion.totalPaginas = data.total_pages;
                            window.estadoPaginacion.totalResultados = data.total_results;

                           if (!data.results || data.results.length === 0) {
                               if (!append) window._buscadorMostrarToast(`No encontramos películas en ${nombre}.`);
                           } else if (append) {
                               window._filaBusqueda.peliculas = window._filaBusqueda.peliculas.concat(data.results);
                               await appendCardsFila(window._filaBusqueda, data.results);
                               if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                           } else {
                               window._filaBusqueda.peliculas = data.results;
                               await renderCardsFila(window._filaBusqueda);
                               limpiarModalesDuplicados();
                               if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                           }
                           if (!append) window._buscadorScrollearAResultados('fila-busqueda');

                           window.estadoPaginacion.cargando = false;
                           const cantidadEnPantalla = track ? track.children.length : 0;
                           const hayMasPaginas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
                           if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                               await window._buscadorEjecutarPlataformaPelicula(plataformaId, nombre, pagina + 1, true);
                           }
                       } catch (error) {
                           if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                       } finally {
                           window.estadoPaginacion.cargando = false;
                       }
                   };

                   window._buscadorEjecutarPlataformaSerie = async function(plataformaId, nombre, pagina = 1, append = false) {
                        if (window.estadoPaginacionSerie.cargando) return;
                        window.estadoPaginacionSerie.cargando = true;
                        window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarPlataformaSerie(plataformaId, nombre, p, true);

                        const track = document.getElementById('filaSerieTrack-busqueda-serie');
                        if (!append) {
                            window._buscadorMostrarFilaResultadosDebajo('fila-busqueda-serie', `En ${nombre}`);
                            window._filaBusquedaSerie.series = [];
                            if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                        }

                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/series/search?withWatchProviders=${plataformaId}&page=${pagina}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error(`Error ${res.status}`);
                            const data = await res.json();

                            window.estadoPaginacionSerie.paginaActual = pagina;
                            window.estadoPaginacionSerie.totalPaginas = data.total_pages;
                            window.estadoPaginacionSerie.totalResultados = data.total_results;

                            if (!data.results || data.results.length === 0) {
                                if (!append) window._buscadorMostrarToast(`No encontramos series en ${nombre}.`);
                            } else if (append) {
                                window._filaBusquedaSerie.series = window._filaBusquedaSerie.series.concat(data.results);
                                await appendCardsFilaSerie(window._filaBusquedaSerie, data.results);
                                if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                            } else {
                                window._filaBusquedaSerie.series = data.results;
                                await renderCardsFilaSerie(window._filaBusquedaSerie);
                                if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                            }
                            if (!append) window._buscadorScrollearAResultados('fila-busqueda-serie');

                            window.estadoPaginacionSerie.cargando = false;
                            const cantidadEnPantalla = track ? track.children.length : 0;
                            const hayMasPaginas = window.estadoPaginacionSerie.paginaActual < window.estadoPaginacionSerie.totalPaginas;
                            if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                                await window._buscadorEjecutarPlataformaSerie(plataformaId, nombre, pagina + 1, true);
                            }
                        } catch (error) {
                            if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                        } finally {
                            window.estadoPaginacionSerie.cargando = false;
                        }
                    };

                    // "Próximos estrenos" — ya existe como fila fija del feed, mismo
                    // mecanismo que género (no arma ningún fetch propio).
                    window._buscadorProximosEstrenos = function() {
                        window.cerrarBuscadorAsistido();
                        if (window._tabActivo !== 'peliculas') {
                            window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                        }
                        const btn = document.querySelector(`#ordenarPills .pill-orden[data-key="proximamente"]`);
                        window.priorizarFilaGenero('proximamente', btn);
                    };

                // ==============================================
                // NIVEL 3 — Trabajaron juntos (cruce de dos filmografías).
                // No necesita ningún endpoint nuevo: reusa el mismo predictor de
                // personas y /movies/person/{id}/credits que ya usa abrirActorModal
                // — el cruce se hace en el frontend, comparando los dos listados de
                // películas por id.
                // ==============================================
                window._buscadorCrucePersona1 = null; // { id, nombre }

                window._buscadorAbrirNivel3Cruce1 = function() {
                    document.getElementById('buscadorNivel2Persona').style.display = 'none';
                    document.getElementById('buscadorNivel3Cruce1').style.display = 'block';
                    window._buscadorCrucePersona1 = null;

                    const nombreCruce = _buscadorPrimerNombre();
                    window._buscadorSetBurbuja(nombreCruce
                        ? `Elegí la primera persona, ${nombreCruce}, y después buscamos con quién trabajó.`
                        : 'Elegí la primera persona y después buscamos con quién trabajó.');

                    const input = document.getElementById('buscadorInputCruce1');
                    input.value = '';
                    document.getElementById('buscadorResultadosCruce1').style.display = 'none';
                    window._buscadorInicializarPredictorPersonaGenerico('buscadorInputCruce1', 'buscadorResultadosCruce1',
                        (id, nombre) => {
                            window._buscadorCrucePersona1 = { id, nombre };
                            window._buscadorAbrirNivel3Cruce2();
                        });
                    input.focus();
                };

                window._buscadorAbrirNivel3Cruce2 = function() {
                    document.getElementById('buscadorNivel3Cruce1').style.display = 'none';
                    document.getElementById('buscadorNivel3Cruce2').style.display = 'block';
                    document.getElementById('buscadorNivel3Cruce2Subtitulo').textContent =
                        `${window._buscadorCrucePersona1.nombre} trabajó con...`;

                    const input = document.getElementById('buscadorInputCruce2');
                    input.value = '';
                    document.getElementById('buscadorResultadosCruce2').style.display = 'none';
                    window._buscadorInicializarPredictorPersonaGenerico('buscadorInputCruce2', 'buscadorResultadosCruce2',
                        (id, nombre) => {
                            window._buscadorBuscarPeliculasEnComun(
                                window._buscadorCrucePersona1.id, window._buscadorCrucePersona1.nombre,
                                id, nombre
                            );
                        });
                    input.focus();
                };

                window._buscadorVolverACruce1 = function() {
                    document.getElementById('buscadorNivel3Cruce2').style.display = 'none';
                    document.getElementById('buscadorNivel3Cruce1').style.display = 'block';
                };

                // Predictor de personas genérico y reusable — recibe los IDs de los
                // elementos y un callback(id, nombre) al elegir, en vez de tener el
                // destino fijo como window._buscadorInicializarPredictorPersona (que
                // siempre abre abrirActorModal). Esta versión es la que debería haber
                // usado esa también, pero se deja aparte para no arriesgar romperla.
                window._buscadorInicializarPredictorPersonaGenerico = function(inputId, resultadosId, onSeleccionar) {
                    const input = document.getElementById(inputId);
                    const resultados = document.getElementById(resultadosId);
                    if (!input || input.dataset.predictorInit) return;
                    input.dataset.predictorInit = '1';

                    let timeoutId = null;

                    input.addEventListener('input', function() {
                        clearTimeout(timeoutId);
                        const query = this.value.trim();

                        if (query.length < 2) {
                            resultados.style.display = 'none';
                            return;
                        }

                        timeoutId = setTimeout(async () => {
                            try {
                                const token = localStorage.getItem('token');
                                const res = await fetch(`${CONFIG.API_URL}/movies/people/search?query=${encodeURIComponent(query)}`, {
                                    headers: { 'Authorization': `Bearer ${token}` }
                                });
                                if (!res.ok) return;
                                const data = await res.json();
                                const items = (data.results || []).slice(0, 6);

                                if (items.length === 0) {
                                    resultados.innerHTML = '<div class="buscador-predictor-vacio">No encontramos a nadie con ese nombre</div>';
                                    resultados.style.display = 'block';
                                    return;
                                }

                                resultados.innerHTML = items.map(item => {
                                    const foto = item.profile_path
                                        ? `<img src="https://image.tmdb.org/t/p/w92${item.profile_path}" alt="${item.name}">`
                                        : `<div class="buscador-predictor-poster-vacio"><i class="fas fa-user"></i></div>`;
                                    const conocidoPor = (item.known_for || [])
                                        .map(k => k.title || k.name)
                                        .filter(Boolean)
                                        .slice(0, 2)
                                        .join(', ');
                                    return `
                                    <div class="buscador-predictor-item" data-id="${item.id}" data-nombre="${item.name.replace(/"/g, '&quot;')}">
                                        ${foto}
                                        <div>
                                            <strong>${item.name}</strong>
                                            ${conocidoPor ? `<span>${conocidoPor}</span>` : ''}
                                        </div>
                                    </div>`;
                                }).join('');

                                resultados.style.display = 'block';

                                resultados.querySelectorAll('.buscador-predictor-item').forEach(el => {
                                    el.addEventListener('click', function() {
                                        onSeleccionar(this.dataset.id, this.dataset.nombre);
                                    });
                                });

                            } catch (e) {}
                        }, 400);
                    });
                };

                window._buscadorBuscarPeliculasEnComun = async function(id1, nombre1, id2, nombre2) {
                    window.cerrarBuscadorAsistido();
                    if (window._tabActivo !== 'peliculas') {
                        window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                    }

                    try {
                        const token = localStorage.getItem('token');
                        const [res1, res2] = await Promise.all([
                            fetch(`${CONFIG.API_URL}/movies/person/${id1}/credits`, { headers: { 'Authorization': `Bearer ${token}` } }),
                            fetch(`${CONFIG.API_URL}/movies/person/${id2}/credits`, { headers: { 'Authorization': `Bearer ${token}` } })
                        ]);
                        const cred1 = res1.ok ? await res1.json() : {};
                        const cred2 = res2.ok ? await res2.json() : {};

                        const cast1 = cred1.cast || [];
                        const cast2 = cred2.cast || [];
                        const idsEnCast2 = new Set(cast2.map(p => p.id));

                        // Se excluyen los documentales (género 99) — ahí suelen
                        // aparecer como "ellos mismos" en retrospectivas o especiales
                        // sobre algo que hicieron juntos hace tiempo (ej. "Reflections
                        // on Titanic"), no como una colaboración actoral real.
                        const enComun = cast1
                            .filter(p => idsEnCast2.has(p.id) && p.poster_path && !(p.genre_ids || []).includes(99))
                            .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));

                                if (enComun.length === 0) {
                                    // Sin resultados: NO se activa mostrarVistaResultados() — el
                                    // feed normal (destacadas, trivia, filas de género) se queda
                                    // exactamente como estaba. Solo un aviso breve, sin tapar nada.
                                    // Si la fila estaba visible de una búsqueda anterior exitosa,
                                    // se oculta acá también — si no, queda colgado el título y
                                    // las tarjetas de esa búsqueda previa, dando la sensación de
                                    // que "algo se insertó" para esta búsqueda vacía.
                                    const filaPrevia = document.getElementById('fila-busqueda');
                                    if (filaPrevia) filaPrevia.style.display = 'none';

                                    window._buscadorMostrarToast(
                                        `<i class="fas fa-user-friends" style="margin-right:0.5rem;"></i>${nombre1} y ${nombre2} todavía no compartieron ninguna película.`
                                    );
                                    return;
                                }

                                // A diferencia de año/característica, acá NO se oculta nada del
                                // feed (destacadas, trivia, voto relámpago, filas de género
                                // siguen visibles) — mismo espíritu que género, que tampoco tapa
                                // nada. La fila de resultados se reposiciona como lo último de
                                // la página y se muestra ahí debajo, en vez de reemplazar todo.
                                // /movies/person/{id}/credits devuelve una versión liviana de
                                // cada película (sin "overview") — generarTarjetasHTML descarta
                                // en silencio cualquier película sin sinopsis, así que sin esto
                                // la fila queda vacía aunque enComun sí tenga coincidencias reales.
                                const enComunConSinopsis = enComun.map(p => ({
                                    ...p,
                                    overview: p.overview && p.overview.trim() !== '' ? p.overview : 'Sin sinopsis disponible.'
                                }));

                                window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', `${nombre1} + ${nombre2}`);
                                window._filaBusqueda.peliculas = enComunConSinopsis;
                                const track = document.getElementById('filaTrack-busqueda');
                                if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                                await renderCardsFila(window._filaBusqueda);
                                limpiarModalesDuplicados();
                                if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                                window._buscadorScrollearAResultados('fila-busqueda');
                    } catch (error) {
                        window._buscadorMostrarToast('Error al buscar las películas en común. Intentá de nuevo.');
                    }
                };

                // Toast genérico y liviano para avisos breves del buscador — se
                // inyecta una sola vez y se reusa, no tapa ni reemplaza nada de la
                // pantalla (a diferencia de mostrarVistaResultados).
                window._buscadorMostrarToast = function(mensajeHtml) {
                    let toast = document.getElementById('buscadorToast');
                    if (!toast) {
                        document.body.insertAdjacentHTML('beforeend', `
                            <div id="buscadorToast" style="display:none; position:fixed; bottom:2rem; left:50%; transform:translateX(-50%); background:#1a1a1a; color:white; padding:0.9rem 1.5rem; border-radius:30px; font-size:0.88rem; box-shadow:0 8px 24px rgba(0,0,0,0.25); z-index:999999; max-width:90vw; text-align:center;"></div>`);
                        toast = document.getElementById('buscadorToast');
                    }
                    toast.innerHTML = mensajeHtml;
                    toast.style.display = 'block';
                    toast.style.opacity = '0';
                    toast.style.transition = 'none';
                    requestAnimationFrame(() => {
                        toast.style.transition = 'opacity 0.3s ease';
                        toast.style.opacity = '1';
                    });
                    clearTimeout(window._buscadorToastTimeout);
                    window._buscadorToastTimeout = setTimeout(() => {
                        toast.style.opacity = '0';
                        setTimeout(() => { toast.style.display = 'none'; }, 300);
                    }, 3500);
                };

            // ==============================================
            // NIVEL 3 — Actor/actriz/director: buscar por nombre.
            // Reusa abrirActorModal (ya existe, y ya está pensada para funcionar
            // sin película de contexto — sin movieId no muestra "Volver").
            // ==============================================
            window._buscadorAbrirNivel3Persona = function() {
                document.getElementById('buscadorNivel2Persona').style.display = 'none';
                document.getElementById('buscadorNivel3Persona').style.display = 'block';

                const nombrePersona = _buscadorPrimerNombre();
                window._buscadorSetBurbuja(nombrePersona
                    ? `Escribí el nombre, ${nombrePersona}, y te muestro toda su filmografía.`
                    : 'Escribí el nombre y te muestro toda su filmografía.');

                const input = document.getElementById('buscadorInputPersona');
                input.value = '';
                document.getElementById('buscadorResultadosPersona').style.display = 'none';
                window._buscadorInicializarPredictorPersona();
                input.focus();
            };

                window._buscadorVolverANivel2Persona = function() {
                    ['buscadorNivel3Persona', 'buscadorNivel3Cruce1', 'buscadorNivel3Cruce2'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = 'none';
                    });
                    document.getElementById('buscadorNivel2Persona').style.display = 'block';
                };

            window._buscadorInicializarPredictorPersona = function() {
                const input = document.getElementById('buscadorInputPersona');
                const resultados = document.getElementById('buscadorResultadosPersona');
                if (!input || input.dataset.predictorInit) return;
                input.dataset.predictorInit = '1';

                let timeoutId = null;

                input.addEventListener('input', function() {
                    clearTimeout(timeoutId);
                    const query = this.value.trim();

                    if (query.length < 2) {
                        resultados.style.display = 'none';
                        return;
                    }

                    timeoutId = setTimeout(async () => {
                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/movies/people/search?query=${encodeURIComponent(query)}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) return;
                            const data = await res.json();
                            const items = (data.results || []).slice(0, 6);

                            if (items.length === 0) {
                                resultados.innerHTML = '<div class="buscador-predictor-vacio">No encontramos a nadie con ese nombre</div>';
                                resultados.style.display = 'block';
                                return;
                            }

                            resultados.innerHTML = items.map(item => {
                                const foto = item.profile_path
                                    ? `<img src="https://image.tmdb.org/t/p/w92${item.profile_path}" alt="${item.name}">`
                                    : `<div class="buscador-predictor-poster-vacio"><i class="fas fa-user"></i></div>`;
                                const conocidoPor = (item.known_for || [])
                                    .map(k => k.title || k.name)
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .join(', ');
                                return `
                                <div class="buscador-predictor-item" data-id="${item.id}" data-nombre="${item.name.replace(/"/g, '&quot;')}">
                                    ${foto}
                                    <div>
                                        <strong>${item.name}</strong>
                                        ${conocidoPor ? `<span>${conocidoPor}</span>` : ''}
                                    </div>
                                </div>`;
                            }).join('');

                            resultados.style.display = 'block';

                            resultados.querySelectorAll('.buscador-predictor-item').forEach(el => {
                                el.addEventListener('click', function() {
                                    const id = this.dataset.id;
                                    const nombre = this.dataset.nombre;
                                    window.cerrarBuscadorAsistido();
                                    // Sin movieId — abrirActorModal ya contempla este caso
                                    // y no muestra el botón "Volver".
                                    window.abrirActorModal(id, nombre);
                                });
                            });

                        } catch (e) {}
                    }, 400);
                });
            };

        // ==============================================
        // NIVEL 3 — Por característica (keywords de TMDb).
        // IDs confirmados contra la documentación de TMDb — no se resuelven
        // por texto libre, son fijos: "basada en hechos reales" = 9672,
        // "remake" = 9714 (más de mil películas). Ojo: NO es "film remake"
        // (325286), que en TMDb tiene apenas 5. Por ahora solo para película;
        // serie y "saga" (que se resuelve distinto, por colección, no por
        // keyword) quedan para una próxima pasada.
        // ==============================================
        var BUSCADOR_CARACTERISTICAS_PELICULA = [
            { id: 9672, nombre: 'Basada en hechos reales' },
            { id: 9714, nombre: 'Remake' },
        ];

        // "Reboot" en vez de "Remake" — la keyword "remake" de películas (9714)
        // no tiene equivalente confirmado del lado series.
        // "Reboot" (161184) sí tiene su propia página de TMDb específica
        // para TV, con series reales etiquetadas.
        var BUSCADOR_CARACTERISTICAS_SERIE = [
            { id: 9672, nombre: 'Basada en hechos reales' },
            { id: 161184, nombre: 'Reboot' },
        ];

        // Sagas confirmadas contra TMDb — exclusivo de películas, no
        // existe el concepto de "colección" del lado de series.
var BUSCADOR_SAGAS = [
                    { id: 10, nombre: 'Star Wars', peliculasExtra: [330459, 348350] },   // Rogue One, Han Solo
                    { id: 84, nombre: 'Indiana Jones' },
                    { id: 119, nombre: 'El Señor de los Anillos' },
                    { id: -5, nombre: 'El Hobbit', peliculas: [49051, 57158, 122917] },   // saga armada a mano: Un viaje inesperado, La desolación de Smaug, La batalla de los cinco ejércitos
                    { id: 151, nombre: 'Star Trek', peliculasExtra: [193, 199, 200, 201, 13475, 54138, 188927] },   // La próxima generación, Primer Contacto, Insurrección, Nemesis, Star Trek (2009), En la oscuridad, Más allá
                    { id: 528, nombre: 'Terminator' },
                    { id: 656, nombre: 'Saw' },
                    { id: 748, nombre: 'X-Men' },
                    { id: -2, nombre: 'Wolverine', peliculas: [2080, 76170, 263115] },   // saga armada a mano (no depende de una colección de TMDb): X-Men orígenes: Lobezno, Lobezno inmortal, Logan
                    { id: 230, nombre: 'El Padrino' },
                    { id: 263, nombre: 'Batman - El Caballero de la Noche' },
                    { id: 264, nombre: 'Volver al Futuro' },
                    { id: 295, nombre: 'Piratas del Caribe' },
                    { id: 304, nombre: "Ocean's", peliculasExtra: [402900] },   // Ocean's 8
                    { id: 328, nombre: 'Jurassic Park' },
                    { id: 1575, nombre: 'Rocky' },
                    { id: -3, nombre: 'Creed', peliculas: [312221, 480530, 677179] },   // saga armada a mano: Creed, Creed II, Creed III
                    { id: 2150, nombre: 'Shrek' },
                    { id: -7, nombre: 'El gato con botas', peliculas: [417859, 315162] },   // saga armada a mano: El Gato con Botas, El último deseo
                    { id: 2344, nombre: 'Matrix' },
                    { id: 8650, nombre: 'Transformers', peliculasExtra: [667538, 698687] },   // El despertar de las bestias, Transformers One
                    { id: 9485, nombre: 'Rápidos y Furiosos' },
                    { id: 9735, nombre: 'Viernes 13', peliculasExtra: [13207] },   // Viernes 13 (remake de 2009)
                    { id: 10194, nombre: 'Toy Story' },
                    { id: 12263, nombre: 'El Exorcista' },
                    { id: 1241, nombre: 'Harry Potter' },
                    { id: -6, nombre: 'Animales Fantásticos', peliculas: [259316, 338952, 338953] },   // saga armada a mano: Animales fantásticos y dónde encontrarlos, Los crímenes de Grindelwald, Los secretos de Dumbledore
                    { id: 87359, nombre: 'Misión Imposible' },
                    { id: 404609, nombre: 'John Wick' },
                    { id: -19, nombre: 'James Bond', peliculas: [646, 657, 658, 660, 667, 668, 681, 253, 682, 691, 698, 699, 700, 36670, 707, 708, 709, 710, 714, 36643, 36669, 36557, 10764, 37724, 206647, 370172] },   // saga armada a mano: las 25 oficiales, de Agente 007 contra el Dr. No (1962) a Sin tiempo para morir (2021), más Nunca digas nunca jamás (1983)
                    { id: -20, nombre: 'Bourne', peliculas: [2501, 2502, 2503, 49040, 324668] },   // saga armada a mano: las 5 películas, de El caso Bourne a Jason Bourne
                    { id: -21, nombre: 'Rambo', peliculas: [1368, 1369, 1370, 7555, 522938] },   // saga armada a mano: las 5 películas, de Acorralado a Rambo: Last Blood
                    { id: -22, nombre: 'Depredador', peliculas: [106, 169, 395, 440, 34851, 346910] },   // saga armada a mano: Depredador 1 y 2, los dos Alien contra Predator, Predators y Predator (2018)
                    { id: -23, nombre: 'RoboCop', peliculas: [5548, 5549, 5550, 97020] },   // saga armada a mano: RoboCop 1, 2 y 3 y el remake de 2014
                    { id: -24, nombre: 'Arma mortal', peliculas: [941, 942, 943, 944] },   // saga armada a mano: Arma letal 1 a 4
                    { id: -25, nombre: 'Hombres de negro', peliculas: [607, 608, 41154, 479455] },   // saga armada a mano: Hombres de negro, II, Men in Black 3 e International
                    { id: -26, nombre: 'Búsqueda implacable', peliculas: [8681, 82675, 260346] },   // saga armada a mano: Venganza (2008), Venganza: Conexión Estambul (2012) y V3nganza (2014)
                    { id: -27, nombre: 'Los Mercenarios', peliculas: [27578, 76163, 138103, 299054] },   // saga armada a mano: Los mercenarios 1 a 4
                    { id: -28, nombre: 'Bad Boys', peliculas: [9737, 8961, 38700, 573435] },   // saga armada a mano: Dos policías rebeldes 1 y 2, Bad Boys for Life y Ride or Die
                    { id: -29, nombre: 'Top Gun', peliculas: [744, 361743] },   // saga armada a mano: Top Gun: Ídolos del aire y Top Gun: Maverick
                    { id: 8091, nombre: 'Alien', peliculasExtra: [70981, 126889, 945961, 395, 440] },   // Prometheus, Alien: Covenant, Alien: Romulus, Alien contra Predator, AVP 2
                    { id: 91361, nombre: 'Halloween', peliculasExtra: [2082, 24150] },   // Halloween: El Origen (2007), Halloween II (2009)
                    { id: 2602, nombre: 'Scream' },
                    { id: 313086, nombre: 'El Conjuro' },
                    { id: -1, nombre: 'Annabelle', peliculas: [250546, 396422, 521029] },   // saga armada a mano (no depende de una colección de TMDb): Annabelle, Annabelle: Creation, Annabelle: Vuelve a casa
                    { id: -4, nombre: 'La Monja', peliculas: [439079, 968051] },   // saga armada a mano: La Monja, La Monja II
                    { id: 17255, nombre: 'Resident Evil', peliculasExtra: [460458, 1423191] },   // Bienvenidos a Raccoon City (2021), Resident Evil (2026)
                    { id: 8945, nombre: 'Mad Max' },
                    { id: 1570, nombre: 'Duro de Matar' },
                    { id: 8580, nombre: 'Karate Kid' },
                    { id: 8581, nombre: 'Pesadilla en la Calle Elm', peliculasExtra: [6466, 23437] },   // Freddy contra Jason (TMDb la tiene en la colección de Viernes 13), Pesadilla en Elm Street: El origen (2010)
                    { id: 228446, nombre: 'Insidious' },
                    { id: -8, nombre: 'Chucky', peliculas: [10585, 11186, 11187, 11932, 11249, 167032, 393345, 533642] },   // saga armada a mano: Muñeco diabólico 1, 2 y 3, La novia, La semilla, La maldición, El culto y el reinicio de 2019
                    { id: -9, nombre: 'La Purga', peliculas: [158015, 238636, 316727, 442249, 602223] },   // saga armada a mano: las 5 películas
                    { id: -10, nombre: 'Actividad Paranormal', peliculas: [23827, 41436, 59429, 72571, 82990, 227348, 146301, 609972] },   // saga armada a mano: las 1 a 4, Tokyo Night, Los señalados, Dimensión fantasma y Allegados
                    { id: -11, nombre: 'Sé lo que hicisteis', peliculas: [3597, 3600, 3602, 1083433] },   // saga armada a mano: 1997, 1998, 2006 y 2025
                    { id: -12, nombre: 'Evil Dead', peliculas: [764, 765, 766, 109428, 713704, 1212763] },   // saga armada a mano: Posesión infernal 1981, Terroríficamente muertos, El ejército de las tinieblas, remake 2013, El despertar, En llamas
                    { id: -13, nombre: 'It (Eso)', peliculas: [346364, 474350] },   // saga armada a mano: It (2017) e It: Capítulo 2 (2019)
                    { id: -14, nombre: 'Un lugar en silencio', peliculas: [447332, 520763, 762441] },   // saga armada a mano: Un lugar tranquilo 1, 2 y Día uno
                    { id: -15, nombre: 'Terrifier', peliculas: [420634, 663712, 1034541] },   // saga armada a mano: Terrifier 1, 2 y 3
                    { id: -16, nombre: 'El aro', peliculas: [2671, 9669, 9674, 565, 10320, 140441, 257527, 382602, 14564, 583132] },   // saga armada a mano: las japonesas (Ringu, Ring 2, Ring 0, Sadako 3D y 3D 2, Sadako vs. Kayako, Sadako) y las occidentales (The Ring, The Ring 2, Rings)
                    { id: -17, nombre: 'La masacre de Texas', peliculas: [30497, 16337, 25018, 16780, 9373, 10781, 76617, 300665, 632727] },   // saga armada a mano: las 9 películas, de 1974 a 2022
                    { id: -18, nombre: 'Hellraiser', peliculas: [9003, 9064, 11569, 8766, 12597, 11246, 17455, 12699, 70584, 444149, 338947] },   // saga armada a mano: las 11 películas, de 1987 a 2022
                    { id: 2980, nombre: 'Cazafantasmas', peliculasExtra: [43074] },   // Cazafantasmas (2016)
                    { id: 495527, nombre: 'Jumanji' },
                    { id: 131635, nombre: 'Los Juegos del Hambre', peliculasExtra: [695721] },   // Balada de pájaros cantores y serpientes
                    { id: 8354, nombre: 'La Era de Hielo' },
                    { id: 86066, nombre: 'Mi Villano Favorito', peliculasExtra: [211672, 438148, 1315772] },   // Los Minions, Minions: El origen de Gru, Minions & Monsters
                    { id: 14740, nombre: 'Madagascar', peliculasExtra: [270946] },   // Los pingüinos de Madagascar (2014)
                    { id: 8864, nombre: 'Destino Final' },
                    { id: 33514, nombre: 'Crepúsculo' },
                    { id: 52984, nombre: 'La Búsqueda' },
                    { id: 391860, nombre: 'Kingsman' }
                ];

                // Las sagas se piden al servidor (GET /api/sagas): es la MISMA lista que usan las misiones, así hay una sola fuente.
                // La lista de arriba queda como RESPALDO: si el pedido falla, el asistente sigue funcionando con ella.
                window._buscadorSagasPromesa = null;
                window._buscadorCargarSagas = function() {
                    if (window._buscadorSagasPromesa) return window._buscadorSagasPromesa;
                    window._buscadorSagasPromesa = (async () => {
                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/sagas`, { headers: { 'Authorization': `Bearer ${token}` } });
                            if (!res.ok) throw new Error(`Error ${res.status}`);
                            const data = await res.json();
                            const nuevas = (data.sagas || []).map(s => s.coleccion
                                ? { id: s.id, nombre: s.nombre, ...(s.peliculas && s.peliculas.length ? { peliculasExtra: s.peliculas } : {}) }
                                : { id: s.id, nombre: s.nombre, peliculas: s.peliculas || [] });
                            if (nuevas.length) {
                                BUSCADOR_SAGAS.splice(0, BUSCADOR_SAGAS.length, ...nuevas);
                                window._buscadorSagasHtmlCache = null;
                            }
                        } catch (e) {
                            window._buscadorSagasPromesa = null;   // se reintenta la próxima vez; mientras tanto vale la lista de respaldo
                            console.warn('[sagas] no se pudo cargar la lista desde el servidor, se usa la de respaldo:', e.message);
                        }
                    })();
                    return window._buscadorSagasPromesa;
                };

                window._buscadorAbrirNivel3Caracteristica = function() {
                    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'none';
                    document.getElementById('buscadorNivel3Caracteristica').style.display = 'block';

                    const nombreCaracteristica = _buscadorPrimerNombre();
                    window._buscadorSetBurbuja(nombreCaracteristica
                        ? `Elegí la característica que más se ajuste a lo que buscás, ${nombreCaracteristica}.`
                        : 'Elegí la característica que más se ajuste a lo que buscás.');

                    const esSerie = window._buscadorTipoContenido === 'serie';
                    const lista = esSerie ? BUSCADOR_CARACTERISTICAS_SERIE : BUSCADOR_CARACTERISTICAS_PELICULA;

                    const grid = document.getElementById('buscadorCaracteristicasGrid');
                    let html = lista.map(c =>
                        `<button class="buscador-genero-chip" onclick="window._buscadorBuscarPorCaracteristica(${c.id}, '${c.nombre}')">${c.nombre}</button>`
                    ).join('');

                    // "Saga" es un chip especial — en vez de buscar directo por
                    // keyword, abre una pantalla nueva con la grilla de sagas.
                    if (!esSerie) {
                        html += `<button class="buscador-genero-chip" onclick="window._buscadorAbrirNivel3Saga()">Saga</button>`;
                    }

                    grid.innerHTML = html;
                };

                window._buscadorVolverNivel3Caracteristica = function() {
                    document.getElementById('buscadorNivel3Saga').style.display = 'none';
                    document.getElementById('buscadorNivel3Caracteristica').style.display = 'block';
                };

                    // Caché en memoria del HTML ya armado — evita repetir 44
                    // pedidos en paralelo cada vez que se vuelve a abrir esta
                    // pantalla en la misma sesión. Se pierde solo al recargar
                    // la página entera.
                    window._buscadorSagasHtmlCache = null;

                    window._buscadorAbrirNivel3Saga = async function() {
                        document.getElementById('buscadorNivel3Caracteristica').style.display = 'none';
                        document.getElementById('buscadorNivel3Saga').style.display = 'block';

                        const filtroInput = document.getElementById('buscadorSagaFiltro');
                        if (filtroInput) filtroInput.value = '';

                        // Sagas desde el servidor (una sola vez por sesión; si falla, vale la lista de respaldo de este mismo archivo).
                        await window._buscadorCargarSagas();

                        const grid = document.getElementById('buscadorSagaGrid');

                        if (window._buscadorSagasHtmlCache) {
                            grid.innerHTML = window._buscadorSagasHtmlCache;
                            return;
                        }

                        grid.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';

                        const token = localStorage.getItem('token');
                        try {
                            const resultados = await Promise.all(BUSCADOR_SAGAS.map(async (s) => {
                                try {
                                    // Las sagas armadas a mano (sin colección en TMDb) usan como portada el póster de su primera película.
                                    const ruta = s.peliculas ? `/movies/${s.peliculas[0]}` : `/movies/collection/${s.id}`;
                                    const res = await fetch(`${CONFIG.API_URL}${ruta}`, {
                                        headers: { 'Authorization': `Bearer ${token}` }
                                    });
                                    const data = await res.json();
                                    return { ...s, poster_path: data.poster_path };
                                } catch (e) {
                                    return { ...s, poster_path: null };
                                }
                            }));

                            const html = resultados.map(s => {
                                const posterUrl = s.poster_path
                                    ? `https://image.tmdb.org/t/p/w300${s.poster_path}`
                                    : '';
                                const nombreEscapado = s.nombre.replace(/'/g, "\\'");
                                return `
                                    <button class="buscador-saga-item" data-nombre="${s.nombre.toLowerCase()}" onclick="window._buscadorBuscarPorSaga(${s.id}, '${nombreEscapado}')">
                                        ${posterUrl ? `<img src="${posterUrl}" alt="${s.nombre}">` : `<div class="buscador-saga-sin-poster"><i class="fas fa-film"></i></div>`}
                                        <span>${s.nombre}</span>
                                    </button>
                                `;
                            }).join('');

                            // Solo se guarda en caché si salió bien.
                            window._buscadorSagasHtmlCache = html;
                            grid.innerHTML = html;
                        } catch (e) {
                            grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las sagas. Intentá de nuevo.</div>';
                        }
                    };

                        // Filtro en vivo — sin acentos, para que "juegos hambre"
                        // también encuentre "Los Juegos del Hambre" sin tener que
                        // tipearlo exacto.
                        window._buscadorFiltrarSagas = function(texto) {
                            const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            const query = normalizar(texto.trim());
                            document.querySelectorAll('#buscadorSagaGrid .buscador-saga-item').forEach(item => {
                                const nombre = normalizar(item.dataset.nombre || '');
                                item.style.display = nombre.includes(query) ? '' : 'none';
                            });
                        };

                    // Carrusel horizontal auto-scroll, reusable para cualquier
                    // grilla con la clase .buscador-carrusel. Se mueve solo; al
                    // llegar al final hace una "vuelta rápida" al principio (no
                    // un salto instantáneo) y retoma el recorrido normal. Al
                    // arrastrar/scrollear se pausa 2.5s; con las flechas
                    // manuales, 7s — después retoma sola en los dos casos.
                    window._buscadorActivarCarruselAuto = function(elementId, velocidad) {
                        velocidad = velocidad || 0.6;
                        const velocidadRetorno = 18; // bastante más rápido, para el efecto de "vuelta"
                        const el = document.getElementById(elementId);
                        if (!el || el._carruselActivo) return; // evita duplicar el loop si se re-abre la pantalla
                        el._carruselActivo = true;

                        let pausado = false;
                        let pausaTimeout = null;
                        let retornando = false;

                        const pausar = (ms) => {
                            pausado = true;
                            clearTimeout(pausaTimeout);
                            pausaTimeout = setTimeout(() => { pausado = false; }, ms || 2500);
                        };
                        ['pointerdown', 'touchstart', 'wheel'].forEach(ev => el.addEventListener(ev, () => pausar(2500), { passive: true }));

                        // Expuesto para que las flechas manuales lo pausen con
                        // su propio tiempo (7s) en vez del de arrastre (2.5s).
                        el._buscadorPausarCarrusel = pausar;

                        function tick() {
                            if (!pausado && el.offsetParent !== null && el.scrollWidth > el.clientWidth) {
                                if (retornando) {
                                    el.scrollLeft -= velocidadRetorno;
                                    if (el.scrollLeft <= 0) {
                                        el.scrollLeft = 0;
                                        retornando = false;
                                    }
                                } else {
                                    el.scrollLeft += velocidad;
                                    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 1) {
                                        retornando = true;
                                    }
                                }
                            }
                            requestAnimationFrame(tick);
                        }
                        requestAnimationFrame(tick);
                    };

                    // Flechas manuales — mueven una "página" del carrusel y
                    // pausan el auto-scroll 7s antes de que retome.
                    window._buscadorCarruselMover = function(elementId, direccion) {
                        const el = document.getElementById(elementId);
                        if (!el) return;
                        if (el._buscadorPausarCarrusel) el._buscadorPausarCarrusel(7000);
                        el.scrollBy({ left: direccion * el.clientWidth * 0.7, behavior: 'smooth' });
                    };

                    // ============================================================
                    // Cartelera — "Ya sé qué quiero ver"
                        // Datos reales, scrapeados en vivo (con cache de 30 min del
                        // lado del backend). Alcance actual: 10 cines de Buenos
                        // Aires — se amplía a  todo el país cuando el scraper
                        // completo de cines esté listo, sin tocar nada de acá.
                        // ============================================================
                    window._buscadorAbrirCarteleraTitulo = async function() {
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraTitulo').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-ancho', 'buscador-sheet-alto');
                        document.getElementById('buscadorCarteleraTituloFiltro').value = '';

                        const nombreCartelera = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombreCartelera
                            ? `Elegí la película, ${nombreCartelera}, y te digo dónde y cuándo verla.`
                            : 'Elegí la película y te digo dónde y cuándo verla.');

                        const grid = document.getElementById('buscadorCarteleraTituloGrid');
                        grid.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Cargando cartelera...</span>
                            </div>
                        `;

                            try {
                                const token = localStorage.getItem('token');
                                const res = await fetch(`${CONFIG.API_URL}/cartelera/peliculas`, {
                                    headers: { 'Authorization': `Bearer ${token}` }
                                });
                                if (!res.ok) throw new Error();
                                const items = await res.json();

                                if (!items.length) {
                                    grid.innerHTML = '<div class="buscador-predictor-vacio">No encontramos películas en cartelera ahora mismo.</div>';
                                    return;
                                }

                            grid.innerHTML = items.map(p => `
                                <div class="buscador-saga-item" data-nombre="${p.titulo}"
                                     onclick="window._buscadorCarteleraFuncionesOrigen='titulo'; window._buscadorSeleccionarCarteleraTitulo('${p.slug}', '${p.titulo.replace(/'/g, "\\'")}')">
                                    <img src="${p.poster || ''}" alt="${p.titulo}" loading="lazy">
                                    <span>${p.titulo}</span>
                                </div>
                            `).join('');
                            window._buscadorActivarCarruselAuto('buscadorCarteleraTituloGrid');
                        } catch (e) {
                            grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar la cartelera. Intentá de nuevo.</div>';
                        }
                    };

                        // Mismo filtro en vivo que sagas, mismo criterio de
                        // normalización sin acentos.
                        window._buscadorFiltrarCarteleraTitulos = function(texto) {
                            const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            const query = normalizar(texto.trim());
                            document.querySelectorAll('#buscadorCarteleraTituloGrid .buscador-saga-item').forEach(item => {
                                const nombre = normalizar(item.dataset.nombre || '');
                                item.style.display = nombre.includes(query) ? '' : 'none';
                            });
                        };

                        window._buscadorVolverANivel2Cartelera = function() {
                            // Oculta CUALQUIER pantalla de Cartelera que esté abierta
                            // (Titulo, Donde, etc.) — antes solo apagaba una puntual
                            // y las demás quedaban de fondo si se volvía desde ahí.
                            document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                            document.getElementById('buscadorNivel2Cartelera').style.display = 'block';
                            document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-ancho', 'buscador-sheet-alto', 'buscador-sheet-recomendacion');
                            window._buscadorSetBurbuja(BUSCADOR_FRASES_NIVEL2.cartelera(_buscadorPrimerNombre()));   // el mensaje del menú de Cartelera
                        };

                        // Mismos mapas que perfil.js — duplicados acá porque
                        // dashboard.html no carga perfil.js, así que esos
                        // globals no existen en este contexto.
                        var EMOJI_POR_GENERO_RECOMENDACION = {
                            'Acción': '💥', 'Animación': '🎨', 'Comedia': '😂',
                            'Crimen': '🔪', 'Documental': '🎥', 'Drama': '🎭',
                            'Historia': '📜', 'Terror': '👻', 'Música': '🎵',
                            'Misterio': '🔎', 'Ciencia ficción': '🚀', 'Ciencia Ficción': '🚀',
                            'Película de TV': '📺', 'Suspense': '😰', 'Bélica': '⚔️',
                        };
                        var NOMBRE_TOTEM_GENERO_SEXO_RECOMENDACION = {
                            'Aventura': { M: 'Explorador', F: 'Exploradora' },
                            'Familia': { M: 'Familiero', F: 'Familiera' },
                            'Romance': { M: 'Cupido', F: 'Venus' },
                            'Western': { M: 'Cowboy', F: 'Vaquera' },
                            'Fantasía': { M: 'Mago', F: 'Hechicera' },
                        };
                        var EMOJI_GENERO_SEXO_RECOMENDACION = {
                            'Romance': { M: '💘', F: '🌹' },
                            'Fantasía': { M: '🧙', F: '🔮' },
                            'Aventura': { M: '🗺️', F: '🗺️' },
                            'Familia': { M: '👨‍👩‍👧', F: '👨‍👩‍👧' },
                            'Western': { M: '🤠', F: '🤠' },
                        };
                        var NOMBRE_TOTEM_POR_GENERO_RECOMENDACION = {
                            'Acción': 'Bang', 'Animación': 'Garabato', 'Comedia': 'Risitas',
                            'Crimen': 'Fisgón', 'Documental': 'Bitácora', 'Drama': 'Lágrima',
                            'Fantasía': 'Duende', 'Historia': 'Retro', 'Terror': 'Boo', 'Música': 'Compás',
                            'Misterio': 'Enigma', 'Ciencia ficción': 'Astro', 'Ciencia Ficción': 'Astro',
                            'Película de TV': 'Maratón', 'Suspense': 'Escalofrío', 'Bélica': 'Trinchera',
                        };

                        var GENERO_RASGO_RECOMENDACION = {
                            'Acción': { adj: 'audaz', sust: 'acción' },
                            'Aventura': { adj: 'aventurero', sust: 'aventura' },
                            'Animación': { adj: 'animado', sust: 'animación' },
                            'Comedia': { adj: 'divertido', sust: 'comedia' },
                            'Crimen': { adj: 'intrigante', sust: 'crimen' },
                            'Documental': { adj: 'curioso', sust: 'documentales' },
                            'Drama': { adj: 'sensible', sust: 'drama' },
                            'Familia': { adj: 'hogareño', sust: 'cine familiar' },
                            'Fantasía': { adj: 'fantasioso', sust: 'fantasía' },
                            'Historia': { adj: 'nostálgico', sust: 'cine histórico' },
                            'Terror': { adj: 'tenebroso', sust: 'terror' },
                            'Música': { adj: 'melómano', sust: 'música' },
                            'Misterio': { adj: 'detectivesco', sust: 'misterio' },
                            'Romance': { adj: 'romántico', sust: 'romance' },
                            'Ciencia Ficción': { adj: 'futurista', sust: 'ciencia ficción' },
                            'Ciencia ficción': { adj: 'futurista', sust: 'ciencia ficción' },
                            'Película de TV': { adj: 'televisivo', sust: 'series' },
                            'Suspenso': { adj: 'intrigante', sust: 'suspenso' },
                            'Suspense': { adj: 'intrigante', sust: 'suspenso' },
                            'Bélica': { adj: 'combativo', sust: 'cine bélico' },
                            'Western': { adj: 'vaquero', sust: 'western' },
                        };

                        // Misma lógica que perfil.js (_adnGenerarTitular), con
                        // "Tengo" cambiado a "Tenés" para esta pantalla — acá
                        // el buscador le habla al usuario, no es el usuario
                        // describiéndose a sí mismo.
                        function _generarFraseEspirituRecomendacion(top3Generos) {
                            if (!top3Generos || !top3Generos.length) return '';
                            const top1 = top3Generos[0];
                            const top2 = top3Generos[1];
                            const top3 = top3Generos[2];

                            const esDominante = top1.porcentaje >= 35 || (top2 && (top1.porcentaje - top2.porcentaje) >= 20);
                            if (esDominante || !top2) {
                                return `Sos especialista en ${top1.genero}.`;
                            }

                            const r1 = GENERO_RASGO_RECOMENDACION[top1.genero] || { adj: 'apasionado', sust: top1.genero.toLowerCase() };
                            const r2 = GENERO_RASGO_RECOMENDACION[top2.genero] || { adj: 'apasionado', sust: top2.genero.toLowerCase() };

                            let frase = `Tenés espíritu ${r1.adj}, con algo de ${r2.sust}`;

                            if (top3) {
                                const r3 = GENERO_RASGO_RECOMENDACION[top3.genero] || { adj: 'apasionado', sust: top3.genero.toLowerCase() };
                                frase += ` y un toque de ${r3.sust}`;
                            }

                            return frase + '.';
                        }

                        function _totemEmojiRecomendacion(genero, sexo) {
                            const variante = EMOJI_GENERO_SEXO_RECOMENDACION[genero];
                            if (variante) return sexo === 'F' ? variante.F : variante.M;
                            return EMOJI_POR_GENERO_RECOMENDACION[genero] || '🎞️';
                        }
                        function _totemNombreRecomendacion(genero, sexo) {
                            const variante = NOMBRE_TOTEM_GENERO_SEXO_RECOMENDACION[genero];
                            if (variante) return sexo === 'F' ? variante.F : variante.M;
                            return NOMBRE_TOTEM_POR_GENERO_RECOMENDACION[genero] || genero;
                        }

                        // Dots del carrusel — solo tienen efecto visual en
                        // mobile (ver CSS); en desktop quedan ocultos y el
                        // scroll horizontal está desactivado, así que este
                        // listener nunca dispara ahí.
                        // Engancha dots + scroll-sync para cada mini-carrusel
                        // de "Organizar una salida" (uno por película). Solo
                        // tiene efecto visual en mobile — en desktop el
                        // scroll horizontal está desactivado por CSS, así
                        // que este listener nunca dispara ahí.
                        window._buscadorSalidaInicializarCarruseles = function() {
                            document.querySelectorAll('.buscador-salida-pelicula-carrusel').forEach(carrusel => {
                                const dotsEl = document.querySelector(`.buscador-salida-dots[data-target="${carrusel.id}"]`);
                                if (!dotsEl) return;

                                dotsEl.querySelectorAll('.buscador-salida-dot').forEach(dot => {
                                    dot.onclick = () => {
                                        const i = parseInt(dot.dataset.i, 10);
                                        const slide = carrusel.children[i];
                                        if (slide) slide.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                                    };
                                });

                                carrusel.onscroll = () => {
                                    const idx = Math.round(carrusel.scrollLeft / carrusel.clientWidth);
                                    dotsEl.querySelectorAll('.buscador-salida-dot').forEach((dot, i) => {
                                        dot.classList.toggle('activo', i === idx);
                                    });
                                };
                            });
                        };

                        // ---- Organizar una salida: los resultados como grilla de pósters ----
                        // Cada película es una tarjeta (póster, un chip con el precio más bajo y el botón "Ver salida").
                        window._buscadorSalidaTarjetas = [];

                        window._buscadorSalidaEsc = function(texto) {
                            return String(texto == null ? '' : texto).replace(/[&<>"']/g, c =>
                                ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
                        };

                        // Del póster solo se aceptan direcciones http(s) o rutas relativas: nada de "javascript:" ni "data:".
                        window._buscadorSalidaUrlPoster = function(url) {
                            const u = String(url == null ? '' : url).trim();
                            return (/^(https?:)?\/\//i.test(u) || /^[\w./-]+$/.test(u)) ? u : '';
                        };

                        // Si no hay póster (o no carga) queda el título sobre un fondo azul.
                        window._buscadorSalidaSinPoster = function(titulo) {
                            return `<div class="buscador-resultado-sinposter"><i class="fas fa-film"></i><span>${window._buscadorSalidaEsc(titulo)}</span></div>`;
                        };

                        // Texto del chip: el precio más bajo ("Desde $17.800"), o cuántos cines son si ninguna función tiene precio.
                        window._buscadorSalidaChip = function(funciones) {
                            const conPrecio = funciones.filter(f => f.precioReferencia != null);
                            if (conPrecio.length) {
                                const minimo = Math.min(...conPrecio.map(f => f.precioReferencia));
                                const varios = conPrecio.length < funciones.length || conPrecio.some(f => f.precioReferencia !== minimo);
                                return (varios ? 'Desde ' : '') + CarteleraPrecio.monto(minimo);
                            }
                            const cines = new Set(funciones.map(f => f.cineNombre)).size;
                            return cines === 1 ? '1 cine' : cines + ' cines';
                        };

                        // Lo que se eligió para organizar la salida, para recordárselo en el modal de funciones: el día
                        // y, si los indicó, la franja horaria y el presupuesto (con las mismas opciones de los pasos anteriores).
                        window._buscadorSalidaContexto = function(salida) {
                            const s = salida || {};
                            const preferencias = [];
                            const franjas = { manana: 'Por la mañana', tarde: 'Por la tarde', noche: 'Por la noche' };
                            if (s.horario && franjas[s.horario]) preferencias.push(franjas[s.horario]);
                            if (s.presupuesto === 'mas30000') {
                                preferencias.push('Más de ' + CarteleraPrecio.monto(30000));
                            } else if (s.presupuesto && /^\d+$/.test(String(s.presupuesto))) {
                                preferencias.push('Hasta ' + CarteleraPrecio.monto(parseInt(s.presupuesto, 10)));
                            }
                            return { fecha: s.fecha || '', preferencias };
                        };

                        window._buscadorSalidaTarjetaHtml = function(tarjeta, idx) {
                            const esc = window._buscadorSalidaEsc;
                            const url = window._buscadorSalidaUrlPoster(tarjeta.poster);
                            const imagen = url ? `<img src="${esc(url)}" alt="" loading="lazy">` : window._buscadorSalidaSinPoster(tarjeta.pelicula);
                            return `
                                <div class="buscador-resultado-card" role="button" tabindex="0" data-i="${idx}" aria-label="Ver salida: ${esc(tarjeta.pelicula)}">
                                    ${imagen}
                                    <div class="buscador-resultado-pie">
                                        <span class="buscador-resultado-chip">${esc(window._buscadorSalidaChip(tarjeta.funciones))}</span>
                                        <span class="buscador-resultado-boton">Ver salida</span>
                                    </div>
                                </div>`;
                        };

                        // Abre el modal de funciones de esa película. Está por encima de este buscador (capa 10000 contra
                        // 1101), así que al cerrarlo se vuelve acá: el buscador nunca se cierra ni se toca.
                        window._buscadorSalidaAbrir = function(idx, origen) {
                            const tarjeta = window._buscadorSalidaTarjetas[idx];
                            if (!tarjeta) return;
                            if (window.CarteleraModal) {
                                window.CarteleraModal.abrir(tarjeta, origen);
                            } else if (typeof window.mostrarToast === 'function') {
                                window.mostrarToast('No pudimos abrir la salida. Recargá la página e intentá de nuevo.', 'error');
                            }
                        };

                        // Toque o teclado sobre una tarjeta, y póster que no carga. Se asigna a la propiedad (no con
                        // addEventListener) para que, aunque se rearmen los resultados, quede un solo manejador.
                        window._buscadorSalidaEnlazar = function(lista) {
                            lista.onclick = (e) => {
                                const card = e.target.closest('.buscador-resultado-card');
                                if (card) window._buscadorSalidaAbrir(Number(card.dataset.i), card);
                            };
                            lista.onkeydown = (e) => {
                                if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('buscador-resultado-card')) {
                                    e.preventDefault();
                                    window._buscadorSalidaAbrir(Number(e.target.dataset.i), e.target);
                                }
                            };
                            lista.querySelectorAll('.buscador-resultado-card img').forEach(img => {
                                img.addEventListener('error', () => {
                                    const card = img.closest('.buscador-resultado-card');
                                    const tarjeta = card ? window._buscadorSalidaTarjetas[Number(card.dataset.i)] : null;
                                    img.outerHTML = window._buscadorSalidaSinPoster(tarjeta ? tarjeta.pelicula : '');
                                }, { once: true });
                            });
                        };

                        // Sinopsis para el modal (el mismo pedido que usa Cartelera). Vacío si no hay o si falla.
                        window._buscadorSalidaSinopsis = async function(titulo) {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/pelicula-info?titulo=${encodeURIComponent(titulo)}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) return '';
                            const info = await res.json();
                            return (info && info.sinopsis) || '';
                        };

                        window._buscadorRecomendacionInicializarDots = function(cantidad) {
                            const carrusel = document.getElementById('buscadorRecomendacionCarrusel');
                            const dotsEl = document.getElementById('buscadorRecomendacionDots');
                            if (!carrusel || !dotsEl || cantidad <= 1) { if (dotsEl) dotsEl.innerHTML = ''; return; }

                            dotsEl.innerHTML = Array.from({ length: cantidad }).map((_, i) =>
                                `<span class="buscador-recomendacion-dot${i === 0 ? ' activo' : ''}" data-i="${i}"></span>`
                            ).join('');

                            dotsEl.querySelectorAll('.buscador-recomendacion-dot').forEach(dot => {
                                dot.onclick = () => {
                                    const i = parseInt(dot.dataset.i, 10);
                                    const slide = carrusel.children[i];
                                    if (slide) slide.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                                };
                            });

                            carrusel.onscroll = () => {
                                const idx = Math.round(carrusel.scrollLeft / carrusel.clientWidth);
                                dotsEl.querySelectorAll('.buscador-recomendacion-dot').forEach((dot, i) => {
                                    dot.classList.toggle('activo', i === idx);
                                });
                            };
                        };

                        window._buscadorAbrirCarteleraRecomendacion = async function() {
                            document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                            document.getElementById('buscadorNivel3CarteleraRecomendacion').style.display = 'block';
                            document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-recomendacion', 'buscador-sheet-alto');

                            const nombreRecomendacion = _buscadorPrimerNombre();
                            window._buscadorSetBurbuja(nombreRecomendacion
                                ? `Estoy armando tu recomendación, ${nombreRecomendacion}, según tu espíritu cinéfilo.`
                                : 'Estoy armando tu recomendación según tu espíritu cinéfilo.');

                            const totemEl = document.getElementById('buscadorCarteleraRecomendacionTotem');
                            totemEl.innerHTML = '';
                            const lista = document.getElementById('buscadorCarteleraRecomendacionLista');
                            lista.innerHTML = `
                                <div class="buscador-pensando">
                                    <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                    <span>Armando tu recomendación...</span>
                                </div>
                            `;

                            try {
                                const [res, profile] = await Promise.all([
                                    fetch(`${CONFIG.API_URL}/cartelera/recomendacion-espiritu`, {
                                        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                                    }),
                                    API.getProfile().catch(() => null)
                                ]);
                                if (!res.ok) throw new Error();
                                const data = await res.json();
                                const sexo = profile ? profile.sexo : null;

                                if (data.mensajeSinVotos) {
                                    lista.innerHTML = `<div class="buscador-recomendacion-cta">${data.mensajeSinVotos}</div>`;
                                    return;
                                }

                                if (data.top3GenerosUsuario && data.top3GenerosUsuario.length) {
                                    const principal = data.top3GenerosUsuario[0];
                                    const emoji = _totemEmojiRecomendacion(principal.genero, sexo);
                                    const nombreTotem = _totemNombreRecomendacion(principal.genero, sexo);
                                    const fraseEspiritu = _generarFraseEspirituRecomendacion(data.top3GenerosUsuario);
                                    const generosTexto = 'Compuesto de ' + data.top3GenerosUsuario
                                        .map(g => `${g.genero} ${g.porcentaje}%`)
                                        .join(' · ');
                                    totemEl.innerHTML = `
                                        <p class="buscador-recomendacion-frase">${fraseEspiritu}</p>
                                        <p class="buscador-recomendacion-totem-titulo">Tu Tótem es: ${emoji} ${nombreTotem}</p>
                                        <p class="buscador-recomendacion-totem-generos">${generosTexto}</p>
                                    `;
                                }

                                if (!data.recomendaciones.length) {
                                    lista.innerHTML = '<div class="buscador-predictor-vacio">Todavía no tenemos suficientes votos tuyos para armar una recomendación — ¡votá algunas películas y volvé!</div>';
                                    return;
                                }

                                const top3 = data.recomendaciones.slice(0, 3);

                                // El wrapper "slide" solo importa en mobile
                                // (ver CSS) — en desktop el carrusel queda
                                // desactivado y esto se ve exactamente igual
                                // que antes, apilado verticalmente.
                                lista.innerHTML = `
                                    <div class="buscador-recomendacion-carrusel" id="buscadorRecomendacionCarrusel">
                                        ${top3.map((r, i) => `
                                            <div class="buscador-recomendacion-slide">
                                                <p class="buscador-recomendacion-numero">Recomendación N°${i + 1}</p>
                                                <div class="buscador-recomendacion-card"
                                                     onclick="window._buscadorCarteleraFuncionesOrigen='recomendacion'; window._buscadorSeleccionarCarteleraTitulo('${r.slug}', '${r.titulo.replace(/'/g, "\\'")}')">
                                                    <div class="buscador-recomendacion-poster">
                                                        <img src="${r.poster || ''}" alt="${r.titulo}" loading="lazy">
                                                    </div>
                                                    <div class="buscador-recomendacion-info">
                                                        <h4>${r.titulo}</h4>
                                                        <div class="buscador-recomendacion-generos">${(r.generos || []).join(' · ')}</div>
                                                        <p class="buscador-recomendacion-mensaje">${r.mensaje}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        `).join('')}
                                    </div>
                                    <div class="buscador-recomendacion-dots" id="buscadorRecomendacionDots"></div>
                                `;
                                window._buscadorRecomendacionInicializarDots(top3.length);
                            } catch (e) {
                                lista.innerHTML = '<div class="buscador-predictor-vacio">No pudimos armar tu recomendación. Intentá de nuevo.</div>';
                            }
                        };

                    // Ya no trae resultados directo — antes de mostrar
                    // cartelera de la película elegida (venga de búsqueda
                    // por título o de una recomendación), se pasa por
                    // "¿Dónde estás?" para acotar la oferta a la zona del
                    // usuario. El interés acá es la película, no la cadena
                    // ni el precio — alcanza con filtrar por geografía.
                    window._buscadorSeleccionarCarteleraTitulo = function(slug, nombre) {
                        if (!window._buscadorCarteleraFuncionesOrigen) window._buscadorCarteleraFuncionesOrigen = 'titulo';
                        window._buscadorPeliculaElegida = { slug, nombre };
                        window._buscadorCarteleraModoDonde = 'pelicula';
                        document.getElementById('buscadorCarteleraDondeSubtitulo').textContent = '¿Dónde te gustaría verla?';

                        window._buscadorBurbujaCarteleraDondePelicula();

                        document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-recomendacion');
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                    };

                    // Mensaje del encabezado de "¿Dónde?" cuando se llegó eligiendo una película. Se usa al abrir esa
                    // pantalla y también en los "Volver" que regresan a ella (desde provincia y localidad y desde los
                    // resultados por ubicación), para que el encabezado no quede con el mensaje de la pantalla de la que se viene.
                    window._buscadorBurbujaCarteleraDondePelicula = function() {
                        const elegida = window._buscadorPeliculaElegida;
                        if (!elegida) return;
                        const nombre = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombre
                            ? `Decime dónde te gustaría ver "${elegida.nombre}", ${nombre}.`
                            : `Decime dónde te gustaría ver "${elegida.nombre}".`);
                    };

                    // Trae y muestra las funciones de la película elegida,
                    // ya filtradas por la provincia/localidad que se eligió
                    // en el paso anterior — agrupadas por cine, mismo
                    // formato que "Organizar una salida".
                    window._buscadorCarteleraMostrarFuncionesDePeliculaPorGeografia = async function(provincia, localidad) {
                        const { slug, nombre } = window._buscadorPeliculaElegida;

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraFunciones').style.display = 'block';
                        document.getElementById('buscadorCarteleraFuncionesTitulo').textContent = nombre;

                        const nombreUsuarioFunciones = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombreUsuarioFunciones
                            ? `Acá tenés dónde y cuándo ver "${nombre}", ${nombreUsuarioFunciones}.`
                            : `Acá tenés dónde y cuándo ver "${nombre}".`);

                        const lista = document.getElementById('buscadorCarteleraFuncionesLista');
                        lista.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Cargando resultados...</span>
                            </div>
                        `;

                        try {
                            const token = localStorage.getItem('token');
                            const params = new URLSearchParams({ provincia });
                            if (localidad) params.set('localidad', localidad);
                            // "Cine argentino": solo las funciones de los Espacios INCAA de la zona.
                            if (window._buscadorCarteleraModoDonde === 'argentino') params.set('cadena', 'Espacios INCAA');
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/peliculas/${slug}/funciones-por-geografia?${params}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error();
                            const funciones = await res.json();

                            if (!funciones.length) {
                                lista.innerHTML = '<div class="buscador-predictor-vacio">No encontramos funciones de esta película en la zona elegida — probá con otra localidad.</div>';
                                return;
                            }

                            const porCine = {};
                            funciones.forEach(f => {
                                if (!porCine[f.cineNombre]) porCine[f.cineNombre] = [];
                                porCine[f.cineNombre].push(f);
                            });

                            // Chips de día — SOLO tienen efecto visual en
                            // mobile (ver CSS); en desktop quedan ocultos
                            // y el filtro nunca se usa ahí, hay espacio de
                            // sobra para ver todo junto.
                            const diasUnicos = [...new Set(funciones.map(f => f.dia))].sort();
                            const diasChips = diasUnicos.map(dia => {
                                const funcionDelDia = funciones.find(f => f.dia === dia);
                                const fecha = new Date(dia + 'T00:00:00');
                                const nombreCorto = funcionDelDia.esHoy ? 'Hoy' :
                                    fecha.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
                                const numero = fecha.getDate();
                                return `<button class="buscador-dia-chip" data-dia="${dia}" onclick="window._buscadorFuncionesFiltrarDia('${dia}')">${nombreCorto} ${numero}</button>`;
                            }).join('');
                            const filtroHtml = `
                                <div class="buscador-funciones-dia-filtro" id="buscadorCarteleraFuncionesDiaFiltro">
                                    <button class="buscador-dia-chip activo" data-dia="todos" onclick="window._buscadorFuncionesFiltrarDia('todos')">Todos</button>
                                    ${diasChips}
                                </div>
                            `;

                            const gruposHtml = Object.keys(porCine).map(cine => {
                                const logo = window._buscadorLogoParaCine(cine);
                                const icono = logo
                                    ? `<img src="${logo}" alt="${cine}">`
                                    : `<i class="fas fa-building buscador-cine-sinlogo"></i>`;
                                const filas = porCine[cine].map(f => `
                                    <tr data-dia="${f.dia}">
                                        <td>${f.dia}${f.esHoy ? '<span class="buscador-funciones-hoy">HOY</span>' : ''}</td>
                                        <td>${CarteleraPrecio.hora(f.horario)}</td>
                                        <td>${f.formato}${f.idioma ? ' ' + f.idioma : ''}</td>
                                        <td class="cp-td">${CarteleraPrecio.celda(f)}</td>
                                    </tr>
                                `).join('');
                                return `
                                    <div class="buscador-cine-funciones-grupo">
                                        <div class="buscador-cine-funciones-header">
                                            <div class="buscador-cine-funciones-logo">${icono}</div>
                                            <span>${cine}</span>
                                        </div>
                                        <table class="buscador-funciones-tabla">
                                            <thead><tr><th>Día</th><th>Horario</th><th>Formato</th><th>Precio</th></tr></thead>
                                            <tbody>${filas}</tbody>
                                        </table>
                                    </div>
                                `;
                            }).join('');

                            lista.innerHTML = filtroHtml + gruposHtml;
                        } catch (e) {
                            lista.innerHTML = '<div class="buscador-predictor-vacio">No pudimos traer las funciones. Intentá de nuevo.</div>';
                        }
                    };

                    // Filtra las filas de la tabla por día — el filtro en
                    // sí solo se ve en mobile, pero la función queda
                    // definida siempre por si en algún momento se decide
                    // mostrarlo también en desktop.
                    window._buscadorFuncionesFiltrarDia = function(dia) {
                        // Sin id fijo — esta función ahora la comparten 2
                        // pantallas ("Ya sé qué quiero ver" y "Por cadena de
                        // cine"), cada una con su propio contenedor de lista.
                        document.querySelectorAll('.buscador-nivel2[style*="block"] tr[data-dia]').forEach(fila => {
                            fila.style.display = (dia === 'todos' || fila.dataset.dia === dia) ? '' : 'none';
                        });
                        document.querySelectorAll('.buscador-nivel2[style*="block"] .buscador-cine-funciones-grupo').forEach(grupo => {
                            const hayVisibles = Array.from(grupo.querySelectorAll('tr[data-dia]')).some(f => f.style.display !== 'none');
                            grupo.style.display = hayVisibles ? '' : 'none';
                        });
                        const filtro = document.getElementById('buscadorCarteleraFuncionesDiaFiltro');
                        if (filtro) {
                            filtro.querySelectorAll('.buscador-dia-chip').forEach(chip => {
                                chip.classList.toggle('activo', chip.dataset.dia === dia);
                            });
                        }
                    };

                          window._buscadorVolverANivel3CarteleraTitulo = function() {
                               document.getElementById('buscadorNivel3CarteleraFunciones').style.display = 'none';
                               if (window._buscadorCarteleraModoDonde === 'argentino') {
                                   document.getElementById('buscadorNivel3CarteleraArgentino').style.display = 'block';
                                   document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-recomendacion');
                                   window._buscadorBurbujaArgentino('resultado');
                                   return;
                               }
                               if (window._buscadorCarteleraModoDonde === 'pelicula' || window._buscadorCarteleraModoDonde === 'ahorro') {
                                   window._buscadorAhorro = null;
                                   window._buscadorCarteleraAbrirProvinciaLocalidad();
                                   return;
                               }
                               if (window._buscadorCarteleraFuncionesOrigen === 'recomendacion') {
                                   window._buscadorCarteleraFuncionesOrigen = null;
                                   document.getElementById('buscadorNivel3CarteleraRecomendacion').style.display = 'block';
                                   const nombreVolverReco = _buscadorPrimerNombre();
                                   window._buscadorSetBurbuja(nombreVolverReco
                                       ? `Acá tenés tu recomendación de nuevo, ${nombreVolverReco}.`
                                       : 'Acá tenés tu recomendación de nuevo.');
                                   return;
                               }
                               document.getElementById('buscadorNivel3CarteleraTitulo').style.display = 'block';
                               const nombreVolverTitulo = _buscadorPrimerNombre();
                               window._buscadorSetBurbuja(nombreVolverTitulo
                                   ? `Elegí la película, ${nombreVolverTitulo}, y te digo dónde y cuándo verla.`
                                   : 'Elegí la película y te digo dónde y cuándo verla.');
                           };

                           // ============================================================
                           // Cartelera — "¿Qué hay para ver?" — Paso 1: ¿Dónde?
                           // ============================================================
                    // Mensajes del encabezado de cada paso de "Organizar una salida". Se usan al entrar a cada
                    // pantalla y también en los "Volver" que regresan a ella, para que el encabezado nunca se quede
                    // con el mensaje de otro paso.
                    window._buscadorBurbujaSalida = function(paso) {
                        const n = _buscadorPrimerNombre();
                        const c = n ? `, ${n}` : '';
                        const mensajes = {
                            donde: `Armemos tu salida${c}. Primero, decime dónde estás.`,
                            cuando: `¿Para cuándo es tu salida${c}? Elegí el día y, si querés, el horario.`,
                            presupuesto: `¿Tenés un presupuesto en mente${c}? Si no, seguí sin preferencia.`,
                            armando: `Armando tu salida${c}...`,
                            resultado: `Acá tenés tu salida${c}. Tocá una película para ver dónde y a qué hora.`,
                            sinFunciones: `No encontré funciones para esa fecha y zona${c}. Probá con otra.`,
                            superaPresupuesto: `Todo lo que encontré supera tu presupuesto${c}. Probá con un rango mayor.`,
                            error: `No pude armar tu salida${c}. Intentá de nuevo.`
                        };
                        if (mensajes[paso]) window._buscadorSetBurbuja(mensajes[paso]);
                    };

                    // Mensaje de "provincia y localidad": el de la película elegida o el de "Organizar una salida".
                    window._buscadorBurbujaCarteleraProvinciaLocalidad = function() {
                        const nombreProvLoc = _buscadorPrimerNombre();
                        const peliculaElegida = window._buscadorPeliculaElegida ? window._buscadorPeliculaElegida.nombre : null;
                        let mensajeProvLoc;
                        if (window._buscadorCarteleraModoDonde === 'pelicula' && peliculaElegida) {
                            mensajeProvLoc = nombreProvLoc
                                ? `Elegí provincia y localidad, ${nombreProvLoc}, para ver "${peliculaElegida}" cerca tuyo.`
                                : `Elegí provincia y localidad para ver "${peliculaElegida}" cerca tuyo.`;
                        } else {
                            mensajeProvLoc = nombreProvLoc
                                ? `Elegí provincia y localidad, ${nombreProvLoc}, y seguimos.`
                                : 'Elegí provincia y localidad y seguimos.';
                        }
                        window._buscadorSetBurbuja(mensajeProvLoc);
                    };

                    window._buscadorAbrirCarteleraDonde = function() {
                        window._buscadorCarteleraModoDonde = 'salida';
                        document.getElementById('buscadorCarteleraDondeSubtitulo').textContent = '¿Dónde estás?';
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                        window._buscadorBurbujaSalida('donde');
                    };

                    // Vuelve desde "¿Dónde estás?" según el modo: si se
                    // llegó eligiendo una película (búsqueda o
                    // recomendación), vuelve a esa pantalla; si se llegó
                    // desde "Organizar una salida", vuelve al menú
                    // principal de Cartelera, como siempre.
                    window._buscadorVolverDesdeDonde = function() {
                        if (window._buscadorCarteleraModoDonde === 'pelicula') {
                            document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'none';
                            const nombreVolverDonde = _buscadorPrimerNombre();
                            if (window._buscadorCarteleraFuncionesOrigen === 'recomendacion') {
                                document.getElementById('buscadorNivel3CarteleraRecomendacion').style.display = 'block';
                                document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-recomendacion');
                                window._buscadorSetBurbuja(nombreVolverDonde
                                    ? `Acá tenés tu recomendación de nuevo, ${nombreVolverDonde}.`
                                    : 'Acá tenés tu recomendación de nuevo.');
                            } else {
                                document.getElementById('buscadorNivel3CarteleraTitulo').style.display = 'block';
                                window._buscadorSetBurbuja(nombreVolverDonde
                                    ? `Elegí la película, ${nombreVolverDonde}, y te digo dónde y cuándo verla.`
                                    : 'Elegí la película y te digo dónde y cuándo verla.');
                            }
                            return;
                        }
                        window._buscadorVolverANivel2Cartelera();
                    };

                    // ============================================================
                    // Cartelera — "Cine modo ahorro"
                    // ============================================================
                    // Pide la zona con las mismas pantallas de "¿Dónde?" y
                    // provincia/localidad que los otros atajos, y muestra las
                    // funciones de esa zona de la más barata a la más cara, sin
                    // importar cadena ni sucursal. Usa /cartelera/organizar-salida,
                    // que ya trae los datos de precio de cada función (ver
                    // js/cartelera-precio.js). Los cines sin precio quedan afuera.
                    // El día se elige con chips: cada día se pide al tocarlo y queda
                    // guardado mientras la pantalla siga abierta.
                    var BUSCADOR_AHORRO_DIAS = 7;
                    var BUSCADOR_AHORRO_MAX_HORARIOS = 6;

                    window._buscadorAbrirCarteleraAhorro = function() {
                        window._buscadorCarteleraModoDonde = 'ahorro';
                        document.getElementById('buscadorCarteleraDondeSubtitulo').textContent = '¿Dónde querés ver cine?';
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                        window._buscadorBurbujaAhorro('donde');
                    };

                    window._buscadorBurbujaAhorro = function(paso) {
                        const n = _buscadorPrimerNombre();
                        const c = n ? `, ${n}` : '';
                        const mensajes = {
                            donde: `Busquemos el cine más barato${c}. Decime dónde estás.`,
                            buscando: `Buscando las funciones más baratas${c}...`,
                            resultado: `Acá tenés las funciones de tu zona${c}, de la más barata a la más cara.`,
                            sinPrecios: `Todavía no tenemos precios de los cines de esa zona${c}.`,
                            sinFunciones: `No encontré funciones con precio para ese día${c}. Probá con otro.`,
                            error: `No pude traer las funciones${c}. Intentá de nuevo.`
                        };
                        if (mensajes[paso]) window._buscadorSetBurbuja(mensajes[paso]);
                    };

                    function _buscadorAhorroEsc(texto) {
                        return String(texto == null ? '' : texto).replace(/[&<>"']/g, c =>
                            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
                    }

                    // Hoy y los 6 días siguientes, en hora argentina, como "AAAA-MM-DD".
                    function _buscadorAhorroDias() {
                        const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
                        const base = new Date(hoy + 'T12:00:00');
                        const dias = [];
                        for (let i = 0; i < BUSCADOR_AHORRO_DIAS; i++) {
                            const d = new Date(base);
                            d.setDate(base.getDate() + i);
                            const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
                            const etiqueta = i === 0 ? 'Hoy'
                                : i === 1 ? 'Mañana'
                                : d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '') + ' ' + d.getDate();
                            dias.push({ iso, etiqueta });
                        }
                        return dias;
                    }

                    function _buscadorAhorroMinutosAhora() {
                        const partes = new Date().toLocaleTimeString('en-GB', {
                            timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false
                        }).split(':').map(Number);
                        return (partes[0] % 24) * 60 + partes[1];
                    }

                    function _buscadorAhorroHoraAMinutos(h) {
                        const partes = String(h || '').split(':').map(Number);
                        return (partes[0] || 0) * 60 + (partes[1] || 0);
                    }

                    // Lo que paga de verdad una persona por una entrada ese día: el
                    // precio de referencia ya es el del día (y en un 2x1, el de cada
                    // entrada); si comprando online sale menos, cuenta ese.
                    function _buscadorAhorroPrecioOrden(f) {
                        const ref = f.precioReferencia;
                        return (f.precioOnline != null && f.precioOnline < ref) ? f.precioOnline : ref;
                    }

                    function _buscadorAhorroInyectarEstilos() {
                        if (document.getElementById('buscadorAhorroEstilos')) return;
                        const estilo = document.createElement('style');
                        estilo.id = 'buscadorAhorroEstilos';
                        estilo.textContent = `
                            .ahorro-dias { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px 0 12px; }
                            .ahorro-dias::-webkit-scrollbar { display: none; }
                            .ahorro-dia-chip { flex-shrink: 0; border: 1.5px solid #e0dcd2; background: #fff; color: #16264d; border-radius: 999px; padding: 7px 14px; font-family: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
                            .ahorro-dia-chip.activo { background: #16264d; border-color: #16264d; color: #fff; }
                            .ahorro-encabezado { font-size: 0.85rem; color: #555; margin: 0 0 0.8rem; }
                            .ahorro-encabezado strong { color: #c4321f; }
                            .ahorro-aviso { color: #999; font-size: 0.78rem; margin: 0 0 0.8rem; }
                            .ahorro-card { display: flex; gap: 12px; background: #fff; border-radius: 16px; padding: 12px; margin-bottom: 10px; box-shadow: 0 10px 22px -8px rgba(22,38,77,0.18), 0 2px 5px rgba(196,50,31,0.08); }
                            .ahorro-poster { width: 84px; height: 124px; align-self: center; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #eee; }
                            .ahorro-info { flex: 1; min-width: 0; }
                            .ahorro-pelicula { font-size: 0.9rem; font-weight: 700; color: #16151a; line-height: 1.25; }
                            .ahorro-cine { display: flex; align-items: center; gap: 6px; font-size: 0.78rem; color: #6b6b6b; margin-top: 3px; }
                            .ahorro-cine img { width: 18px; height: 18px; object-fit: contain; border-radius: 4px; }
                            .ahorro-formato { font-size: 0.72rem; color: #8a8478; margin-top: 2px; }
                            .ahorro-horarios { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
                            .ahorro-horario { font-size: 0.72rem; font-weight: 700; color: #16264d; background: rgba(22,38,77,0.08); border-radius: 8px; padding: 3px 8px; }
                            .ahorro-horario.ahorro-mas { color: #8a8478; background: rgba(22,38,77,0.04); }
                            .ahorro-precio { margin-top: 8px; }
                            .ahorro-nota { font-size: 0.75rem; color: #8a8478; margin: 0.4rem 0 0; text-align: center; }
                        `;
                        document.head.appendChild(estilo);
                    }

                    window._buscadorCarteleraMostrarAhorro = function(provincia, localidad) {
                        window._buscadorAhorro = { provincia, localidad, cache: {}, dia: null };
                        _buscadorAhorroInyectarEstilos();

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraFunciones').style.display = 'block';
                        document.getElementById('buscadorCarteleraFuncionesTitulo').textContent = 'Cine modo ahorro';

                        const dias = _buscadorAhorroDias();
                        document.getElementById('buscadorCarteleraFuncionesLista').innerHTML = `
                            <div class="ahorro-dias" id="buscadorAhorroDias">
                                ${dias.map(d => `<button type="button" class="ahorro-dia-chip" data-dia="${d.iso}" onclick="window._buscadorAhorroElegirDia('${d.iso}')">${d.etiqueta}</button>`).join('')}
                            </div>
                            <div id="buscadorAhorroResultado"></div>
                        `;
                        window._buscadorAhorroElegirDia(dias[0].iso);
                    };

                    window._buscadorAhorroElegirDia = async function(dia) {
                        const estado = window._buscadorAhorro;
                        if (!estado) return;
                        estado.dia = dia;
                        document.querySelectorAll('#buscadorAhorroDias .ahorro-dia-chip').forEach(chip => {
                            chip.classList.toggle('activo', chip.dataset.dia === dia);
                        });
                        const cont = document.getElementById('buscadorAhorroResultado');
                        if (!cont) return;

                        let funciones = estado.cache[dia];
                        if (!funciones) {
                            cont.innerHTML = `
                                <div class="buscador-pensando">
                                    <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                    <span>Buscando las funciones más baratas...</span>
                                </div>
                            `;
                            window._buscadorBurbujaAhorro('buscando');
                            try {
                                const params = new URLSearchParams({ provincia: estado.provincia, fecha: dia });
                                if (estado.localidad) params.set('localidad', estado.localidad);
                                const token = localStorage.getItem('token');
                                const res = await fetch(`${CONFIG.API_URL}/cartelera/organizar-salida?${params}`, {
                                    headers: { 'Authorization': `Bearer ${token}` }
                                });
                                if (!res.ok) throw new Error('status ' + res.status);
                                funciones = await res.json();
                                estado.cache[dia] = funciones;
                            } catch (e) {
                                if (window._buscadorAhorro === estado && estado.dia === dia) {
                                    cont.innerHTML = '<div class="buscador-predictor-vacio">No pudimos traer las funciones. Intentá de nuevo.</div>';
                                    window._buscadorBurbujaAhorro('error');
                                }
                                return;
                            }
                            // Si mientras llegaba la respuesta se eligió otro día (o se
                            // salió de la pantalla), no se pisa lo que se está mostrando.
                            if (window._buscadorAhorro !== estado || estado.dia !== dia) return;
                        }
                        _buscadorAhorroRender(cont, funciones, dia, estado);
                    };

                    function _buscadorAhorroRender(cont, funciones, dia, estado) {
                        const esHoy = dia === _buscadorAhorroDias()[0].iso;
                        const ahora = _buscadorAhorroMinutosAhora();
                        // De hoy, solo las que todavía no empezaron.
                        const vigentes = esHoy
                            ? funciones.filter(f => _buscadorAhorroHoraAMinutos(f.horario) >= ahora)
                            : funciones;
                        const conPrecio = vigentes.filter(f => f.precioReferencia != null);

                        if (!conPrecio.length) {
                            let mensaje;
                            if (!funciones.length) {
                                mensaje = 'No encontramos funciones para ese día en la zona elegida. Probá con otro día.';
                                window._buscadorBurbujaAhorro('sinFunciones');
                            } else if (!vigentes.length) {
                                mensaje = 'Ya no quedan funciones para hoy en la zona elegida. Probá con otro día.';
                                window._buscadorBurbujaAhorro('sinFunciones');
                            } else {
                                mensaje = 'Todavía no tenemos precios de los cines de esta zona. Probá con otra zona o con otro día.';
                                window._buscadorBurbujaAhorro('sinPrecios');
                            }
                            cont.innerHTML = `<div class="buscador-predictor-vacio">${mensaje}</div>`;
                            return;
                        }

                        // Una tarjeta por película + cine + formato + precio: el mismo
                        // precio se repite en todos los horarios de esa combinación.
                        const grupos = new Map();
                        conPrecio.forEach(f => {
                            const precio = _buscadorAhorroPrecioOrden(f);
                            const clave = [f.peliculaTitulo, f.cineNombre, f.formato || '', f.idioma || '', precio, f.promocion || '', !!f.tarifaReducida].join('\u0000');
                            if (!grupos.has(clave)) grupos.set(clave, { precio, funciones: [] });
                            grupos.get(clave).funciones.push(f);
                        });
                        const ordenados = [...grupos.values()].map(g => {
                            g.funciones.sort((a, b) => _buscadorAhorroHoraAMinutos(a.horario) - _buscadorAhorroHoraAMinutos(b.horario));
                            g.primera = _buscadorAhorroHoraAMinutos(g.funciones[0].horario);
                            return g;
                        }).sort((a, b) => (a.precio - b.precio) || (a.primera - b.primera));

                        // Cines de la zona que ese día no informan ningún precio.
                        const cinesConPrecio = new Set(conPrecio.map(f => f.cineNombre));
                        const cinesSinPrecio = new Set(vigentes.filter(f => !cinesConPrecio.has(f.cineNombre)).map(f => f.cineNombre)).size;

                        const nombreZona = (PROVINCIAS_CARTELERA.find(([slug]) => slug === estado.provincia) || [])[1] || 'la provincia';
                        const avisoZona = funciones[0] && funciones[0].zonaAmpliada
                            ? `<p class="ahorro-aviso">No encontramos funciones en ${_buscadorAhorroEsc(estado.localidad)} para ese día. Te mostramos las de ${_buscadorAhorroEsc(nombreZona)}.</p>`
                            : '';
                        const encabezado = `<p class="ahorro-encabezado">Desde <strong>${CarteleraPrecio.monto(ordenados[0].precio)}</strong> por entrada en tu zona.</p>`;

                        const tarjetas = ordenados.map(g => {
                            const f = g.funciones[0];
                            const logo = window._buscadorLogoParaCine ? window._buscadorLogoParaCine(f.cineNombre) : null;
                            const visibles = g.funciones.length <= BUSCADOR_AHORRO_MAX_HORARIOS + 1
                                ? g.funciones : g.funciones.slice(0, BUSCADOR_AHORRO_MAX_HORARIOS);
                            const ocultas = g.funciones.length - visibles.length;
                            const horarios = visibles.map(x => `<span class="ahorro-horario">${CarteleraPrecio.hora(x.horario)}</span>`).join('')
                                + (ocultas > 0 ? `<span class="ahorro-horario ahorro-mas">+${ocultas}</span>` : '');
                            const formato = [f.formato, f.idioma].filter(Boolean).map(_buscadorAhorroEsc).join(' · ');
                            return `
                                <div class="ahorro-card">
                                    ${f.poster ? `<img src="${_buscadorAhorroEsc(f.poster)}" alt="${_buscadorAhorroEsc(f.peliculaTitulo)}" class="ahorro-poster" loading="lazy">` : ''}
                                    <div class="ahorro-info">
                                        <div class="ahorro-pelicula">${_buscadorAhorroEsc(f.peliculaTitulo)}</div>
                                        <div class="ahorro-cine">${logo ? `<img src="${logo}" alt="">` : ''}<span>${_buscadorAhorroEsc(f.cineNombre)}</span></div>
                                        ${formato ? `<div class="ahorro-formato">${formato}</div>` : ''}
                                        <div class="ahorro-horarios">${horarios}</div>
                                        <div class="ahorro-precio">${CarteleraPrecio.celda(f)}</div>
                                    </div>
                                </div>
                            `;
                        }).join('');

                        const nota = cinesSinPrecio > 0
                            ? `<p class="ahorro-nota">${cinesSinPrecio === 1 ? '1 cine de la zona no informa precio y no aparece acá.' : cinesSinPrecio + ' cines de la zona no informan precio y no aparecen acá.'}</p>`
                            : '';

                        cont.innerHTML = avisoZona + encabezado + tarjetas + nota;
                        window._buscadorBurbujaAhorro('resultado');
                    }

                    // ============================================================
                    // Cartelera — "Cine argentino" (por ahora, Espacios INCAA)
                    // ============================================================
                    // Zona primero (mismas pantallas que Modo ahorro), después las
                    // películas que se dan en los Espacios INCAA de esa zona, en el
                    // mismo carrusel que "¿Alguna recomendación?", y al elegir una,
                    // sus funciones solo en esas salas, con el filtro de días de
                    // siempre (pantalla compartida con "Ya sé qué quiero ver").
                    var BUSCADOR_ARGENTINO_LARGO_SINOPSIS = 260;

                    window._buscadorAbrirCarteleraArgentino = function() {
                        window._buscadorCarteleraModoDonde = 'argentino';
                        document.getElementById('buscadorCarteleraDondeSubtitulo').textContent = '¿Dónde querés ver cine argentino?';
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                        window._buscadorBurbujaArgentino('donde');
                    };

                    window._buscadorBurbujaArgentino = function(paso) {
                        const n = _buscadorPrimerNombre();
                        const c = n ? `, ${n}` : '';
                        const mensajes = {
                            donde: `Busquemos cine argentino en los Espacios INCAA${c}. Decime dónde estás.`,
                            buscando: `Buscando qué se da en los Espacios INCAA de tu zona${c}...`,
                            resultado: `Estas son las películas argentinas en los Espacios INCAA de tu zona${c}. Elegí una y te muestro las funciones.`,
                            vacio: `Todavía no hay películas argentinas en los Espacios INCAA de esa zona${c}.`,
                            error: `No pude traer las películas${c}. Intentá de nuevo.`
                        };
                        if (mensajes[paso]) window._buscadorSetBurbuja(mensajes[paso]);
                    };

                    function _buscadorArgentinoSinopsis(texto) {
                        if (!texto) return 'Sin sinopsis disponible.';
                        const limpio = String(texto).trim();
                        return limpio.length > BUSCADOR_ARGENTINO_LARGO_SINOPSIS
                            ? limpio.slice(0, BUSCADOR_ARGENTINO_LARGO_SINOPSIS).replace(/\s+\S*$/, '') + '…'
                            : limpio;
                    }

                    window._buscadorCarteleraMostrarArgentino = async function(provincia, localidad) {
                        const zona = { provincia, localidad };
                        window._buscadorArgentinoZona = zona;
                        window._buscadorArgentinoPeliculas = [];

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraArgentino').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-recomendacion', 'buscador-sheet-alto');

                        // "¿Alguna recomendación?" usa los mismos ids de carrusel y puntitos:
                        // se vacía su lista para que no haya dos carruseles con el mismo id.
                        const listaReco = document.getElementById('buscadorCarteleraRecomendacionLista');
                        if (listaReco) listaReco.innerHTML = '';

                        const lista = document.getElementById('buscadorCarteleraArgentinoLista');
                        lista.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Buscando películas en los Espacios INCAA...</span>
                            </div>
                        `;
                        window._buscadorBurbujaArgentino('buscando');

                        let data;
                        try {
                            const params = new URLSearchParams({ provincia, soloArgentinas: 'true' });
                            if (localidad) params.set('localidad', localidad);
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/cadenas/${encodeURIComponent('Espacios INCAA')}/peliculas?${params}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error('status ' + res.status);
                            data = await res.json();
                        } catch (e) {
                            if (window._buscadorArgentinoZona !== zona) return;
                            lista.innerHTML = '<div class="buscador-predictor-vacio">No pudimos traer las películas. Intentá de nuevo.</div>';
                            window._buscadorBurbujaArgentino('error');
                            return;
                        }
                        // Si mientras llegaba la respuesta se volvió atrás, no se pisa nada.
                        if (window._buscadorArgentinoZona !== zona) return;

                        const peliculas = (data && data.peliculas) || [];
                        if (!peliculas.length) {
                            lista.innerHTML = '<div class="buscador-predictor-vacio">Todavía no hay películas argentinas en los Espacios INCAA de esta zona. Probá con otra provincia o localidad.</div>';
                            window._buscadorBurbujaArgentino('vacio');
                            return;
                        }
                        window._buscadorArgentinoPeliculas = peliculas;

                        const nombreZona = (PROVINCIAS_CARTELERA.find(([slug]) => slug === provincia) || [])[1] || 'la provincia';
                        const aviso = data.zonaAmpliada
                            ? `<p class="buscador-predictor-vacio" style="margin:0 0 0.6rem; text-align:left;">No hay películas argentinas en los Espacios INCAA de ${_buscadorAhorroEsc(localidad)}. Te mostramos las de ${_buscadorAhorroEsc(nombreZona)}.</p>`
                            : '';

                        lista.innerHTML = aviso + `
                            <div class="buscador-recomendacion-carrusel" id="buscadorRecomendacionCarrusel">
                                ${peliculas.map((p, i) => `
                                    <div class="buscador-recomendacion-slide">
                                        <p class="buscador-recomendacion-numero">${i + 1} de ${peliculas.length}</p>
                                        <div class="buscador-recomendacion-card" onclick="window._buscadorArgentinoElegirPelicula(${i})">
                                            <div class="buscador-recomendacion-poster">
                                                <img src="${_buscadorAhorroEsc(p.poster || '')}" alt="${_buscadorAhorroEsc(p.titulo)}" loading="lazy">
                                            </div>
                                            <div class="buscador-recomendacion-info">
                                                <h4>${_buscadorAhorroEsc(p.titulo)}</h4>
                                                <div class="buscador-recomendacion-generos">${p.salas === 1 ? 'En 1 sala INCAA' : `En ${p.salas} salas INCAA`}${(p.generos || []).length ? ' · ' + p.generos.map(_buscadorAhorroEsc).join(' · ') : ''}</div>
                                                <p class="buscador-recomendacion-mensaje">${_buscadorAhorroEsc(_buscadorArgentinoSinopsis(p.sinopsis))}</p>
                                            </div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                            <div class="buscador-recomendacion-dots" id="buscadorRecomendacionDots"></div>
                        `;
                        window._buscadorRecomendacionInicializarDots(peliculas.length);
                        window._buscadorBurbujaArgentino('resultado');
                    };

                    window._buscadorArgentinoElegirPelicula = function(indice) {
                        const p = (window._buscadorArgentinoPeliculas || [])[indice];
                        const zona = window._buscadorArgentinoZona;
                        if (!p || !zona) return;
                        window._buscadorPeliculaElegida = { slug: p.slug, nombre: p.titulo };
                        document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-recomendacion');
                        window._buscadorCarteleraMostrarFuncionesDePeliculaPorGeografia(zona.provincia, zona.localidad);
                    };

                    // "Volver" desde las películas: a provincia y localidad, con lo elegido.
                    window._buscadorVolverDesdeArgentino = function() {
                        window._buscadorArgentinoZona = null;
                        document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-recomendacion');
                        document.getElementById('buscadorNivel3CarteleraArgentino').style.display = 'none';
                        window._buscadorCarteleraAbrirProvinciaLocalidad();
                    };

                    // ============================================================
                    // Cartelera — enlaces de Integraciones: "Sorteos" y "Promos y bancos"
                    // ============================================================
                    // Las cadenas que se cargan en el admin (Integraciones), con el mismo
                    // estilo de "Por cadena de cine". Al tocar una se abre su sitio
                    // oficial en otra pestaña, a través del back, que cuenta el clic
                    // antes de redirigir. Una sola función arma la grilla para los dos
                    // atajos; cada uno le pasa su pantalla, su tipo y sus textos.
                    async function _buscadorMostrarEnlacesIntegracion(opciones) {
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        const pantalla = document.getElementById(opciones.pantallaId);
                        pantalla.style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-ancho', 'buscador-sheet-alto');

                        const n = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(opciones.burbuja(n ? `, ${n}` : ''));

                        buscadorInyectarEstilosCadenas();
                        const grid = document.getElementById(opciones.gridId);
                        grid.innerHTML = `<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> ${opciones.cargando}</div>`;

                        let enlaces;
                        try {
                            const res = await fetch(`${CONFIG.API_URL}/public/integraciones/enlaces?tipo=${encodeURIComponent(opciones.tipo)}`);
                            if (!res.ok) throw new Error('status ' + res.status);
                            enlaces = await res.json();
                        } catch (e) {
                            grid.innerHTML = `<div class="buscador-predictor-vacio">${opciones.error}</div>`;
                            return;
                        }
                        if (pantalla.style.display !== 'block') return;

                        if (!enlaces.length) {
                            grid.innerHTML = `<div class="buscador-predictor-vacio">${opciones.vacio}</div>`;
                            return;
                        }

                        grid.innerHTML = enlaces.map(e => {
                            const nombre = window._buscadorNombreCadena(e.cadena);
                            const logo = window._buscadorLogoParaCadena(e.cadena);
                            const icono = logo
                                ? `<img src="${_buscadorAhorroEsc(logo)}" alt="${_buscadorAhorroEsc(nombre)}">`
                                : `<i class="fas ${opciones.iconoSinLogo} buscador-cine-sinlogo"></i>`;
                            const titulo = e.titulo || opciones.tituloPorDefecto(nombre);
                            return `
                                <div class="buscador-cine-item" role="link" tabindex="0" title="${_buscadorAhorroEsc(titulo)}"
                                     onclick="window._buscadorAbrirEnlaceIntegracion(${Number(e.id)})"
                                     onkeydown="if (event.key === 'Enter') window._buscadorAbrirEnlaceIntegracion(${Number(e.id)})">
                                    <div class="buscador-cine-logo-wrap">${icono}</div>
                                    <span>${_buscadorAhorroEsc(nombre)}</span>
                                </div>
                            `;
                        }).join('');
                    }

                    // Se abre en otra pestaña: Cinemarketer queda abierto atrás.
                    window._buscadorAbrirEnlaceIntegracion = function(id) {
                        window.open(`${CONFIG.API_URL}/public/integraciones/ir/${encodeURIComponent(id)}`, '_blank', 'noopener');
                    };
                    // Nombre anterior, por si quedó alguna referencia.
                    window._buscadorAbrirSorteo = window._buscadorAbrirEnlaceIntegracion;

                    // "Sorteos"
                    window._buscadorAbrirCarteleraSorteos = function() {
                        return _buscadorMostrarEnlacesIntegracion({
                            pantallaId: 'buscadorNivel3CarteleraSorteos',
                            gridId: 'buscadorSorteosGrid',
                            tipo: 'SORTEO',
                            iconoSinLogo: 'fa-gift',
                            tituloPorDefecto: nombre => `Sorteos de ${nombre}`,
                            burbuja: c => `Estos son los sorteos que tienen hoy los cines${c}. Elegí uno y te llevo.`,
                            cargando: 'Cargando sorteos...',
                            vacio: 'Por ahora no hay sorteos de cines. Volvé pronto.',
                            error: 'No pudimos cargar los sorteos. Intentá de nuevo.'
                        });
                    };

                    // "Promos y bancos" — primero se elige el camino: por cadena de cine
                    // (enlaces de Integraciones) o por banco/billetera (próximamente).
                    window._buscadorAbrirCarteleraPromos = function() {
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraPromos').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-ancho', 'buscador-sheet-alto');
                        const n = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(n
                            ? `¿Cómo querés buscar promociones, ${n}? Por cine o por tu banco o billetera.`
                            : '¿Cómo querés buscar promociones? Por cine o por tu banco o billetera.');
                    };

                    window._buscadorAbrirPromosPorCadena = function() {
                        return _buscadorMostrarEnlacesIntegracion({
                            pantallaId: 'buscadorNivel3CarteleraPromosCadena',
                            gridId: 'buscadorPromosCadenaGrid',
                            tipo: 'PROMO_CADENA',
                            iconoSinLogo: 'fa-tags',
                            tituloPorDefecto: nombre => `Promociones de ${nombre}`,
                            burbuja: c => `Estas son las cadenas con promociones${c}. Elegí una y te llevo a su sitio.`,
                            cargando: 'Cargando promociones...',
                            vacio: 'Por ahora no hay promociones de cines cargadas. Volvé pronto.',
                            error: 'No pudimos cargar las promociones. Intentá de nuevo.'
                        });
                    };

                    window._buscadorPromosPorBancoProximamente = function() {
                        const n = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(n
                            ? `Muy pronto vas a poder ver qué beneficios tiene tu banco o billetera en cada cine, ${n}.`
                            : 'Muy pronto vas a poder ver qué beneficios tiene tu banco o billetera en cada cine.');
                    };

                           // Muestra la pantalla de resultado con el estado de
                           // "pensando" — se llama antes de cualquier fetch, para que
                           // el usuario vea la transición de pantalla de inmediato.
                           window._buscadorCarteleraMostrarPensando = function() {
                               document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                               document.getElementById('buscadorNivel3CarteleraDondeResultado').style.display = 'block';
                               document.getElementById('buscadorCarteleraDondeResultado').innerHTML = `
                                   <div class="buscador-pensando">
                                       <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                       <span>Cargando resultados...</span>
                                   </div>
                               `;
                           };

                           window._buscadorVolverANivel3CarteleraDonde = function() {
                               document.getElementById('buscadorNivel3CarteleraDondeResultado').style.display = 'none';
                               document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                               if (window._buscadorCarteleraModoDonde === 'pelicula') window._buscadorBurbujaCarteleraDondePelicula();
                               else window._buscadorBurbujaSalida('donde');
                           };

                           window._buscadorCarteleraUsarGeolocalizacion = function() {
                               if (!navigator.geolocation) {
                                   window._buscadorCarteleraMostrarPensando();
                                   document.getElementById('buscadorCarteleraDondeResultado').innerHTML =
                                       '<div class="buscador-predictor-vacio">Tu navegador no soporta geolocalización. Volvé y probá con una de las otras opciones.</div>';
                                   return;
                               }
                               window._buscadorCarteleraMostrarPensando();
                               navigator.geolocation.getCurrentPosition(
                                   (pos) => window._buscadorCarteleraBuscarPorCoordenadas(pos.coords.latitude, pos.coords.longitude),
                                   () => {
                                       document.getElementById('buscadorCarteleraDondeResultado').innerHTML =
                                           '<div class="buscador-predictor-vacio">No pudimos acceder a tu ubicación. Volvé y probá con una de las otras opciones.</div>';
                                   }
                               );
                           };

                           window._buscadorCarteleraBuscarPorCoordenadas = async function(lat, lng) {
                               try {
                                   const token = localStorage.getItem('token');
                                   const res = await fetch(`${CONFIG.API_URL}/cartelera/cines-cercanos?lat=${lat}&lng=${lng}`, {
                                       headers: { 'Authorization': `Bearer ${token}` }
                                   });
                                   if (!res.ok) throw new Error();
                                   const cines = await res.json();
                                   window._buscadorCarteleraRenderCines(cines, true);
                               } catch (e) {
                                   document.getElementById('buscadorCarteleraDondeResultado').innerHTML =
                                       '<div class="buscador-predictor-vacio">No pudimos traer los cines. Volvé e intentá de nuevo.</div>';
                               }
                           };

                    // Provincias que cubrimos hoy — mismas 15 que scrapea el
                    // backend. Lista fija y chica, no hace falta pedirla al
                    // servidor.
                    // Las 24 provincias reales del país — mismo catálogo que
                    // Mi Cuenta, completo, sin recortar a lo que hoy cubre el
                    // scraper. Para las que todavía no scrapeamos (marcadas
                    // abajo), elegirlas simplemente va a dar "no encontramos
                    // cines ahí todavía" — es honesto, no las escondemos.
                    var PROVINCIAS_CARTELERA = [
                        ['caba', 'Ciudad Autónoma de Buenos Aires'], ['buenos-aires', 'Buenos Aires'],
                        ['catamarca', 'Catamarca'], ['chaco', 'Chaco'], ['chubut', 'Chubut'],
                        ['cordoba', 'Córdoba'], ['corrientes', 'Corrientes'], ['entre-rios', 'Entre Ríos'],
                        ['formosa', 'Formosa'], ['jujuy', 'Jujuy'], ['la-pampa', 'La Pampa'],
                        ['la-rioja', 'La Rioja'], ['mendoza', 'Mendoza'], ['misiones', 'Misiones'],
                        ['neuquen', 'Neuquén'], ['rio-negro', 'Río Negro'], ['salta', 'Salta'],
                        ['san-juan', 'San Juan'], ['san-luis', 'San Luis'], ['santa-cruz', 'Santa Cruz'],
                        ['santa-fe', 'Santa Fe'], ['santiago-del-estero', 'Santiago del Estero'],
                        ['tierra-del-fuego', 'Tierra del Fuego'], ['tucuman', 'Tucumán'],
                    ];

                    // Mismo catálogo que usa Configuración > Mi Cuenta.
                    var LOCALIDADES_CARTELERA = {
                        'buenos-aires': ['La Plata','Mar del Plata','Bahía Blanca','Quilmes','Lanús','Lomas de Zamora','Almirante Brown','Berazategui','Florencio Varela','Tigre','San Isidro','Vicente López','General San Martín','Tres de Febrero','Morón','Hurlingham','Ituzaingó','Merlo','Moreno','General Rodríguez','Luján','Campana','Zárate','San Nicolás','Tandil','Azul','Olavarría','Necochea','Junín','Pergamino','Pehuajó','Rojas','Trenque Lauquen','Chivilcoy','Mercedes','Lobos','Chascomús','Dolores','Pinamar','Villa Gesell','Miramar'],
                        'cordoba': ['Córdoba','Villa Carlos Paz','Río Cuarto','San Francisco','Villa María','Alta Gracia','Jesús María','Bell Ville','Río Tercero','Cosquín','La Falda','Cruz del Eje','Laboulaye','Marcos Juárez','Villa Dolores'],
                        'santa-fe': ['Rosario','Santa Fe','Rafaela','Venado Tuerto','Santo Tomé','Reconquista','Villa Constitución','Casilda','Cañada de Gómez','Esperanza','Las Rosas','Firmat'],
                        'mendoza': ['Mendoza','San Rafael','Godoy Cruz','Luján de Cuyo','Maipú','Guaymallén','Las Heras','Rivadavia','General Alvear','Malargüe','Tunuyán'],
                        'tucuman': ['San Miguel de Tucumán','Yerba Buena','Tafí Viejo','Concepción','Aguilares','Banda del Río Salí','Famailla'],
                        'salta': ['Salta','San Ramón de la Nueva Orán','Tartagal','Rosario de la Frontera','Metán','Cafayate'],
                        'misiones': ['Posadas','Oberá','Eldorado','Puerto Iguazú','Apóstoles','Leandro N. Alem'],
                        'chaco': ['Resistencia','Presidencia Roque Sáenz Peña','Villa Ángela','Charata','General San Martín'],
                        'entre-rios': ['Paraná','Concordia','Gualeguaychú','Concepción del Uruguay','Colón','Victoria','La Paz'],
                        'corrientes': ['Corrientes','Goya','Paso de los Libres','Mercedes','Curuzú Cuatiá'],
                        'jujuy': ['San Salvador de Jujuy','Palpalá','San Pedro de Jujuy','Libertador General San Martín','Humahuaca'],
                        'rio-negro': ['Viedma','San Carlos de Bariloche','Cipolletti','Allen','Roca','El Bolsón'],
                        'neuquen': ['Neuquén','San Martín de los Andes','Zapala','Cutral Có','Centenario'],
                        'formosa': ['Formosa','Clorinda','Pirané','El Colorado'],
                        'la-pampa': ['Santa Rosa','General Pico','Realicó','Eduardo Castex'],
                        'san-juan': ['San Juan','Rivadavia','Pocito','Chimbas','Rawson','Caucete'],
                        'san-luis': ['San Luis','Villa Mercedes','Merlo','Quines'],
                        'santiago-del-estero': ['Santiago del Estero','La Banda','Termas de Río Hondo','Añatuya','Frías'],
                        'catamarca': ['San Fernando del Valle de Catamarca','Andalgalá','Belén','Tinogasta'],
                        'la-rioja': ['La Rioja','Chilecito','Aimogasta','Chepes'],
                        'chubut': ['Rawson','Comodoro Rivadavia','Puerto Madryn','Trelew','Esquel','Rada Tilly'],
                        'santa-cruz': ['Río Gallegos','Caleta Olivia','El Calafate','Pico Truncado','Puerto Deseado'],
                        'tierra-del-fuego': ['Ushuaia','Río Grande','Tolhuin'],
                        'caba': ['Palermo','Belgrano','Caballito','Flores','San Telmo','La Boca','Recoleta','Almagro','Boedo','Villa Crespo','Núñez','Colegiales','Chacarita','Villa del Parque','Liniers','Mataderos','Parque Patricios','Barracas','San Cristóbal','Monserrat','Puerto Madero','Devoto','Villa Urquiza'],
                    };

                    window._buscadorCarteleraAbrirProvinciaLocalidad = function() {
                        document.getElementById('buscadorCarteleraProvinciaLocalidadSubtitulo').textContent = '¿Dónde?';
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraProvinciaLocalidad').style.display = 'block';

                        window._buscadorBurbujaCarteleraProvinciaLocalidad();

                        const selectProv = document.getElementById('buscadorCarteleraProvinciaSelect');

                        // Si ya se había elegido algo antes (el usuario avanzó
                        // y volvió), no se resetea — se preserva la selección.
                        if (selectProv.options.length > 1) return;

                        selectProv.innerHTML = '<option value="">Elegí una provincia...</option>' +
                            PROVINCIAS_CARTELERA.map(([slug, nombre]) => `<option value="${slug}">${nombre}</option>`).join('');
                        selectProv.value = '';

                        const selectLoc = document.getElementById('buscadorCarteleraLocalidadSelect');
                        selectLoc.innerHTML = '<option value="">Elegí primero una provincia...</option>';
                        selectLoc.disabled = true;

                        window._buscadorCarteleraActualizarBotonContinuar();
                    };

                    // Busca, sin distinguir mayúsculas/acentos, cuál opción
                    // de una lista [slug, nombre] coincide con un texto del
                    // perfil — el perfil guarda texto libre, no el slug
                    // exacto que usamos internamente.
                    function _buscadorCarteleraBuscarCoincidencia(texto, opciones) {
                        const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                        const query = normalizar(texto);
                        const match = opciones.find(([slug, nombre]) => normalizar(nombre) === query || normalizar(slug) === query);
                        return match ? match[0] : null;
                    }

                    window._buscadorCarteleraUsarMiUbicacionPerfil = async function() {
                        let provinciaPerfil = '';
                        let localidadPerfil = '';
                        try {
                            const profile = await API.getProfile();
                            provinciaPerfil = profile.provincia || '';
                            localidadPerfil = profile.localidad || '';
                        } catch (e) {}

                        window._buscadorCarteleraAbrirProvinciaLocalidad();
                        document.getElementById('buscadorCarteleraProvinciaLocalidadSubtitulo').textContent = 'Confirmá tu ubicación';

                        // Sin datos en el perfil: se abren igual los combos,
                        // vacíos, para que el usuario elija a mano — no hay
                        // nada más que hacer acá.
                        if (!provinciaPerfil) return;

                        const selectProv = document.getElementById('buscadorCarteleraProvinciaSelect');
                        const slugProvincia = provinciaPerfil
                            ? _buscadorCarteleraBuscarCoincidencia(provinciaPerfil, PROVINCIAS_CARTELERA)
                            : null;

                        if (!slugProvincia) {
                            // No se pudo relacionar la provincia del perfil
                            // con ninguna que cubrimos — se deja para que el
                            // usuario elija a mano, sin trabar el flujo.
                            return;
                        }

                        selectProv.value = slugProvincia;
                        window._buscadorCarteleraProvinciaCambio();

                        if (localidadPerfil) {
                            const selectLoc = document.getElementById('buscadorCarteleraLocalidadSelect');
                            const opcionesLoc = Array.from(selectLoc.options).map(o => [o.value, o.textContent]);
                            const matchLocalidad = _buscadorCarteleraBuscarCoincidencia(localidadPerfil, opcionesLoc);
                            if (matchLocalidad) {
                                selectLoc.value = matchLocalidad;
                                window._buscadorCarteleraActualizarBotonContinuar();
                            }
                        }
                    };

                    window._buscadorVolverANivel3CarteleraDondeDesdeCombos = function() {
                        document.getElementById('buscadorNivel3CarteleraProvinciaLocalidad').style.display = 'none';
                        document.getElementById('buscadorNivel3CarteleraDonde').style.display = 'block';
                        if (window._buscadorCarteleraModoDonde === 'pelicula') window._buscadorBurbujaCarteleraDondePelicula();
                        else if (window._buscadorCarteleraModoDonde === 'ahorro') window._buscadorBurbujaAhorro('donde');
                        else if (window._buscadorCarteleraModoDonde === 'argentino') window._buscadorBurbujaArgentino('donde');
                        else window._buscadorBurbujaSalida('donde');
                    };

                    window._buscadorCarteleraProvinciaCambio = function() {
                        const provincia = document.getElementById('buscadorCarteleraProvinciaSelect').value;
                        const selectLoc = document.getElementById('buscadorCarteleraLocalidadSelect');
                        window._buscadorCarteleraActualizarBotonContinuar();

                        if (!provincia) {
                            selectLoc.innerHTML = '<option value="">Elegí primero una provincia...</option>';
                            selectLoc.disabled = true;
                            return;
                        }

                        const localidades = LOCALIDADES_CARTELERA[provincia] || [];
                        selectLoc.innerHTML = '<option value="">Elegí una localidad...</option>' +
                            localidades.map(l => `<option value="${l}">${l}</option>`).join('');
                        selectLoc.disabled = false;
                    };

                    window._buscadorCarteleraLocalidadCambio = function() {
                        window._buscadorCarteleraActualizarBotonContinuar();
                    };

                    window._buscadorCarteleraActualizarBotonContinuar = function() {
                        const provincia = document.getElementById('buscadorCarteleraProvinciaSelect').value;
                        const localidad = document.getElementById('buscadorCarteleraLocalidadSelect').value;
                        const btn = document.getElementById('buscadorCarteleraContinuarBtn');
                        const habilitado = !!provincia && !!localidad;
                        btn.disabled = !habilitado;
                        btn.style.opacity = habilitado ? '1' : '0.4';
                        btn.style.pointerEvents = habilitado ? 'auto' : 'none';
                    };

                    window._buscadorCarteleraAbrirCuando = function() {
                        const provincia = document.getElementById('buscadorCarteleraProvinciaSelect').value;
                        const localidad = document.getElementById('buscadorCarteleraLocalidadSelect').value;

                        if (window._buscadorCarteleraModoDonde === 'pelicula') {
                            window._buscadorCarteleraMostrarFuncionesDePeliculaPorGeografia(provincia, localidad);
                            return;
                        }

                        if (window._buscadorCarteleraModoDonde === 'ahorro') {
                            window._buscadorCarteleraMostrarAhorro(provincia, localidad);
                            return;
                        }

                        if (window._buscadorCarteleraModoDonde === 'argentino') {
                            window._buscadorCarteleraMostrarArgentino(provincia, localidad);
                            return;
                        }

                        window._buscadorCarteleraSalida = { provincia, localidad };

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraCuando').style.display = 'block';
                        window._buscadorBurbujaSalida('cuando');

                        const fechaInput = document.getElementById('buscadorCarteleraFechaInput');
  fechaInput.min = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }); // no se puede elegir una fecha pasada
                        fechaInput.value = '';
                        document.getElementById('buscadorCarteleraHorarioSelect').value = '';
                        window._buscadorCarteleraActualizarBotonCuandoContinuar();
                    };

                    window._buscadorCarteleraActualizarBotonCuandoContinuar = function() {
                        const fecha = document.getElementById('buscadorCarteleraFechaInput').value;
                        const btn = document.getElementById('buscadorCarteleraCuandoContinuarBtn');
                        btn.disabled = !fecha;
                        btn.style.opacity = fecha ? '1' : '0.4';
                        btn.style.pointerEvents = fecha ? 'auto' : 'none';
                    };

                    window._buscadorVolverANivel3ProvinciaLocalidad = function() {
                        document.getElementById('buscadorNivel3CarteleraCuando').style.display = 'none';
                        document.getElementById('buscadorNivel3CarteleraProvinciaLocalidad').style.display = 'block';
                        window._buscadorBurbujaCarteleraProvinciaLocalidad();
                    };

                    window._buscadorCarteleraConfirmarCuando = function() {
                        window._buscadorCarteleraSalida.fecha = document.getElementById('buscadorCarteleraFechaInput').value;
                        window._buscadorCarteleraSalida.horario = document.getElementById('buscadorCarteleraHorarioSelect').value;

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraPresupuesto').style.display = 'block';
                        document.getElementById('buscadorCarteleraPresupuestoSelect').value = '';
                        window._buscadorBurbujaSalida('presupuesto');
                    };

                    window._buscadorVolverANivel3CarteleraCuando = function() {
                        document.getElementById('buscadorNivel3CarteleraPresupuesto').style.display = 'none';
                        document.getElementById('buscadorNivel3CarteleraCuando').style.display = 'block';
                        window._buscadorBurbujaSalida('cuando');
                    };

                    window._buscadorCarteleraConfirmarPresupuesto = async function() {
                        window._buscadorCarteleraSalida.presupuesto = document.getElementById('buscadorCarteleraPresupuestoSelect').value || null;

                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraResultadoSalida').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-alto');
                        window._buscadorBurbujaSalida('armando');

                        const lista = document.getElementById('buscadorCarteleraResultadoSalidaLista');
                        lista.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Armando tu salida...</span>
                            </div>
                        `;

                        const { provincia, localidad, fecha, horario } = window._buscadorCarteleraSalida;
                        const params = new URLSearchParams({ provincia, fecha });
                        if (localidad) params.set('localidad', localidad);
                        if (horario) params.set('horario', horario);

                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/organizar-salida?${params}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error();
                            const funciones = await res.json();

                            // Filtro de presupuesto:solo descarta funciones
                            // con precio CONOCIDO por encima del tope — las
                            // que no tienen precio de referencia se muestran
                            // igual, porque no hay forma de saber si entran
                            // o no dentro del presupuesto.
                            let funcionesFiltradas = funciones;
                            let ocultasPorPresupuesto = 0;
                            const presupuesto = window._buscadorCarteleraSalida.presupuesto;
                            if (presupuesto && presupuesto !== 'mas30000') {
                                const tope = parseInt(presupuesto, 10);
                                funcionesFiltradas = funciones.filter(f => {
                                    // Un 2x1 no baja lo que paga quien va solo: para el
                                    // presupuesto se usa el precio regular de la entrada.
                                    const precioPresupuesto = CarteleraPrecio.precioParaPresupuesto(f);
                                    const dentro = precioPresupuesto == null || precioPresupuesto <= tope;
                                    if (!dentro) ocultasPorPresupuesto++;
                                    return dentro;
                                });
                            }

                            if (!funcionesFiltradas.length) {
                                lista.innerHTML = ocultasPorPresupuesto > 0
                                    ? '<div class="buscador-predictor-vacio">Todas las funciones que encontramos superan el presupuesto elegido. Probá con un rango más amplio.</div>'
                                    : '<div class="buscador-predictor-vacio">No encontramos funciones para esa fecha/zona todavía — probá con otra fecha o ampliá la búsqueda.</div>';
                                window._buscadorBurbujaSalida(ocultasPorPresupuesto > 0 ? 'superaPresupuesto' : 'sinFunciones');
                                return;
                            }

                            // Si en la localidad elegida no había funciones, el backend amplió
                            // la zona (a toda la provincia, en CABA a toda la ciudad) y lo marca
                            // en cada función.
                            const nombreZona = (PROVINCIAS_CARTELERA.find(([slug]) => slug === provincia) || [])[1] || 'la provincia';
                            const avisoZona = (funciones.length && funciones[0].zonaAmpliada)
                                ? `<p style="color:#999; font-size:0.78rem; margin-bottom:0.8rem;">No encontramos funciones en ${localidad} para esa búsqueda. Te mostramos las de ${nombreZona}.</p>`
                                : '';

                            const avisoPresupuesto = ocultasPorPresupuesto > 0
                                ? `<p style="color:#999; font-size:0.78rem; margin-bottom:0.8rem;">Se ocultaron ${ocultasPorPresupuesto} función(es) por encima del presupuesto elegido.</p>`
                                : '';

                            // Agrupadas por película. Cada una es un póster con un botón "Ver salida": al tocarlo se abre
                            // el modal de funciones (cartelera-modal.js), que muestra los cines de la zona con sus
                            // horarios y precios. Ese modal va por encima de este buscador: al cerrarlo, esta grilla
                            // sigue abierta.
                            const porPelicula = {};
                            funcionesFiltradas.forEach(f => {
                                if (!porPelicula[f.peliculaTitulo]) porPelicula[f.peliculaTitulo] = [];
                                porPelicula[f.peliculaTitulo].push(f);
                            });

                            // Lo que la persona eligió antes (día, franja horaria y presupuesto): el modal se lo
                            // recuerda en "Tu mejor salida".
                            const contexto = window._buscadorSalidaContexto(window._buscadorCarteleraSalida);

                            window._buscadorSalidaTarjetas = Object.keys(porPelicula).map(pelicula => {
                                const funcs = porPelicula[pelicula];
                                return {
                                    pelicula,
                                    poster: funcs[0].poster || '',
                                    // Género y duración de la película: el backend los manda en cada función y el modal
                                    // los muestra como etiquetas debajo del título.
                                    genero: funcs[0].genero,
                                    duracionMinutos: funcs[0].duracionMinutos,
                                    funciones: funcs,
                                    soloFunciones: true,   // sin slide de póster: el póster ya se tocó en los resultados
                                    contexto,
                                    cargarSinopsis: () => window._buscadorSalidaSinopsis(pelicula)
                                };
                            });

                            lista.innerHTML = avisoZona + avisoPresupuesto +
                                '<div class="buscador-resultado-grilla">' +
                                window._buscadorSalidaTarjetas.map((tarjeta, idx) => window._buscadorSalidaTarjetaHtml(tarjeta, idx)).join('') +
                                '</div>';
                            window._buscadorSalidaEnlazar(lista);
                            window._buscadorBurbujaSalida('resultado');
                        } catch (e) {
                            lista.innerHTML = '<div class="buscador-predictor-vacio">No pudimos armar los resultados. Intentá de nuevo.</div>';
                            window._buscadorBurbujaSalida('error');
                        }
                    };

                    window._buscadorVolverANivel3CarteleraPresupuesto = function() {
                        document.getElementById('buscadorNivel3CarteleraResultadoSalida').style.display = 'none';
                        document.getElementById('buscadorNivel3CarteleraPresupuesto').style.display = 'block';
                        document.getElementById('buscadorModalSheet').classList.remove('buscador-sheet-salida');
                        window._buscadorBurbujaSalida('presupuesto');
                    };

                    window._buscadorCarteleraUsarZonaPerfil = function() {
                               const zona = document.getElementById('buscadorCarteleraBtnPerfilZona').dataset.zona;
                               window._buscadorCarteleraBuscarPorTexto(zona);
                           };

                           window._buscadorCarteleraUsarTextoManual = function() {
                               const texto = document.getElementById('buscadorCarteleraCiudadInput').value.trim();
                               if (!texto) return;
                               window._buscadorCarteleraBuscarPorTexto(texto);
                           };

                           // Fallback sin coordenadas: filtra por el nombre del cine
                           // (ej. "Palermo" encuentra "Cinemark Palermo") — no es
                           // distancia real todavía, es un proxy simple hasta que
                           // tengamos dirección/localidad estructurada de cada cine.
                           window._buscadorCarteleraBuscarPorTexto = async function(texto) {
                               window._buscadorCarteleraMostrarPensando();
                               try {
                                   const token = localStorage.getItem('token');
                                   const res = await fetch(`${CONFIG.API_URL}/cartelera/cines-cercanos?texto=${encodeURIComponent(texto)}`, {
                                       headers: { 'Authorization': `Bearer ${token}` }
                                   });
                                   if (!res.ok) throw new Error();
                                   const cines = await res.json();
                                   window._buscadorCarteleraRenderCines(cines, false);
                               } catch (e) {
                                   document.getElementById('buscadorCarteleraDondeResultado').innerHTML =
                                       '<div class="buscador-predictor-vacio">No pudimos traer los cines. Volvé e intentá de nuevo.</div>';
                               }
                           };

                           window._buscadorCarteleraRenderCines = function(cines, conDistancia) {
                               const resultado = document.getElementById('buscadorCarteleraDondeResultado');
                               if (!cines.length) {
                                   resultado.innerHTML = '<div class="buscador-predictor-vacio">No encontramos cines con ese criterio (todavía solo cubrimos algunos cines de Buenos Aires).</div>';
                                   return;
                               }
                               resultado.innerHTML = cines.map(c => `
                                                       <p style="margin:0.4rem 0;">
                                                           ${c.nombre} ${conDistancia ? `— ${c.distanciaKm} km` : ''}
                                                       </p>
                                                   `).join('');
                                               };

                           // ============================================================
                           // Cartelera — "Por cadena de cine"
                           // ============================================================
                           window._buscadorAbrirCarteleraCadena = async function() {
                               document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                               document.getElementById('buscadorNivel3CarteleraCadena').style.display = 'block';
                               document.getElementById('buscadorModalSheet').classList.add('buscador-sheet-ancho', 'buscador-sheet-alto');

                               // El buscador arranca vacío cada vez que se entra a la pantalla.
                               const filtroCadenas = document.getElementById('buscadorCadenaFiltro');
                               if (filtroCadenas) filtroCadenas.value = '';

                               window._buscadorBurbujaCarteleraCadenas();

                               const grid = document.getElementById('buscadorCadenasGrid');
                               grid.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Cargando cadenas...</div>';

                               // Cada apertura de esta pantalla cancela el reintento de la anterior.
                               const intento = (window._buscadorCadenasIntento = (window._buscadorCadenasIntento || 0) + 1);
                               const inicio = Date.now();
                               const LIMITE_ESPERA_MS = 90000; // si en 90 segundos no cargaron las funciones, se avisa
                               const sigueAbierta = () => intento === window._buscadorCadenasIntento
                                   && document.getElementById('buscadorNivel3CarteleraCadena').style.display === 'block';

                               try {
                                   const token = localStorage.getItem('token');
                                   let cadenas = null;
                                   while (true) {
                                       const res = await fetch(`${CONFIG.API_URL}/cartelera/cadenas`, {
                                           headers: { 'Authorization': `Bearer ${token}` }
                                       });
                                       if (res.status === 503) {
                                           // El backend todavía está cargando las funciones (recién arrancó): no se
                                           // sabe qué cadenas tienen funciones. Se sigue mostrando "Cargando" y se
                                           // reintenta, en vez de mostrar cadenas sin filtrar o un error.
                                           if (!sigueAbierta()) return;
                                           if (Date.now() - inicio > LIMITE_ESPERA_MS) throw new Error('timeout');
                                           await new Promise(r => setTimeout(r, 3000));
                                           if (!sigueAbierta()) return;
                                           continue;
                                       }
                                       if (!res.ok) throw new Error();
                                       cadenas = await res.json();
                                       break;
                                   }
                                   if (!sigueAbierta()) return;

                                   if (!cadenas.length) {
                                       grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las cadenas.</div>';
                                       return;
                                   }

                            buscadorInyectarEstilosCadenas();
                            grid.innerHTML = cadenas.map(c => {
                                const nombre = window._buscadorNombreCadena(c);

                                // Cadena que todavía no se puede abrir: ícono genérico de cine, apagada,
                                // y al tocarla solo sale el aviso "Próximamente".
                                if (CADENAS_PROXIMAMENTE.includes(c)) {
                                    return `
                                    <div class="buscador-cine-item buscador-cine-proximamente" data-nombre="${nombre.replace(/"/g, '&quot;')}" aria-disabled="true" onclick="window._buscadorCadenaProximamente()" title="Próximamente">
                                        <div class="buscador-cine-logo-wrap"><i class="fas fa-film buscador-cine-sinlogo"></i></div>
                                        <span>${nombre}</span>
                                    </div>
                                `;
                                }

                                const logo = window._buscadorLogoParaCadena(c);
                                const icono = logo
                                    ? `<img src="${logo}" alt="${nombre}">`
                                    : `<i class="fas fa-building buscador-cine-sinlogo"></i>`;
                                return `
                                    <div class="buscador-cine-item" data-nombre="${nombre.replace(/"/g, '&quot;')}" onclick="window._buscadorSeleccionarCadena('${c.replace(/'/g, "\\'")}')" title="${nombre}">
                                        <div class="buscador-cine-logo-wrap">${icono}</div>
                                        <span>${nombre}</span>
                                    </div>
                                `;
                            }).join('');

                            // Si ya habían escrito algo mientras cargaban las cadenas, se aplica ahora.
                            if (filtroCadenas && filtroCadenas.value) window._buscadorFiltrarCadenas(filtroCadenas.value);
                            window._buscadorActivarCarruselAuto('buscadorCadenasGrid');
                        } catch (e) {
                            grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las cadenas. Intentá de nuevo.</div>';
                        }
                    };

                    // Elegir una cadena ya no va directo a funciones — primero
                    // muestra sus sucursales (mismo ícono que la cadena, o el
                    // genérico si no hay logo mapeado, con el nombre del cine).
                    window._buscadorSeleccionarCadena = async function(cadena) {
                        // Las cadenas "Próximamente" no se abren, ni siquiera si algo llama directo a esta función.
                        if (CADENAS_PROXIMAMENTE.includes(cadena)) {
                            window._buscadorCadenaProximamente();
                            return;
                        }
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraSucursales').style.display = 'block';
                        const nombreCadena = window._buscadorNombreCadena(cadena);
                        document.getElementById('buscadorCarteleraSucursalesTitulo').textContent = `Sucursales de ${nombreCadena}`;

                        window._buscadorCarteleraCadenaElegida = nombreCadena;   // para recuperar este mensaje al volver desde las funciones
                        window._buscadorBurbujaCarteleraSucursales();

                        const grid = document.getElementById('buscadorSucursalesGrid');
                        grid.innerHTML = '<div class="buscador-predictor-vacio"><i class="fas fa-spinner fa-spin"></i> Cargando sucursales...</div>';

                        try {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/cadenas/${encodeURIComponent(cadena)}/cines`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error();
                            const cines = await res.json();

                            if (!cines.length) {
                                grid.innerHTML = '<div class="buscador-predictor-vacio">No encontramos sucursales de esta cadena en los cines que ya tenemos cargados.</div>';
                                return;
                            }

                            // Ícono de cada sucursal: el suyo si lo tiene (ej. "Cinema Devoto"); si
                            // no, el de la cadena (ej. los Showcase con nombre propio, como
                            // "Norcenter"); y si tampoco, el genérico.
                            const logoCadena = window._buscadorLogoParaCadena(cadena);

                            grid.innerHTML = cines.map(c => {
                                // Se muestra el nombre visible (si el cine lo trae); el nombre del
                                // directorio es el que se usa para buscar sus funciones.
                                const nombreVisible = c.nombreVisible || c.nombre;
                                const logo = window._buscadorLogoParaCine(c.nombre) || logoCadena;
                                const icono = logo
                                    ? `<img src="${logo}" alt="${nombreVisible}">`
                                    : `<i class="fas fa-building buscador-cine-sinlogo"></i>`;
                                return `
                                <div class="buscador-cine-item" onclick="window._buscadorSeleccionarSucursal('${c.nombre.replace(/'/g, "\\'")}', ${c.id ?? 'null'})" title="${nombreVisible}">
                                    <div class="buscador-cine-logo-wrap">${icono}</div>
                                    <span>${nombreVisible}</span>
                                </div>
                            `;
                            }).join('');
                            window._buscadorActivarCarruselAuto('buscadorSucursalesGrid');

                            // Con una sola sucursal, ese paso intermedio no
                            // aporta nada — se salta directo a sus funciones.
                            // La bandera hace que "Volver" también salte ese
                            // paso al regresar (si no, quedaría una pantalla
                            // de sucursales con una sola opción sin sentido).
                            window._buscadorCarteleraSaltoSucursales = cines.length === 1;
                            if (cines.length === 1) {
                                window._buscadorSeleccionarSucursal(cines[0].nombre, cines[0].id);
                            }
                        } catch (e) {
                            grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar las sucursales. Intentá de nuevo.</div>';
                        }
                    };

                    window._buscadorSeleccionarSucursal = async function(nombreCine, cineId) {
                        document.querySelectorAll('.buscador-nivel2').forEach(el => { el.style.display = 'none'; });
                        document.getElementById('buscadorNivel3CarteleraCadenaFunciones').style.display = 'block';
                        document.getElementById('buscadorCarteleraCadenaFuncionesTitulo').textContent = nombreCine;

                        const nombreCadenaFunciones = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombreCadenaFunciones
                            ? `Acá tenés las funciones de ${nombreCine}, ${nombreCadenaFunciones}.`
                            : `Acá tenés las funciones de ${nombreCine}.`);

                        const lista = document.getElementById('buscadorCarteleraCadenaFuncionesLista');
                        lista.innerHTML = `
                            <div class="buscador-pensando">
                                <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
                                <span>Buscando funciones...</span>
                            </div>
                        `;

                        try {
                            const token = localStorage.getItem('token');
                            // Con el id del cine el backend cruza las funciones por id de complejo; el nombre solo no
                            // alcanza: el del directorio puede no coincidir con el que traen las funciones.
                            const res = await fetch(`${CONFIG.API_URL}/cartelera/funciones-por-cine?cine=${encodeURIComponent(nombreCine)}${cineId != null ? '&cineId=' + cineId : ''}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error();
                            const funciones = await res.json();

                            if (!funciones.length) {
                                lista.innerHTML = '<div class="buscador-predictor-vacio">No encontramos funciones para esta sucursal.</div>';
                                return;
                            }

                            // Chips de día — mismo criterio y misma función
                            // de filtrado (_buscadorFuncionesFiltrarDia) que
                            // ya usa "Ya sé qué quiero ver".
                            const diasUnicos = [...new Set(funciones.map(f => f.dia))].sort();
                            const diasChips = diasUnicos.map(dia => {
                                const funcionDelDia = funciones.find(f => f.dia === dia);
                                const fecha = new Date(dia + 'T00:00:00');
                                const nombreCorto = funcionDelDia.esHoy ? 'Hoy' :
                                    fecha.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
                                const numero = fecha.getDate();
                                return `<button class="buscador-dia-chip" data-dia="${dia}" onclick="window._buscadorFuncionesFiltrarDia('${dia}')">${nombreCorto} ${numero}</button>`;
                            }).join('');
                            const filtroHtml = `
                                <div class="buscador-funciones-dia-filtro" id="buscadorCarteleraFuncionesDiaFiltro">
                                    <button class="buscador-dia-chip activo" data-dia="todos" onclick="window._buscadorFuncionesFiltrarDia('todos')">Todos</button>
                                    ${diasChips}
                                </div>
                            `;

                            // Agrupadas por película — acá el cine ya es fijo
                            // (es el título de la pantalla), así que no hace
                            // falta repetirlo en cada fila.
                            const porPelicula = {};
                            funciones.forEach(f => {
                                if (!porPelicula[f.peliculaTitulo]) porPelicula[f.peliculaTitulo] = [];
                                porPelicula[f.peliculaTitulo].push(f);
                            });

                            const gruposHtml = Object.keys(porPelicula).map(pelicula => {
                                const filas = porPelicula[pelicula].map(f => `
                                    <tr data-dia="${f.dia}">
                                        <td>${f.dia}${f.esHoy ? '<span class="buscador-funciones-hoy">HOY</span>' : ''}</td>
                                        <td>${CarteleraPrecio.hora(f.horario)}</td>
                                        <td>${f.formato}${f.idioma ? ' ' + f.idioma : ''}</td>
                                        <td class="cp-td">${CarteleraPrecio.celda(f)}</td>
                                    </tr>
                                `).join('');
                                return `
                                    <div class="buscador-cine-funciones-grupo">
                                        <div class="buscador-pelicula-funciones-header">${pelicula}</div>
                                        <table class="buscador-funciones-tabla">
                                            <thead><tr><th>Día</th><th>Horario</th><th>Formato</th><th>Precio</th></tr></thead>
                                            <tbody>${filas}</tbody>
                                        </table>
                                    </div>
                                `;
                            }).join('');

                            lista.innerHTML = filtroHtml + gruposHtml;
                        } catch (e) {
                            console.error('Por cadena de cine → no se pudieron traer las funciones de', nombreCine, e);
                            lista.innerHTML = '<div class="buscador-predictor-vacio">No pudimos traer las funciones. Intentá de nuevo.</div>';
                        }
                    };

                    // Mensajes del encabezado de las pantallas de "Por cadena de cine". Se usan al entrar a cada
                    // pantalla y también al volver a ella, para que el encabezado nunca se quede con el mensaje de
                    // la pantalla de la que se viene.
                    window._buscadorBurbujaCarteleraCadenas = function() {
                        const nombre = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombre
                            ? `Elegí una cadena, ${nombre}, y te muestro sus sucursales.`
                            : 'Elegí una cadena y te muestro sus sucursales.');
                    };

                    window._buscadorBurbujaCarteleraSucursales = function() {
                        const cadena = window._buscadorCarteleraCadenaElegida || '';
                        const nombre = _buscadorPrimerNombre();
                        window._buscadorSetBurbuja(nombre
                            ? `Elegí la sucursal de ${cadena}, ${nombre}, y te muestro sus funciones.`
                            : `Elegí la sucursal de ${cadena} y te muestro sus funciones.`);
                    };

                    window._buscadorVolverANivel3CarteleraSucursales = function() {
                        document.getElementById('buscadorNivel3CarteleraCadenaFunciones').style.display = 'none';
                        if (window._buscadorCarteleraSaltoSucursales) {
                            // Se había saltado el paso de sucursales (cadena
                            // con una sola) — volver también lo salta.
                            document.getElementById('buscadorNivel3CarteleraCadena').style.display = 'block';
                            window._buscadorBurbujaCarteleraCadenas();
                        } else {
                            document.getElementById('buscadorNivel3CarteleraSucursales').style.display = 'block';
                            window._buscadorBurbujaCarteleraSucursales();
                        }
                    };

                    window._buscadorVolverANivel3CarteleraCadena = function() {
                        document.getElementById('buscadorNivel3CarteleraSucursales').style.display = 'none';
                        document.getElementById('buscadorNivel3CarteleraCadena').style.display = 'block';
                        window._buscadorBurbujaCarteleraCadenas();
                    };

                    window._buscadorBuscarPorSaga = function(collectionId, nombre) {
                    window.cerrarBuscadorAsistido();
                    if (window._tabActivo !== 'peliculas') {
                        window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                    }
                    window._buscadorEjecutarSaga(collectionId, nombre);
                };

                window._buscadorEjecutarSaga = async function(collectionId, nombre) {
                    if (window.estadoPaginacion.cargando) return;
                    window.estadoPaginacion.cargando = true;
                    const track = document.getElementById('filaTrack-busqueda');

                    window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', nombre);
                    window._filaBusqueda.peliculas = [];
                    if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';

                    try {
                        const token = localStorage.getItem('token');
                        const saga = BUSCADOR_SAGAS.find(s => s.id === collectionId);
                        // Saga armada a mano (Annabelle, Wolverine): no existe como colección en TMDb, se arma con su lista de películas.
                        const armadaAMano = !!(saga && saga.peliculas);
                        let partes = [];
                        if (!armadaAMano) {
                            const res = await fetch(`${CONFIG.API_URL}/movies/collection/${collectionId}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error(`Error ${res.status}`);
                            const data = await res.json();
                            partes = [...(data.parts || [])];
                        }

                        // Películas de la saga que TMDb no incluye en la colección (una película solo puede estar en una):
                        // se piden una por una y se suman. Si alguna falla, la saga se muestra igual con el resto.
                        const idsExtra = armadaAMano ? saga.peliculas : ((saga && saga.peliculasExtra) || []);
                        const extras = await Promise.all(idsExtra.map(async (idPelicula) => {
                            try {
                                const r = await fetch(`${CONFIG.API_URL}/movies/${idPelicula}`, { headers: { 'Authorization': `Bearer ${token}` } });
                                return r.ok ? await r.json() : null;
                            } catch (e) { return null; }
                        }));
                        extras.filter(Boolean).forEach(p => { if (!partes.some(x => x.id === p.id)) partes.push(p); });
                        if (armadaAMano && partes.length === 0) throw new Error('No se pudo cargar ninguna película de la saga');

                        // Solo con poster y fecha real, ordenadas cronológicamente
                        // (TMDb no las devuelve necesariamente en ese orden).
                        const resultados = partes.filter(p => p.poster_path && p.release_date);
                        resultados.sort((a, b) => new Date(a.release_date) - new Date(b.release_date));

                        window._filaBusqueda.peliculas = resultados;
                        await renderCardsFila(window._filaBusqueda);
                        limpiarModalesDuplicados();
                        if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                        window._buscadorScrollearAResultados('fila-busqueda');
                    } catch (error) {
                        window._buscadorMostrarToast('Error al buscar la saga. Intentá de nuevo.');
                    } finally {
                        window.estadoPaginacion.cargando = false;
                    }
                };

        // Mismo pipeline que "Por año" (no hay fila pre-armada para esto en
        // el feed, a diferencia de género) — reusa mostrarVistaResultados/
        // _filaBusqueda/renderCardsFila, ahora con withKeywords en vez de year.
        window._buscadorBuscarPorCaracteristica = function(keywordId, nombre) {
            window.cerrarBuscadorAsistido();

            if (window._buscadorTipoContenido === 'serie') {
                if (window._tabActivo !== 'series') {
                    window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
                }
                window._buscadorEjecutarCaracteristicaSerie(keywordId, nombre);
            } else {
                if (window._tabActivo !== 'peliculas') {
                    window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                }
                window._buscadorEjecutarCaracteristicaPelicula(keywordId, nombre);
            }
        };

                window._buscadorEjecutarCaracteristicaPelicula = async function(keywordId, nombre, pagina = 1, append = false) {
                    if (window.estadoPaginacion.cargando) return;
                    window.estadoPaginacion.cargando = true;
                    window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarCaracteristicaPelicula(keywordId, nombre, p, true);

                    const track = document.getElementById('filaTrack-busqueda');
                    if (!append) {
                                        window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', nombre);
                                        window._filaBusqueda.peliculas = [];
                                        if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                                    }

                                    try {
                                        const token = localStorage.getItem('token');
                                        const res = await fetch(`${CONFIG.API_URL}/movies/search?withKeywords=${keywordId}&page=${pagina}`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                        if (!res.ok) throw new Error(`Error ${res.status}`);
                        const data = await res.json();

                        window.estadoPaginacion.paginaActual = pagina;
                        window.estadoPaginacion.totalPaginas = data.total_pages;
                        window.estadoPaginacion.totalResultados = data.total_results;

                        const countEl = document.getElementById('resultadosCount');
                        if (countEl) countEl.textContent = data.total_results || 0;

                        if (!data.results || data.results.length === 0) {
                            if (!append) window._buscadorMostrarToast(`No encontramos películas "${nombre}".`);
                        } else if (append) {
                            window._filaBusqueda.peliculas = window._filaBusqueda.peliculas.concat(data.results);
                            await appendCardsFila(window._filaBusqueda, data.results);
                            if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                        } else {
                            window._filaBusqueda.peliculas = data.results;
                            await renderCardsFila(window._filaBusqueda);
                            limpiarModalesDuplicados();
                            if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                        }
                        if (!append) window._buscadorScrollearAResultados('fila-busqueda');

                        window.estadoPaginacion.cargando = false;
                        const cantidadEnPantalla = track ? track.children.length : 0;
                        const hayMasPaginas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
                        if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                            await window._buscadorEjecutarCaracteristicaPelicula(keywordId, nombre, pagina + 1, true);
                        }
                    } catch (error) {
                        if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                    } finally {
                        window.estadoPaginacion.cargando = false;
                    }
                };

                window._buscadorEjecutarCaracteristicaSerie = async function(keywordId, nombre, pagina = 1, append = false) {
                    if (window.estadoPaginacionSerie.cargando) return;
                    window.estadoPaginacionSerie.cargando = true;
                    window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarCaracteristicaSerie(keywordId, nombre, p, true);

                    const track = document.getElementById('filaSerieTrack-busqueda-serie');
                    if (!append) {
                        window._buscadorMostrarFilaResultadosDebajo('fila-busqueda-serie', nombre);
                        window._filaBusquedaSerie.series = [];
                        if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                    }

                    try {
                        const token = localStorage.getItem('token');
                        const res = await fetch(`${CONFIG.API_URL}/series/search?withKeywords=${keywordId}&page=${pagina}`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                        if (!res.ok) throw new Error(`Error ${res.status}`);
                        const data = await res.json();

                        window.estadoPaginacionSerie.paginaActual = pagina;
                        window.estadoPaginacionSerie.totalPaginas = data.total_pages;
                        window.estadoPaginacionSerie.totalResultados = data.total_results;

                        const countEl = document.getElementById('resultadosCountSerie');
                        if (countEl) countEl.textContent = data.total_results || 0;

                        if (!data.results || data.results.length === 0) {
                            if (!append) window._buscadorMostrarToast(`No encontramos series "${nombre}".`);
                        } else if (append) {
                            window._filaBusquedaSerie.series = window._filaBusquedaSerie.series.concat(data.results);
                            await appendCardsFilaSerie(window._filaBusquedaSerie, data.results);
                            if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                        } else {
                            window._filaBusquedaSerie.series = data.results;
                            await renderCardsFilaSerie(window._filaBusquedaSerie);
                            if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                        }
                        if (!append) window._buscadorScrollearAResultados('fila-busqueda-serie');

                        window.estadoPaginacionSerie.cargando = false;
                        const cantidadEnPantalla = track ? track.children.length : 0;
                        const hayMasPaginas = window.estadoPaginacionSerie.paginaActual < window.estadoPaginacionSerie.totalPaginas;
                        if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                            await window._buscadorEjecutarCaracteristicaSerie(keywordId, nombre, pagina + 1, true);
                        }
                    } catch (error) {
                        if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                    } finally {
                        window.estadoPaginacionSerie.cargando = false;
                    }
                };

        // ==============================================
        // NIVEL 3 — Por año o década: bifurcación real.
        // "Año específico" = select nativo, misma búsqueda de siempre.
        // "Década" = ahora es un RANGO real (primary_release_date.gte/lte
        // en una sola consulta a /discover), no un paso intermedio hacia
        // un año puntual como antes.
        // ==============================================
        window._buscadorAbrirNivel3EpocaTipo = function() {
            document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'none';
            document.getElementById('buscadorNivel3EpocaTipo').style.display = 'block';

            const nombre = _buscadorPrimerNombre();
            window._buscadorSetBurbuja(nombre
                ? `¿Buscamos por un año puntual o por una década completa, ${nombre}?`
                : '¿Buscamos por un año puntual o por una década completa?');
        };

        window._buscadorVolverAEpocaTipo = function() {
            document.getElementById('buscadorNivel3AnioEspecifico').style.display = 'none';
            document.getElementById('buscadorNivel3Decada').style.display = 'none';
            document.getElementById('buscadorNivel3EpocaTipo').style.display = 'block';
        };

        window._buscadorAbrirAnioEspecifico = function() {
            document.getElementById('buscadorNivel3EpocaTipo').style.display = 'none';
            document.getElementById('buscadorNivel3AnioEspecifico').style.display = 'block';

            const nombreAnio = _buscadorPrimerNombre();
            window._buscadorSetBurbuja(nombreAnio
                ? `Elegí el año, ${nombreAnio}, y te muestro todo lo que salió ese año.`
                : 'Elegí el año y te muestro todo lo que salió ese año.');

            const select = document.getElementById('buscadorSelectAnio');
            if (select.dataset.poblado !== '1') {
                const anioActual = new Date().getFullYear();
                let opciones = '<option value="" selected disabled>Seleccioná un año...</option>';
                for (let anio = anioActual; anio >= 1920; anio--) {
                    opciones += `<option value="${anio}">${anio}</option>`;
                }
                select.innerHTML = opciones;
                select.dataset.poblado = '1';
            } else {
                select.value = '';
            }
        };

        window._buscadorAbrirDecadas = function() {
            document.getElementById('buscadorNivel3EpocaTipo').style.display = 'none';
            document.getElementById('buscadorNivel3Decada').style.display = 'block';

            const nombreDecada = _buscadorPrimerNombre();
            window._buscadorSetBurbuja(nombreDecada
                ? `¿Qué década elegís, ${nombreDecada}? Te muestro todo lo que salió ahí.`
                : '¿Qué década elegís? Te muestro todo lo que salió ahí.');

            const grid = document.getElementById('buscadorDecadasGrid');
            if (grid.dataset.poblado === '1') return;

            const anioActual = new Date().getFullYear();
            const decadaActual = Math.floor(anioActual / 10) * 10;

            let html = '';
            for (let decada = decadaActual; decada >= 1920; decada -= 10) {
                html += `<button class="buscador-genero-chip" onclick="window._buscadorBuscarPorDecada(${decada})">${decada}s</button>`;
            }
            grid.innerHTML = html;
            grid.dataset.poblado = '1';
        };

            // Rango real de la década, en una sola consulta — no arma un
            // año puntual como antes.
            window._buscadorBuscarPorDecada = function(decada) {
                const anioActual = new Date().getFullYear();
                const decadaFin = Math.min(decada + 9, anioActual);
                window._buscadorEjecutarRangoAnios(decada, decadaFin, `${decada}s`);
            };

            window._buscadorEjecutarRangoAnios = function(anioDesde, anioHasta, etiqueta) {
                window.cerrarBuscadorAsistido();

                if (window._buscadorTipoContenido === 'serie') {
                    if (window._tabActivo !== 'series') {
                        window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
                    }
                    window._buscadorEjecutarRangoAniosSerie(anioDesde, anioHasta, etiqueta);
                } else {
                    if (window._tabActivo !== 'peliculas') {
                        window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
                    }
                    window._buscadorEjecutarRangoAniosPelicula(anioDesde, anioHasta, etiqueta);
                }
            };

            window._buscadorEjecutarRangoAniosPelicula = async function(anioDesde, anioHasta, etiqueta, pagina = 1, append = false) {
                if (window.estadoPaginacion.cargando) return;
                window.estadoPaginacion.cargando = true;
                window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarRangoAniosPelicula(anioDesde, anioHasta, etiqueta, p, true);

                const track = document.getElementById('filaTrack-busqueda');
                if (!append) {
                    window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', `Películas de los ${etiqueta}`);
                    window._filaBusqueda.peliculas = [];
                    if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                }

                try {
                    const token = localStorage.getItem('token');
                    const res = await fetch(`${CONFIG.API_URL}/movies/search?releaseDateGte=${anioDesde}&releaseDateLte=${anioHasta}&page=${pagina}`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!res.ok) throw new Error(`Error ${res.status}`);
                    const data = await res.json();

                    window.estadoPaginacion.paginaActual = pagina;
                    window.estadoPaginacion.totalPaginas = data.total_pages;
                    window.estadoPaginacion.totalResultados = data.total_results;

                    if (!data.results || data.results.length === 0) {
                        if (!append) window._buscadorMostrarToast(`No encontramos películas de los ${etiqueta}.`);
                    } else if (append) {
                        window._filaBusqueda.peliculas = window._filaBusqueda.peliculas.concat(data.results);
                        await appendCardsFila(window._filaBusqueda, data.results);
                        if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                    } else {
                        window._filaBusqueda.peliculas = data.results;
                        await renderCardsFila(window._filaBusqueda);
                        limpiarModalesDuplicados();
                        if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                    }
                    if (!append) window._buscadorScrollearAResultados('fila-busqueda');

                    // El filtro del lado del cliente (poster/sinopsis/título)
                    // puede descartar buena parte de cada página — si lo que
                    // sobrevivió es poco, puede que ni alcance para generar
                    // scroll real, y entonces el scroll infinito de arriba
                    // nunca llega a dispararse solo. Por eso, si quedó corto
                    // y todavía hay más páginas, sigue pidiendo automático.
                    window.estadoPaginacion.cargando = false;
                    const cantidadEnPantalla = track ? track.children.length : 0;
                    const hayMasPaginas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
                    if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                        await window._buscadorEjecutarRangoAniosPelicula(anioDesde, anioHasta, etiqueta, pagina + 1, true);
                    }
                } catch (error) {
                    if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                } finally {
                    window.estadoPaginacion.cargando = false;
                }
            };

            window._buscadorEjecutarRangoAniosSerie = async function(anioDesde, anioHasta, etiqueta, pagina = 1, append = false) {
                if (window.estadoPaginacionSerie.cargando) return;
                window.estadoPaginacionSerie.cargando = true;
                window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarRangoAniosSerie(anioDesde, anioHasta, etiqueta, p, true);

                const track = document.getElementById('filaSerieTrack-busqueda-serie');
                if (!append) {
                    window._buscadorMostrarFilaResultadosDebajo('fila-busqueda-serie', `Series de los ${etiqueta}`);
                    window._filaBusquedaSerie.series = [];
                    if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                }

                try {
                    const token = localStorage.getItem('token');
                    const res = await fetch(`${CONFIG.API_URL}/series/search?firstAirDateGte=${anioDesde}&firstAirDateLte=${anioHasta}&page=${pagina}`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!res.ok) throw new Error(`Error ${res.status}`);
                    const data = await res.json();

                    window.estadoPaginacionSerie.paginaActual = pagina;
                    window.estadoPaginacionSerie.totalPaginas = data.total_pages;
                    window.estadoPaginacionSerie.totalResultados = data.total_results;

                    if (!data.results || data.results.length === 0) {
                        if (!append) window._buscadorMostrarToast(`No encontramos series de los ${etiqueta}.`);
                    } else if (append) {
                        window._filaBusquedaSerie.series = window._filaBusquedaSerie.series.concat(data.results);
                        await appendCardsFilaSerie(window._filaBusquedaSerie, data.results);
                        if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                    } else {
                        window._filaBusquedaSerie.series = data.results;
                        await renderCardsFilaSerie(window._filaBusquedaSerie);
                        if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                    }
                    if (!append) window._buscadorScrollearAResultados('fila-busqueda-serie');

                    window.estadoPaginacionSerie.cargando = false;
                    const cantidadEnPantalla = track ? track.children.length : 0;
                    const hayMasPaginas = window.estadoPaginacionSerie.paginaActual < window.estadoPaginacionSerie.totalPaginas;
                    if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                        await window._buscadorEjecutarRangoAniosSerie(anioDesde, anioHasta, etiqueta, pagina + 1, true);
                    }
                } catch (error) {
                    if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                } finally {
                    window.estadoPaginacionSerie.cargando = false;
                }
            };

    // No hay una fila pre-armada por año en el feed (a diferencia de
    // género) — acá sí reusamos el carrusel de "resultados de búsqueda"
    // que ya usaba el filtro viejo (mismo mostrarVistaResultados /
    // _filaBusqueda / renderCardsFila que aplicarFiltros).
                // Mismo criterio que priorizarFilaGenero: no oculta nada ni mueve
                // ningún nodo del DOM — solo muestra la fila donde ya vive en el
                // HTML. El scroll suave es lo que la lleva a la vista, nada más.
                window._buscadorMostrarFilaResultadosDebajo = function(idFila, tituloTexto) {
                    const fila = document.getElementById(idFila);
                    if (!fila) return;
                    fila.style.display = 'block';
                    if (tituloTexto) {
                        const idTitulo = idFila === 'fila-busqueda-serie' ? 'filaBusquedaSerieTitulo' : 'filaBusquedaTitulo';
                        const tituloEl = document.getElementById(idTitulo);
                        if (tituloEl) tituloEl.textContent = tituloTexto;
                    }
                    // Cada fila tiene su propio arranque (deslizamiento, scroll y carga de la página siguiente):
                    // hay que iniciar la de series cuando se muestran series, no siempre la de películas.
                    // Las dos tienen su propia guarda, no se duplican.
                    if (idFila === 'fila-busqueda-serie') {
                        inicializarFilaBusquedaSerie();
                    } else {
                        inicializarFilaBusqueda();
                    }
                };

                window._buscadorScrollearAResultados = function(idFila) {
                // Mismo criterio de offset que priorizarFilaGenero/Serie — se llama
                // justo después de mostrarVistaResultados(os), así que el elemento
                // ya está visible cuando se mide su posición.
                setTimeout(() => {
                    const el = document.getElementById(idFila);
                    if (!el) return;

                    const esMobile = window.innerWidth <= 768;
                    let offset;
                    if (esMobile) {
                        // En mobile el header de arriba (menú, logo, puntos y campanita) queda siempre visible; lo que se oculta
                        // al bajar es solo su extensión (ver header-nav.js). El margen es el alto de ese header más un respiro,
                        // para aterrizar justo en el título del resultado y no detrás del header.
                        offset = 12 + (typeof window._alturaHeaderMobile === 'function' ? window._alturaHeaderMobile() : 0);
                    } else {
                        const header = document.querySelector('header');
                        offset = (header ? header.offsetHeight : 70) + 16;
                    }

                    const top = el.getBoundingClientRect().top + window.scrollY - offset;
                    window.scrollTo({ top, behavior: 'smooth' });
                }, 50);
            };

    window._buscadorBuscarPorAnio = function(anio) {
        window.cerrarBuscadorAsistido();

        if (window._buscadorTipoContenido === 'serie') {
            if (window._tabActivo !== 'series') {
                window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
            }
            window._buscadorEjecutarBusquedaAnioSerie(anio);
        } else {
            if (window._tabActivo !== 'peliculas') {
                window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
            }
            window._buscadorEjecutarBusquedaAnioPelicula(anio);
        }
    };

        window._buscadorEjecutarBusquedaAnioPelicula = async function(anio, pagina = 1, append = false) {
            if (window.estadoPaginacion.cargando) return;
            window.estadoPaginacion.cargando = true;
            window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarBusquedaAnioPelicula(anio, p, true);

                        const track = document.getElementById('filaTrack-busqueda');
                                    if (!append) {
                                        window._buscadorMostrarFilaResultadosDebajo('fila-busqueda', `Películas de ${anio}`);
                                        window._filaBusqueda.peliculas = [];
                                        if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                                    }

                                    try {
                                        const token = localStorage.getItem('token');
                                        const res = await fetch(`${CONFIG.API_URL}/movies/search?year=${anio}&page=${pagina}`, {
                                headers: { 'Authorization': `Bearer ${token}` }
                            });
                            if (!res.ok) throw new Error(`Error ${res.status}`);
                            const data = await res.json();

                            window.estadoPaginacion.paginaActual = pagina;
                            window.estadoPaginacion.totalPaginas = data.total_pages;
                            window.estadoPaginacion.totalResultados = data.total_results;

                            const countEl = document.getElementById('resultadosCount');
                            if (countEl) countEl.textContent = data.total_results || 0;

                            if (!data.results || data.results.length === 0) {
                                if (!append) window._buscadorMostrarToast(`No encontramos películas de ${anio}.`);
                            } else if (append) {
                                window._filaBusqueda.peliculas = window._filaBusqueda.peliculas.concat(data.results);
                                await appendCardsFila(window._filaBusqueda, data.results);
                                if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                            } else {
                                window._filaBusqueda.peliculas = data.results;
                                await renderCardsFila(window._filaBusqueda);
                                limpiarModalesDuplicados();
                                if (typeof window.cargarEstadisticasVotacion === 'function') window.cargarEstadisticasVotacion();
                            }
                            if (!append) window._buscadorScrollearAResultados('fila-busqueda');

                            window.estadoPaginacion.cargando = false;
                            const cantidadEnPantalla = track ? track.children.length : 0;
                            const hayMasPaginas = window.estadoPaginacion.paginaActual < window.estadoPaginacion.totalPaginas;
                            if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                                await window._buscadorEjecutarBusquedaAnioPelicula(anio, pagina + 1, true);
                            }
                        } catch (error) {
                            if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                        } finally {
                            window.estadoPaginacion.cargando = false;
                        }
                    };

        window._buscadorEjecutarBusquedaAnioSerie = async function(anio, pagina = 1, append = false) {
            if (window.estadoPaginacionSerie.cargando) return;
            window.estadoPaginacionSerie.cargando = true;
            window._buscadorPaginaSiguienteFn = (p) => window._buscadorEjecutarBusquedaAnioSerie(anio, p, true);

            const track = document.getElementById('filaSerieTrack-busqueda-serie');
                    if (!append) {
                        window._buscadorMostrarFilaResultadosDebajo('fila-busqueda-serie', `Series de ${anio}`);
                        window._filaBusquedaSerie.series = [];
                        if (track) track.innerHTML = '<div class="fila-genero-loading"><i class="fas fa-spinner fa-spin"></i></div>';
                    }

                    try {
                        const token = localStorage.getItem('token');
                        const res = await fetch(`${CONFIG.API_URL}/series/search?year=${anio}&page=${pagina}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!res.ok) throw new Error(`Error ${res.status}`);
                const data = await res.json();

                window.estadoPaginacionSerie.paginaActual = pagina;
                window.estadoPaginacionSerie.totalPaginas = data.total_pages;
                window.estadoPaginacionSerie.totalResultados = data.total_results;

                const countEl = document.getElementById('resultadosCountSerie');
                if (countEl) countEl.textContent = data.total_results || 0;

                                if (!data.results || data.results.length === 0) {
                                    if (!append) window._buscadorMostrarToast(`No encontramos series de ${anio}.`);
                                } else if (append) {
                                    window._filaBusquedaSerie.series = window._filaBusquedaSerie.series.concat(data.results);
                                    await appendCardsFilaSerie(window._filaBusquedaSerie, data.results);
                                    if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                                } else {
                                    window._filaBusquedaSerie.series = data.results;
                                    await renderCardsFilaSerie(window._filaBusquedaSerie);
                                    if (typeof window.cargarEstadisticasVotacionSeries === 'function') window.cargarEstadisticasVotacionSeries();
                                }
                                if (!append) window._buscadorScrollearAResultados('fila-busqueda-serie');

                                window.estadoPaginacionSerie.cargando = false;
                                const cantidadEnPantalla = track ? track.children.length : 0;
                                const hayMasPaginas = window.estadoPaginacionSerie.paginaActual < window.estadoPaginacionSerie.totalPaginas;
                                if (cantidadEnPantalla < 10 && hayMasPaginas && pagina < 5) {
                                    await window._buscadorEjecutarBusquedaAnioSerie(anio, pagina + 1, true);
                                }
                            } catch (error) {
                                if (!append) window._buscadorMostrarToast('Error al buscar. Intentá de nuevo.');
                            } finally {
                                window.estadoPaginacionSerie.cargando = false;
                            }
                        };

                // ==============================================
                // NIVEL 3 — Por género
                // ==============================================
window._buscadorAbrirNivel3Genero = async function() {
    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'none';
    document.getElementById('buscadorNivel3Genero').style.display = 'block';
    document.getElementById('buscadorNivel3GeneroSubtitulo').textContent =
        window._buscadorTipoContenido === 'pelicula' ? 'Elegí un género de película' : 'Elegí un género de serie';

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre
        ? `¿Qué género tenés ganas de buscar hoy, ${nombre}?`
        : '¿Qué género tenés ganas de buscar hoy?');

    const grid = document.getElementById('buscadorGenerosGrid');
    grid.innerHTML = `
        <div class="buscador-pensando">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
            <span>Cargando géneros...</span>
        </div>
    `;

    try {
        const token = localStorage.getItem('token');
        const base = window._buscadorTipoContenido === 'serie' ? 'series' : 'movies';
        const res = await fetch(`${CONFIG.API_URL}/${base}/genres`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        const generos = data.genres || [];

        if (generos.length === 0) {
            grid.innerHTML = '<div class="buscador-predictor-vacio">No pudimos cargar los géneros.</div>';
            return;
        }

        grid.innerHTML = generos.map(g =>
            `<button class="buscador-genero-chip" onclick="window._buscadorBuscarPorGenero(${g.id}, '${g.name.replace(/'/g, "\\'")}')">${g.name}</button>`
        ).join('');

    } catch (e) {
        grid.innerHTML = '<div class="buscador-predictor-vacio">Error al cargar los géneros. Intentá de nuevo.</div>';
    }
};

// No arma ningún resultado propio — el feed YA tiene una fila por
// cada género (.fila-genero, con su pill correspondiente en
// #ordenarPills). Elegir un género acá simplemente prioriza esa fila
// existente al frente y scrollea hasta ella, vía la misma función que
// ya usa el pill cuando lo tocás a mano en el feed.
window._buscadorBuscarPorGenero = function(generoId, generoNombre) {
    window.cerrarBuscadorAsistido();
    const key = `genero-${generoId}`;

    if (window._buscadorTipoContenido === 'serie') {
        if (window._tabActivo !== 'series') {
            window.seleccionarTabFeed('series', document.getElementById('tabSeries'));
        }
        // Si quedó una vista de "resultados de búsqueda" abierta de una
        // búsqueda anterior por año/título, hay que cerrarla primero —
        // si no, se queda tapando todo mientras priorizarFilaGeneroSerie
        // reordena las filas normales, que están escondidas debajo.
        if (typeof window.ocultarVistaResultadosSerie === 'function') window.ocultarVistaResultadosSerie();
        const btn = document.querySelector(`#ordenarPillsSerie .pill-orden[data-key="${key}"]`);
        window.priorizarFilaGeneroSerie(key, btn);
    } else {
        if (window._tabActivo !== 'peliculas') {
            window.seleccionarTabFeed('peliculas', document.getElementById('tabPeliculas'));
        }
        if (typeof window.ocultarVistaResultados === 'function') window.ocultarVistaResultados();
        const btn = document.querySelector(`#ordenarPills .pill-orden[data-key="${key}"]`);
        window.priorizarFilaGenero(key, btn);
    }
};

// ==============================================
// NIVEL 3 — Por título (predictor en vivo)
// ==============================================
window._buscadorAbrirNivel3Titulo = function() {
    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'none';
    document.getElementById('buscadorNivel3Titulo').style.display = 'block';
    document.getElementById('buscadorNivel3TituloSubtitulo').textContent =
        window._buscadorTipoContenido === 'pelicula' ? 'Escribí el título de la película' : 'Escribí el título de la serie';

    const nombre = _buscadorPrimerNombre();
    window._buscadorSetBurbuja(nombre
        ? `Escribí el título y te lo encuentro al toque, ${nombre}.`
        : 'Escribí el título y te lo encuentro al toque.');

    const input = document.getElementById('buscadorInputTitulo');
    input.value = '';
    document.getElementById('buscadorResultadosTitulo').style.display = 'none';
    window._buscadorInicializarPredictorTitulo();
    input.focus();
};

// Compartida por los 3 criterios de "Película o serie" que ya tienen
// Nivel 3 propio (título, género, año/década) — oculta cualquiera de
// los tres que esté visible, no solo el de título.
window._buscadorVolverACriteriosPeliculaSerie = function() {
    ['buscadorNivel3Titulo', 'buscadorNivel3Genero', 'buscadorNivel3EpocaTipo', 'buscadorNivel3AnioEspecifico', 'buscadorNivel3Decada', 'buscadorNivel3Caracteristica'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    document.getElementById('buscadorNivel2PeliculaSerie').style.display = 'block';
};

window._buscadorInicializarPredictorTitulo = function() {
    const input = document.getElementById('buscadorInputTitulo');
    const resultados = document.getElementById('buscadorResultadosTitulo');
    if (!input || input.dataset.predictorInit) return; // no duplicar el listener entre aperturas
    input.dataset.predictorInit = '1';

    let timeoutId = null;

    input.addEventListener('input', function() {
        clearTimeout(timeoutId);
        const query = this.value.trim();

        if (query.length < 2) {
            resultados.style.display = 'none';
            return;
        }

        timeoutId = setTimeout(async () => {
            try {
                const token = localStorage.getItem('token');
                const base = window._buscadorTipoContenido === 'serie' ? 'series' : 'movies';
                const res = await fetch(`${CONFIG.API_URL}/${base}/search?query=${encodeURIComponent(query)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!res.ok) return;
                const data = await res.json();
                const items = (data.results || []).slice(0, 15);

                if (items.length === 0) {
                    resultados.innerHTML = '<div class="buscador-predictor-vacio">No encontramos nada con ese título</div>';
                    resultados.style.display = 'block';
                    return;
                }

                resultados.innerHTML = items.map(item => {
                    const titulo = item.title || item.name || 'Sin título';
                    const fecha = item.release_date || item.first_air_date || '';
                    const anio = fecha ? fecha.substring(0, 4) : '';
                    const poster = item.poster_path
                        ? `<img src="https://image.tmdb.org/t/p/w92${item.poster_path}" alt="${titulo}">`
                        : `<div class="buscador-predictor-poster-vacio"><i class="fas fa-film"></i></div>`;
                    return `
                    <div class="buscador-predictor-item" data-id="${item.id}">
                        ${poster}
                        <div>
                            <strong>${titulo}</strong>
                            ${anio ? `<span>${anio}</span>` : ''}
                        </div>
                    </div>`;
                }).join('');

                resultados.style.display = 'block';

                resultados.querySelectorAll('.buscador-predictor-item').forEach(el => {
                    el.addEventListener('click', function() {
                        const id = this.dataset.id;
                        window.cerrarBuscadorAsistido();
                        if (window._buscadorTipoContenido === 'serie') {
                            window.abrirDetalleSerie(id);
                        } else {
                            window.abrirDetallePelicula(id);
                        }
                    });
                });

            } catch (e) {}
        }, 400);
    });
};

// ── Mensaje límite diario de comentarios ────────────────────────────────
function mostrarMensajeLimiteDiario() {
    const existing = document.getElementById('modalLimiteDiario');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'modalLimiteDiario';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:999999;display:flex;align-items:center;justify-content:center;padding:1rem;';
    modal.innerHTML = `
        <div style="background:white;border-radius:16px;padding:2rem;max-width:420px;width:100%;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.2);">
            <div style="font-size:2.5rem;margin-bottom:0.75rem;">🎬</div>
            <h3 style="margin:0 0 0.75rem;color:#333;font-size:1.1rem;font-weight:700;">Ya generaste todos tus puntos de hoy</h3>
            <p style="color:#666;font-size:0.9rem;margin:0 0 1.5rem;line-height:1.6;text-align:left;">
                Podés seguir comentando lo que quieras, pero estos comentarios no sumarán puntos.
                <br>A las 00hs se renueva tu límite diario y volverás a ganar puntos con tus comentarios.
            </p>
            <div style="display:flex;flex-direction:column;gap:0.75rem;">
                <button onclick="document.getElementById('modalLimiteDiario').remove()"
                    style="padding:0.75rem;border:1.5px solid #ddd;background:none;border-radius:8px;color:#666;cursor:pointer;font-size:0.9rem;">
                    Entendido
                </button>
                <p style="color:#888;font-size:0.85rem;margin:0 0 0.75rem;">
                    ¿Querés comentar sin límites y ganar puntos ilimitados?
                </p>
                <button onclick="document.getElementById('modalLimiteDiario').remove(); if(typeof cerrarModal==='function') cerrarModal(); if(typeof abrirDetallePlan==='function') abrirDetallePlan();"
                    style="padding:0.75rem;background:#e50914;border:none;border-radius:8px;color:white;font-weight:600;cursor:pointer;font-size:0.9rem;width:100%;">
                    Quiero ser Premium
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

// ── Editar comentario ──────────────────────────────────────────
window.editarComentario = function(commentId, btn) {
    const contenedorTexto = document.getElementById(`comentario-texto-${commentId}`);
    if (!contenedorTexto) return;

    // Cerrar la caja de "escribir comentario nuevo" si estaba abierta
    const area = document.getElementById('areaEscritura');
    if (area && area.style.display !== 'none' && typeof window.cancelarComentario === 'function') {
        window.cancelarComentario();
    }

    // Cerrar cualquier form de respuesta abierto
    document.querySelectorAll('.reply-form').forEach(f => f.remove());

    // Cerrar cualquier OTRA edición abierta (solo una a la vez)
    document.querySelectorAll('#modalPelicula [data-texto-original]').forEach(el => {
        if (el !== contenedorTexto) {
            el.textContent = el.dataset.textoOriginal;
            delete el.dataset.textoOriginal;
        }
    });

    const textoActual = contenedorTexto.textContent.trim();
    contenedorTexto.dataset.textoOriginal = textoActual;

    const gifImg = document.getElementById(`comentario-gif-${commentId}`);
    window[`_quitarGifComentario_${commentId}`] = false;

    // Reemplazar texto por textarea inline
    contenedorTexto.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:0.4rem;width:100%;">
            <textarea id="editTextarea-${commentId}"
                style="width:100%;box-sizing:border-box;padding:0.5rem;border:1.5px solid #324C89;border-radius:8px;font-size:0.88rem;font-family:inherit;resize:none;min-height:60px;"
                maxlength="2000">${textoActual}</textarea>
            ${gifImg ? `
            <div style="display:flex;align-items:center;gap:0.5rem;">
                <span style="font-size:0.78rem;color:#888;">GIF adjunto —</span>
                <button onclick="window.marcarQuitarGifComentario(${commentId}, this)"
                    style="background:none;border:1px solid #ddd;border-radius:6px;padding:0.15rem 0.5rem;font-size:0.75rem;cursor:pointer;color:#c0392b;">
                    Quitar GIF
                </button>
            </div>` : ''}
            <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
                <button onclick="window.cancelarEdicionComentario(${commentId})"
                    style="padding:0.3rem 0.75rem;border:1px solid #ddd;background:none;border-radius:6px;font-size:0.78rem;cursor:pointer;color:#666;">
                    Cancelar
                </button>
                <button onclick="window.guardarEdicionComentario(${commentId})"
                    style="padding:0.3rem 0.75rem;background:#324C89;border:none;border-radius:6px;font-size:0.78rem;cursor:pointer;color:white;font-weight:600;">
                    Guardar
                </button>
            </div>
        </div>
    `;
    document.getElementById(`editTextarea-${commentId}`)?.focus();
};

window.marcarQuitarGifComentario = function(commentId, btn) {
    window[`_quitarGifComentario_${commentId}`] = true;
    const gifImg = document.getElementById(`comentario-gif-${commentId}`);
    if (gifImg) gifImg.style.display = 'none';
    btn.textContent = 'Se va a quitar al guardar';
    btn.disabled = true;
    btn.style.opacity = '0.6';
};

window.cancelarEdicionComentario = function(commentId, textoOriginal) {
    const textarea = document.getElementById(`editTextarea-${commentId}`);
    if (!textarea) return;
    const contenedor = textarea.closest('[style*="flex-direction:column"]').parentElement;
    contenedor.innerHTML = `<span>${textoOriginal}</span>`;
};

window.guardarEdicionComentario = async function(commentId) {
    const textarea = document.getElementById(`editTextarea-${commentId}`);
    if (!textarea) return;
    const nuevoContenido = textarea.value.trim();
    if (!nuevoContenido) return;

    const quitarGif = window[`_quitarGifComentario_${commentId}`] === true;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/${commentId}/edit`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ content: nuevoContenido, removeGif: quitarGif ? 'true' : 'false' })
        });

        const data = await res.json();

        if (!res.ok) {
            alert(data.error || 'No se pudo guardar la edición');
            return;
        }

        // Actualizar el texto en el DOM
        const contenedorTexto = document.getElementById(`comentario-texto-${commentId}`);
        if (contenedorTexto) contenedorTexto.textContent = data.content;

        // Si se pidió quitar el GIF, sacarlo definitivamente del DOM
        if (quitarGif) {
            const gifImg = document.getElementById(`comentario-gif-${commentId}`);
            if (gifImg) gifImg.remove();
        }

        // Mostrar etiqueta editado en la fecha
        const fechaEl = contenedorTexto?.closest('.comentario-item')?.querySelector('.comentario-fecha');
        if (fechaEl && !fechaEl.querySelector('.editado-label')) {
            fechaEl.insertAdjacentHTML('beforeend',
                ' <span class="editado-label" style="font-size:0.7rem;color:#bbb;">(editado)</span>');
        }

        // Ocultar botón editar (ya fue editado)
        const btnEditar = contenedorTexto?.closest('.comentario-item')?.querySelector('button[title="Editar comentario"]');
        if (btnEditar) btnEditar.remove();

    } catch (e) {
        alert('Error al guardar la edición');
    }
};

window.editarRespuesta = function(replyId, btn) {
    const contenedorTexto = document.getElementById(`respuesta-texto-${replyId}`);
    if (!contenedorTexto) return;

    // Cerrar la caja de "escribir comentario nuevo" si estaba abierta
    const area = document.getElementById('areaEscritura');
    if (area && area.style.display !== 'none' && typeof window.cancelarComentario === 'function') {
        window.cancelarComentario();
    }

    // Cerrar cualquier form de respuesta abierto
    document.querySelectorAll('.reply-form').forEach(f => f.remove());

    // Cerrar cualquier OTRA edición abierta (solo una a la vez)
    document.querySelectorAll('#modalPelicula [data-texto-original]').forEach(el => {
        if (el !== contenedorTexto) {
            el.textContent = el.dataset.textoOriginal;
            delete el.dataset.textoOriginal;
        }
    });

    const textoActual = contenedorTexto.textContent.trim();
    contenedorTexto.dataset.textoOriginal = textoActual;

    const gifImg = document.getElementById(`respuesta-gif-${replyId}`);
    window[`_quitarGifRespuesta_${replyId}`] = false;

    contenedorTexto.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:0.4rem;width:100%;">
            <textarea id="editReplyTextarea-${replyId}"
                style="width:100%;box-sizing:border-box;padding:0.5rem;border:1.5px solid #324C89;border-radius:8px;font-size:0.85rem;font-family:inherit;resize:none;min-height:50px;"
                maxlength="2000">${textoActual}</textarea>
            ${gifImg ? `
            <div style="display:flex;align-items:center;gap:0.5rem;">
                <span style="font-size:0.75rem;color:#888;">GIF adjunto —</span>
                <button onclick="window.marcarQuitarGifRespuesta(${replyId}, this)"
                    style="background:none;border:1px solid #ddd;border-radius:6px;padding:0.15rem 0.5rem;font-size:0.72rem;cursor:pointer;color:#c0392b;">
                    Quitar GIF
                </button>
            </div>` : ''}
            <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
                <button onclick="window.cancelarEdicionRespuesta(${replyId})"
                    style="padding:0.25rem 0.65rem;border:1px solid #ddd;background:none;border-radius:6px;font-size:0.72rem;cursor:pointer;color:#666;">
                    Cancelar
                </button>
                <button onclick="window.guardarEdicionRespuesta(${replyId})"
                    style="padding:0.25rem 0.65rem;background:#324C89;border:none;border-radius:6px;font-size:0.72rem;cursor:pointer;color:white;font-weight:600;">
                    Guardar
                </button>
            </div>
        </div>
    `;
    document.getElementById(`editReplyTextarea-${replyId}`)?.focus();
};

window.marcarQuitarGifRespuesta = function(replyId, btn) {
    window[`_quitarGifRespuesta_${replyId}`] = true;
    const gifImg = document.getElementById(`respuesta-gif-${replyId}`);
    if (gifImg) gifImg.style.display = 'none';
    btn.textContent = 'Se va a quitar al guardar';
    btn.disabled = true;
    btn.style.opacity = '0.6';
};

window.cancelarEdicionRespuesta = function(replyId) {
    const contenedorTexto = document.getElementById(`respuesta-texto-${replyId}`);
    if (!contenedorTexto) return;
    contenedorTexto.textContent = contenedorTexto.dataset.textoOriginal || '';
};

window.guardarEdicionRespuesta = async function(replyId) {
    const textarea = document.getElementById(`editReplyTextarea-${replyId}`);
    if (!textarea) return;
    const nuevoContenido = textarea.value.trim();
    if (!nuevoContenido) return;

    const quitarGif = window[`_quitarGifRespuesta_${replyId}`] === true;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`${CONFIG.API_URL}/comments/replies/${replyId}/edit`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ content: nuevoContenido, removeGif: quitarGif ? 'true' : 'false' })
        });

        const data = await res.json();

        if (!res.ok) {
            alert(data.error || 'No se pudo guardar la edición');
            return;
        }

        const contenedorTexto = document.getElementById(`respuesta-texto-${replyId}`);
                        if (contenedorTexto) contenedorTexto.textContent = data.content;

                        if (quitarGif) {
                            const gifImg = document.getElementById(`respuesta-gif-${replyId}`);
                            if (gifImg) gifImg.remove();
                        }

                        const fechaEl = document.getElementById(`respuesta-fecha-${replyId}`);
                if (fechaEl && !fechaEl.querySelector('.editado-label')) {
                    fechaEl.insertAdjacentHTML('beforeend',
                        ' <span class="editado-label" style="color:#bbb;">(editado)</span>');
                }

                const btnEditar = document.querySelector(`[onclick="window.editarRespuesta(${replyId}, this)"]`);
                if (btnEditar) btnEditar.remove();
            } catch (e) {
                alert('Error de conexión al guardar la edición');
            }
        };

window.compartirPelicula = async function(movieId, titulo) {
    const urlOg  = `https://cinemarketer-backend-production.up.railway.app/api/movies/og/${movieId}`;
    const urlFront = `https://cinemarketer.com.ar/pelicula?id=${movieId}`;
    const texto = `Mirá lo que opina la comunidad sobre "${titulo}" 🎬`;

    if (navigator.share) {
        try {
            await navigator.share({ title: titulo, text: texto, url: urlOg });
        } catch (e) {
            // usuario canceló, no hacer nada
        }
    } else {
        try {
            await navigator.clipboard.writeText(urlFront);
            if (typeof showToast === 'function') {
                showToast('success', '¡Link copiado al portapapeles!');
            }
        } catch (e) {
            prompt('Copiá este link:', urlFront);
        }
    }
};

window.cerrarCajaRespuesta = function(commentId) {
    const form = document.querySelector(`#replies-${commentId} .reply-form`) ||
                 document.querySelector(`.reply-form`);
    if (form) form.remove();
};

// ==============================================
// DÓNDE VERLA
// ==============================================
window.abrirDondeVerla = async function(movieId, event) {
    if (event) event.stopPropagation();

    const overlay = document.getElementById('dondeVerlaOverlay');
    const panel   = document.getElementById('dondeVerlaPanel');
    const contenido = document.getElementById('dondeVerlaContenido');

    // Mover al body para escapar del stacking context del modal principal
    document.body.appendChild(overlay);
    document.body.appendChild(panel);

    // Centrado siempre en mobile o desde el modal; cerca del click en desktop desde el feed
    const desdeModal = event && event.currentTarget && event.currentTarget.id === 'btnDondeVerlaModal';
    const esMobile = window.innerWidth <= 768;
    if (event && !desdeModal && !esMobile) {
        const rect = event.currentTarget.getBoundingClientRect();
        const panelW = 320;
        let left = rect.left;
        let top  = rect.bottom + 8;
        if (left + panelW > window.innerWidth - 16) left = window.innerWidth - panelW - 16;
        if (top + 300 > window.innerHeight) top = rect.top - 8 - 300;
        panel.style.left = left + 'px';
        panel.style.top  = top + 'px';
        panel.style.transform = 'none';
    } else {
        panel.style.left = '50%';
        panel.style.top  = '50%';
        panel.style.transform = 'translate(-50%, -50%)';
    }

    overlay.style.display = 'block';
    panel.style.display   = 'block';
    document.body.style.overflow = 'hidden';
    contenido.innerHTML = `
        <div class="buscador-pensando" style="padding:1rem;">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
        </div>
    `;

    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${CONFIG.API_URL}/movies/${movieId}/watch-providers`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const data = await res.json();

        const ar = data.results && data.results.AR;
        if (!ar) {
            contenido.innerHTML = '<p style="text-align:center;color:#999;font-size:0.88rem;padding:0.5rem 0;">No hay información de disponibilidad para Argentina.</p>';
            return;
        }

        const categorias = [
            { key: 'flatrate', label: 'Streaming' },
            { key: 'rent',     label: 'Alquiler'  },
            { key: 'buy',      label: 'Compra'    }
        ];

        let html = '';
        categorias.forEach(({ key, label }) => {
            if (!ar[key] || ar[key].length === 0) return;
            html += `<div style="margin-bottom:1rem;">
                <p style="font-size:0.75rem;font-weight:700;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 0.5rem;">${label}</p>
                <div style="display:flex;flex-wrap:wrap;gap:0.6rem;">
                    ${ar[key].map(p => `
                        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;width:60px;">
                            <img src="https://image.tmdb.org/t/p/w92${p.logo_path}" alt="${p.provider_name}"
                                 style="width:44px;height:44px;border-radius:10px;object-fit:cover;box-shadow:0 2px 6px rgba(0,0,0,0.15);"
                                 onerror="this.style.display='none'">
                            <span style="font-size:0.65rem;color:#555;text-align:center;line-height:1.2;">${p.provider_name}</span>
                        </div>
                    `).join('')}
                </div>
            </div>`;
        });

        if (!html) {
            contenido.innerHTML = '<p style="text-align:center;color:#999;font-size:0.88rem;padding:0.5rem 0;">No hay información de disponibilidad para Argentina.</p>';
        } else {
            contenido.innerHTML = html;
        }

    } catch(e) {
        contenido.innerHTML = '<p style="text-align:center;color:#999;font-size:0.88rem;padding:0.5rem 0;">No se pudo cargar la información.</p>';
    }
};

window.cerrarDondeVerla = function() {
    document.getElementById('dondeVerlaOverlay').style.display = 'none';
    document.getElementById('dondeVerlaPanel').style.display   = 'none';
    document.body.style.overflow = '';
};

// ==============================================
// ELENCO & DIRECCIÓN
// ==============================================
window._elencoData = { cast: [], crew: [] };
window._elencoTab = 'cast';

window.cargarElenco = async function(movieId) {
    const seccion = document.getElementById('elencoSeccion');
    const track = document.getElementById('elencoTrack');
    if (!seccion || !track) return;

    track.innerHTML = '<div style="padding:1rem;color:#ccc;"><i class="fas fa-spinner fa-spin"></i></div>';
    seccion.style.display = 'block';

    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${CONFIG.API_URL}/movies/${movieId}/credits`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const data = await res.json();

        const cast = (data.cast || []).slice(0, 12);
        const crew = (data.crew || [])
            .filter(p => ['Director', 'Producer', 'Screenplay', 'Writer', 'Director of Photography', 'Original Music Composer'].includes(p.job))
            .slice(0, 12);

        if (cast.length === 0 && crew.length === 0) {
            seccion.style.display = 'none';
            return;
        }

        window._elencoData = { cast, crew };
        window._elencoTab = 'cast';
        window.renderElencoTab('cast');

    } catch(e) {
        seccion.style.display = 'none';
    }
};

window.renderElencoTab = function(tab) {
    const track = document.getElementById('elencoTrack');
    if (!track) return;

    const personas = window._elencoData[tab] || [];
    if (personas.length === 0) {
        track.innerHTML = '<p style="font-size:0.82rem;color:#999;padding:0.5rem;">Sin información disponible.</p>';
        return;
    }

    track.innerHTML = personas.map(p => {
        const foto = p.profile_path
            ? `https://image.tmdb.org/t/p/w185${p.profile_path}`
            : null;
        const inicial = (p.name || '?').charAt(0).toUpperCase();
        const avatarHtml = foto
            ? `<img src="${foto}" alt="${p.name}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
               <div class="elenco-inicial" style="display:none;">${inicial}</div>`
            : `<div class="elenco-inicial">${inicial}</div>`;
        const subtitulo = tab === 'cast' ? (p.character || '') : (p.job || '');
                const mid = window.peliculaActualId || 0;
                return `
                <div class="elenco-item" onclick="window.abrirActorModal(${p.id}, '${(p.name||'').replace(/'/g,"\\'")}', ${mid})">
                <div class="elenco-foto">${avatarHtml}</div>
                <p class="elenco-nombre">${p.name || ''}</p>
                <p class="elenco-rol">${subtitulo}</p>
            </div>`;
    }).join('');
};

window.switchElencoTab = function(tab) {
    window._elencoTab = tab;
    document.getElementById('tabElenco').classList.toggle('active', tab === 'cast');
    document.getElementById('tabDireccion').classList.toggle('active', tab === 'crew');
    window.renderElencoTab(tab);
};

window.scrollElenco = function(dir) {
    const track = document.getElementById('elencoTrack');
    if (!track) return;
    const item = track.querySelector('.elenco-item');
    const w = item ? item.offsetWidth + 10 : 90;
    track.scrollBy({ left: dir * w * 3, behavior: 'smooth' });
};

// ==============================================
// MINI MODAL ACTOR
// ==============================================
window._elencoMovieId = null;

window.abrirActorModal = async function(personId, nombre, movieId) {
    const overlay  = document.getElementById('actorOverlay');
    const panel    = document.getElementById('actorPanel');
    const nombreEl = document.getElementById('actorPanelNombre');
    const contenido = document.getElementById('actorPanelContenido');

    document.body.appendChild(overlay);
    document.body.appendChild(panel);

    const desdeModal = !!window.peliculaActualId;
    const volverBtn = (movieId && !desdeModal)
        ? `<button onclick="window.volverAlElenco(${movieId})" style="background:none;border:none;color:rgba(255,255,255,0.8);font-size:0.8rem;cursor:pointer;display:flex;align-items:center;gap:4px;padding:0;"><i class="fas fa-arrow-left"></i> Volver</button>`
        : '';

    nombreEl.innerHTML = `<div style="display:flex;align-items:center;gap:10px;">${volverBtn}<span>${nombre}</span></div>`;
    overlay.style.display = 'block';
    panel.style.display   = 'block';
    panel.style.left = '50%';
    panel.style.top  = '50%';
    panel.style.transform = 'translate(-50%, -50%)';
    document.body.style.overflow = 'hidden';

    contenido.innerHTML = `
        <div class="buscador-pensando">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando">
        </div>
    `;

    try {
        const token = localStorage.getItem('token');
        const [detRes, credRes] = await Promise.all([
            fetch(`${CONFIG.API_URL}/movies/person/${personId}`, { headers: { 'Authorization': `Bearer ${token}` } }),
            fetch(`${CONFIG.API_URL}/movies/person/${personId}/credits`, { headers: { 'Authorization': `Bearer ${token}` } })
        ]);

        const det  = detRes.ok  ? await detRes.json()  : {};
        const cred = credRes.ok ? await credRes.json() : {};

        const fotoSrc = det.profile_path ? `https://image.tmdb.org/t/p/w185${det.profile_path}` : null;
        const foto = fotoSrc
        ? `<img src="${fotoSrc}" style="width:80px;height:110px;object-fit:cover;border-radius:10px;cursor:zoom-in;" onclick="window.abrirFotoActor('https://image.tmdb.org/t/p/w342${det.profile_path}', '${(det.name||nombre).replace(/'/g,"\\'")}')" onerror="this.style.display='none'">`
        : `<div style="width:80px;height:110px;border-radius:10px;background:#e0e0e0;display:flex;align-items:center;justify-content:center;font-size:2rem;color:#999;">${(det.name||nombre||'?').charAt(0)}</div>`;

        const bio = det.biography
            ? (det.biography.length > 300 ? det.biography.substring(0, 300) + '...' : det.biography)
            : 'Sin biografía disponible.';

        const peliculas = (cred.cast || [])
            .filter(p => p.poster_path)
            .sort((a,b) => (b.popularity||0) - (a.popularity||0))
            .slice(0, 8);

        const filmografiaHtml = peliculas.length > 0
            ? `<div style="margin-top:1rem;">
                <p style="font-size:0.75rem;font-weight:700;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 0.5rem;">Filmografía destacada</p>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button class="elenco-arrow" id="filmografiaArrowLeft" onclick="window.scrollFilmografia(-1)" style="display:none;">
                        <i class="fas fa-chevron-left"></i>
                    </button>
                    <div id="filmografiaTrack" style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none;flex:1;">
                        ${peliculas.map(p => `
                            <div style="flex-shrink:0;width:56px;cursor:pointer;" onclick="window.cerrarActorModal();setTimeout(()=>window.abrirDetallePelicula(${p.id}),200)">
                                <img src="https://image.tmdb.org/t/p/w92${p.poster_path}" style="width:56px;height:82px;object-fit:cover;border-radius:6px;display:block;">
                                <p style="margin:4px 0 0;font-size:0.65rem;color:#555;text-align:center;line-height:1.2;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;">${p.title||''}</p>
                            </div>`).join('')}
                    </div>
                    <button class="elenco-arrow" id="filmografiaArrowRight" onclick="window.scrollFilmografia(1)" style="display:none;">
                        <i class="fas fa-chevron-right"></i>
                    </button>
                </div>
               </div>`
            : '';

        const nacimiento = det.birthday
            ? `<p style="margin:2px 0;font-size:0.78rem;color:#888;"><i class="fas fa-birthday-cake" style="width:14px;color:#324C89;"></i> ${det.birthday}</p>`
            : '';
        const lugar = det.place_of_birth
            ? `<p style="margin:2px 0;font-size:0.78rem;color:#888;"><i class="fas fa-map-marker-alt" style="width:14px;color:#324C89;"></i> ${det.place_of_birth}</p>`
            : '';

        contenido.innerHTML = `
            <div style="display:flex;gap:12px;margin-bottom:0.75rem;">
                ${foto}
                <div style="flex:1;">
                    <p style="margin:0 0 6px;font-size:1rem;font-weight:700;color:#1a1a1a;">${det.name || nombre}</p>
                    ${nacimiento}${lugar}
                </div>
            </div>
            <div style="border-top:1px solid #f0f0f0;padding-top:0.75rem;">
                <p style="font-size:0.75rem;font-weight:700;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 0.4rem;">Biografía</p>
                <p style="font-size:0.82rem;color:#555;line-height:1.6;margin:0;">${bio}</p>
            </div>
            ${filmografiaHtml}
        `;

    // Mostrar flechas solo en desktop
            if (window.innerWidth > 768) {
                const arrowL = document.getElementById('filmografiaArrowLeft');
                const arrowR = document.getElementById('filmografiaArrowRight');
                if (arrowL) arrowL.style.display = 'flex';
                if (arrowR) arrowR.style.display = 'flex';
            }

        } catch(e) {
            contenido.innerHTML = '<p style="text-align:center;color:#999;font-size:0.88rem;padding:1rem;">No se pudo cargar la información.</p>';
        }
    };

window.cerrarActorModal = function() {
    document.getElementById('actorOverlay').style.display = 'none';
    document.getElementById('actorPanel').style.display   = 'none';
    document.body.style.overflow = '';
};

window.abrirElencoCard = async function(movieId, event) {
    if (event) event.stopPropagation();
    window._elencoCardMovieId = movieId;

    const overlay  = document.getElementById('actorOverlay');
    const panel    = document.getElementById('actorPanel');
    const nombreEl = document.getElementById('actorPanelNombre');
    const contenido = document.getElementById('actorPanelContenido');

    document.body.appendChild(overlay);
    document.body.appendChild(panel);

    nombreEl.textContent = 'Elenco y dirección';
    overlay.style.display = 'block';
    panel.style.display   = 'block';
    panel.style.left = '50%';
    panel.style.top  = '50%';
    panel.style.transform = 'translate(-50%, -50%)';
    document.body.style.overflow = 'hidden';

    contenido.innerHTML = '<div style="text-align:center;padding:2rem;color:#ccc;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>';

    try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${CONFIG.API_URL}/movies/${movieId}/credits`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error();
        const data = await res.json();

        const cast = (data.cast || []).slice(0, 12);
        const crew = (data.crew || [])
            .filter(p => ['Director','Producer','Screenplay','Writer','Director of Photography','Original Music Composer'].includes(p.job))
            .slice(0, 12);

        window._elencoData = { cast, crew };
        contenido.innerHTML = `
            <div style="margin-bottom:0.75rem;">
                <div style="display:flex;gap:0;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;width:fit-content;margin-bottom:0.75rem;">
                    <button id="elencoCardTabCast" onclick="window.renderElencoCardTab('cast')" style="padding:4px 14px;font-size:0.78rem;font-weight:600;border:none;background:#324C89;color:white;cursor:pointer;">Elenco</button>
                    <button id="elencoCardTabCrew" onclick="window.renderElencoCardTab('crew')" style="padding:4px 14px;font-size:0.78rem;font-weight:600;border:none;background:white;color:#888;cursor:pointer;">Dirección</button>
                </div>
                <div id="elencoCardTrack" style="display:flex;flex-wrap:wrap;gap:12px;"></div>
            </div>`;

        window.renderElencoCardTab('cast');

    } catch(e) {
        contenido.innerHTML = '<p style="text-align:center;color:#999;font-size:0.88rem;padding:1rem;">No se pudo cargar el elenco.</p>';
    }
};

window.renderElencoCardTab = function(tab) {
    document.getElementById('elencoCardTabCast').style.background = tab === 'cast' ? '#324C89' : 'white';
    document.getElementById('elencoCardTabCast').style.color = tab === 'cast' ? 'white' : '#888';
    document.getElementById('elencoCardTabCrew').style.background = tab === 'crew' ? '#324C89' : 'white';
    document.getElementById('elencoCardTabCrew').style.color = tab === 'crew' ? 'white' : '#888';

    const personas = window._elencoData[tab] || [];
    const track = document.getElementById('elencoCardTrack');
    if (!track) return;

    if (personas.length === 0) {
        track.innerHTML = '<p style="font-size:0.82rem;color:#999;">Sin información disponible.</p>';
        return;
    }

    track.innerHTML = personas.map(p => {
        const foto = p.profile_path
            ? `<img src="https://image.tmdb.org/t/p/w185${p.profile_path}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none'">`
            : '';
        const inicial = (p.name || '?').charAt(0).toUpperCase();
        const subtitulo = tab === 'cast' ? (p.character || '') : (p.job || '');
        return `
            <div onclick="window.abrirActorModal(${p.id}, '${(p.name||'').replace(/'/g,"\\'")}', window._elencoCardMovieId)
" style="display:flex;flex-direction:column;align-items:center;gap:4px;width:64px;cursor:pointer;">
                <div style="width:52px;height:52px;border-radius:50%;overflow:hidden;border:2px solid #e0e0e0;background:#324C89;display:flex;align-items:center;justify-content:center;font-size:1.2rem;font-weight:700;color:white;">
                    ${foto || inicial}
                </div>
                <p style="margin:0;font-size:0.68rem;font-weight:600;color:#333;text-align:center;line-height:1.2;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;width:64px;">${p.name||''}</p>
                <p style="margin:0;font-size:0.62rem;color:#999;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:64px;">${subtitulo}</p>
            </div>`;
    }).join('');
};

window.volverAlElenco = async function(movieId) {
    if (window._elencoCardMovieId === movieId) {
        await window.abrirElencoCard(movieId, null);
    } else {
        const panel    = document.getElementById('actorPanel');
        const nombreEl = document.getElementById('actorPanelNombre');
        const contenido = document.getElementById('actorPanelContenido');
        nombreEl.innerHTML = '👥 Elenco y dirección';
        contenido.innerHTML = `
            <div style="margin-bottom:0.75rem;">
                <div style="display:flex;gap:0;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;width:fit-content;margin-bottom:0.75rem;">
                    <button id="elencoCardTabCast" onclick="window.renderElencoCardTab('cast')" style="padding:4px 14px;font-size:0.78rem;font-weight:600;border:none;background:#324C89;color:white;cursor:pointer;">Elenco</button>
                    <button id="elencoCardTabCrew" onclick="window.renderElencoCardTab('crew')" style="padding:4px 14px;font-size:0.78rem;font-weight:600;border:none;background:white;color:#888;cursor:pointer;">Dirección</button>
                </div>
                <div id="elencoCardTrack" style="display:flex;flex-wrap:wrap;gap:12px;"></div>
            </div>`;
        window.renderElencoCardTab(window._elencoTab || 'cast');
    }
};

window.scrollFilmografia = function(dir) {
    const track = document.getElementById('filmografiaTrack');
    if (!track) return;
    const item = track.querySelector('div');
    const w = item ? item.offsetWidth + 8 : 64;
    track.scrollBy({ left: dir * w * 3, behavior: 'smooth' });
};

window.abrirFotoActor = function(src, nombre) {
    const overlay = document.createElement('div');
    overlay.id = 'fotoActorOverlay';
    overlay.onclick = () => overlay.remove();
    overlay.style.cssText = 'position:fixed;inset:0;z-index:200000;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;padding:1rem;';

    overlay.innerHTML = `
        <div style="position:relative;max-width:320px;width:100%;">
            <button onclick="document.getElementById('fotoActorOverlay').remove()"
                    style="position:absolute;top:-14px;right:-14px;width:32px;height:32px;border-radius:50%;background:white;border:none;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;color:#333;box-shadow:0 2px 8px rgba(0,0,0,0.3);z-index:1;">×</button>
            <img src="${src}" alt="${nombre}"
                 style="width:100%;border-radius:12px;display:block;box-shadow:0 8px 32px rgba(0,0,0,0.4);">
            <p style="text-align:center;color:white;font-size:0.85rem;font-weight:600;margin:0.6rem 0 0;">${nombre}</p>
        </div>`;

    document.body.appendChild(overlay);
};

window.mostrarSeriesProximamente = function() {
    if (typeof showToast === 'function') {
        showToast('info', '¡Series está en camino! Próximamente 📺');
    } else {
        alert('Próximamente');
    }
};