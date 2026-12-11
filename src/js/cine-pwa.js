// cine-pwa.js — instalación de la app del cine (login, panel y escáner)
(function () {
    const instalada = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (instalada) return;
    // En el escáner no se muestra la barra: taparía el visor y los resultados.
    if (/puerta/i.test(location.pathname)) return;

    const CLAVE = 'cineInstalarOculto';
    try { if (Number(localStorage.getItem(CLAVE) || 0) > Date.now()) return; } catch (e) {}

    let evento = null;

    function quitar() { const b = document.getElementById('cineInstalarBarra'); if (b) b.remove(); }
    function posponer() {
        try { localStorage.setItem(CLAVE, String(Date.now() + 7 * 24 * 3600 * 1000)); } catch (e) {}
        quitar();
    }

    function mostrar(modo) {
        if (document.getElementById('cineInstalarBarra')) return;
        const barra = document.createElement('div');
        barra.id = 'cineInstalarBarra';
        barra.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#1d2040;color:#fff;' +
            'border:1px solid #343862;border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:10px;' +
            'font:14px system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);';
        const texto = modo === 'ios'
            ? 'Para instalarla: tocá <b>Compartir</b> y elegí <b>Agregar a pantalla de inicio</b>.'
            : modo === 'manual'
                ? 'Para instalarla: abrí el menú <b>⋮</b> del navegador y elegí <b>Instalar aplicación</b> o <b>Agregar a la pantalla de inicio</b>.'
                : 'Instalá la app en tu celular para entrar directo, sin guardar ningún enlace.';
        barra.innerHTML = `<span style="flex:1;line-height:1.35;">${texto}</span>` +
            (modo !== 'android' ? '' : '<button id="cineInstalarBtn" style="background:#4cd47a;color:#0d0e1a;border:0;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;">Instalar</button>') +
            '<button id="cineInstalarNo" style="background:transparent;color:#9aa0c3;border:0;padding:6px;cursor:pointer;font-size:.85rem;">Ahora no</button>';
        document.body.appendChild(barra);
        document.getElementById('cineInstalarNo').onclick = posponer;
        const btn = document.getElementById('cineInstalarBtn');
        if (btn) btn.onclick = async () => {
            if (!evento) return;
            evento.prompt();
            try { await evento.userChoice; } catch (e) {}
            evento = null;
            quitar();
        };
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault(); evento = e;
        quitar();                 // si ya estaba el aviso manual, lo reemplaza el botón real
        mostrar('android');
    });
    window.addEventListener('appinstalled', quitar);

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    if (ios) setTimeout(() => mostrar('ios'), 1500);
    else setTimeout(() => { if (!evento) mostrar('manual'); }, 4000);
})();