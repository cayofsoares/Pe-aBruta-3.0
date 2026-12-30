const API_URL = 'https://pe-abruta-3-0.onrender.com/api';
let produtosDoBanco = [];
let temporizadorBuscaFeed = null;

function escaparHTMLFeed(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (caractere) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[caractere]);
}

function apiFetch(url, options = {}) {
    return fetch(url, { ...options, headers: { ...(options.headers || {}) } });
}

function parsePreco(preco) {
    if (preco && typeof preco === 'object' && preco.$numberDecimal) preco = preco.$numberDecimal;
    const texto = String(preco ?? '').trim();
    if (!texto) return 0;
    const numero = texto.includes(',')
        ? Number(texto.replace(/\./g, '').replace(',', '.'))
        : Number(texto);
    return Number.isFinite(numero) ? numero : 0;
}

function atualizarContadorCarrinho() {
    const contador = document.getElementById('cartCounter');
    if (!contador) return;
    let itens = [];
    try {
        const dados = JSON.parse(sessionStorage.getItem('carrinho') || '[]');
        itens = Array.isArray(dados) ? dados : [];
    } catch (erro) {
        itens = [];
    }
    const quantidade = itens.reduce((soma, item) => soma + Math.max(1, Number(item?.quantidade) || 1), 0);
    contador.textContent = String(quantidade);
    contador.style.display = quantidade ? 'flex' : 'none';
}

function atualizarFiltros() {
    const categoria = document.getElementById('filterCategory')?.value || '';
    const ordem = document.getElementById('filterOrder')?.value || 'padrao';
    const busca = document.getElementById('searchInput')?.value || '';
    void buscarProdutosDoServidor(categoria, ordem, busca);
}

window.atualizarFiltros = atualizarFiltros;

async function carregarCategoriasNoSelect() {
    const select = document.getElementById('filterCategory');
    if (!select) return;
    select.innerHTML = '<option value="">Carregando categorias…</option>';
    try {
        const resposta = await apiFetch(`${API_URL}/categorias`);
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || !Array.isArray(dados.categorias)) {
            throw new Error(dados.error || `Falha ao carregar categorias (HTTP ${resposta.status}).`);
        }
        const opcoes = dados.categorias
            .filter((categoria) => categoria?.nome)
            .map((categoria) => new Option(categoria.nome, categoria.nome));
        select.replaceChildren(new Option('Todas as categorias', ''), ...opcoes);
    } catch (erro) {
        select.replaceChildren(new Option('Categorias indisponíveis', ''));
        console.warn('Não foi possível carregar as categorias da API:', erro.message);
    }
}

async function carregarParceiros() {
    const container = document.getElementById('listaParceirosDestaque');
    const titulo = document.getElementById('tituloParceiros');
    if (!container) return;
    try {
        const resposta = await apiFetch(`${API_URL}/parceiros`);
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || !Array.isArray(dados.lojas)) {
            throw new Error(dados.error || `Falha ao carregar lojas (HTTP ${resposta.status}).`);
        }
        const lojas = dados.lojas.filter((loja) => loja?.nome);
        if (!lojas.length) {
            container.replaceChildren();
            container.hidden = true;
            if (titulo) titulo.hidden = true;
            return;
        }
        container.hidden = false;
        if (titulo) titulo.hidden = false;
        container.innerHTML = lojas.map((loja) => {
            const nome = escaparHTMLFeed(loja.nome);
            const foto = String(loja.fotoPerfil || '').trim();
            const imagem = foto
                ? `<img src="${escaparHTMLFeed(foto)}" alt="Logo de ${nome}" loading="lazy">`
                : `<span class="partner-initial" aria-hidden="true">${escaparHTMLFeed(loja.nome.trim().charAt(0).toUpperCase())}</span>`;
            return `<button type="button" class="partner-item" data-loja-nome="${nome}" aria-label="Ver perfil de ${nome}">
                <span class="partner-circle">${imagem}</span>
                <span class="partner-name">${nome}</span>
            </button>`;
        }).join('');
    } catch (erro) {
        container.replaceChildren();
        container.hidden = true;
        if (titulo) titulo.hidden = true;
        console.warn('Não foi possível carregar as lojas parceiras:', erro.message);
    }
}

