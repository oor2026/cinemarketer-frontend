// ==============================================
// module-loader.js - Cargador de Módulos con Hash Routing
// ==============================================

const MODULE_PATH = 'modules/';
const CSS_PATH = 'css/';
const JS_PATH = 'js/';

// Registro de todo <link>/<script> inyectado dinámicamente por
// loadModule, de CUALQUIER módulo — antes cada módulo solo se
// limpiaba a sí mismo al revisitarse, así que el CSS/JS de otros
// módulos visitados en el medio quedaba vivo para siempre,
// acumulándose y compitiendo entre sí (CSS pisándose, y JS que
// nunca se re-ejecutaba porque el <script> viejo seguía ahí).
window._tagsModuloActual = [];

// Un único valor por carga de página (no uno por cada visita a un módulo): el navegador puede reutilizar del caché el CSS y el
// JS de un módulo que ya se visitó en esta sesión, y cada sesión nueva (cada recarga) sigue trayendo lo último publicado.
// Antes cada visita usaba Date.now(), un valor distinto cada vez, y todo se volvía a descargar.
const _VERSION_SESION = Date.now();
window._cmVersionSesion = _VERSION_SESION;

function limpiarTagsModuloAnterior() {
    window._tagsModuloActual.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.remove();
    });
    window._tagsModuloActual = [];
}

// ==============================================
// MÓDULOS CON BANNER PUBLICITARIO HABILITADO
// Agregar aquí el nombre del módulo para activar
// el sidebar de ads en esa vista.
// ==============================================
const MODULES_WITH_ADS = ['mi-cuenta', 'mis-puntos', 'mis-premios', 'mis-consultas', 'contacto', 'feed-films'];

// Mapa de nombre de módulo → valor del enum en el backend
const MODULO_API_MAP = {
    'mi-cuenta':    'MI_CUENTA',
    'mis-puntos':   'MIS_PUNTOS',
    'mis-premios':  'MIS_PREMIOS',
    'mis-consultas':'MIS_CONSULTAS',
    'contacto':     'CONTACTO',
    'feed-films':   'FEED_FILMS'
};

// Módulos donde aplica el splash mobile
const MODULES_WITH_SPLASH = ['feed-films', 'mi-cuenta', 'mis-puntos', 'mis-premios', 'mis-consultas', 'contacto'];

// Clave de sessionStorage para controlar que solo aparezca una vez por sesión por módulo
function splashKey(moduleName) {
    return `splash_shown_${moduleName}`;
}

window._splashTimer = null;

window.cerrarSplashAd = function() {
    const overlay = document.getElementById('splashAdOverlay');
    if (overlay) overlay.style.display = 'none';
    document.body.style.overflow = '';
    if (window._splashTimer) { clearInterval(window._splashTimer); window._splashTimer = null; }
};

// ==============================================
// PREMIUM ANUAL (pago único, Mercado Pago)
// Cualquier banner del admin (splash, laterales, horizontal) cuyo
// link termine en #premium-anual inicia el pago en vez de abrir una web.
// ==============================================
window.iniciarPagoPremiumAnual = async function() {
    const token = localStorage.getItem('token');
    if (!token) { window.location.replace('login.html'); return; }
    try {
        const res = await fetch(`${CONFIG.API_URL}/subscriptions/checkout-anual`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.initPoint) {
            window.location.href = data.initPoint;
            return;
        }
        alert(data.error || 'No pudimos iniciar el pago. Probá de nuevo en unos minutos.');
    } catch (e) {
        alert('No pudimos iniciar el pago. Revisá tu conexión e intentá de nuevo.');
    }
};

document.addEventListener('click', function(e) {
    const a = e.target.closest && e.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!href.endsWith('#premium-anual')) return;
    e.preventDefault();
    if (typeof window.cerrarSplashAd === 'function') window.cerrarSplashAd();
    window.iniciarPagoPremiumAnual();
});

