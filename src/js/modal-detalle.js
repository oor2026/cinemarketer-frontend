/* ============================================================================
   MODAL DE DETALLE (películas y series) — ETAPA 1, solo mobile (<= 768 px)
   ----------------------------------------------------------------------------
   Primera vista pensada para participar:
     portada más baja con «Ver tráiler» · Te banco / No te banco con el aviso de puntos ·
     acciones con texto (Guardar, Compartir, Reseñar/Recomendar, Más) · tarjeta con el
     % de Cinemarketer (TMDB chico) · géneros + duración/idioma · sinopsis a 3 líneas ·
     comentario destacado.

   No toca feed-films.js ni feed-series.js: se engancha por afuera.
     - Reutiliza los mismos botones de votar (mismos id, mismos onclick), así que votar,
       el toast de puntos y el estado «votado» siguen funcionando como siempre.
     - Lee los datos que esos archivos ya escriben en el modal (votos, duración, idioma,
       géneros, sinopsis) y los muestra con el nuevo diseño.
     - En escritorio no se ve nada de esto (todo está dentro de @media max-width:768px).

   Configurable:  window.MD_PUNTOS_VOTO = 10  (el número que dice «+10 puntos por votar»).
   Apagar:        window.modalDetalleNuevo = false  (antes de que cargue la página).
   ========================================================================== */
