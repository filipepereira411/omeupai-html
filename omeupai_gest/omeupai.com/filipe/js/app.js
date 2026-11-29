'use strict';

let sessaoAtual = null;

function texto(id, valor) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.textContent = valor;
}

function mostrar(id, visivel) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.classList.toggle('oculto', !visivel);
}

async function obterSessao() {
  const resposta = await fetch('/api/sessao', { cache: 'no-store' });
  if (!resposta.ok) throw new Error('Não foi possível identificar o acesso');
  return resposta.json();
}

function aplicarSessao(sessao, mensagemEstado) {
  sessaoAtual = sessao;

  texto('estadoSessao', mensagemEstado || (sessao.autenticado ? `Acesso: ${sessao.perfil}` : 'Acesso público (IP não registado)'));
  texto('perfilAtual', sessao.perfil);
  texto('nomeAtual', sessao.nome);
  texto('ipAtual', sessao.ip);

  texto('nomeCliente', sessao.nome);
  texto('perfilCliente', sessao.perfil);
  texto('ipCliente', sessao.ip);
  texto('notaCliente', sessao.nota || 'Sem nota atribuída.');

  const podeVerCliente = ['cliente', 'admin', 'admin_pai'].includes(sessao.perfil);
  mostrar('areaCliente', podeVerCliente);
  mostrar('acessoNegadoCliente', !podeVerCliente);

  mostrar('areaAdmin', sessao.podeGerir);
  mostrar('acessoNegadoAdmin', !sessao.podeGerir);
  mostrar('formAdmin', sessao.podeEditar);
  mostrar('avisoSomenteLeitura', sessao.perfil === 'admin');
}

function celula(valor) {
  const td = document.createElement('td');
  td.textContent = valor === null || valor === undefined || valor === '' ? '—' : String(valor);
  return td;
}

function renderizarTabela(utilizadores, podeEditar) {
  const corpo = document.getElementById('listaUtilizadores');
  if (!corpo) return;

  corpo.replaceChildren();

  if (!Array.isArray(utilizadores) || utilizadores.length === 0) {
    const linha = document.createElement('tr');
    const celulaVazia = document.createElement('td');
    celulaVazia.colSpan = 5;
    celulaVazia.textContent = 'Ainda não há utilizadores registados.';
    linha.appendChild(celulaVazia);
    corpo.appendChild(linha);
    return;
  }

  for (const utilizador of utilizadores) {
    const linha = document.createElement('tr');
    linha.appendChild(celula(utilizador.nome));
    linha.appendChild(celula(utilizador.ip));
    linha.appendChild(celula(utilizador.perfil));
    linha.appendChild(celula(utilizador.nota));

    const acao = document.createElement('td');
    if (podeEditar) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'botao-pequeno';
      botao.textContent = 'Remover';
      botao.addEventListener('click', () => removerUtilizador(utilizador.ip));
      acao.appendChild(botao);
    } else {
      acao.textContent = '—';
    }
    linha.appendChild(acao);
    corpo.appendChild(linha);
  }
}

async function carregarDadosAdmin() {
  const resposta = await fetch('/api/utilizadores', { cache: 'no-store' });
  if (!resposta.ok) throw new Error('Sem acesso à lista de utilizadores');
  return resposta.json();
}

async function atualizarAdmin() {
  try {
    const dados = await carregarDadosAdmin();
    texto('ipAdminPai', dados.adminPaiIp);
    renderizarTabela(dados.utilizadores, Boolean(sessaoAtual && sessaoAtual.podeEditar));
  } catch (erro) {
    const corpo = document.getElementById('listaUtilizadores');
    if (corpo) {
      const linha = document.createElement('tr');
      const celulaErro = document.createElement('td');
      celulaErro.colSpan = 5;
      celulaErro.textContent = erro.message;
      linha.appendChild(celulaErro);
      corpo.replaceChildren(linha);
    }
  }
}

async function removerUtilizador(ip) {
  if (!window.confirm(`Remover o utilizador com IP ${ip}?`)) return;

  try {
    const resposta = await fetch('/api/utilizadores/remover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip })
    });
    const dados = await resposta.json();
    if (!resposta.ok) throw new Error(dados.erro || 'Erro ao remover');
    texto('resultadoAdmin', 'Utilizador removido.');
    renderizarTabela(dados.utilizadores, true);
  } catch (erro) {
    texto('resultadoAdmin', erro.message);
  }
}

function instalarFormulario() {
  const formulario = document.getElementById('formAdmin');
  if (!formulario) return;

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const dados = {
      nome: formulario.elements.nome.value.trim(),
      ip: formulario.elements.ip.value.trim(),
      perfil: formulario.elements.perfil.value,
      nota: formulario.elements.nota.value.trim()
    };

    try {
      const resposta = await fetch('/api/utilizadores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dados)
      });
      const resultado = await resposta.json();
      if (!resposta.ok) throw new Error(resultado.erro || 'Erro ao adicionar');

      formulario.reset();
      texto('resultadoAdmin', 'Utilizador adicionado.');
      renderizarTabela(resultado.utilizadores, true);
    } catch (erro) {
      texto('resultadoAdmin', erro.message);
    }
  });
}

function aplicarModoStatico() {
  aplicarSessao({
    autenticado: false,
    perfil: 'visitante',
    nome: '—',
    ip: '—',
    nota: '',
    podeGerir: false,
    podeEditar: false
  }, 'Acesso público (site estático). A identificação por IP e a gestão funcionam apenas no servidor local.');

  const avisoCliente = document.querySelector('#acessoNegadoCliente p');
  if (avisoCliente) {
    avisoCliente.textContent = 'Nesta publicação estática não é possível identificar o IP. A área de clientes funciona apenas no servidor local. ';
    const link = document.createElement('a');
    link.href = 'index.html';
    link.textContent = 'página inicial';
    avisoCliente.appendChild(link);
  }

  const avisoAdmin = document.querySelector('#acessoNegadoAdmin p');
  if (avisoAdmin) {
    avisoAdmin.appendChild(document.createTextNode(' Nesta publicação estática a identificação por IP não está disponível.'));
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  instalarFormulario();

  try {
    const sessao = await obterSessao();
    aplicarSessao(sessao);
    if (document.body.dataset.pagina === 'admin' && sessao.podeGerir) {
      await atualizarAdmin();
    }
  } catch (erro) {
    aplicarModoStatico();
  }
});