// Al volver de Mercado Pago (?premium=1) se abre Mi Cuenta.
(function() {
    if (new URLSearchParams(window.location.search).has('premium')) {
        history.replaceState(null, '', window.location.pathname + '#mi-cuenta');
    }
})();

async function mostrarSplashMobile(moduleName) {
    // Solo mobile
    if (window.innerWidth > 768) return;

    // Solo una vez por sesión por módulo
    if (sessionStorage.getItem(splashKey(moduleName))) return;

    if (!MODULES_WITH_SPLASH.includes(moduleName)) return;

    try {
        const moduloApi = MODULO_API_MAP[moduleName] || moduleName.toUpperCase().replace(/-/g, '_');
        const res = await fetch(`${CONFIG.API_URL}/banners?modulo=${moduloApi}`);
        if (!res.ok) return;
        const banners = await res.json();
        const banner = banners.find(b => b.posicion === 'SPLASH' && b.imageUrl);
        if (!banner) return;

        const overlay = document.getElementById('splashAdOverlay');
        const img     = document.getElementById('splashAdImg');
        const link    = document.getElementById('splashAdLink');
        const countdown = document.getElementById('splashCountdown');
        const closeBtn  = document.getElementById('splashCloseBtn');

        if (!overlay || !img) return;

        img.src   = banner.imageUrl;
        img.alt   = banner.nombreMarca || 'Publicidad';
        link.href = banner.linkDestino || null;
                if (!banner.linkDestino) link.style.pointerEvents = 'none';
                else link.style.pointerEvents = '';

        overlay.style.display = 'flex';
                document.body.style.overflow = 'hidden';
                sessionStorage.setItem(splashKey(moduleName), '1');

        // Countdown de 5 segundos
        let segundos = 5;
        if (countdown) { countdown.textContent = segundos; countdown.style.display = 'block'; }
        if (closeBtn)    closeBtn.style.display = 'none';

        window._splashTimer = setInterval(() => {
            segundos--;
            if (countdown) countdown.textContent = segundos;
            if (segundos <= 0) {
                clearInterval(window._splashTimer);
                window._splashTimer = null;
                if (countdown) countdown.style.display = 'none';
                if (closeBtn)  closeBtn.style.display  = 'block';
                // Cerrar automáticamente después de mostrar el botón por 2 segundos más
                setTimeout(() => window.cerrarSplashAd(), 2000);
            }
        }, 1000);

    } catch(e) {}
}

function actualizarClaseModulo(moduleName) {
    document.body.className = document.body.className
        .split(' ')
        .filter(c => !c.startsWith('modulo-'))
        .join(' ');
    document.body.classList.add(`modulo-${moduleName}`);
}

