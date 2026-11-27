// API_BASE_URL vem de js/config.js
const anoSelect = document.getElementById('ano-select');
const corridaSelect = document.getElementById('corrida-select');
const sessaoSelect = document.getElementById('sessao-select');
const btnCarregar = document.getElementById('btn-carregar');
const corpoTabela = document.getElementById('tabela-corpo');
const circuitoContainer = document.getElementById('circuito-container');
const gpName = document.getElementById('gp-name');
const sessionNameSubtitle = document.getElementById('session-name');

const anoAtual = new Date().getFullYear();
for (let ano = anoAtual; ano >= 2020; ano--) {
    const option = document.createElement('option');
    option.value = ano;
    option.textContent = ano;
    anoSelect.appendChild(option);
}

// TRAÇADOS DOS CIRCUITOS: GeoJSON público (bacinger/f1-circuits) desenhado em SVG, sem depender de imagens externas.
const CIRCUITOS_URL = 'https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson';

// Nome do GP (em inglês, como vem da API) -> id do circuito no GeoJSON. Ordem importa (mais específico primeiro).
const CIRCUITOS_POR_GP = [
    ['bahrain', 'bh-2002'], ['sakhir', 'bh-2002'], ['saudi', 'sa-2021'], ['australia', 'au-1953'],
    ['emilia', 'it-1953'], ['miami', 'us-2022'], ['monaco', 'mc-1929'], ['barcelona', 'es-1991'],
    ['madrid', 'es-2026'], ['canad', 'ca-1978'], ['austria', 'at-1969'], ['styrian', 'at-1969'],
    ['british', 'gb-1948'], ['70th', 'gb-1948'], ['hungar', 'hu-1986'], ['belgia', 'be-1925'],
    ['dutch', 'nl-1948'], ['italian', 'it-1922'], ['tuscan', 'it-1914'], ['azerbaijan', 'az-2016'],
    ['singapore', 'sg-2008'], ['las vegas', 'us-2023'], ['united states', 'us-2012'],
    ['mexic', 'mx-1962'], ['são paulo', 'br-1940'], ['sao paulo', 'br-1940'], ['brazil', 'br-1940'],
    ['qatar', 'qa-2004'], ['abu dhabi', 'ae-2009'], ['japan', 'jp-1962'], ['chin', 'cn-2004'],
    ['russia', 'ru-2014'], ['turk', 'tr-2005'], ['portug', 'pt-2008'], ['eifel', 'de-1927'],
    ['french', 'fr-1969'], ['german', 'de-1932'],
];

function idCircuito(gp, ano) {
    const nome = gp.toLowerCase();
    // Em 2026 o GP da Espanha passa a ser em Madrid; o de Barcelona tem nome próprio.
    if (nome.includes('spanish')) return Number(ano) >= 2026 ? 'es-2026' : 'es-1991';
    const achado = CIRCUITOS_POR_GP.find(([chave]) => nome.includes(chave));
    return achado ? achado[1] : null;
}

let circuitosCache = null;
async function carregarCircuitos() {
    if (circuitosCache) return circuitosCache;
    try {
        const salvo = localStorage.getItem('f1_circuitos_v1');
        if (salvo) return (circuitosCache = JSON.parse(salvo));
    } catch (e) { /* localStorage indisponível */ }
    const resposta = await fetch(CIRCUITOS_URL);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const geo = await resposta.json();
    const mapa = {};
    geo.features.forEach(f => { mapa[f.properties.id] = f.geometry.coordinates; });
    circuitosCache = mapa;
    try { localStorage.setItem('f1_circuitos_v1', JSON.stringify(mapa)); } catch (e) { /* cheio */ }
    return mapa;
}

// Converte lon/lat em pontos de um SVG (corrige a distorção horizontal pela latitude).
function tracadoSvg(coordenadas) {
    const latMedia = coordenadas.reduce((s, c) => s + c[1], 0) / coordenadas.length;
    const k = Math.cos(latMedia * Math.PI / 180);
    const pts = coordenadas.map(([lon, lat]) => [lon * k, -lat]);
    const xs = pts.map(p => p[0]);
    const ys = pts.map(p => p[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const largura = Math.max(...xs) - minX || 1;
    const altura = Math.max(...ys) - minY || 1;
    const escala = 400 / Math.max(largura, altura);
    const pad = 20;
    const d = pts.map(([x, y], i) =>
        `${i ? 'L' : 'M'}${((x - minX) * escala + pad).toFixed(1)},${((y - minY) * escala + pad).toFixed(1)}`
    ).join('');
    const w = (largura * escala + pad * 2).toFixed(0);
    const h = (altura * escala + pad * 2).toFixed(0);
    return `<svg class="circuit-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Traçado do circuito" xmlns="http://www.w3.org/2000/svg">` +
        `<path d="${d}Z" fill="none" stroke="#e10600" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

async function mostrarCircuito(gp, ano) {
    const id = idCircuito(gp, ano);
    if (!id) {
        circuitoContainer.innerHTML = '<p class="loading">Traçado indisponível.</p>';
        return;
    }
    circuitoContainer.innerHTML = '<p class="loading">Carregando traçado...</p>';
    try {
        const mapa = await carregarCircuitos();
        if (corridaSelect.value !== gp) return; // usuário já trocou de GP
        if (!mapa[id]) throw new Error('circuito não encontrado');
        circuitoContainer.innerHTML = tracadoSvg(mapa[id]);
    } catch (erro) {
        console.error(erro);
        if (corridaSelect.value === gp) circuitoContainer.innerHTML = '<p class="loading">Traçado indisponível.</p>';
    }
}

function escapeHtml(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Cores vêm da API; só aceita #RGB/#RRGGBB para evitar injeção em style.
function corSegura(cor) {
    return /^#[0-9a-fA-F]{3,8}$/.test(cor) ? cor : '#555555';
}

async function buscarJson(url) {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    return resposta.json();
}

function preencherSelect(select, textoPadrao, itens) {
    select.innerHTML = '';
    const padrao = document.createElement('option');
    padrao.value = '';
    padrao.textContent = textoPadrao;
    select.appendChild(padrao);
    itens.forEach(item => {
        const option = document.createElement('option');
        option.value = item;
        option.textContent = item;
        select.appendChild(option);
    });
}

function renderizarTabela(dados) {
    corpoTabela.innerHTML = '';
    dados.resultados.forEach(linha => {
        const cor = corSegura(linha.color);
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight: bold; color: var(--text-muted);">${escapeHtml(linha.pos)}</td>
            <td class="driver-name">${escapeHtml(linha.driver)}</td>
            <td>${escapeHtml(linha.team)}</td>
            <td><span class="compound-indicator" style="background-color: ${cor}; box-shadow: 0 0 6px ${cor};"></span></td>
            <td style="font-family: monospace; font-size: 1.1rem; font-weight: bold;">${escapeHtml(linha.time)}</td>
        `;
        corpoTabela.appendChild(tr);
    });
}

