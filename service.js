// Servicio de apoyo de la página de inicio. Se ejecuta dentro del servicio de TizenBrew.
// Abre las apps y cierra las que la tele deja cargadas. No borra nada.
// La tele rechaza (401) las órdenes que vienen de una página web. Por eso las envía este servicio.
var http = require('http');

var PUERTO = 8099;
var ORIGEN = 'http://127.0.0.1:8081';
var REST = { host: '127.0.0.1', port: 8001 };
var TIZENBREW = 'xvvl3S1bvH.TizenBrewStandalone';
var SPOTIFY = 'rJeHak5zRg.Spotify';

// El servicio solo abre y cierra las apps de esta lista.
var APPS = [
  '3201907018807', // Netflix
  '3202301029760', // HBO Max
  '3201910019365', // Prime Video
  '111299001912',  // YouTube de Samsung
  '3201901017640', // Disney+
  'PzkKxRdFT6.TV3',
  'ubrNshqKcU.ALaCarta',
  'Y7yjOduDyF.Atresplayer',
  'yu1NM3vHsU.DAZN',
  'Jz7aUrV2Q4.Twitch',
  SPOTIFY
];

function rest(metodo, id, fin) {
  var terminado = false;
  function acabar(dato) { if (!terminado) { terminado = true; fin(dato); } }
  var req = http.request({
    host: REST.host, port: REST.port, method: metodo,
    path: '/api/v2/applications/' + id
  }, function (res) {
    var texto = '';
    res.on('data', function (d) { texto += d; });
    res.on('end', function () { try { acabar(JSON.parse(texto)); } catch (e) { acabar(null); } });
  });
  req.setTimeout(6000, function () { req.abort(); acabar(null); });
  req.on('error', function () { acabar(null); });
  req.end();
}

// Spotify no se cierra, porque puede sonar en segundo plano.
// Las apps se cierran una a una. Así la tele no recibe todas las órdenes a la vez.
function limpiar(menos, fin) {
  var pendientes = APPS.filter(function (id) { return id !== menos && id !== SPOTIFY; });
  var cerradas = [];
  (function siguiente() {
    var id = pendientes.shift();
    if (!id) return fin(cerradas);
    rest('GET', id, function (app) {
      if (!app || !app.running || app.visible) return siguiente();
      rest('DELETE', id, function () { cerradas.push(app.name); siguiente(); });
    });
  })();
}

// Si la app se cierra del todo, vuelve la página de inicio.
// Si la app sigue cargada pero no se ve (botón Home), el servicio deja de vigilar.
var turno = 0;
function vigilar(id) {
  var mio = ++turno, vista = false, oculta = 0;
  (function mirar() {
    setTimeout(function () {
      if (mio !== turno) return;
      rest('GET', id, function (app) {
        if (mio !== turno) return;
        if (!app || app.running === undefined) return mirar();
        if (app.visible) { vista = true; oculta = 0; return mirar(); }
        if (vista && !app.running) return rest('POST', TIZENBREW, function () {});
        if (++oculta < (vista ? 3 : 10)) mirar();
      });
    }, 2000);
  })();
}

function memoria() {
  try {
    return {
      libre: Math.round(tizen.systeminfo.getAvailableMemory() / 1048576),
      total: Math.round(tizen.systeminfo.getTotalMemory() / 1048576)
    };
  } catch (e) { return null; }
}

var servidor = http.createServer(function (req, res) {
  if (req.headers.origin !== ORIGEN) { res.writeHead(403); return res.end(); }
  function responder(dato) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ORIGEN });
    res.end(JSON.stringify(dato));
  }
  var partes = req.url.split('?');
  if (partes[0] === '/estado') return responder({ memoria: memoria() });
  if (partes[0] === '/limpiar') {
    return limpiar(null, function (cerradas) {
      // La tele tarda un momento en devolver la memoria.
      setTimeout(function () { responder({ cerradas: cerradas, memoria: memoria() }); }, 1200);
    });
  }
  if (partes[0] === '/abrir') {
    var id = (/(?:^|&)id=([\w.]+)/.exec(partes[1] || '') || [])[1];
    if (APPS.indexOf(id) < 0) return responder({ abierta: false });
    return rest('POST', id, function (r) {
      responder({ abierta: r === true });
      if (r !== true) return;
      vigilar(id);
      setTimeout(function () { limpiar(id, function () {}); }, 3000);
    });
  }
  res.writeHead(404); res.end();
});
servidor.on('error', function (e) { console.log('Inicio: ' + e.message); });
servidor.listen(PUERTO, '127.0.0.1');