// ==============================================
// CARGAR BANNERS DESDE LA API
// Consulta GET /api/banners?modulo=XX y monta
// las imágenes en los sidebars izquierdo y derecho
// ==============================================
async function cargarBanners(moduleName) {
    const moduloApi = MODULO_API_MAP[moduleName];

    // Resetear ambos sidebars a vacío por defecto
    const sidebarLeft  = document.getElementById('adsSidebarLeft');
    const sidebarRight = document.getElementById('adsSidebarRight');
    const imgLeft      = document.getElementById('adBannerImgLeft');
    const linkLeft     = document.getElementById('adBannerLinkLeft');
    const imgRight     = document.getElementById('adBannerImg');
    const linkRight    = document.getElementById('adBannerLink');

    // Ocultar imágenes y marcar como vacíos
    if (imgLeft)  { imgLeft.src  = ''; imgLeft.style.display  = 'none'; }
    if (imgRight) { imgRight.src = ''; imgRight.style.display = 'none'; }
    if (linkLeft)  linkLeft.href  = '#';
    if (linkRight) linkRight.href = '#';
    if (sidebarLeft)  sidebarLeft.classList.add('ad-empty');
    if (sidebarRight) sidebarRight.classList.add('ad-empty');

    // Resetear banner horizontal por defecto
    const feedBanner = document.getElementById('feedBannerHorizontal');
    if (feedBanner) feedBanner.style.display = 'none';

    // Si el módulo no tiene ads habilitados, no consultar la API
    if (!moduloApi || !MODULES_WITH_ADS.includes(moduleName)) return;

    try {
        const res = await fetch(`${CONFIG.API_URL}/banners?modulo=${moduloApi}`);
        if (!res.ok) return;
        const banners = await res.json();

        banners.forEach(banner => {
            if (!banner.imageUrl) return;

            if (banner.posicion === 'IZQUIERDO' && imgLeft && linkLeft && sidebarLeft) {
                imgLeft.src           = banner.imageUrl;
                imgLeft.alt           = banner.nombreMarca || 'Publicidad';
                imgLeft.style.display = 'block';
                linkLeft.href         = banner.linkDestino || null;
                                if (!banner.linkDestino) linkLeft.style.pointerEvents = 'none';
                                else linkLeft.style.pointerEvents = '';
                sidebarLeft.classList.remove('ad-empty');
            }

            if (banner.posicion === 'DERECHO' && imgRight && linkRight && sidebarRight) {
                imgRight.src           = banner.imageUrl;
                imgRight.alt           = banner.nombreMarca || 'Publicidad';
                imgRight.style.display = 'block';
                linkRight.href         = banner.linkDestino || null;
                                if (!banner.linkDestino) linkRight.style.pointerEvents = 'none';
                                else linkRight.style.pointerEvents = '';
                sidebarRight.classList.remove('ad-empty');
            }

            if (banner.posicion === 'SPLASH') return; // Lo maneja mostrarSplashMobile
            if (banner.posicion === 'HORIZONTAL') {
                const bloque = document.getElementById('feedBannerHorizontal');
                const img    = document.getElementById('feedBannerImg');
                const link   = document.getElementById('feedBannerLink');
                if (bloque && img && link) {
                    img.src              = banner.imageUrl;
                    img.alt              = banner.nombreMarca || 'Publicidad';
                    link.href            = banner.linkDestino || null;
                                        if (!banner.linkDestino) link.style.pointerEvents = 'none';
                                        else link.style.pointerEvents = '';
                    bloque.style.display = 'block';
                }
            }
        });

    } catch (e) {
        // Falla silenciosa — los sidebars quedan vacíos, no rompe la experiencia
    }
}