function mensagemTabela(texto, cor) {
    corpoTabela.innerHTML = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.className = 'loading';
    td.style.color = cor;
    td.style.padding = '30px';
    td.textContent = texto;
    tr.appendChild(td);
    corpoTabela.appendChild(tr);
}

// Evita que respostas atrasadas de uma seleção antiga sobrescrevam a atual.
let tokenAno = 0;
let tokenGp = 0;

anoSelect.addEventListener('change', async () => {
    const ano = anoSelect.value;
    const token = ++tokenAno;
    tokenGp++;
    preencherSelect(sessaoSelect, 'Aguardando GP...', []);
    sessaoSelect.disabled = true;
    btnCarregar.disabled = true;
    if (!ano) {
        preencherSelect(corridaSelect, 'Aguardando ano...', []);
        corridaSelect.disabled = true;
        return;
    }

    preencherSelect(corridaSelect, 'Buscando calendário...', []);
    corridaSelect.disabled = true;

    try {
        const dados = await buscarJson(`${API_BASE_URL}/api/corridas/${encodeURIComponent(ano)}`);
        if (token !== tokenAno) return;
        if (dados.sucesso === false || !Array.isArray(dados.corridas)) throw new Error(dados.erro || 'Resposta inválida');
        if (dados.corridas.length === 0) {
            preencherSelect(corridaSelect, 'Nenhum GP encontrado', []);
            return;
        }
        preencherSelect(corridaSelect, 'Selecione o GP', dados.corridas);
        corridaSelect.disabled = false;
    } catch (erro) {
        if (token !== tokenAno) return;
        console.error(erro);
        preencherSelect(corridaSelect, 'Erro ao carregar', []);
    }
});

corridaSelect.addEventListener('change', async () => {
    const ano = anoSelect.value;
    const gp = corridaSelect.value;
    const token = ++tokenGp;
    btnCarregar.disabled = true;
    if (!gp) {
        preencherSelect(sessaoSelect, 'Aguardando GP...', []);
        sessaoSelect.disabled = true;
        return;
    }

    preencherSelect(sessaoSelect, 'Buscando sessões...', []);
    sessaoSelect.disabled = true;

    mostrarCircuito(gp, ano);

    try {
        const dados = await buscarJson(`${API_BASE_URL}/api/sessoes/${encodeURIComponent(ano)}/${encodeURIComponent(gp)}`);
        if (token !== tokenGp) return;
        if (!dados.sucesso) throw new Error(dados.erro || 'Falha ao buscar sessões');
        preencherSelect(sessaoSelect, 'Selecione a Sessão', dados.sessoes);
        sessaoSelect.disabled = dados.sessoes.length === 0;
    } catch (erro) {
        if (token !== tokenGp) return;
        console.error(erro);
        preencherSelect(sessaoSelect, 'Erro ao buscar', []);
    }
});

sessaoSelect.addEventListener('change', () => {
    btnCarregar.disabled = !sessaoSelect.value;
});

btnCarregar.addEventListener('click', async () => {
    const ano = anoSelect.value;
    const gp = corridaSelect.value;
    const sessao = sessaoSelect.value;
    if (!ano || !gp || !sessao) return;

    gpName.textContent = gp.toUpperCase();
    sessionNameSubtitle.textContent = `| ${sessao.toUpperCase()} RESULTS`;

    mensagemTabela('Baixando resultados oficiais...', '#ffeb3b');
    btnCarregar.disabled = true;
    btnCarregar.textContent = "Carregando...";

    try {
        const dados = await buscarJson(
            `${API_BASE_URL}/api/resultado/${encodeURIComponent(ano)}/${encodeURIComponent(gp)}/${encodeURIComponent(sessao)}`
        );

        if (!dados.sucesso) throw new Error(dados.erro || 'Falha na API');
        if (dados.resultados && dados.resultados.length > 0) {
            renderizarTabela(dados);
        } else {
            mensagemTabela('Sessão incompatível com o banco de dados esportivo no momento.', 'var(--text-muted)');
        }
    } catch (erro) {
        console.error(erro);
        const msg = erro.message || '';
        const amigavel = msg && !/^HTTP|Failed to fetch|NetworkError|Falha na API/.test(msg);
        mensagemTabela(amigavel ? msg : 'Ocorreu um erro na conexão com o banco de dados esportivo.', '#e10600');
    } finally {
        btnCarregar.disabled = !sessaoSelect.value;
        btnCarregar.textContent = "Carregar Dados";
    }
});
