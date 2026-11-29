'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORTA = Number(process.env.PORT) || 3000;
const RAIZ = __dirname;
const PASTA_SITE = RAIZ;
const FICHEIRO_ACESSO = path.join(RAIZ, 'data', 'acesso.json');
const LIMITE_CORPO = 8192;
const BASE_URL = '/omeupai.com/filipe/';

const CABECALHOS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

// Lista branca: só estes ficheiros são servidos. Nunca servir data/, server.js nem README.md.
const FICHEIROS = new Set([
  'index.html',
  'cliente.html',
  'admin.html',
  'css/estilo.css',
  'js/app.js'
]);

const ROTAS = {
  [BASE_URL]: 'index.html',
  [`${BASE_URL}cliente`]: 'cliente.html',
  [`${BASE_URL}admin`]: 'admin.html'
};

function carregarAcesso() {
  try {
    return JSON.parse(fs.readFileSync(FICHEIRO_ACESSO, 'utf8'));
  } catch (erro) {
    if (erro.code !== 'ENOENT') {
      console.error('Não foi possível ler data/acesso.json:', erro.message);
      process.exit(1);
    }
    const inicial = {
      adminPaiIp: '192.168.1.88',
      adminPaiNome: 'Filipe',
      utilizadores: []
    };
    fs.mkdirSync(path.dirname(FICHEIRO_ACESSO), { recursive: true });
    fs.writeFileSync(FICHEIRO_ACESSO, JSON.stringify(inicial, null, 2) + '\n', 'utf8');
    return inicial;
  }
}

const acesso = carregarAcesso();

function guardarAcesso() {
  fs.writeFileSync(FICHEIRO_ACESSO, JSON.stringify(acesso, null, 2) + '\n', 'utf8');
}

// Usar sempre o IP real da ligação. Ignorar X-Forwarded-For (pode ser falsificado).
function ipDoPedido(req) {
  let ip = req.socket.remoteAddress || '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip;
}

function perfilDoIp(ip) {
  if (ip === acesso.adminPaiIp) {
    return {
      perfil: 'admin_pai',
      nome: acesso.adminPaiNome || 'Filipe',
      ip,
      nota: ''
    };
  }
  const utilizador = acesso.utilizadores.find((u) => u.ip === ip);
  if (utilizador) return { ...utilizador, ip };
  return { perfil: 'visitante', nome: 'Visitante', ip, nota: '' };
}

function responderJson(res, estado, objeto) {
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...CABECALHOS
  });
  res.end(JSON.stringify(objeto));
}

function textoValido(valor, limite) {
  if (typeof valor !== 'string') return '';
  const limpo = valor.trim();
  return limpo.length > 0 && limpo.length <= limite ? limpo : '';
}