async function loadModule(moduleName, element = null, updateHash = true) {

    if (!localStorage.getItem('token')) {
        window.location.replace('login.html');
        return;
    }

    // Número de esta navegación: si mientras se espera la red el usuario pide otro módulo, esta carga queda vieja y se abandona
    // (antes dos cargas en vuelo se pisaban entre sí al escribir el contenedor).
    const miNav = window._navToken = (window._navToken || 0) + 1;
    const esVieja = () => miNav !== window._navToken;

    // Si había una búsqueda con filtros activa en Películas, navegar a
    // cualquier otro módulo (o incluso volver a cargar Películas) equivale
    // a quitar el filtro — evita que el usuario vuelva y se encuentre
    // resultados de una búsqueda vieja en vez del feed normal.
    if (document.getElementById('resultadosHeader')?.style.display === 'flex'
        && typeof window.limpiarFiltros === 'function') {
        window.limpiarFiltros();
    }

    // Limpieza de elementos "de fondo" inyectados dinámicamente por otros módulos
    // (ej: el modal de película traído desde el perfil sin cargar el feed completo).
    // Evita IDs duplicados cuando el módulo que los contiene de forma nativa se carga.
    document.querySelectorAll(`[data-bg-asset="${moduleName}"]`).forEach(el => el.remove());

    const container = document.getElementById('module-container');
    if (!container) return;

    // Mismo lenguaje visual que el overlay de "pensando" de cada módulo
    // (perfil, etc.) — inyectado una sola vez acá porque este loader
    // genérico corre ANTES de que cargue el CSS del módulo en sí.
    if (!document.getElementById('module-loader-pensando-style')) {
        const estilo = document.createElement('style');
        estilo.id = 'module-loader-pensando-style';
        estilo.textContent = `
            @keyframes moduleLoaderLatido { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); } }
        `;
        document.head.appendChild(estilo);
    }
    container.innerHTML = `
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:0.6rem; padding:3rem 1rem; text-align:center;">
            <img src="assets/images/icon-512.png" alt="Cinemarketer pensando" style="width:40px; height:40px; animation:moduleLoaderLatido 1.1s ease-in-out infinite;">
            <span style="font-size:0.85rem; color:#999;">Cargando...</span>
        </div>
    `;

    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
    if (element) element.classList.add('active');

    // Avisa a feed-nav.js (cortina de carga de Películas / Series / Comunidad en mobile).
    if (window._feedNav) window._feedNav.moduloIniciado(moduleName, miNav);

    // Actualiza la clase del body según el módulo — controla visibilidad del banner
        actualizarClaseModulo(moduleName);

        // Splash mobile — solo una vez por sesión por módulo
            mostrarSplashMobile(moduleName);

                try {
                    // Limpia TODO lo que haya quedado inyectado por el módulo
                    // anterior (de cualquier nombre) antes de traer el nuevo HTML
                    // — así el módulo que se va nunca convive con el que llega.
                    limpiarTagsModuloAnterior();

                    // HTML
                    const htmlResponse = await fetch(`${MODULE_PATH}${moduleName}.html`);
                    if (!htmlResponse.ok) throw new Error(`Error HTTP: ${htmlResponse.status}`);
                    const htmlTexto = await htmlResponse.text();
                    if (esVieja()) return;   // el usuario ya pidió otro módulo: no se le pisa lo suyo

                    container.innerHTML = htmlTexto;
                    window.scrollTo(0, 0);

            // Carga los banners correspondientes al módulo desde la API.
            // Se dispara acá adentro, recién ahora que el HTML del módulo ya
            // está insertado en el DOM — antes se llamaba con un setTimeout de
            // 300ms a ciegas, que era una condición de carrera: si el fetch del
            // HTML tardaba más que eso, cargarBanners no encontraba los
            // elementos todavía y el banner quedaba vacío para esa visita.
            cargarBanners(moduleName);

                                // CSS
                                const cssId = `css-${moduleName}`;
                                const link = document.createElement('link');
                                link.id = cssId;
                                link.rel = 'stylesheet';
                                link.href = `${CSS_PATH}${moduleName}.css?v=${_VERSION_SESION}`;
                                document.head.appendChild(link);
                                window._tagsModuloActual.push(cssId);

                // CSS mobile — solo para el módulo Perfil, y solo el navegador
                // lo aplica cuando el media query matchea. Al ir en un <link>
                // aparte (no en un @media adentro del archivo), es el propio
                // navegador el que decide si corre o no, ANTES de leer una sola
                // regla — así estas reglas no pueden filtrarse a desktop pase
                // lo que pase con el contenido del archivo.
                if (moduleName === 'perfil') {
                    const cssMobileId = `css-${moduleName}-mobile`;
                    const linkMobile = document.createElement('link');
                    linkMobile.id = cssMobileId;
                    linkMobile.rel = 'stylesheet';
                    linkMobile.media = '(max-width: 768px)';
                    linkMobile.href = `${CSS_PATH}${moduleName}-mobile.css?v=${_VERSION_SESION}`;
                    document.head.appendChild(linkMobile);
                    window._tagsModuloActual.push(cssMobileId);
                }

                // JS — se recrea siempre desde cero (la limpieza de arriba ya
                // sacó cualquier copia vieja), para que el archivo se re-ejecute
                // entero en cada visita y ninguna variable de estado del módulo
                // (contadores, flags de "ya cargado", etc.) quede pegada de una
                // sesión anterior.
                //
                // Excepción: feed-films.js ahora se carga UNA sola vez, global,
                // desde dashboard.html — así el Buscador (abrirBuscadorAsistido,
                // _buscadorCriterioSeleccionado, etc.) está siempre disponible
                // sin importar qué módulo esté activo, no solo mientras Inicio
                // está cargado. Acá no lo recreamos como <script> por módulo;
                // init_feed-films() se sigue llamando igual que siempre más
                // abajo, sobre la copia ya cargada.
                if (moduleName !== 'feed-films') {
                    const jsId = `js-${moduleName}`;
                    await new Promise((resolve) => {
                        const script = document.createElement('script');
                        script.id = jsId;
                        script.src = `${JS_PATH}${moduleName}.js?v=${_VERSION_SESION}`;
                        script.onload = () => resolve();
                        script.onerror = () => resolve();
                        document.head.appendChild(script);
                        window._tagsModuloActual.push(jsId);
                    });
                }

        if (esVieja()) return;   // idem: mientras bajaban los archivos se pidió otro módulo

        // Inicializadores específicos
        setTimeout(() => {
                    if (esVieja()) return;
                    const initFn = window[`init_${moduleName}`];

            if (typeof initFn === 'function') {
                if (moduleName === 'perfil') {
                    const uid = window._perfilUsuarioId || sessionStorage.getItem('perfilUsuarioId');
                    initFn(uid);
                } else {
                    initFn();
                }
            } else {
                if (moduleName === 'feed-films' && typeof window.cargarPeliculasPopulares === 'function') {
                                    window.cargarPeliculasPopulares(1);
                }
                if (moduleName === 'mis-premios' && typeof window.cargarCanjeados === 'function') {
                    window.cargarCanjeados();
                } else if (moduleName === 'mi-cuenta' && typeof window.loadProfile === 'function') {
                    window.loadProfile();
                } else if (moduleName === 'mis-puntos' && typeof window.loadTransactions === 'function') {
                    window.loadTransactions();
                }
            }
        }, 200);

        // Accesos de Inicio (carrusel + switch Películas/Series) — timeout
        // propio, más largo que el de arriba. init_feed-films() SÍ existe
        // (a diferencia de lo que asumimos al principio) y dispara trabajo
        // async interno propio (restaurar la última tab vista, cargar
        // destacados). Si forzáramos "Películas" antes de que termine,
        // esa restauración interna nos lo pisa después.
        if (moduleName === 'feed-films') {
            setTimeout(() => {
                if (esVieja()) return;
                if (typeof window.actualizarSaludoInicioMobile === 'function') {
                    window.actualizarSaludoInicioMobile();
                }
                if (typeof window.inicializarCarruselAccesosInicio === 'function') {
                    window.inicializarCarruselAccesosInicio();
                }
                if (typeof window.inicializarSwitchTipoInicio === 'function') {
                    window.inicializarSwitchTipoInicio();
                }
                // Avisa a feed-nav.js que el feed ya terminó de inicializarse: desde acá un cambio de pestaña es seguro.
                if (window._feedNav) window._feedNav.feedInicializado();
            }, 600);
        }

        // ACTUALIZAR HASH
        // Cambiar el hash dispara 'hashchange', y ese listener vuelve a llamar a loadModule: sin esta marca el módulo se cargaba DOS
        // veces (la segunda pisaba a la primera y perdía, por ejemplo, la pestaña pedida desde un pill del header).
        if (updateHash && window.location.hash.replace('#', '') !== moduleName) {
            window._hashPropio = moduleName;
            window.location.hash = moduleName;
            setTimeout(() => { if (window._hashPropio === moduleName) window._hashPropio = null; }, 400);
        }

    } catch (error) {
        container.innerHTML = `
            <div style="text-align:center;padding:3rem;">
                <i class="fas fa-exclamation-circle" style="font-size:3rem;color:#e50914;"></i>
                <h3>Error al cargar ${moduleName}</h3>
                <button onclick="location.reload()">Reintentar</button>
            </div>
        `;
    }
}