(function () {
    'use strict';

    if (window._modalDetalle || window.modalDetalleNuevo === false) return;

    var CFG = {
        pelicula: {
            tipo: 'pelicula', modal: 'modalPelicula', sfx: '', esSerie: false,
            id: function () { return window.peliculaActualId; },
            urlComentarios: function (id) { return '/comments/movies/' + id + '?spoiler=false'; },
            abrirSheet: function (foco) { if (window.abrirComentariosSheet) window.abrirComentariosSheet(foco); },
            ids: { likes: 'modalLikes', dislikes: 'modalDislikes', votos: 'modalVotos', pop: 'modalPopularidad',
                   dur: 'modalDuracion', idioma: 'modalIdioma', fecha: 'modalFecha', sinopsis: 'modalSinopsis',
                   generos: 'modalGeneros', watch: 'btnWatchlistModal', verMas: 'verMasCount',
                   expect: 'modalExpectativa', titulo: 'modalTitulo', hero: 'modalAccionesHero',
                   dondeVerla: 'btnDondeVerlaModal', elenco: 'elencoSeccion', lista: 'comentariosLista', titCom: 'comentariosTitulo', textarea: 'nuevoComentario', area: 'areaEscritura', teaser: 'comentarioTeaser', spoilerToggle: 'spoilerToggle', poster: 'modalPoster' }
        },
        serie: {
            tipo: 'serie', modal: 'modalSerie', sfx: 'Serie', esSerie: true,
            id: function () { return window.serieActualId; },
            urlComentarios: function (id) { return '/series-comments/series/' + id + '?spoiler=false'; },
            abrirSheet: function (foco) { if (window.abrirComentariosSheetSerie) window.abrirComentariosSheetSerie(foco); },
            ids: { likes: 'modalLikesSerie', dislikes: 'modalDislikesSerie', votos: 'modalVotosSerie', pop: 'modalPopularidadSerie',
                   dur: 'modalTemporadasSerie', idioma: 'modalIdiomaSerie', fecha: 'modalFechaSerie', sinopsis: 'modalSinopsisSerie',
                   generos: 'modalGenerosSerie', watch: 'btnWatchlistModalSerie', verMas: 'verMasCountSerie',
                   expect: null, titulo: 'modalTituloSerie', hero: 'modalAccionesHeroSerie',
                   dondeVerla: 'btnDondeVerlaModalSerie', elenco: 'elencoSeccionSerie', lista: 'comentariosListaSerie', titCom: 'comentariosTituloSerie', textarea: 'nuevoComentarioSerie', area: 'areaEscrituraSerie', teaser: 'comentarioTeaserSerie', spoilerToggle: 'spoilerToggleSerie', poster: 'modalPosterSerie' }
        }
    };

    var estado = {
        pelicula: { opciones: null, cargando: true, reqCom: 0, nCom: null, raf: 0, destId: null },
        serie:    { opciones: null, cargando: true, reqCom: 0, nCom: null, raf: 0, destId: null }
    };

    var $ = function (id) { return document.getElementById(id); };
    var esMobile = function () { return !window.matchMedia || window.matchMedia('(max-width: 768px)').matches; };
    var puntos = function () { return Number(window.MD_PUNTOS_VOTO) > 0 ? Number(window.MD_PUNTOS_VOTO) : 10; };
    var num = function (t) { var n = parseFloat(String(t == null ? '' : t).replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : Math.round(n); };
    var fmt = function (n) { try { return Number(n).toLocaleString('es-AR'); } catch (e) { return String(n); } };
    var noop = function () {};

    // Evento de mentira para las acciones que lo piden (algunas miran event.currentTarget.id).
    var eventoFalso = function (cfg) {
        return { stopPropagation: noop, preventDefault: noop, target: document.body, currentTarget: { id: cfg.ids.dondeVerla } };
    };

    // ------------------------------------------------------------------ CSS
    function inyectarCSS() {
        if ($('mdEstilos')) return;
        var P = ':is(#modalPelicula, #modalSerie).modal.modal';   // .modal doble: sube la especificidad para ganarle a las reglas del HTML y del CSS
        var css = [
            /* Todo lo nuevo está oculto salvo en mobile. */
            '.md-nota, .md-acts, .md-card, .md-dest, .md-ver-wrap, .md-vermas, .md-meta { display: none; }',

            /* ---------- Overlay del tráiler (a pantalla completa) ---------- */
            '.md-tr { position: fixed; inset: 0; z-index: 99990; background: #000; display: flex; flex-direction: column; color: #fff; }',
            '.md-tr-bar { flex: none; display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top, 0px) + 6px) 10px 6px; background: linear-gradient(#000, rgba(0,0,0,.85)); min-height: 48px; box-sizing: border-box; }',
            '.md-tr-x { flex: none; width: 36px; height: 36px; border-radius: 50%; border: 0; background: rgba(255,255,255,.16); color: #fff; font-size: 1.4rem; line-height: 1; cursor: pointer; }',
            '.md-tr-tit { flex: 1 1 auto; min-width: 0; font-size: .9rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
            '.md-tr-vers { flex: 1 1 auto; min-width: 0; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }',
            '.md-tr-vers::-webkit-scrollbar { display: none; }',
            '.md-tr-pill { flex: none; border: 1.5px solid rgba(255,255,255,.35); background: transparent; color: #fff; border-radius: 999px; padding: 6px 12px; font-size: .78rem; font-weight: 700; white-space: nowrap; cursor: pointer; }',
            '.md-tr-pill.md-on { background: #fff; color: #111; border-color: #fff; }',
            '.md-tr-stage { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; }',
            '.md-tr-frame { background: #000; }',
            '.md-tr-frame iframe { width: 100%; height: 100%; border: 0; display: block; }',
            '.md-tr-hint { display: none; flex: none; text-align: center; font-size: .78rem; color: rgba(255,255,255,.7); padding: 0 0 calc(env(safe-area-inset-bottom, 0px) + 14px); }',
            '@media (orientation: portrait) { .md-tr-hint { display: block; } }',

            /* ---------- Hoja del elenco ---------- */
            '.md-elenco-fondo { position: fixed; inset: 0; z-index: 99985; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; }',
            '.md-elenco-hoja { width: 100%; max-height: 78vh; overflow-y: auto; background: #fff; border-radius: 18px 18px 0 0; padding: 8px 12px calc(env(safe-area-inset-bottom, 0px) + 14px); box-sizing: border-box; }',
            '.md-elenco-hoja .elenco-seccion { display: block !important; margin: 0 !important; box-shadow: none !important; }',
            '.md-elenco-hoja .elenco-arrow { display: none !important; }',

            /* ---------- Hoja «Más» ---------- */
            '.md-sheet-fondo { position: fixed; inset: 0; z-index: 99985; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; }',
            '.md-sheet { width: 100%; background: #fff; border-radius: 18px 18px 0 0; padding: 8px 12px calc(env(safe-area-inset-bottom, 0px) + 14px); box-sizing: border-box; }',
            '.md-sheet-raya { width: 40px; height: 4px; border-radius: 2px; background: #d6d6dd; margin: 4px auto 10px; }',
            '.md-sheet-item { display: flex; align-items: center; gap: 14px; width: 100%; background: none; border: 0; padding: 14px 8px; font-size: 1rem; font-weight: 600; color: #222; text-align: left; cursor: pointer; border-radius: 10px; }',
            '.md-sheet-item i { width: 22px; text-align: center; color: #c0392b; }',
            '.md-sheet-item:active { background: #f3f3f6; }',

            '@media (max-width: 768px) {',
            /* Portada más baja y recortada hacia arriba (ahí está lo importante del póster). */
            '  ' + P + ' .modal-contenido { --poster-h: 46vh; }',
            '  ' + P + ' .modal-contenido::before { background-position: center 22% !important; }',
            /* Los íconos redondos del encabezado se reemplazan por las acciones con texto. */
            '  ' + P + ' .modal-acciones-hero { display: none !important; }',
            '  ' + P + ' .modal-hero-capa { padding-bottom: 18px; }',
            '  .md-ver-wrap { display: flex; justify-content: center; gap: .6rem; }',
            '  .md-ver-trailer { display: inline-flex; align-items: center; gap: .55rem; background: rgba(0,0,0,.62); color: #fff; border: 1.5px solid rgba(255,255,255,.6); border-radius: 999px; padding: .62rem 1.1rem; font-size: .92rem; white-space: nowrap; font-weight: 700; cursor: pointer; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }',
            '  .md-ver-trailer:disabled { opacity: .8; cursor: default; }',
            '  .md-ver-trailer:not(:disabled):active { transform: scale(.97); }',

            /* Orden del cuerpo (el DOM no se mueve: se reordena con CSS). */
            '  ' + P + ' .modal-hero-capa { order: 0; }',
            '  ' + P + ' .modal-fila-superior { order: 1; }',
            '  ' + P + ' .modal-expectativa { order: 2; }',
            '  ' + P + ' .modal-body > .modal-acciones { order: 3; }',
            '  ' + P + ' .md-nota { order: 4; }',
            '  ' + P + ' .md-acts { order: 5; }',
            '  ' + P + ' .md-card { order: 6; }',
            '  ' + P + ' .md-dest { order: 7; }',
            '  ' + P + ' .temporadas-seccion { order: 8; }',
            /* El elenco ya no va en el scroll: se abre con «Ver elenco» (hoja inferior). */
            '  ' + P + ' .elenco-seccion { display: none !important; }',
            /* El tráiler ya no va incrustado: se ve desde «Ver tráiler» (con su selector de versión). */
            '  ' + P + ' .trailer-propio-container { display: none !important; }',
            '  ' + P + ' .modal-fila-comentarios { order: 9; }',
            '  ' + P + ' .modal-fila-boton { order: 10; }',
            '  ' + P + ' .similares-seccion { order: 11; }',
            /* «Te pueden gustar» nace desde abajo cuando el scroll llega a ella. */
            '  ' + P + ' .similares-seccion { opacity: 0; transform: translateY(56px); transition: opacity .55s ease, transform .6s cubic-bezier(.2, .8, .2, 1); }',
            '  ' + P + ' .similares-seccion.md-sim-in { opacity: 1; transform: none; }',
            '  #modalLeyendaPorcentaje, #modalLeyendaPorcentajeSerie { display: none !important; }',

            /* Te banco / No te banco */
            '  ' + P + ' .modal-body > .modal-acciones { display: flex !important; gap: .6rem !important; margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: none !important; }',
            '  ' + P + ' .modal-body > .modal-acciones .btn-like, ' + P + ' .modal-body > .modal-acciones .btn-dislike { flex: 1 1 0 !important; min-width: 0 !important; min-height: 50px !important; padding: 10px 8px !important; border-radius: 14px !important; justify-content: center !important; font-size: .95rem !important; font-weight: 800 !important; }',
            '  ' + P + ' .modal-body > .modal-acciones .btn-label-modal { display: inline !important; font-size: .92rem !important; white-space: nowrap; }',
            '  ' + P + ' .modal-body > .modal-acciones .btn-recomendar { display: none !important; }',
            /* Opción elegida: se pinta el botón entero, sin borde de otro color ni sombra. */
            '  ' + P + ' .modal-body > .modal-acciones .btn-like.votado { background: #1e7d3a !important; color: #fff !important; border-color: #1e7d3a !important; box-shadow: none !important; outline: 0 !important; }',
            '  ' + P + ' .modal-body > .modal-acciones .btn-dislike.votado { background: #c0392b !important; color: #fff !important; border-color: #c0392b !important; box-shadow: none !important; outline: 0 !important; }',
            '  ' + P + ' .modal-body > .modal-acciones .btn-like.votado *, ' + P + ' .modal-body > .modal-acciones .btn-dislike.votado * { color: #fff !important; }',
            '  #modalLikes, #modalDislikes, #modalLikesSerie, #modalDislikesSerie { display: none !important; }',

            /* Aviso de puntos */
            '  .md-nota { display: flex; align-items: center; justify-content: center; gap: .4rem; margin-top: -.3rem; font-size: .8rem; font-weight: 600; color: #8a5a00; }',
            '  .md-nota.md-oculta { display: none; }',

            /* Acciones con texto */
            '  .md-acts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .25rem; border-top: 1px solid #ececf1; border-bottom: 1px solid #ececf1; padding: .2rem 0; }',
            '  .md-act { background: none; border: 0; display: flex; flex-direction: column; align-items: center; gap: .22rem; padding: .5rem 0; font-size: .74rem; font-weight: 600; color: #444; cursor: pointer; }',
            '  .md-act i { font-size: 1.08rem; }',
            '  .md-act.md-on { color: #c0392b; }',

            /* Tarjeta de Cinemarketer */
            '  .md-card { display: block; background: #fff; border: 1px solid #ececf1; border-radius: 16px; padding: .85rem .95rem; box-shadow: 0 1px 6px rgba(20, 20, 40, .06); }',
            '  .md-card-top { display: flex; align-items: baseline; justify-content: space-between; gap: .6rem; }',
            '  .md-pct { font-size: 1.9rem; font-weight: 800; color: #1c1c28; line-height: 1; }',
            '  .md-pct small { font-size: .9rem; font-weight: 700; color: #555; margin-left: .3rem; }',
            '  .md-votos { font-size: .8rem; font-weight: 600; color: #666; text-align: right; }',
            '  .md-bar { height: 8px; border-radius: 4px; background: #e6e6ee; margin: .6rem 0 0; overflow: hidden; }',
            '  .md-bar.md-con-votos { background: #e74c3c; }',
            '  .md-bar-like { display: block; height: 100%; width: 0; background: #27ae60; border-radius: 4px 0 0 4px; transition: width .35s ease; }',
            '  .md-tmdb { margin-top: .55rem; font-size: .7rem; color: #8b8b99; }',

            /* Géneros + duración/idioma */
            '  ' + P + ' .modal-stat-bar, ' + P + ' .modal-chips-grid { display: none !important; }',
            '  ' + P + ' .modal-hero-fondo { flex-direction: row !important; flex-wrap: wrap !important; align-items: center !important; justify-content: flex-start !important; gap: .4rem !important; }',
            '  ' + P + ' .modal-generos { display: contents !important; }',
            '  ' + P + ' .modal-hero-fondo { gap: .3rem !important; }',
            '  ' + P + ' .modal-hero-fondo .genero-chip { padding: .24rem .5rem !important; font-size: .72rem !important; white-space: nowrap; }',
            '  .md-meta { display: inline-flex; align-items: center; gap: .3rem; padding: .24rem .5rem; border-radius: 999px; border: 1px solid #d9d9e2; background: #fff; font-size: .72rem; font-weight: 700; color: #444; white-space: nowrap; }',
            '  .md-meta:empty { display: none; }',

            /* Sinopsis a tres líneas */
            '  ' + P + ' .modal-sinopsis p { display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }',
            '  ' + P + ' .modal-sinopsis.md-abierta p { display: block !important; -webkit-line-clamp: unset; overflow: visible; }',
            '  .md-vermas.md-visible { display: inline-block; background: none; border: 0; padding: .2rem 0 0; font-size: .82rem; font-weight: 700; color: #c0392b; cursor: pointer; }',

            /* Comentario destacado */
            '  .md-dest { display: block; background: #fff; border: 1px solid #ececf1; border-radius: 16px; padding: .8rem .95rem; box-shadow: 0 1px 6px rgba(20, 20, 40, .06); cursor: pointer; }',
            '  .md-dest-tit { font-size: .68rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #8b8b99; margin-bottom: .5rem; }',
            '  .md-dest-quien { display: flex; align-items: center; gap: .55rem; margin-bottom: .35rem; }',
            '  .md-dest-av { flex: none; width: 30px; height: 30px; border-radius: 50%; background: #c0392b; color: #fff; display: flex; align-items: center; justify-content: center; font-size: .8rem; font-weight: 800; object-fit: cover; overflow: hidden; }',
            '  .md-dest-nombre { flex: 1 1 auto; min-width: 0; font-size: .86rem; font-weight: 700; color: #222; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
            '  .md-dest-react { flex: none; font-size: .76rem; font-weight: 700; color: #777; }',
            '  .md-dest-texto { font-size: .9rem; line-height: 1.45; color: #333; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; word-break: break-word; }',
            '  .md-dest-link { margin-top: .55rem; font-size: .82rem; font-weight: 700; color: #c0392b; }',
            '  .md-dest-vacio { font-size: .9rem; color: #555; }',

            /* ---------- Comentarios: una sola caja, con el destacado primero ---------- */
            '  ' + P + ' .md-dest { display: none !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) { background: transparent !important; border: 0 !important; border-radius: 0 !important; padding: .4rem .1rem .2rem !important; margin: 0 !important; width: auto !important; max-width: 100% !important; box-sizing: border-box !important; align-self: stretch; position: relative; box-shadow: none; }',
            '  ' + P + ' .modal-fila-comentarios .comentarios-seccion-titulo { display: none !important; }',
            '  .md-com-tit { display: flex; align-items: center; gap: .45rem; min-height: 1.5rem; margin: 0 0 .7rem; font-size: 1.1rem; font-weight: 800; color: #1c1c28; }',
            '  ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed .md-com-tit { display: none; }',
            '  .md-cnt { font-size: .72rem; font-weight: 700; background: #fdf0ef; color: #c0392b; border-radius: 99px; padding: .12rem .55rem; }',
            '  .md-cnt:empty { display: none; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .spoiler-switch-row { position: absolute !important; top: .35rem; right: .1rem; height: 1.5rem; width: auto !important; margin: 0 !important; padding: 0 !important; display: flex !important; align-items: center; justify-content: flex-end; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentarios-lista { display: flex !important; flex-direction: column; max-height: none !important; overflow: visible !important; -webkit-mask-image: none !important; mask-image: none !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item { background: transparent !important; border: 0 !important; border-top: .5px solid #ececf1 !important; border-radius: 0 !important; margin: 0 !important; padding: .75rem 0 !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item:first-child { border-top: 0 !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item.md-destacado { order: -1; background: #fdf0ef !important; border: 0 !important; border-radius: 14px !important; padding: .85rem .85rem .75rem !important; margin: 0 0 .9rem !important; }',
            /* Burbujas para el resto (solo en la vista previa; la hoja completa conserva su diseño) */
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item { gap: .6rem !important; padding: .7rem .8rem .6rem !important; border-top: 0 !important; margin: 0 0 .55rem !important; box-sizing: border-box; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item:not(.md-destacado) { background: #f3f3f7 !important; border-radius: 14px !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-avatar img, ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-avatar > div { width: 30px !important; height: 30px !important; font-size: .75rem !important; }',
            /* Acciones compactas: solo íconos y números; en el destacado, pastillas con texto */
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-contenido button[title="Te banco"] > span:last-child, ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-contenido button[title="¡Merecés un punto!"] > span:last-child { display: none !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .md-destacado .comentario-contenido button[title="Te banco"] > span:last-child { display: inline !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .md-destacado .comentario-contenido button[title="Te banco"], ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .md-destacado .comentario-contenido button[title="¡Merecés un punto!"], ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .md-destacado .comentario-contenido button[title="Responder"] { background: #fff !important; border: .5px solid #d9d9e2 !important; border-radius: 99px !important; padding: .28rem .65rem !important; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-contenido button[data-active="true"] { background: #fdf0ef !important; border-color: #f0b8b3 !important; }',
            /* Caja para escribir (arriba de todo) */
            '  .md-comp { display: flex; align-items: center; gap: .6rem; background: #f3f3f7; border-radius: 28px; padding: .35rem .35rem .35rem .45rem; margin: 0 0 .9rem; cursor: text; }',
            '  .md-comp-av { flex: none; width: 30px; height: 30px; border-radius: 50%; background: #c0392b; color: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; font-size: .8rem; }',
            '  .md-comp-av img { width: 100%; height: 100%; object-fit: cover; display: block; }',
            '  .md-comp-tx { flex: 1; font-size: .9rem; color: #8b8b99; }',
            '  .md-comp-send { flex: none; width: 34px; height: 34px; border-radius: 50%; border: 0; background: #c0392b; color: #fff; font-size: .9rem; cursor: pointer; }',
            '  ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed .md-comp:not(.md-comp-sheet), ' + P + ' .modal-fila-comentarios.md-sin-com .md-comp:not(.md-comp-sheet) { display: none; }',
            '  .md-comp-sheet { display: none; }',
            '  ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed .md-comp-sheet { display: flex; margin: .6rem .9rem calc(env(safe-area-inset-bottom, 0px) + .7rem); }',
            '  ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed .md-chips { display: none !important; }',
            /* En la hoja completa la caja vieja de escribir se reemplaza por la barra de arriba; al escribir se muestra como hoja corta. */
            '  ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed:not(.md-escribiendo) #areaEscritura, ' + P + ' .modal-fila-comentarios.comentarios-sheet-fixed:not(.md-escribiendo) #areaEscrituraSerie { display: none !important; }',
            /* ---------- Hoja corta para escribir (sirve para cualquier caso) ---------- */
            '  .md-esc-fondo { display: none; }',
            '  .md-esc-grip, .md-esc-head, .md-esc-chips, .md-esc-sp { display: none; }',
            '  ' + P + ' .modal-fila-comentarios.md-escribiendo .md-esc-fondo { display: block; position: fixed; inset: 0; background: rgba(0, 0, 0, .45); z-index: 1; }',
            '  ' + P + ' .md-escribiendo #areaEscritura, ' + P + ' .md-escribiendo #areaEscrituraSerie { position: fixed !important; left: 0; right: 0; bottom: 0; z-index: 2; display: block; background: #fff; border-radius: 18px 18px 0 0; padding: 8px 14px calc(env(safe-area-inset-bottom, 0px) + 12px) !important; margin: 0 !important; box-shadow: 0 -8px 30px rgba(0, 0, 0, .18); max-height: 90vh; overflow-y: auto; box-sizing: border-box; }',
            '  ' + P + ' .md-escribiendo .md-esc-grip { display: block; width: 38px; height: 4px; border-radius: 2px; background: #d6d6dd; margin: 2px auto 10px; }',
            '  ' + P + ' .md-escribiendo .md-esc-head { display: flex; align-items: center; gap: .7rem; margin: 0 0 .7rem; }',
            '  .md-esc-pst { flex: none; width: 38px; height: 56px; border-radius: 6px; object-fit: cover; background: #3b3b4f; }',
            '  .md-esc-ti { flex: 1; min-width: 0; }',
            '  .md-esc-ti b { display: block; font-size: .95rem; font-weight: 700; color: #1c1c28; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
            '  .md-esc-ti span { font-size: .8rem; color: #666; }',
            '  .md-esc-x { flex: none; width: 30px; height: 30px; border-radius: 50%; border: 0; background: #f0f0f5; color: #666; font-size: 1rem; cursor: pointer; }',
            '  ' + P + ' .md-escribiendo .md-esc-chips.md-on { display: flex; gap: .4rem; overflow-x: auto; margin: 0 0 .7rem; scrollbar-width: none; }',
            '  .md-esc-chip { flex: none; background: #fff; border: 1px solid #d9d9e2; border-radius: 99px; padding: .32rem .75rem; font-size: .78rem; font-weight: 600; color: #555; cursor: pointer; }',
            '  .md-esc-chip.md-on { background: #fdf0ef; border-color: #f0b8b3; color: #c0392b; }',
            '  ' + P + ' .md-escribiendo .textarea-wrapper { display: flex !important; flex-direction: column !important; border: 1px solid #c0392b !important; border-radius: 14px !important; padding: .6rem .75rem .5rem !important; overflow: visible !important; background: #fff !important; }',
            '  ' + P + ' .md-escribiendo .textarea-input-col { order: 1; position: relative; }',
            '  ' + P + ' .md-escribiendo .textarea-input-col textarea { min-height: 96px; font-size: 1rem !important; padding: .1rem 0 1.4rem !important; resize: none !important; border: 0 !important; background: transparent !important; }',
            '  ' + P + ' .md-escribiendo .textarea-emoji-col { order: 2; flex-direction: row !important; justify-content: flex-start !important; gap: .8rem; border: 0 !important; border-top: .5px solid #ececf1 !important; background: transparent !important; padding: .45rem 0 0 !important; margin-top: .3rem; }',
            '  ' + P + ' .md-escribiendo .caracteres-restantes { background: transparent !important; padding: 0 !important; font-size: .72rem !important; }',
            '  ' + P + ' .md-escribiendo .md-esc-sp { display: flex; align-items: center; gap: .5rem; font-size: .82rem; color: #666; margin: .7rem 0; cursor: pointer; }',
            '  .md-esc-sw { width: 30px; height: 17px; border-radius: 9px; background: #d0d0d8; position: relative; transition: background .2s; }',
            '  .md-esc-sw:after { content: ""; position: absolute; left: 2px; top: 2px; width: 13px; height: 13px; border-radius: 50%; background: #fff; transition: transform .2s; }',
            '  .md-esc-sw.md-on { background: #6c63ff; }',
            '  .md-esc-sw.md-on:after { transform: translateX(13px); }',
            /* Modo spoiler: los botones de enviar toman el violeta del interruptor */
            '  ' + P + ' .modal-fila-comentarios.md-spoiler .md-comp-send, ' + P + ' .modal-fila-comentarios.md-spoiler .md-cta, ' + P + ' .modal-fila-comentarios.md-spoiler.md-escribiendo .btn-enviar:not(:disabled) { background: #6c63ff !important; }',
            '  ' + P + ' .modal-fila-comentarios.md-spoiler.md-escribiendo .textarea-wrapper { border-color: #6c63ff !important; }',
            /* El header superior NO cambia de color en modo spoiler (tapaba el póster): se deja igual que sin spoiler */
            '  ' + P + ' .modal-header.spoiler-mode { background-color: rgba(11, 15, 28, var(--barra-fondo, 0)) !important; background-image: linear-gradient(to bottom, rgba(0, 0, 0, calc(0.5 * (1 - var(--barra-fondo, 0)))), rgba(0, 0, 0, 0)) !important; }',
            '  ' + P + ' .md-escribiendo .comentario-botones { display: block !important; width: 100%; }',
            '  ' + P + ' .md-escribiendo .btn-cancelar { display: none !important; }',
            '  ' + P + ' .md-escribiendo .btn-enviar { display: flex !important; align-items: center; justify-content: center; gap: .5rem; width: 100% !important; margin: 0 !important; padding: .8rem !important; border-radius: 26px !important; background: #c0392b !important; color: #fff !important; font-size: .95rem !important; font-weight: 700 !important; }',
            '  ' + P + ' .md-escribiendo .btn-enviar:disabled { background: #d6d6dd !important; }',
            /* Enlace «Ver N comentarios más»: solo si hay más de los que se ven */
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .ver-mas-comentarios { border: 0 !important; background: none !important; color: #666 !important; font-size: .85rem !important; font-weight: 600 !important; padding: .3rem 0 .5rem !important; margin: 0 !important; display: flex; align-items: center; justify-content: center; gap: .35rem; }',
            '  ' + P + ' .modal-fila-comentarios .ver-mas-comentarios.md-sin-mas { display: none !important; }',
            '  ' + P + ' .ver-mas-comentarios [id^="verMasCount"] { display: none !important; }',
            /* Botón de abajo («Escribí un comentario…»): sobra con la caja de arriba */
            '  ' + P + ' .modal-fila-boton { display: none !important; }',
            '  .md-cta { display: flex; align-items: center; justify-content: center; gap: .5rem; width: 100%; background: #c0392b; color: #fff; border: 0; border-radius: 28px; padding: .75rem; font-size: .9rem; font-weight: 700; margin: .8rem 0 .3rem; cursor: pointer; }',
            '  ' + P + ' .modal-fila-comentarios:not(.comentarios-sheet-fixed) .comentario-item.md-oculto { display: none !important; }',
            '  .md-badge-dest { display: inline-flex; align-items: center; gap: .3rem; font-size: .68rem; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: #c0392b; margin: 0 0 .3rem; }',
            '  ' + P + ' .sin-comentarios.md-vacio { background: transparent !important; border: 0 !important; font-style: normal !important; padding: .4rem 0 .2rem !important; margin: 0 !important; color: #555 !important; }',
            '  .md-vacio-ic { width: 48px; height: 48px; border-radius: 50%; background: #fdf0ef; color: #c0392b; display: flex; align-items: center; justify-content: center; margin: 0 auto .55rem; font-size: 1.3rem; }',
            '  .md-vacio b { display: block; font-size: .95rem; color: #1c1c28; }',
            '  .md-vacio span { display: block; font-size: .82rem; color: #666; margin-top: .15rem; }',
            '  .md-chips { display: none; flex-wrap: wrap; gap: .4rem; justify-content: center; margin: .2rem 0 .4rem; }',
            '  .md-chips.md-on { display: flex; }',
            '  .md-chip-ini { background: #fff; border: 1px solid #d9d9e2; border-radius: 99px; padding: .32rem .75rem; font-size: .78rem; font-weight: 600; color: #444; cursor: pointer; }',

            /* Estrenos futuros: no hay opinión que medir todavía. */
            '  ' + P + '.md-upcoming .md-nota, ' + P + '.md-upcoming .md-card, ' + P + '.md-upcoming .md-dest, ' + P + '.md-upcoming .modal-body > .modal-acciones { display: none !important; }',
            '}'
        ].join('\n');
        var st = document.createElement('style');
        st.id = 'mdEstilos';
        st.textContent = css;
        document.head.appendChild(st);
    }

    // ------------------------------------------------------------------ DOM nuevo
    function asegurar(tipo) {
        var cfg = CFG[tipo];
        var modal = $(cfg.modal);
        if (!modal) return false;
        var body = modal.querySelector('.modal-body');
        if (!body) return false;
        if (body.querySelector('.md-nota')) return true;
        inyectarCSS();

        var s = cfg.sfx;
        var capa = modal.querySelector('.modal-hero-capa');
        var hero = $(cfg.ids.hero);

        // Botón «Ver tráiler» sobre la portada
        if (capa) {
            var wrap = document.createElement('div');
            wrap.className = 'md-ver-wrap';
            wrap.innerHTML = '<button type="button" class="md-ver-trailer" id="mdVerTrailer' + s + '" disabled></button>' +
                '<button type="button" class="md-ver-trailer md-ver-elenco" id="mdVerElenco' + s + '" style="display:none"><i class="fas fa-users"></i><span>Ver elenco</span></button>';
            if (hero && hero.parentNode === capa) capa.insertBefore(wrap, hero); else capa.appendChild(wrap);
            wrap.firstChild.addEventListener('click', function () { abrirTrailer(tipo); });
            wrap.lastChild.addEventListener('click', function () { abrirElenco(tipo); });
        }

        // Aviso de puntos
        var nota = document.createElement('div');
        nota.className = 'md-nota';
        nota.id = 'mdNota' + s;
        body.appendChild(nota);

        // Acciones con texto
        var acts = document.createElement('div');
        acts.className = 'md-acts';
        acts.id = 'mdActs' + s;
        var tercero = cfg.esSerie
            ? '<button type="button" class="md-act" data-act="recomendar"><i class="fas fa-envelope"></i><span>Recomendar</span></button>'
            : '<button type="button" class="md-act" data-act="resenar"><i class="fas fa-pen-alt"></i><span>Reseñar</span></button>';
        acts.innerHTML =
            '<button type="button" class="md-act" data-act="guardar"><i class="fas fa-bookmark"></i><span>Guardar</span></button>' +
            '<button type="button" class="md-act" data-act="compartir"><i class="fas fa-share-alt"></i><span>Compartir</span></button>' +
            tercero +
            '<button type="button" class="md-act" data-act="mas"><i class="fas fa-ellipsis-h"></i><span>Más</span></button>';
        body.appendChild(acts);
        acts.addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.md-act') : null;
            if (b) accion(tipo, b.getAttribute('data-act'), ev);
        });

        // Tarjeta de Cinemarketer
        var card = document.createElement('div');
        card.className = 'md-card';
        card.id = 'mdCard' + s;
        card.innerHTML =
            '<div class="md-card-top"><div class="md-pct" data-r="pct"></div><div class="md-votos" data-r="votos"></div></div>' +
            '<div class="md-bar" data-r="bar"><span class="md-bar-like" data-r="barlike"></span></div>' +
            '<div class="md-tmdb" data-r="tmdb"></div>';
        body.appendChild(card);

        // Comentario destacado
        var dest = document.createElement('div');
        dest.className = 'md-dest';
        dest.id = 'mdDest' + s;
        dest.addEventListener('click', function () {
            var vacio = dest.getAttribute('data-vacio') === '1';
            CFG[tipo].abrirSheet(vacio);
        });
        body.appendChild(dest);

        // Chip «150 min · Inglés» dentro de la fila de géneros
        var fondo = modal.querySelector('.modal-hero-fondo');
        var meta = document.createElement('span');
        meta.className = 'md-meta';
        meta.id = 'mdMeta' + s;
        if (fondo) fondo.appendChild(meta);

        // «Ver más» de la sinopsis
        var sin = modal.querySelector('.modal-sinopsis');
        if (sin) {
            var vm = document.createElement('button');
            vm.type = 'button';
            vm.className = 'md-vermas';
            vm.id = 'mdVerMas' + s;
            vm.textContent = 'Ver más';
            vm.addEventListener('click', function () {
                var abierta = sin.classList.toggle('md-abierta');
                vm.textContent = abierta ? 'Ver menos' : 'Ver más';
            });
            sin.appendChild(vm);
        }

        // «Te pueden gustar» (antes «Películas/Series similares»): aparece animada al llegar con el scroll
        var sim = modal.querySelector('.similares-seccion');
        if (sim) {
            var st = sim.querySelector('.similares-titulo-seccion');
            if (st) st.textContent = 'Te pueden gustar';
            if (typeof IntersectionObserver === 'undefined') sim.classList.add('md-sim-in');
            else new IntersectionObserver(function (es) {
                // Entra al llegar con el scroll y se retrae (se oculta de nuevo) cuando se sube y sale de la pantalla.
                es.forEach(function (e) {
                    if (e.intersectionRatio >= 0.12) sim.classList.add('md-sim-in');
                    else if (!e.isIntersecting) sim.classList.remove('md-sim-in');
                });
            }, { root: body, threshold: [0, 0.12], rootMargin: '0px 0px -6% 0px' }).observe(sim);
        }

        // Comentarios: título con contador y chips para arrancar una conversación
        // (el título de siempre lo reescribe feed-films.js en cada carga: se lo oculta y se pone uno propio)
        var tc = $(cfg.ids.titCom);
        if (tc && tc.parentNode) {
            var mt = document.createElement('div');
            mt.className = 'md-com-tit';
            mt.innerHTML = 'Comentarios<span class="md-cnt" id="mdCnt' + s + '"></span>';
            tc.parentNode.insertBefore(mt, tc);
            // Caja para escribir: abre la hoja completa con el teclado
            var cp = document.createElement('div');
            cp.className = 'md-comp';
            cp.id = 'mdComp' + s;
            cp.innerHTML = '<div class="md-comp-av"><i class="fas fa-user"></i></div><span class="md-comp-tx">¿Qué te pareció?</span><button type="button" class="md-comp-send" aria-label="Comentar"><i class="fas fa-paper-plane"></i></button>';
            cp.addEventListener('click', function () { cfg.abrirSheet(true); });
            tc.parentNode.insertBefore(cp, tc);
        }
        // Hoja corta para escribir: se agrega cabecera, chips y spoiler a la caja de siempre (no se reemplaza nada de lo suyo)
        var area = $(cfg.ids.area);
        var filaC = area && area.closest ? area.closest('.modal-fila-comentarios') : null;
        if (area && filaC && !area.querySelector('.md-esc-head')) {
            var grip = document.createElement('div'); grip.className = 'md-esc-grip';
            var head = document.createElement('div'); head.className = 'md-esc-head';
            head.innerHTML = '<img class="md-esc-pst" alt=""><div class="md-esc-ti"><b></b><span></span></div><button type="button" class="md-esc-x" aria-label="Cerrar"><i class="fas fa-times"></i></button>';
            head.querySelector('.md-esc-x').addEventListener('click', function () { cerrarEscribir(); });
            var ec = document.createElement('div'); ec.className = 'md-esc-chips';
            ['Me encantó', 'Esperaba más', 'Para ver en cine'].forEach(function (t) {
                var b = document.createElement('button');
                b.type = 'button'; b.className = 'md-esc-chip'; b.textContent = t;
                b.addEventListener('click', function () { rellenarEscritura(tipo, t); });
                ec.appendChild(b);
            });
            var sp = document.createElement('div'); sp.className = 'md-esc-sp';
            sp.innerHTML = '<div class="md-esc-sw"></div><span>Contiene spoiler</span>';
            sp.addEventListener('click', function () {
                var f = cfg.esSerie ? window.toggleModoSpoilerSerie : window.toggleModoSpoiler;
                if (f) f();
            });
            area.insertBefore(ec, area.firstChild);
            area.insertBefore(head, area.firstChild);
            area.insertBefore(grip, area.firstChild);
            var acc = area.querySelector('.comentario-acciones');
            if (acc) area.insertBefore(sp, acc); else area.appendChild(sp);
            var be = area.querySelector('.btn-enviar');
            if (be) be.innerHTML = '<i class="fas fa-paper-plane"></i> Publicar';
            var tg = $(cfg.ids.spoilerToggle);
            if (tg && typeof MutationObserver !== 'undefined') {
                var pintarSw = function () { var on = tg.classList.contains('activo'); sp.querySelector('.md-esc-sw').classList.toggle('md-on', on); filaC.classList.toggle('md-spoiler', on); };
                new MutationObserver(pintarSw).observe(tg, { attributes: true, attributeFilter: ['class'] });
                pintarSw();
            }
            // En la hoja completa de comentarios, la barra «¿Qué te pareció?» abre la hoja corta
            var bar = document.createElement('div');
            bar.className = 'md-comp md-comp-sheet';
            bar.innerHTML = '<div class="md-comp-av"><i class="fas fa-user"></i></div><span class="md-comp-tx">¿Qué te pareció?</span><button type="button" class="md-comp-send" aria-label="Comentar"><i class="fas fa-paper-plane"></i></button>';
            bar.addEventListener('click', function () { abrirEscribir(tipo); });
            filaC.appendChild(bar);
        }

        // «Ver N comentarios más»: se conserva el contador de siempre (oculto) y se muestra solo lo que falta ver
        var vl = lista_(cfg) && lista_(cfg).parentNode && lista_(cfg).parentNode.querySelector('.ver-mas-comentarios');
        if (vl && !vl.querySelector('.md-mas')) {
            var cnt = vl.querySelector('[id^="verMasCount"]');
            vl.innerHTML = '';
            if (cnt) vl.appendChild(cnt);
            var mas = document.createElement('span');
            mas.className = 'md-mas';
            vl.appendChild(mas);
            var ch = document.createElement('i');
            ch.className = 'fas fa-chevron-down';
            vl.appendChild(ch);
        }
        var lista = $(cfg.ids.lista);
        if (lista && lista.parentNode) {
            var chips = document.createElement('div');
            chips.className = 'md-chips';
            chips.id = 'mdChips' + s;
            ['Me encantó', 'Esperaba más', 'Para ver en cine'].forEach(function (t) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'md-chip-ini';
                b.textContent = t;
                b.addEventListener('click', function () { arrancarComentario(tipo, t); });
                chips.appendChild(b);
            });
            var cta = document.createElement('button');
            cta.type = 'button';
            cta.className = 'md-cta';
            cta.innerHTML = '<i class="fas fa-pen"></i>Escribí el primer comentario';
            cta.addEventListener('click', function () { cfg.abrirSheet(true); });
            chips.style.flexDirection = 'row';
            chips.appendChild(cta);
            lista.parentNode.insertBefore(chips, lista.nextSibling);
            if (typeof MutationObserver !== 'undefined') {
                new MutationObserver(function () { marcarComentarios(tipo); }).observe(lista, { childList: true });
            }
        }

        observar(tipo, modal);
        refrescar(tipo);
        return true;
    }

    function lista_(cfg) { return $(cfg.ids.lista); }

    function observar(tipo, modal) {
        var cfg = CFG[tipo];
        if (typeof MutationObserver === 'undefined') return;
        var mo = new MutationObserver(function () { planificar(tipo); });
        var texto = { childList: true, characterData: true, subtree: true };
        ['likes', 'dislikes', 'votos', 'pop', 'dur', 'idioma', 'fecha', 'sinopsis', 'generos', 'titulo', 'verMas'].forEach(function (k) {
            var n = cfg.ids[k] && $(cfg.ids[k]);
            if (n) mo.observe(n, texto);
        });
        var attrs = { attributes: true, attributeFilter: ['class', 'style'] };
        var exp = cfg.ids.expect && $(cfg.ids.expect);
        if (exp) mo.observe(exp, attrs);
        var w = $(cfg.ids.watch);
        if (w) mo.observe(w, attrs);
        var el = $(cfg.ids.elenco);
        if (el) mo.observe(el, attrs);
        var bl = modal.querySelector('.modal-acciones .btn-like');
        var bd = modal.querySelector('.modal-acciones .btn-dislike');
        if (bl) mo.observe(bl, attrs);
        if (bd) mo.observe(bd, attrs);
        // Si cambia la cantidad de comentarios (se publicó uno, se abrió el título) se vuelve a elegir el destacado.
        var vm = $(cfg.ids.verMas);
        if (vm) {
            var mc = new MutationObserver(function () {
                var n = num(vm.textContent);
                if (estado[tipo].nCom !== n) cargarDestacado(tipo);
            });
            mc.observe(vm, texto);
        }
    }

    function planificar(tipo) {
        var st = estado[tipo];
        if (st.raf) return;
        var go = function () { st.raf = 0; refrescar(tipo); };
        st.raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(go);
    }

    // ------------------------------------------------------------------ pintar
    function refrescar(tipo) {
        var cfg = CFG[tipo], s = cfg.sfx, modal = $(cfg.modal);
        if (!modal || !modal.querySelector('.md-nota')) return;
        var ids = cfg.ids;
        var txt = function (k) { var n = ids[k] && $(ids[k]); return n ? n.textContent.trim() : ''; };

        // ¿Estreno futuro? (la película todavía no se estrenó: se mide expectativa, no opinión)
        var exp = ids.expect && $(ids.expect);
        var upcoming = !!(exp && window.getComputedStyle(exp).display !== 'none');
        modal.classList.toggle('md-upcoming', upcoming);

        // Aviso de puntos: se va apenas votó
        var bl = modal.querySelector('.modal-acciones .btn-like');
        var bd = modal.querySelector('.modal-acciones .btn-dislike');
        var voto = !!((bl && bl.classList.contains('votado')) || (bd && bd.classList.contains('votado')));
        var nota = $('mdNota' + s);
        nota.innerHTML = '<i class="fas fa-bolt"></i><span>+' + puntos() + ' puntos por votar · suma a tu misión</span>';
        nota.classList.toggle('md-oculta', voto || upcoming);

        // Guardar
        var w = $(ids.watch);
        var guardado = !!(w && w.classList.contains('guardado'));
        var bg = $('mdActs' + s).querySelector('[data-act="guardar"]');
        bg.classList.toggle('md-on', guardado);
        bg.querySelector('span').textContent = guardado ? 'Guardado' : 'Guardar';

        // Tarjeta de Cinemarketer
        var likes = num(txt('likes')), dislikes = num(txt('dislikes')), total = likes + dislikes;
        var card = $('mdCard' + s);
        var q = function (r) { return card.querySelector('[data-r="' + r + '"]'); };
        if (total > 0) {
            var pct = Math.round(likes * 100 / total);
            q('pct').innerHTML = pct + '%<small>la banca</small>';
            q('votos').textContent = fmt(total) + (total === 1 ? ' voto' : ' votos') + ' en Cinemarketer';
            q('bar').classList.add('md-con-votos');
            q('barlike').style.width = pct + '%';
        } else {
            q('pct').innerHTML = '<small style="margin-left:0">Todavía nadie votó</small>';
            q('votos').textContent = 'Sé el primero en votar';
            q('bar').classList.remove('md-con-votos');
            q('barlike').style.width = '0';
        }
        var tv = num(txt('votos')), tp = num(txt('pop'));
        q('tmdb').textContent = tv > 0 ? ('TMDB: ' + fmt(tv) + ' votos' + (tp > 0 ? ' · popularidad ' + fmt(tp) : '')) : '';
        q('tmdb').style.display = tv > 0 ? '' : 'none';

        // Chip de duración / temporadas + idioma (y estreno para lo que todavía no salió)
        var partes = [];
        var d = num(txt('dur'));
        if (d > 0) partes.push(cfg.esSerie ? (d + (d === 1 ? ' temporada' : ' temporadas')) : (d + ' min'));
        var idi = txt('idioma');
        if (idi && idi !== '-' && idi !== 'N/A') partes.push(idi);
        var fe = txt('fecha');
        if (upcoming && fe && fe !== '-' && fe !== 'N/A') partes.unshift('Estreno ' + fe);
        $('mdMeta' + s).textContent = partes.join(' · ');

        // «Ver más» de la sinopsis: solo si el texto de verdad pasa las tres líneas
        medirSinopsis(tipo);

        pintarBotonTrailer(tipo);

        var hav = $('headerAvatar'), cav = $('mdComp' + s) && $('mdComp' + s).querySelector('.md-comp-av');
        if (hav && cav && cav.getAttribute('data-src') !== hav.innerHTML) { cav.innerHTML = hav.innerHTML; cav.setAttribute('data-src', hav.innerHTML); }
        var cn = $('mdCnt' + s), vmc = ids.verMas && $(ids.verMas);
        if (cn && vmc) { var nn = num(vmc.textContent); cn.textContent = nn > 0 ? String(nn) : ''; }

        // «Ver elenco»: solo si el elenco ya cargó (el JS de siempre lo deja visible cuando hay datos)
        var se = $(ids.elenco), be = $('mdVerElenco' + s);
        if (be) {
            var hay = !!(se && (se.style.display !== 'none' || elencoAbierto && elencoAbierto.sec === se));
            be.style.display = hay ? '' : 'none';
        }
    }

    function medirSinopsis(tipo) {
        var cfg = CFG[tipo], modal = $(cfg.modal);
        var sin = modal && modal.querySelector('.modal-sinopsis');
        var vm = $('mdVerMas' + cfg.sfx);
        var p = $(cfg.ids.sinopsis);
        if (!sin || !vm || !p) return;
        if (sin.classList.contains('md-abierta')) { vm.classList.add('md-visible'); return; }
        var largo = p.scrollHeight > p.clientHeight + 1;
        vm.classList.toggle('md-visible', largo);
    }

    // ------------------------------------------------------------------ botón «Ver tráiler»
    function pintarBotonTrailer(tipo) {
        var b = $('mdVerTrailer' + CFG[tipo].sfx);
        if (!b) return;
        var st = estado[tipo];
        if (st.cargando) {
            b.disabled = true;
            b.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Cargando tráiler…</span>';
        } else if (st.opciones && st.opciones.length) {
            b.disabled = false;
            b.innerHTML = '<i class="fas fa-play"></i><span>Ver tráiler</span>';
        } else {
            b.disabled = true;
            b.innerHTML = '<i class="fas fa-video-slash"></i><span>No posee tráiler</span>';
        }
    }

    function fijarTrailer(tipo, opciones) {
        estado[tipo].opciones = opciones || [];
        estado[tipo].cargando = false;
        pintarBotonTrailer(tipo);
    }

    // ------------------------------------------------------------------ tráiler a pantalla completa
    var tr = null;   // { ov, tipo, idx, onResize, onKey }

    function abrirTrailer(tipo) {
        var st = estado[tipo], cfg = CFG[tipo];
        if (!st.opciones || !st.opciones.length) return;
        cerrarTrailer();

        var ov = document.createElement('div');
        ov.className = 'md-tr';
        ov.innerHTML =
            '<div class="md-tr-bar"><button type="button" class="md-tr-x" aria-label="Cerrar">&times;</button><div class="md-tr-zona"></div></div>' +
            '<div class="md-tr-stage"><div class="md-tr-frame"></div></div>' +
            '<div class="md-tr-hint">Girá el celular para verlo en horizontal</div>';
        document.body.appendChild(ov);

        var zona = ov.querySelector('.md-tr-zona');
        zona.style.cssText = 'flex:1 1 auto;min-width:0;display:flex;';
        if (st.opciones.length > 1) {
            var v = document.createElement('div');
            v.className = 'md-tr-vers';
            st.opciones.forEach(function (o, i) {
                var p = document.createElement('button');
                p.type = 'button';
                p.className = 'md-tr-pill';
                p.textContent = o.etiqueta || o.name || ('Versión ' + (i + 1));
                p.addEventListener('click', function () { reproducir(i); });
                v.appendChild(p);
            });
            zona.appendChild(v);
        } else {
            var t = document.createElement('div');
            t.className = 'md-tr-tit';
            var tn = $(cfg.ids.titulo);
            t.textContent = tn ? tn.textContent : 'Tráiler';
            zona.appendChild(t);
        }

        tr = { ov: ov, tipo: tipo, idx: 0 };
        ov.querySelector('.md-tr-x').addEventListener('click', cerrarTrailer);
        tr.onResize = function () { ajustarMarco(); };
        tr.onKey = function (e) { if (e.key === 'Escape') cerrarTrailer(); };
        window.addEventListener('resize', tr.onResize);
        window.addEventListener('orientationchange', tr.onResize);
        document.addEventListener('keydown', tr.onKey);

        reproducir(0);

        // Pantalla completa y horizontal. Android lo permite; el iPhone no deja forzar la orientación
        // (ahí aparece el cartelito «Girá el celular») y la pantalla completa del reproductor es la de YouTube.
        try {
            var r = ov.requestFullscreen ? ov.requestFullscreen() : (ov.webkitRequestFullscreen ? ov.webkitRequestFullscreen() : null);
            if (r && r.then) r.then(bloquearHorizontal, noop); else if (r !== null) bloquearHorizontal();
        } catch (e) {}
    }

    function bloquearHorizontal() {
        try {
            if (window.screen && screen.orientation && screen.orientation.lock) {
                var p = screen.orientation.lock('landscape');
                if (p && p.catch) p.catch(noop);
            }
        } catch (e) {}
    }

    function reproducir(i) {
        if (!tr) return;
        var o = estado[tr.tipo].opciones[i];
        if (!o || !/^[A-Za-z0-9_-]{6,20}$/.test(o.key || '')) return;
        tr.idx = i;
        var frame = tr.ov.querySelector('.md-tr-frame');
        frame.innerHTML = '';
        var f = document.createElement('iframe');
        f.src = 'https://www.youtube.com/embed/' + o.key + '?autoplay=1&playsinline=1&rel=0&modestbranding=1';
        f.title = 'Tráiler';
        f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        f.setAttribute('allowfullscreen', '');
        frame.appendChild(f);
        var pills = tr.ov.querySelectorAll('.md-tr-pill');
        for (var k = 0; k < pills.length; k++) pills[k].classList.toggle('md-on', k === i);
        ajustarMarco();
    }

    // El video ocupa el mayor 16:9 que entra en el espacio libre (sin deformarse, ni en vertical ni en horizontal).
    function ajustarMarco() {
        if (!tr) return;
        var stage = tr.ov.querySelector('.md-tr-stage'), frame = tr.ov.querySelector('.md-tr-frame');
        var w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) { frame.style.width = '100%'; frame.style.aspectRatio = '16 / 9'; return; }
        var fw = Math.min(w, h * 16 / 9);
        frame.style.width = Math.floor(fw) + 'px';
        frame.style.height = Math.floor(fw * 9 / 16) + 'px';
    }

    function cerrarTrailer() {
        if (!tr) return;
        var t = tr;
        tr = null;
        window.removeEventListener('resize', t.onResize);
        window.removeEventListener('orientationchange', t.onResize);
        document.removeEventListener('keydown', t.onKey);
        try { if (window.screen && screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
        try {
            var fs = document.fullscreenElement || document.webkitFullscreenElement;
            if (fs === t.ov) { var x = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen && document.webkitExitFullscreen()); if (x && x.catch) x.catch(noop); }
        } catch (e) {}
        if (t.ov.parentNode) t.ov.parentNode.removeChild(t.ov);   // sacar el iframe corta el audio
    }

    // ------------------------------------------------------------------ elenco (hoja inferior)
    // No se copia nada: la sección del elenco (con su Elenco/Dirección y todo lo que ya carga el JS) se muda un rato a una
    // hoja y vuelve a su lugar al cerrar. Sus estilos no dependen del modal.
    var elencoAbierto = null;   // { sec, ph, fondo }

    function abrirElenco(tipo) {
        var sec = $(CFG[tipo].ids.elenco);
        if (!sec || elencoAbierto) return;
        var ph = document.createComment('md-elenco');
        sec.parentNode.insertBefore(ph, sec);
        var fondo = document.createElement('div');
        fondo.className = 'md-elenco-fondo';
        var hoja = document.createElement('div');
        hoja.className = 'md-elenco-hoja';
        hoja.innerHTML = '<div class="md-sheet-raya"></div>';
        hoja.appendChild(sec);
        fondo.appendChild(hoja);
        fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrarElenco(); });
        document.body.appendChild(fondo);
        elencoAbierto = { sec: sec, ph: ph, fondo: fondo };
    }

    function cerrarElenco() {
        if (!elencoAbierto) return;
        var e = elencoAbierto;
        elencoAbierto = null;
        if (e.ph.parentNode) { e.ph.parentNode.insertBefore(e.sec, e.ph); e.ph.parentNode.removeChild(e.ph); }
        if (e.fondo.parentNode) e.fondo.parentNode.removeChild(e.fondo);
    }

    // ------------------------------------------------------------------ acciones
    function accion(tipo, que, ev) {
        var cfg = CFG[tipo], id = cfg.id();
        if (!id) return;
        if (que === 'guardar') {
            var f = cfg.esSerie ? window.toggleWatchlistSerie : window.toggleWatchlist;
            if (f) f(id, ev);
        } else if (que === 'compartir') {
            var c = cfg.esSerie ? window.compartirSerie : window.compartirPelicula;
            var tn = $(cfg.ids.titulo);
            if (c) c(id, tn ? tn.textContent : '');
        } else if (que === 'resenar') {
            if (window.abrirWorkflowDesdeModal) window.abrirWorkflowDesdeModal();
        } else if (que === 'recomendar') {
            if (window.abrirPanelRecomendarSerie) window.abrirPanelRecomendarSerie(id, ev);
        } else if (que === 'mas') {
            abrirMas(tipo);
        }
    }

    function abrirMas(tipo) {
        var cfg = CFG[tipo];
        cerrarMas();
        var items = [];
        if (!cfg.esSerie) items.push({ i: 'fa-envelope', t: 'Recomendar', f: function (e) { window.abrirPanelRecomendar && window.abrirPanelRecomendar(cfg.id(), e); } });
        items.push({ i: 'fa-tv', t: 'Dónde verla', f: function (e) {
            var f = cfg.esSerie ? window.abrirDondeVerlaSerie : window.abrirDondeVerla;
            if (f) f(cfg.id(), e);
        } });
        items.push({ i: 'fa-minus-circle', t: 'No me interesa', f: function (e) {
            var f = cfg.esSerie ? window.marcarNoInteresaSerie : window.marcarNoInteresaPelicula;
            if (f) f(cfg.id(), e);
        } });

        var fondo = document.createElement('div');
        fondo.className = 'md-sheet-fondo';
        fondo.id = 'mdSheet';
        var hoja = document.createElement('div');
        hoja.className = 'md-sheet';
        hoja.innerHTML = '<div class="md-sheet-raya"></div>';
        items.forEach(function (it) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'md-sheet-item';
            b.innerHTML = '<i class="fas ' + it.i + '"></i><span>' + it.t + '</span>';
            b.addEventListener('click', function () { cerrarMas(); it.f(eventoFalso(cfg)); });
            hoja.appendChild(b);
        });
        fondo.appendChild(hoja);
        fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrarMas(); });
        document.body.appendChild(fondo);
    }

    function cerrarMas() {
        var s = $('mdSheet');
        if (s && s.parentNode) s.parentNode.removeChild(s);
    }

    // ------------------------------------------------------------------ comentario destacado
    // Criterio: primero el que tiene más «¡Merecés un punto!», después el de más «Te banco», y si empatan, el más reciente.
    function elegirDestacado(lista) {
        var arr = (lista || []).filter(function (c) { return c && c.id != null; });
        var conTexto = arr.filter(function (c) { return String(c.content || '').trim() !== ''; });
        if (conTexto.length) arr = conTexto;
        arr.sort(function (a, b) {
            return ((b.merecePuntoCount || 0) - (a.merecePuntoCount || 0)) ||
                   ((b.bancoCount || 0) - (a.bancoCount || 0)) ||
                   (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
        });
        return arr[0] || null;
    }

    function cargarDestacado(tipo) {
        var cfg = CFG[tipo], st = estado[tipo], box = $('mdDest' + cfg.sfx);
        var id = cfg.id();
        if (!box || !id || !esMobile()) return;
        var modal = $(cfg.modal);
        if (modal && modal.classList.contains('md-upcoming')) return;
        var req = ++st.reqCom;
        var token = localStorage.getItem('token');
        fetch(CONFIG.API_URL + cfg.urlComentarios(id), { headers: { 'Authorization': 'Bearer ' + token } })
            .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
            .then(function (lista) {
                if (req !== st.reqCom || String(cfg.id()) !== String(id)) return;   // llegó tarde: se abrió otro título
                if (!Array.isArray(lista)) lista = [];
                st.nCom = lista.length;
                var dd = elegirDestacado(lista);
                st.destId = dd ? dd.id : null;
                pintarDestacado(tipo, lista);
                marcarComentarios(tipo);
            })
            .catch(function () { box.style.display = 'none'; });
    }

    function pintarDestacado(tipo, lista) {
        var cfg = CFG[tipo], box = $('mdDest' + cfg.sfx);
        box.style.display = '';
        box.innerHTML = '';
        var c = elegirDestacado(lista);
        var tit = document.createElement('div');
        tit.className = 'md-dest-tit';
        if (!c) {
            tit.textContent = 'Comentarios';
            var v = document.createElement('div');
            v.className = 'md-dest-vacio';
            v.textContent = 'Todavía no hay comentarios. ¡Sé el primero en comentar!';
            box.appendChild(tit);
            box.appendChild(v);
            box.setAttribute('data-vacio', '1');
            return;
        }
        box.setAttribute('data-vacio', '0');
        tit.textContent = 'Comentario destacado';
        var quien = document.createElement('div');
        quien.className = 'md-dest-quien';
        var nombre = c.userName || 'Usuario';
        var av;
        if (c.avatarUrl) {
            av = document.createElement('img');
            av.className = 'md-dest-av';
            av.alt = '';
            av.src = c.avatarUrl;
        } else {
            av = document.createElement('div');
            av.className = 'md-dest-av';
            av.textContent = nombre.trim().charAt(0).toUpperCase();
        }
        var n = document.createElement('div');
        n.className = 'md-dest-nombre';
        n.textContent = nombre;
        var re = document.createElement('div');
        re.className = 'md-dest-react';
        var bn = c.bancoCount || 0, mp = c.merecePuntoCount || 0;
        re.textContent = (bn ? '👍 ' + bn : '') + (bn && mp ? '  ' : '') + (mp ? '⭐ ' + mp : '');
        quien.appendChild(av); quien.appendChild(n); quien.appendChild(re);
        var t = document.createElement('div');
        t.className = 'md-dest-texto';
        t.textContent = String(c.content || '').trim() || (c.hasGif ? 'GIF' : '');
        var l = document.createElement('div');
        l.className = 'md-dest-link';
        l.textContent = 'Ver los ' + lista.length + (lista.length === 1 ? ' comentario' : ' comentarios') + ' →';
        box.appendChild(tit); box.appendChild(quien); box.appendChild(t); box.appendChild(l);
    }

    // ------------------------------------------------------------------ comentarios (caja única)
    // Marca en la lista de siempre cuál es el destacado (sube primero, con su etiqueta), deja a la vista solo 3 filas
    // en la vista previa y arma el estado «todavía nadie comentó». La hoja completa de comentarios no cambia.
    function marcarComentarios(tipo) {
        var cfg = CFG[tipo], st = estado[tipo], lista = $(cfg.ids.lista);
        if (!lista) return;
        var items = [].filter.call(lista.children, function (n) { return n.classList && n.classList.contains('comentario-item'); });
        var visibles = 0;
        // el destacado cuenta primero
        items.forEach(function (it) {
            var esD = st.destId != null && it.id === 'comment-' + st.destId;
            it.classList.toggle('md-destacado', esD);
            var cont = it.querySelector('.comentario-contenido');
            var b = it.querySelector('.md-badge-dest');
            if (esD && cont && !b) {
                b = document.createElement('div');
                b.className = 'md-badge-dest';
                b.innerHTML = '<i class="fas fa-star"></i>Lo más destacado';
                cont.insertBefore(b, cont.firstChild);
            } else if (!esD && b) b.parentNode.removeChild(b);
            if (esD) visibles++;
        });
        items.forEach(function (it) {
            if (it.classList.contains('md-destacado')) { it.classList.remove('md-oculto'); return; }
            if (visibles < 3) { visibles++; it.classList.remove('md-oculto'); } else it.classList.add('md-oculto');
        });
        // Sin comentarios
        var vacio = lista.querySelector('.sin-comentarios');
        var chips = $('mdChips' + cfg.sfx);
        var hayVacio = !!(vacio && /No hay comentarios/i.test(vacio.textContent) || (vacio && vacio.classList.contains('md-vacio')));
        if (vacio && !vacio.classList.contains('md-vacio') && /No hay comentarios/i.test(vacio.textContent)) {
            vacio.classList.add('md-vacio');
            vacio.innerHTML = '<div class="md-vacio-ic"><i class="fas fa-comment-dots"></i></div><b>Todavía nadie comentó</b><span>Abrí la conversación: ¿qué te pareció?</span>';
        }
        if (chips) chips.classList.toggle('md-on', hayVacio);
        var fila = lista.closest ? lista.closest('.modal-fila-comentarios') : null;
        if (fila) fila.classList.toggle('md-sin-com', hayVacio);
        // «Ver N comentarios más»: solo los que no se ven en la vista previa
        var vl = lista.parentNode && lista.parentNode.querySelector('.ver-mas-comentarios');
        if (vl) {
            var restan = Math.max(0, items.length - visibles);
            var mas = vl.querySelector('.md-mas');
            if (mas) mas.textContent = 'Ver ' + restan + (restan === 1 ? ' comentario más' : ' comentarios más');
            vl.classList.toggle('md-sin-mas', restan === 0);
        }
    }

    function arrancarComentario(tipo, texto) { abrirEscribir(tipo, texto); }

    // ------------------------------------------------------------------ hoja corta para escribir
    // Es la MISMA caja de escritura de siempre (textarea, emoji, GIF, contador, enviar): solo cambia cómo se ve. Se abre como
    // hoja inferior sobre el modal o sobre la hoja completa de comentarios, y al publicar se cierra sola.
    var escribiendo = null;   // { tipo, fila, area, fondo, obs, vv, onVv }

    function rellenarEscritura(tipo, texto) {
        var cfg = CFG[tipo], ta = $(cfg.ids.textarea);
        if (!ta) return;
        var chips = ['Me encantó', 'Esperaba más', 'Para ver en cine'];
        var actual = ta.value.trim();
        if (actual === '' || chips.indexOf(actual) !== -1) {
            ta.value = texto + ' ';
            try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        }
        var area = $(cfg.ids.area);
        var cs = area ? area.querySelectorAll('.md-esc-chip') : [];
        for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('md-on', cs[i].textContent === texto && ta.value.trim() === texto);
        if (ta.focus) ta.focus();
        try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
    }

    function abrirEscribir(tipo, texto) {
        var cfg = CFG[tipo];
        if (escribiendo) { if (texto) rellenarEscritura(tipo, texto); return true; }
        var area = $(cfg.ids.area);
        var fila = area && area.closest ? area.closest('.modal-fila-comentarios') : null;
        if (!area || !fila || !area.querySelector('.md-esc-head')) return false;

        // cabecera: póster, título y una frase según haya o no comentarios
        var vacio = fila.classList.contains('md-sin-com');
        var img = area.querySelector('.md-esc-pst'), po = $(cfg.ids.poster), tn = $(cfg.ids.titulo);
        if (img) { var src = po && po.getAttribute('src'); if (src) img.src = src; img.style.display = src ? '' : 'none'; }
        area.querySelector('.md-esc-ti b').textContent = tn ? tn.textContent : '';
        area.querySelector('.md-esc-ti span').textContent = vacio ? 'Sé la primera persona en opinar' : 'Sumá tu opinión';
        area.querySelector('.md-esc-chips').classList.toggle('md-on', vacio);

        var bE = area.querySelector('.btn-enviar');
        if (bE && !bE.querySelector('.fa-paper-plane')) bE.innerHTML = '<i class="fas fa-paper-plane"></i> Publicar';   // el original restaura el texto plano al terminar de enviar
        fila.classList.add('md-escribiendo');
        var fondo = document.createElement('div');
        fondo.className = 'md-esc-fondo';
        fondo.addEventListener('click', function () { cerrarEscribir(); });
        fila.appendChild(fondo);

        var mostrar = cfg.esSerie ? window.mostrarAreaComentarioSerie : window.mostrarAreaComentario;
        if (mostrar) mostrar(false);      // muestra la caja, la enfoca e inicia emoji/GIF
        area.style.display = 'block';

        var e = { tipo: tipo, fila: fila, area: area, fondo: fondo };
        // si otra parte oculta la caja (se publicó el comentario, se canceló), la hoja se va con ella
        if (typeof MutationObserver !== 'undefined') {
            e.obs = new MutationObserver(function () { if (area.style.display === 'none') limpiarEscribir(); });
            e.obs.observe(area, { attributes: true, attributeFilter: ['style'] });
        }
        // teclado en iPhone: la hoja sube junto con el teclado
        if (window.visualViewport) {
            e.vv = window.visualViewport;
            e.onVv = function () {
                var d = window.innerHeight - e.vv.height - e.vv.offsetTop;
                area.style.bottom = (d > 0 ? d : 0) + 'px';
            };
            e.vv.addEventListener('resize', e.onVv);
            e.vv.addEventListener('scroll', e.onVv);
        }
        escribiendo = e;
        if (texto) rellenarEscritura(tipo, texto);
        return true;
    }

    // Saca la hoja sin tocar el texto escrito
    function limpiarEscribir() {
        if (!escribiendo) return;
        var e = escribiendo;
        escribiendo = null;
        if (e.obs) e.obs.disconnect();
        if (e.vv && e.onVv) { e.vv.removeEventListener('resize', e.onVv); e.vv.removeEventListener('scroll', e.onVv); }
        e.area.style.bottom = '';
        e.fila.classList.remove('md-escribiendo');
        if (e.fondo.parentNode) e.fondo.parentNode.removeChild(e.fondo);
    }

    // Cierra la hoja conservando el borrador (como hacía cerrar la hoja de comentarios)
    function cerrarEscribir() {
        if (!escribiendo) return;
        var e = escribiendo, cfg = CFG[e.tipo];
        limpiarEscribir();
        e.area.style.display = 'none';
        var t = $(cfg.ids.teaser);
        if (t) t.style.removeProperty('display');
        var ta = $(cfg.ids.textarea);
        if (ta && ta.blur) ta.blur();
        try { if (window.cerrarEmojiPicker) window.cerrarEmojiPicker(); if (window.cerrarGifPicker) window.cerrarGifPicker(); } catch (x) {}
    }

    // ------------------------------------------------------------------ enganches con lo existente
    function reiniciar(tipo) {
        var cfg = CFG[tipo], st = estado[tipo];
        cerrarTrailer();
        cerrarMas();
        cerrarElenco();
        cerrarEscribir();
        st.opciones = null;
        st.cargando = true;
        st.nCom = null;
        st.destId = null;
        st.reqCom++;
        var modal = $(cfg.modal);
        var sin = modal && modal.querySelector('.modal-sinopsis');
        if (sin) sin.classList.remove('md-abierta');
        var vm = $('mdVerMas' + cfg.sfx);
        if (vm) vm.textContent = 'Ver más';
        var sim = modal && modal.querySelector('.similares-seccion');
        if (sim) sim.classList.remove('md-sim-in');
        var box = $('mdDest' + cfg.sfx);
        if (box) { box.innerHTML = ''; box.style.display = 'none'; }
        pintarBotonTrailer(tipo);
    }

    // Las funciones de siempre (abrirDetallePelicula, cerrarModal, etc.) se REDEFINEN cada vez que otra vista (Perfil,
    // Novedades) inyecta de nuevo el modal y vuelve a cargar feed-films.js / feed-series.js. Por eso no alcanza con envolverlas
    // una vez: se deja un "guardián" en window que envuelve cualquier versión nueva apenas se asigna.
    function crearEnvoltorio(antes, despues) {
        return function (orig) {
            var w = function () {
                try { if (antes) antes.apply(this, arguments); } catch (e) { if (window.console) console.error(e); }
                var r = orig.apply(this, arguments);
                try { if (despues) despues.apply(this, arguments); } catch (e) { if (window.console) console.error(e); }
                return r;
            };
            w._mdWrap = true;
            return w;
        };
    }

    function interceptar(nombre, envolverFn) {
        var d = Object.getOwnPropertyDescriptor(window, nombre);
        if (d && d.get && d.get._mdHook) return;      // ya hay guardián
        var h = { valor: undefined };
        var adaptar = function (f) { return (typeof f === 'function' && !f._mdWrap) ? envolverFn(f) : f; };
        var get = function () { return h.valor; };
        get._mdHook = true;
        var ini = d && ('value' in d) ? d.value : undefined;
        try {
            Object.defineProperty(window, nombre, { configurable: true, enumerable: true, get: get, set: function (v) { h.valor = adaptar(v); } });
        } catch (e) { return; }
        h.valor = adaptar(ini);
    }

    var antesCerrar = function () { cerrarTrailer(); cerrarMas(); cerrarElenco(); cerrarEscribir(); };

    function enganchar() {
        // Los elementos nuevos se (re)crean si el modal es uno recién inyectado
        asegurar('pelicula');
        asegurar('serie');

        [['abrirDetallePelicula', 'pelicula'], ['abrirDetalleSerie', 'serie']].forEach(function (a) {
            var tipo = a[1];
            interceptar(a[0], crearEnvoltorio(
                function () { asegurar(tipo); reiniciar(tipo); },
                function () { setTimeout(function () { asegurar(tipo); refrescar(tipo); cargarDestacado(tipo); }, 250); }
            ));
        });
        // «Escribir» (abrirComentariosSheet(true)) abre la hoja corta; «ver comentarios» (false) sigue abriendo la hoja completa.
        [['abrirComentariosSheet', 'pelicula'], ['abrirComentariosSheetSerie', 'serie']].forEach(function (a) {
            var tipo = a[1];
            interceptar(a[0], function (orig) {
                var w = function (foco) {
                    if (foco === true && esMobile() && abrirEscribir(tipo)) return;
                    return orig.apply(this, arguments);
                };
                w._mdWrap = true;
                return w;
            });
        });
        // Al publicar (o cancelar) el original limpia la caja y, si la hoja completa sigue abierta, la vuelve a mostrar: la hoja corta se cierra igual
        interceptar('cancelarComentario', crearEnvoltorio(null, function () { limpiarEscribir(); }));
        interceptar('cancelarComentarioSerie', crearEnvoltorio(null, function () { limpiarEscribir(); }));
        interceptar('cerrarComentariosSheet', crearEnvoltorio(function () { cerrarEscribir(); }));
        interceptar('cerrarComentariosSheetSerie', crearEnvoltorio(function () { cerrarEscribir(); }));
        interceptar('cerrarModal', crearEnvoltorio(antesCerrar));
        interceptar('cerrarModalSerie', crearEnvoltorio(antesCerrar));

        // Las versiones del tráiler que cargan los dos archivos: de ahí salen las opciones.
        interceptar('_montarVersionesTrailer', function (m) {
            var w = function (cont, opciones) {
                try {
                    var tipo = (cont && cont.id === 'trailerVersionesSerie') ? 'serie' : 'pelicula';
                    fijarTrailer(tipo, Array.isArray(opciones) ? opciones : []);
                } catch (e) {}
                return m.apply(this, arguments);
            };
            w._mdWrap = true;
            return w;
        });
    }

    function iniciar() {
        enganchar();
        // Red de seguridad: si algo reemplaza el modal por otro sin avisar, se vuelve a armar solo.
        setInterval(enganchar, 1500);
        // Y reacción inmediata cuando otra vista inyecta el modal o sus scripts (se revisa varias veces mientras termina de cargar).
        if (typeof MutationObserver !== 'undefined') {
            var pendiente = false;
            var rafaga = function () {
                if (pendiente) return;
                pendiente = true;
                [0, 100, 300, 700, 1500].forEach(function (ms) { setTimeout(function () { enganchar(); if (ms === 1500) pendiente = false; }, ms); });
            };
            var mo = new MutationObserver(rafaga);
            mo.observe(document.body, { childList: true });
            mo.observe(document.head, { childList: true });
            var mc = document.getElementById('module-container');
            if (mc) mo.observe(mc, { childList: true });
        }
    }

    window._modalDetalle = {
        abrirTrailer: abrirTrailer, cerrarTrailer: cerrarTrailer, elegirDestacado: elegirDestacado,
        refrescar: refrescar, _estado: estado
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
    else iniciar();
})();