const API_URL = 'https://pe-abruta-3-0.onrender.com/api';
let totalGlobal = 0;

function escaparHTMLCarrinho(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

function chaveLojaCarrinho(item) {
    const id = item?.idLoja || item?.lojistaId || item?.lojaId;
    if (id) return `id:${String(id).trim().toLowerCase()}`;
    return `nome:${String(item?.nomeLoja || item?.loja || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()}`;
}

function mostrarAvisoCarrinho(mensagem, tipo = 'info') {
    let aviso = document.getElementById('aviso-carrinho');
    if (!aviso) {
        aviso = document.createElement('div');
        aviso.id = 'aviso-carrinho';
        aviso.setAttribute('role', 'status');
        aviso.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:10020;max-width:min(440px,calc(100vw - 40px));padding:15px 18px;border:1px solid #ff4d00;border-radius:10px;background:#171717;color:#fff;box-shadow:0 12px 36px #0009;font:600 14px Inter,sans-serif;line-height:1.5;';
        document.body.appendChild(aviso);
    }
    aviso.style.borderColor = tipo === 'error' ? '#ff6464' : '#ff4d00';
    aviso.textContent = mensagem;
    clearTimeout(aviso._timer);
    aviso._timer = setTimeout(() => aviso.remove(), 4500);
}

function lerItensCarrinho() {
    try {
        const itens = JSON.parse(sessionStorage.getItem('carrinho') || '[]');
        return Array.isArray(itens) ? itens : [];
    } catch (erro) {
        return [];
    }
}

function carregarCarrinho() {
    const container = document.getElementById('cart-items');
    const totalElement = document.getElementById('cart-total');
    const itens = lerItensCarrinho();
    const lojas = new Set(itens.map(chaveLojaCarrinho));
    const pedidoMisturado = lojas.size > 1;

    if (itens.length === 0) {
        container.innerHTML = '<p class="empty-msg" style="text-align:center;padding:50px;color:#555;">Seu carrinho está vazio.</p>';
        totalElement.innerText = 'R$ 0,00';
        totalGlobal = 0;
        return;
    }

    let total = 0;
    container.innerHTML = itens.map((item, index) => {
        const valorBruto = item.preco && item.preco.$numberDecimal ? item.preco.$numberDecimal : item.preco;
        const precoNumerico = Number(valorBruto) || 0;
        const quantidade = Math.max(1, Number(item.quantidade) || 1);
        const subtotal = precoNumerico * quantidade;
        total += subtotal;
        const nomeLoja = escaparHTMLCarrinho(item.nomeLoja || item.loja || 'Loja Parceira');
        const titulo = escaparHTMLCarrinho(item.titulo || 'Produto');
        const imagem = escaparHTMLCarrinho(item.imagens?.[0] || 'https://via.placeholder.com/150');
        const opcao = item.opcaoSelecionada ? `<p style="color:#aaa;font-size:12px;">Opção: ${escaparHTMLCarrinho(item.opcaoSelecionada)}</p>` : '';

        return `<article class="cart-item">
            <img src="${imagem}" alt="${titulo}">
            <div class="item-info">
                <h3>${titulo}</h3>
                <p style="font-size:11px;color:#888;text-transform:uppercase;margin-top:3px;">${nomeLoja}</p>
                ${opcao}
                <div style="display:flex;gap:15px;align-items:center;margin-top:8px;flex-wrap:wrap;">
                    <span class="price" style="font-size:13px;color:#aaa;">Unidade: ${precoNumerico.toLocaleString('pt-BR', { style:'currency', currency:'BRL' })}</span>
                    <span style="font-size:12px;color:#aaa;background:#222;padding:2px 8px;border-radius:4px;">Qtd: ${quantidade}</span>
                </div>
                <div style="margin-top:8px;"><strong style="color:#ff4d00;font-size:16px;">Subtotal: ${subtotal.toLocaleString('pt-BR', { style:'currency', currency:'BRL' })}</strong></div>
            </div>
            <button class="remove-btn" type="button" onclick="removerItem(${index})" aria-label="Remover ${titulo} do carrinho">🗑️</button>
        </article>`;
    }).join('');

    totalGlobal = total;
    totalElement.innerText = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const botaoPedido = document.querySelector('.btn-checkout');
    if (botaoPedido) botaoPedido.disabled = pedidoMisturado;
    if (pedidoMisturado) {
        mostrarAvisoCarrinho('O carrinho contém produtos de lojas diferentes. Remova os itens até deixar apenas uma loja para fazer o pedido.', 'error');
    }
}

function removerItem(index) {
    const itens = lerItensCarrinho();
    itens.splice(index, 1);
    sessionStorage.setItem('carrinho', JSON.stringify(itens));
    carregarCarrinho();
}

async function finalizarCompra() {
    const itens = lerItensCarrinho();
    if (!itens.length) {
        mostrarAvisoCarrinho('Adicione pelo menos um produto antes de fazer o pedido.', 'error');
        return;
    }
    if (new Set(itens.map(chaveLojaCarrinho)).size > 1) {
        mostrarAvisoCarrinho('Cada pedido pode conter produtos de uma única loja. Remova os itens de outras lojas para continuar.', 'error');
        return;
    }

    document.getElementById('modal-dados-comprador')?.showModal();
    document.getElementById('nome-comprador')?.focus();
}

async function enviarPedidoCarrinho(evento) {
    evento.preventDefault();
    const itens = lerItensCarrinho();
    const nomeCliente = document.getElementById('nome-comprador').value.trim();
    const whatsappCliente = document.getElementById('whatsapp-comprador').value.trim();
    if (nomeCliente.length < 2 || whatsappCliente.replace(/\D/g, '').length < 10) {
        mostrarAvisoCarrinho('Informe seu nome e um WhatsApp válido com DDD.', 'error');
        return;
    }
    if (!itens.length || new Set(itens.map(chaveLojaCarrinho)).size > 1) {
        mostrarAvisoCarrinho('Revise o carrinho: todos os itens precisam pertencer à mesma loja.', 'error');
        return;
    }

    const itensPedido = itens.map((item) => ({
        produtoId: item._id || item.id,
        quantidade: Math.max(1, Number(item.quantidade) || 1),
        opcaoSelecionada: item.opcaoSelecionada || null
    }));
    const botao = evento.currentTarget.querySelector('[type="submit"]');
    const textoOriginal = botao?.textContent || 'FAZER PEDIDO NO WHATSAPP';
    if (botao) {
        botao.disabled = true;
        botao.textContent = 'REGISTRANDO PEDIDO…';
    }
    const abaWhatsApp = window.open('about:blank', '_blank');
    if (abaWhatsApp) abaWhatsApp.opener = null;

    try {
        const resposta = await fetch(`${API_URL}/pedidos/whatsapp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itens: itensPedido, nomeCliente, whatsappCliente })
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) throw new Error(dados.error || 'Não foi possível registrar o pedido.');

        sessionStorage.setItem('carrinho', '[]');
        carregarCarrinho();
        document.getElementById('modal-dados-comprador').close();
        if (abaWhatsApp) abaWhatsApp.location.href = dados.whatsappUrl;
        else window.location.href = dados.whatsappUrl;
    } catch (erro) {
        if (abaWhatsApp) abaWhatsApp.close();
        mostrarAvisoCarrinho(erro.message || 'Não foi possível abrir o WhatsApp da loja.', 'error');
    } finally {
        if (botao?.isConnected) {
            botao.disabled = false;
            botao.textContent = textoOriginal;
        }
    }
}

window.onload = () => {
    carregarCarrinho();
    document.getElementById('form-dados-comprador')?.addEventListener('submit', enviarPedidoCarrinho);
    document.getElementById('cancelar-pedido')?.addEventListener('click', () => document.getElementById('modal-dados-comprador')?.close());
};
