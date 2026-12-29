// cine-legal.js — abre los documentos legales de Mi Cine en un modal (sin salir de la pantalla).
// Uso: un enlace <a href="legal/cine-terminos.html" data-legal>Términos de uso</a>.
// Sin JavaScript, el enlace sigue funcionando y abre el documento como página.
(function () {
    var css =
        '#cineLegalFondo{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;' +
        'background:rgba(5,6,14,.78);padding:16px;}' +
        '#cineLegalCaja{width:100%;max-width:780px;height:88vh;background:#0d0e1a;border:1px solid #2c3058;' +
        'border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.5);}' +
        '#cineLegalBarra{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#15172b;border-bottom:1px solid #2c3058;}' +
        '#cineLegalTitulo{flex:1;font:600 1rem system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;}' +
        '#cineLegalCerrar{background:#3a3d63;color:#fff;border:0;border-radius:8px;width:34px;height:34px;font-size:1rem;cursor:pointer;}' +
        '#cineLegalMarco{flex:1;width:100%;border:0;background:#0d0e1a;}' +
        '@media (max-width:600px){#cineLegalFondo{padding:0;}#cineLegalCaja{height:100%;max-width:none;border-radius:0;border:0;}}';

    var estilo = document.createElement('style');
    estilo.textContent = css;
    document.head.appendChild(estilo);

    var fondo = document.createElement('div');
    fondo.id = 'cineLegalFondo';
    fondo.innerHTML =
        '<div id="cineLegalCaja" role="dialog" aria-modal="true" aria-labelledby="cineLegalTitulo">' +
        '<div id="cineLegalBarra"><span id="cineLegalTitulo"></span>' +
        '<button type="button" id="cineLegalCerrar" aria-label="Cerrar">&#10005;</button></div>' +
        '<iframe id="cineLegalMarco" title="Documento legal"></iframe>' +
        '</div>';
    document.body.appendChild(fondo);

    var marco = document.getElementById('cineLegalMarco');
    var titulo = document.getElementById('cineLegalTitulo');

    function abrir(url, texto) {
        titulo.textContent = texto || '';
        marco.src = url;
        fondo.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function cerrar() {
        fondo.style.display = 'none';
        marco.src = 'about:blank';
        document.body.style.overflow = '';
    }

    document.addEventListener('click', function (e) {
        var a = e.target.closest ? e.target.closest('a[data-legal]') : null;
        if (!a) return;
        e.preventDefault();
        abrir(a.getAttribute('href'), a.textContent.trim());
    });
    fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrar(); });
    document.getElementById('cineLegalCerrar').addEventListener('click', cerrar);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && fondo.style.display === 'flex') cerrar();
    });
})();
