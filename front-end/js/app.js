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

// DICIONÁRIO DE IMAGENS ESTÁTICAS (Convertido para PNG)
function obterImagemCircuito(gp) {
    const nome = gp.toLowerCase();
    if(nome.includes('bahrain')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/29/Bahrain_International_Circuit--Grand_Prix_Layout.svg/1024px-Bahrain_International_Circuit--Grand_Prix_Layout.svg.png';
    if(nome.includes('saudi')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/Jeddah_Street_Circuit_2021.svg/1024px-Jeddah_Street_Circuit_2021.svg.png';
    if(nome.includes('australian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/Melbourne_Grand_Prix_Circuit_2021.svg/1024px-Melbourne_Grand_Prix_Circuit_2021.svg.png';
    if(nome.includes('emilia')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/13/Imola_2008.svg/1024px-Imola_2008.svg.png';
    if(nome.includes('miami')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ad/Miami_International_Autodrome_layout.svg/1024px-Miami_International_Autodrome_layout.svg.png';
    if(nome.includes('monaco')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/Monte_Carlo_Formula_1_track_map.svg/1024px-Monte_Carlo_Formula_1_track_map.svg.png';
    if(nome.includes('spanish')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Circuit_de_Catalunya_2021.svg/1024px-Circuit_de_Catalunya_2021.svg.png';
    if(nome.includes('canadian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/21/Circuit_Gilles_Villeneuve_2002.svg/1024px-Circuit_Gilles_Villeneuve_2002.svg.png';
    if(nome.includes('austrian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b8/Red_Bull_Ring_2016.svg/1024px-Red_Bull_Ring_2016.svg.png';
    if(nome.includes('british')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/03/Silverstone_Circuit_2020.svg/1024px-Silverstone_Circuit_2020.svg.png';
    if(nome.includes('hungarian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/Hungaroring.svg/1024px-Hungaroring.svg.png';
    if(nome.includes('belgian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/54/Spa-Francorchamps_of_Belgium.svg/1024px-Spa-Francorchamps_of_Belgium.svg.png';
    if(nome.includes('dutch')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e3/Zandvoort_Circuit_2020.svg/1024px-Zandvoort_Circuit_2020.svg.png';
    if(nome.includes('italian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4c/Monza_track_map.svg/1024px-Monza_track_map.svg.png';
    if(nome.includes('azerbaijan')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/87/Baku_Formula_One_circuit_map.svg/1024px-Baku_Formula_One_circuit_map.svg.png';
    if(nome.includes('singapore')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/Singapore_Street_Circuit_2023.svg/1024px-Singapore_Street_Circuit_2023.svg.png';
    if(nome.includes('united states')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Austin_circuit.svg/1024px-Austin_circuit.svg.png';
    if(nome.includes('mexican') || nome.includes('mexico')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Aut%C3%B3dromo_Hermanos_Rodr%C3%ADguez_2015.svg/1024px-Aut%C3%B3dromo_Hermanos_Rodr%C3%ADguez_2015.svg.png';
    if(nome.includes('são paulo') || nome.includes('brazilian')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/Circuit_Interlagos.svg/1024px-Circuit_Interlagos.svg.png';
    if(nome.includes('las vegas')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/Las_Vegas_Street_Circuit_2023.svg/1024px-Las_Vegas_Street_Circuit_2023.svg.png';
    if(nome.includes('qatar')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/Losail_International_Circuit.svg/1024px-Losail_International_Circuit.svg.png';
    if(nome.includes('abu dhabi')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/Yas_Marina_Circuit_2021.svg/1024px-Yas_Marina_Circuit_2021.svg.png';
    if(nome.includes('japanese')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Suzuka_circuit_map--2005.svg/1024px-Suzuka_circuit_map--2005.svg.png';
    if(nome.includes('chinese')) return 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/95/Shanghai_International_Racing_Circuit_track_map.svg/1024px-Shanghai_International_Racing_Circuit_track_map.svg.png';
    
    return ''; 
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

    // INSERÇÃO DO MAPA ESTÁTICO
    const urlImagem = obterImagemCircuito(gp);
    if (urlImagem !== '') {
        circuitoContainer.innerHTML = '';
        const img = document.createElement('img');
        img.src = urlImagem;
        img.alt = `Traçado do ${gp}`;
        img.className = 'circuit-img';
        img.onerror = () => {
            circuitoContainer.innerHTML = '<p class="loading">Traçado indisponível.</p>';
        };
        circuitoContainer.appendChild(img);
    } else {
        circuitoContainer.innerHTML = '<p class="loading">Traçado indisponível.</p>';
    }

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
        mensagemTabela('Ocorreu um erro na conexão com o banco de dados esportivo.', '#e10600');
    } finally {
        btnCarregar.disabled = !sessaoSelect.value;
        btnCarregar.textContent = "Carregar Dados";
    }
});