// ==============================================
// CARGAR PERFIL EN HEADER
// ==============================================
async function cargarPerfilHeader() {
    const token = localStorage.getItem('token');
    if (!token) return;

    try {
        const response = await fetch(`${CONFIG.API_URL}/users/me`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!response.ok) return;
        const data = await response.json();

        if (data.id) localStorage.setItem('userId', data.id);

        const nameEl = document.getElementById('headerUserName');
        if (nameEl) {
            nameEl.innerHTML = `<span class="user-name-text">${data.name || data.email}</span>`;
        }

        const avatarEl = document.getElementById('headerAvatar');
        if (avatarEl && data.avatarUrl) {
            avatarEl.innerHTML = `<img src="${data.avatarUrl}" alt="Avatar" class="avatar-img">`;
        }
        // Guardar en localStorage para que otras partes del sitio (ej: la caja de
        // "crear publicación" en Comunidad) puedan usar el avatar sin pedirlo de nuevo.
        if (data.avatarUrl) {
            localStorage.setItem('userAvatarUrl', data.avatarUrl);
        } else {
            localStorage.removeItem('userAvatarUrl');
        }
        if (data.name) {
            localStorage.setItem('userName', data.name);
        }

        const levelEl = document.getElementById('headerLevel');
        if (levelEl && data.levelEmoji && data.levelDisplayName) {
            levelEl.innerHTML = `<span class="level-badge level-${data.level}">${data.levelEmoji} ${data.levelDisplayName}</span>`;
        }

        // Disponible siempre, no solo cuando Configuración está
        // cargada — lo necesita el ícono nuevo del header, que abre
        // el modal de progreso desde cualquier módulo.
        window._perfilNivel = data.level || 'AMATEUR';
        window._perfilData  = data;

        // Por si el saludo de Inicio ya se pintó antes de que este fetch
        // resolviera (corrida de tiempos en la primera carga) — lo
        // actualiza de nuevo acá apenas el nombre real está disponible.
        if (typeof window.actualizarSaludoInicioMobile === 'function') {
            window.actualizarSaludoInicioMobile();
        }

    } catch (e) {}
}