async function buscarProdutosDoServidor(categoria = '', ordem = 'padrao', busca = '') {
    const container = document.getElementById('feed-list');
    if (!container) return;
    container.innerHTML = '<p class="looding" role="status">Carregando produtos…</p>';

    const parametros = new URLSearchParams();
    if (categoria) parametros.set('categoria', categoria);
    if (ordem) parametros.set('ordem', ordem);
    if (busca.trim()) parametros.set('busca', busca.trim());

    try {
        const resposta = await apiFetch(`${API_URL}/produtos/feed?${parametros.toString()}`);
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || !dados.success || !Array.isArray(dados.pecas)) {
            throw new Error(dados.error || `Falha ao carregar produtos (HTTP ${resposta.status}).`);
        }
        produtosDoBanco = dados.pecas;
        renderizarFeed();
    } catch (erro) {
        produtosDoBanco = [];
        renderizarFeed(erro.message || 'Não foi possível conectar à vitrine.');
        console.warn('Falha ao buscar produtos da API:', erro.message);
    }
}

function renderizarFeed(mensagemErro = '') {
    const container = document.getElementById('feed-list');
    if (!container) return;
    const campoBusca = document.getElementById('searchInput');
    const termo = String(campoBusca?.value || '').trim();
    const parceiros = document.getElementById('listaParceirosDestaque');
    const tituloParceiros = document.getElementById('tituloParceiros');
    const mostrarParceiros = !termo && !mensagemErro;
    if (parceiros) parceiros.hidden = !mostrarParceiros;
    if (tituloParceiros) tituloParceiros.hidden = !mostrarParceiros || parceiros?.childElementCount === 0;

    if (mensagemErro) {
        container.innerHTML = `<div class="no-results"><h2>Vitrine indisponível</h2><p>${escaparHTMLFeed(mensagemErro)}</p></div>`;
        return;
    }
    if (!produtosDoBanco.length) {
        const buscaSegura = escaparHTMLFeed(termo.toLocaleUpperCase('pt-BR'));
        container.innerHTML = `<div class="no-results"><h2>NENHUMA PEÇA ENCONTRADA</h2><p>${termo ? `Não encontramos resultados para “${buscaSegura}”.` : 'Ainda não há produtos disponíveis na vitrine.'} Tente outra busca ou envie uma solicitação às lojas.</p></div>`;
        return;
    }

    container.innerHTML = produtosDoBanco.map((produto) => {
        const id = String(produto?._id || produto?.id || '');
        const titulo = String(produto?.titulo || produto?.nome || 'Peça sem título');
        const loja = String(produto?.loja || produto?.nomeLoja || 'Peça Bruta');
        const imagem = String(produto?.imagens?.[0] || produto?.midia || '');
        const precoFormatado = parsePreco(produto?.preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        return `<article class="post" data-produto-id="${escaparHTMLFeed(id)}" tabindex="0" role="link" aria-label="Ver ${escaparHTMLFeed(titulo)}">
            <div class="post-media">${imagem ? `<img src="${escaparHTMLFeed(imagem)}" alt="${escaparHTMLFeed(titulo)}" loading="lazy">` : '<span class="sem-imagem-produto">Foto não disponível</span>'}</div>
            <div class="post-body">
                <h2>${escaparHTMLFeed(titulo)}</h2>
                <div class="price-text">${precoFormatado}</div>
                <button type="button" class="store-name store-link" data-loja-nome="${escaparHTMLFeed(loja)}">${escaparHTMLFeed(loja)}</button>
            </div>
        </article>`;
    }).join('');
}

function irParaPerfilLoja(nomeLoja) {
    const nome = String(nomeLoja || '').trim();
    if (!nome) return;
    try { sessionStorage.setItem('loja_ativa_perfil', nome); } catch (erro) { /* Navegação continua sem cache. */ }
    window.location.href = `perfil-loja.html?nome=${encodeURIComponent(nome)}`;
}

function toggleSidebar(forcarFechado = false) {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('overlay');
    const botaoMenu = document.getElementById('menuLateralBtn');
    if (!sidebar) return;
    const abrir = forcarFechado ? false : !sidebar.classList.contains('active');
    sidebar.classList.toggle('active', abrir);
    if (overlay) {
        overlay.classList.toggle('active', abrir);
        overlay.setAttribute('aria-hidden', String(!abrir));
    }
    if (botaoMenu) botaoMenu.setAttribute('aria-expanded', String(abrir));
}

window.toggleSidebar = toggleSidebar;

function logout() {
    ['usuario', 'usuarioLogado', 'clienteLogado', 'cliente', 'usuarioNome', 'nomeCliente', 'tipoUsuario', 'token'].forEach((chave) => {
        sessionStorage.removeItem(chave);
    });
    window.location.reload();
}
window.logout = logout;

function inicializarFeed() {
    const categoria = document.getElementById('filterCategory');
    const ordem = document.getElementById('filterOrder');
    const busca = document.getElementById('searchInput');
    const botaoBusca = document.getElementById('searchSubmitBtn');
    const feed = document.getElementById('feed-list');
    const parceiros = document.getElementById('listaParceirosDestaque');
    const botaoMenu = document.getElementById('menuLateralBtn');
    const overlay = document.getElementById('overlay');

    categoria?.addEventListener('change', atualizarFiltros);
    ordem?.addEventListener('change', atualizarFiltros);
    botaoBusca?.addEventListener('click', atualizarFiltros);
    busca?.addEventListener('keydown', (evento) => {
        if (evento.key === 'Enter') {
            evento.preventDefault();
            atualizarFiltros();
        }
    });
    busca?.addEventListener('input', () => {
        clearTimeout(temporizadorBuscaFeed);
        temporizadorBuscaFeed = setTimeout(atualizarFiltros, 250);
    });
    botaoMenu?.addEventListener('click', () => toggleSidebar());
    overlay?.addEventListener('click', () => toggleSidebar(true));

    feed?.addEventListener('click', (evento) => {
        const botaoLoja = evento.target.closest('[data-loja-nome]');
        if (botaoLoja) {
            evento.stopPropagation();
            irParaPerfilLoja(botaoLoja.dataset.lojaNome);
            return;
        }
        const card = evento.target.closest('[data-produto-id]');
        if (card?.dataset.produtoId) window.location.href = `produto.html?id=${encodeURIComponent(card.dataset.produtoId)}`;
    });
    feed?.addEventListener('keydown', (evento) => {
        if (evento.target.closest('[data-loja-nome]')) return;
        const card = evento.target.closest('[data-produto-id]');
        if (card && (evento.key === 'Enter' || evento.key === ' ')) {
            evento.preventDefault();
            window.location.href = `produto.html?id=${encodeURIComponent(card.dataset.produtoId)}`;
        }
    });
    parceiros?.addEventListener('click', (evento) => {
        const loja = evento.target.closest('[data-loja-nome]');
        if (loja) irParaPerfilLoja(loja.dataset.lojaNome);
    });

    atualizarContadorCarrinho();
    void carregarCategoriasNoSelect();
    void carregarParceiros();
    atualizarFiltros();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarFeed, { once: true });
} else {
    inicializarFeed();
}

window.addEventListener('pageshow', (evento) => {
    const navigation = performance.getEntriesByType?.('navigation')?.[0];
    if (evento.persisted || navigation?.type === 'back_forward') atualizarContadorCarrinho();
});