function ipV4Valido(ip) {
  if (typeof ip !== 'string') return false;
  const partes = ip.split('.');
  return partes.length === 4 && partes.every((parte) => /^\d{1,3}$/.test(parte) && Number(parte) <= 255);
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let bruto = '';
    req.on('data', (parte) => {
      bruto += parte;
      if (bruto.length > LIMITE_CORPO) {
        reject(new Error('Pedido demasiado grande'));
        return;
      }
    });
    req.on('end', () => {
      if (bruto.length > LIMITE_CORPO) return;
      try {
        resolve(bruto ? JSON.parse(bruto) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function redirecionar(res, destino) {
  res.writeHead(302, { Location: destino, 'Cache-Control': 'no-store', ...CABECALHOS });
  res.end();
}

function servirFicheiro(req, res, relativo) {
  const alvo = path.join(PASTA_SITE, relativo);
  fs.readFile(alvo, (erro, dados) => {
    if (erro) return responderJson(res, 404, { erro: 'Página não encontrada' });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(alvo)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ...CABECALHOS
    });
    res.end(req.method === 'HEAD' ? undefined : dados);
  });
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const ip = ipDoPedido(req);
  const sessao = perfilDoIp(ip);

  // ---------- API ----------
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/sessao' && req.method === 'GET') {
      return responderJson(res, 200, {
        ...sessao,
        autenticado: sessao.perfil !== 'visitante',
        podeGerir: sessao.perfil === 'admin_pai' || sessao.perfil === 'admin',
        podeEditar: sessao.perfil === 'admin_pai'
      });
    }

    if (url.pathname === '/api/utilizadores' && (req.method === 'GET' || req.method === 'POST')) {
      if (!['admin_pai', 'admin'].includes(sessao.perfil)) {
        return responderJson(res, 403, { erro: 'Sem permissão para ver utilizadores' });
      }

      if (req.method === 'GET') {
        return responderJson(res, 200, {
          adminPaiIp: acesso.adminPaiIp,
          utilizadores: acesso.utilizadores
        });
      }

      if (sessao.perfil !== 'admin_pai') {
        return responderJson(res, 403, { erro: 'Só o admin_pai pode adicionar utilizadores' });
      }

      let corpo;
      try {
        corpo = await lerCorpo(req);
      } catch (erro) {
        return responderJson(res, 400, { erro: erro.message });
      }

      const nome = textoValido(corpo.nome, 60);
      const perfil = corpo.perfil;
      const novoIp = corpo.ip;
      const nota = textoValido(corpo.nota, 200);

      if (!nome || !ipV4Valido(novoIp) || !['admin', 'cliente'].includes(perfil)) {
        return responderJson(res, 400, { erro: 'Nome, IP IPv4 e perfil (admin/cliente) são obrigatórios' });
      }
      if (novoIp === acesso.adminPaiIp || acesso.utilizadores.some((u) => u.ip === novoIp)) {
        return responderJson(res, 409, { erro: 'Esse IP já está atribuído' });
      }

      acesso.utilizadores.push({ nome, ip: novoIp, perfil, nota });
      guardarAcesso();
      return responderJson(res, 201, { utilizadores: acesso.utilizadores });
    }

    if (url.pathname === '/api/utilizadores/remover' && req.method === 'POST') {
      if (sessao.perfil !== 'admin_pai') {
        return responderJson(res, 403, { erro: 'Só o admin_pai pode remover utilizadores' });
      }

      let corpo;
      try {
        corpo = await lerCorpo(req);
      } catch (erro) {
        return responderJson(res, 400, { erro: erro.message });
      }

      const indice = acesso.utilizadores.findIndex((u) => u.ip === corpo.ip);
      if (indice === -1) return responderJson(res, 404, { erro: 'Utilizador não encontrado' });

      acesso.utilizadores.splice(indice, 1);
      guardarAcesso();
      return responderJson(res, 200, { utilizadores: acesso.utilizadores });
    }

    return responderJson(res, 404, { erro: 'Endpoint inexistente' });
  }

  // ---------- Páginas e ficheiros estáticos ----------
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', ...CABECALHOS });
    return res.end('Método não permitido');
  }

  const semBarra = BASE_URL.slice(0, -1);
  if (url.pathname === '/') return redirecionar(res, BASE_URL);
  if (url.pathname === semBarra) return redirecionar(res, BASE_URL);

  let relativo = ROTAS[url.pathname];
  if (!relativo && url.pathname.startsWith(BASE_URL)) {
    relativo = url.pathname.slice(BASE_URL.length);
  }
  if (!relativo || !FICHEIROS.has(relativo)) {
    return responderJson(res, 404, { erro: 'Página não encontrada' });
  }

  return servirFicheiro(req, res, relativo);
});

servidor.on('error', (erro) => {
  if (erro.code === 'EADDRINUSE') {
    console.error(`A porta ${PORTA} já está em uso. Para o servidor existente ou usa: $env:PORT=8080; node server.js`);
  } else {
    console.error('Erro ao iniciar o servidor:', erro.message);
  }
  process.exit(1);
});

servidor.listen(PORTA, '0.0.0.0', () => {
  console.log(`Site: http://${acesso.adminPaiIp}:${PORTA}${BASE_URL}`);
  console.log(`Local: http://localhost:${PORTA}${BASE_URL}`);
  console.log(`Acessos: ${FICHEIRO_ACESSO}`);
});