function resetDashboardState() {
    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
}

function getModuleFromHash() {
    const hash = window.location.hash.replace('#', '');
    if (hash.startsWith('perfil/')) {
        const userId = hash.split('/')[1];
        window._perfilUsuarioId = userId;
        return 'perfil';
    }
    return hash || 'feed-films';
}

function loadDefaultModule() {
    const moduleName = getModuleFromHash();

    const links = document.querySelectorAll('.nav-link');
    let targetLink = null;

    links.forEach(link => {
        if (link.getAttribute('onclick')?.includes(moduleName)) {
            targetLink = link;
        }
    });

    loadModule(moduleName, targetLink, false);
}

// ==============================================
// ESCUCHAR CAMBIO DE HASH
// ==============================================
window.addEventListener('hashchange', function() {
    // Si el hash lo acaba de poner loadModule, ese módulo ya se está cargando: no hay que cargarlo de nuevo.
    if (window._hashPropio && getModuleFromHash() === window._hashPropio) { window._hashPropio = null; return; }
    loadDefaultModule();
});

// ==============================================
// INICIALIZACIÓN
// ==============================================
document.addEventListener('DOMContentLoaded', function() {
    cargarPerfilHeader();
    loadDefaultModule();
});

window.loadModule = loadModule;
window.loadDefaultModule = loadDefaultModule;
window.resetDashboardState = resetDashboardState;
window.cargarPerfilHeader = cargarPerfilHeader;

window.abrirPerfilUsuario = function(userId) {
    window._perfilUsuarioId = userId;
    sessionStorage.setItem('perfilUsuarioId', userId);
    // Antes esto llamaba a loadModule('perfil', ...) de nuevo acá abajo,
    // pero el propio cambio de hash YA dispara el listener de
    // 'hashchange' (línea ~417), que llama a loadModule solo. Las dos
    // llamadas casi simultáneas dejaban 2 copias de perfil.js/css
    // conviviendo, y corrompían el registro de tags del módulo
    // anterior — explicando bugs de estado "fantasma" en cualquier
    // módulo al que se navegara justo después.
    window.location.hash = `perfil/${userId}`;
};