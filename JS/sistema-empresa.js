// ==========================================
// CONFIGURAÇÕES GERAIS E ESTADO
// ==========================================
const API_URL = 'https://pe-abruta-3-0.onrender.com/api';

function apiFetch(url, options = {}) {
    const headers = {
        ...(options.headers || {}),
    };
    return fetch(url, { ...options, headers });
}

function apiHeaders(extra = {}) {
    return {
        ...extra
    };
}
let usuarioLoja = null;
let token = null;
let carregandoPedidosWhatsAppLoja = false;

// ==========================================
// INICIALIZAÇÃO DO PERFIL DA EMPRESA
// ==========================================
window.onload = function() {
    if (!validarSessaoLocal()) return;
    document.getElementById('headerLojaNome').textContent = (usuarioLoja.nome || "Lojista").toUpperCase();
    adicionarLinkPainelAdmin();
    preencherFormularioPerfil();
    if (usuarioLoja.tipo === 'loja') {
        carregarPedidosWhatsAppLoja();
        document.getElementById('btnAtualizarPedidosLoja')?.addEventListener('click', carregarPedidosWhatsAppLoja);
        document.getElementById('listaPedidosLoja')?.addEventListener('click', tratarAcaoPedidoWhatsAppLoja);
        window.setInterval(carregarPedidosWhatsAppLoja, 30000);
        window.addEventListener('focus', carregarPedidosWhatsAppLoja);
    } else {
        const secaoPedidos = document.getElementById('pedidos-whatsapp');
        if (secaoPedidos) secaoPedidos.hidden = true;
        document.getElementById('linkPedidosLoja')?.remove();
        document.getElementById('linkPedidosLojaTopo')?.remove();
    }
};

function adicionarLinkPainelAdmin() {
    const emailAdmin = String(usuarioLoja?.email || '').trim().toLowerCase();
    if (emailAdmin !== 'cayofelipe1506@gmail.com' || usuarioLoja?.isAdmin !== true) return;

    const sidebar = document.querySelector('.sidebar');
    if (!sidebar || document.getElementById('link-painel-admin')) return;

    const link = document.createElement('a');
    link.id = 'link-painel-admin';
    link.href = 'admin-pb-secret.html';
    link.className = 'nav-btn';
    link.innerHTML = '<i class="fas fa-shield-alt" aria-hidden="true"></i> Painel Admin';
    link.style.cssText = 'display:flex;align-items:center;gap:10px;margin-top:14px;padding:13px 16px;border:1px solid rgba(255,91,47,.7);border-radius:10px;background:linear-gradient(120deg,rgba(255,91,47,.24),rgba(255,145,0,.12));color:#fff;font-weight:800;text-decoration:none;box-shadow:0 0 18px rgba(255,91,47,.18);';
    sidebar.insertBefore(link, sidebar.querySelector('.btn-logout'));
}

function validarSessaoLocal() {
    const userStr = sessionStorage.getItem('usuario');
    let parsed = {};
    try {
        parsed = userStr ? JSON.parse(userStr) : {};
    } catch (erro) {
        console.warn('Dados locais da sessão inválidos; será necessário entrar novamente.');
    }

    usuarioLoja = parsed.user || parsed;
    token = sessionStorage.getItem('token') || parsed.token || parsed.user?.token || null;
    if (!token) {
        redirecionarParaLogin();
        return false;
    }

    if (usuarioLoja.tipo !== 'loja' && usuarioLoja.tipo !== 'admin' && usuarioLoja.isAdmin !== true) {
        alert("Acesso Negado: Área exclusiva para vendedores.");
        window.location.href = "feed.html";
        return false;
    }
    return true;
}

function redirecionarParaLogin() {
    window.location.href = "login-empresa.html";
}

function logout() {
    sessionStorage.clear();
    redirecionarParaLogin();
}

function iniciarNovoProduto() {
    window.location.href = 'painel-lojista.html';
}

// ==========================================
// 2. MÓDULO: PERFIL CORPORATIVO (INTEGRADO)
// ==========================================
function preencherFormularioPerfil() {
    document.getElementById('perfNome').value = usuarioLoja.nome || '';
    document.getElementById('perfEmail').value = usuarioLoja.email || '';
    document.getElementById('perfCnpj').value = usuarioLoja.cpf || 'Não informado'; 
    document.getElementById('perfBio').value = usuarioLoja.bio || '';
    document.getElementById('perfLogo').value = usuarioLoja.fotoPerfil || '';
    document.getElementById('perfWhats').value = usuarioLoja.telefone || '';
    const campoChavePix = document.getElementById('perfChavePix');
    campoChavePix.value = usuarioLoja.chavePix || '';
    const campoWhatsApp = document.getElementById('perfWhats');
    campoWhatsApp.required = usuarioLoja.tipo === 'loja';
    campoWhatsApp.value = usuarioLoja.telefone || '';

    const cartaoFrete = document.querySelector('.frete-config-loja');
    if (cartaoFrete) cartaoFrete.style.display = usuarioLoja.tipo === 'loja' ? '' : 'none';
    const configuracaoFrete = usuarioLoja.freteLoja || {};
    document.getElementById('freteCepOrigem').value = configuracaoFrete.cepOrigem || '';
    const tarifas = configuracaoFrete.tarifasCentavos || {};
    const preencherTarifa = (id, centavos) => {
        const valor = String(centavos ?? '');
        if (!/^\d+$/.test(valor)) {
            document.getElementById(id).value = '';
            return;
        }
        const numero = BigInt(valor);
        document.getElementById(id).value = `${numero / 100n}.${String(numero % 100n).padStart(2, '0')}`;
    };
    preencherTarifa('freteMesmaCidade', tarifas.mesmaCidade);
    preencherTarifa('freteMesmoEstado', tarifas.mesmoEstado);
    preencherTarifa('freteMesmaRegiao', tarifas.mesmaRegiao);
    preencherTarifa('freteOutrasRegioes', tarifas.outrasRegioes);
}

async function atualizarPerfilAPI(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSalvarPerfil');
    const valoresFrete = {
        cepOrigem: document.getElementById('freteCepOrigem').value.trim(),
        tarifas: {
            mesmaCidade: document.getElementById('freteMesmaCidade').value.trim(),
            mesmoEstado: document.getElementById('freteMesmoEstado').value.trim(),
            mesmaRegiao: document.getElementById('freteMesmaRegiao').value.trim(),
            outrasRegioes: document.getElementById('freteOutrasRegioes').value.trim()
        }
    };
    const valoresTarifas = Object.values(valoresFrete.tarifas);
    const deveSalvarFrete = Boolean(valoresFrete.cepOrigem || valoresTarifas.some(Boolean));
    if (deveSalvarFrete) {
        const cepNormalizado = valoresFrete.cepOrigem.replace(/\D/g, '');
        if (cepNormalizado.length !== 8 || valoresTarifas.some((valor) => valor === '' || !/^\d+(?:[.,]\d{1,2})?$/.test(valor))) {
            showToast('Informe o CEP de origem e as quatro tarifas regionais. Use R$ 0,00 para uma região sem cobrança.', 'error');
            return;
        }
        valoresFrete.cepOrigem = cepNormalizado;
    }
    const payload = {
        email: usuarioLoja.email, 
        novoNome: document.getElementById('perfNome').value,
        bio: document.getElementById('perfBio').value,
        fotoPerfil: document.getElementById('perfLogo').value,
        chavePix: document.getElementById('perfChavePix').value.trim(),
        telefone: document.getElementById('perfWhats').value.replace(/\D/g, '')
    };
    if (usuarioLoja.tipo === 'loja' && (payload.telefone.length < 10 || payload.telefone.length > 13)) {
        showToast('Informe um WhatsApp válido com DDD para receber pedidos.', 'error');
        return;
    }
    if (deveSalvarFrete && usuarioLoja.tipo === 'loja') payload.freteLoja = valoresFrete;

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> PROCESSANDO...';

    try {
        const res = await apiFetch(`${API_URL}/loja/atualizar-completo`, {
            method: 'PUT',
            headers: apiHeaders({ 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }),
            body: JSON.stringify(payload)
        });
        const dadosResposta = await res.json().catch(() => ({}));

        if(res.ok) {
            usuarioLoja.nome = payload.novoNome;
            usuarioLoja.bio = payload.bio;
            usuarioLoja.fotoPerfil = payload.fotoPerfil;
            usuarioLoja.chavePix = payload.chavePix;
            usuarioLoja.telefone = payload.telefone;
            if (dadosResposta.user?.freteLoja) usuarioLoja.freteLoja = dadosResposta.user.freteLoja;
            
            sessionStorage.setItem('usuario', JSON.stringify({ token: token, user: usuarioLoja }));
            
            let userLogadoRaw = sessionStorage.getItem('usuarioLogado');
            if (userLogadoRaw) {
                try {
                    let obj = JSON.parse(userLogadoRaw);
                    obj.nome = payload.novoNome;
                    if (obj.name) obj.name = payload.novoNome;
                    obj.chavePix = payload.chavePix;
                    obj.telefone = payload.telefone;
                    sessionStorage.setItem('usuarioLogado', JSON.stringify(obj));
                } catch(err) {}
            }

            sessionStorage.setItem('usuarioNome', payload.novoNome);
            document.getElementById('headerLojaNome').textContent = payload.novoNome.toUpperCase();
            showToast("Perfil atualizado com sucesso. Faça login novamente se houver falhas.", "success");
        } else {
            showToast(dadosResposta.error || "Erro ao atualizar dados", "error");
        }
    } catch (err) {
        showToast("Erro de conexão ao atualizar perfil.", "error");
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-save"></i> SALVAR ALTERAÇÕES';
    }
}

function escaparHTMLLoja(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (caractere) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[caractere]);
}

function formatarValorLoja(valor) {
    const numero = Number(valor);
    return (Number.isFinite(numero) ? numero : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function normalizarWhatsAppPedido(valor) {
    let numero = String(valor || '').replace(/\D/g, '').replace(/^0+/, '');
    if (numero && !numero.startsWith('55')) numero = `55${numero}`;
    return /^55\d{10,11}$/.test(numero) ? numero : '';
}

function renderizarPedidosWhatsAppLoja(pedidos) {
    const lista = document.getElementById('listaPedidosLoja');
    if (!lista) return;
    if (!pedidos.length) {
        lista.innerHTML = '<p style="padding:18px;border:1px dashed #444;border-radius:8px;color:var(--text-dim);">Nenhum pedido via WhatsApp foi registrado para sua loja.</p>';
        return;
    }

    lista.innerHTML = pedidos.map((pedido) => {
        const idCompleto = String(pedido._id || '');
        const idCurto = escaparHTML(idCompleto.slice(-8).toUpperCase());
        const status = String(pedido.statusCompra || 'Iniciado no WhatsApp');
        const linhas = Array.isArray(pedido.itensPedido) && pedido.itensPedido.length
            ? pedido.itensPedido.map((item) => `<li>${escaparHTML(item.nomeProduto || 'Produto')}${item.opcaoSelecionada ? ` (${escaparHTML(item.opcaoSelecionada)})` : ''} — ${Number(item.quantidade || 1)} un. — ${escaparHTML(formatarValorLoja(item.subtotal))}</li>`).join('')
            : `<li>${escaparHTML(pedido.nomeProduto || 'Produto')} — ${Number(pedido.quantidade || 1)} un.</li>`;
        const data = pedido.dataCompra ? new Date(pedido.dataCompra).toLocaleString('pt-BR') : 'Data não informada';
        const whatsappCliente = normalizarWhatsAppPedido(pedido.whatsappCliente);
        const acoes = status === 'Iniciado no WhatsApp'
            ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
                <button type="button" class="acao-pedido-whatsapp" data-id="${escaparHTML(idCompleto)}" data-acao="confirmar" style="padding:10px 14px;border:0;border-radius:6px;background:#168b55;color:#fff;font-weight:800;cursor:pointer;">Confirmar venda</button>
                <button type="button" class="acao-pedido-whatsapp" data-id="${escaparHTML(idCompleto)}" data-acao="cancelar" style="padding:10px 14px;border:1px solid #9b3939;border-radius:6px;background:#311919;color:#ffb3b3;font-weight:700;cursor:pointer;">Cancelar venda</button>
            </div>`
            : `<strong style="display:inline-block;margin-top:12px;color:${status === 'Compra Confirmada' ? '#65e09a' : '#ff9b83'};">${escaparHTML(status)}</strong>`;

        return `<article style="margin-top:14px;padding:16px;border:1px solid #343434;border-radius:9px;background:#151515;color:#eee;">
            <header style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid #292929;padding-bottom:10px;">
                <strong style="color:#ff7a42;">PEDIDO #${idCurto}</strong><span style="color:#aaa;font-size:13px;">${escaparHTML(data)}</span>
            </header>
            <p style="margin:12px 0 6px;"><strong>Cliente:</strong> ${escaparHTML(pedido.nomeCliente || '')}</p>
            <p style="margin:6px 0;color:#aaa;"><strong>WhatsApp:</strong> ${escaparHTML(pedido.whatsappCliente || '')}</p>
            ${whatsappCliente ? `<a href="https://wa.me/${escaparHTML(whatsappCliente)}?text=${encodeURIComponent(`Olá ${pedido.nomeCliente || ''}! Estou entrando em contato pela Peça Bruta sobre seu pedido #${idCompleto}.`)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;color:#58d98a;font-weight:800;">Abrir conversa no WhatsApp</a>` : ''}
            <ul style="margin:8px 0;padding-left:22px;line-height:1.7;">${linhas}</ul>
            <strong>Total dos produtos: ${escaparHTML(formatarValorLoja(pedido.valorTotal))}</strong>
            <p style="margin:8px 0 0;color:#aaa;font-size:13px;">Status: ${escaparHTML(status)}</p>
            ${acoes}
        </article>`;
    }).join('');
}

async function carregarPedidosWhatsAppLoja() {
    const status = document.getElementById('statusPedidosLoja');
    const botao = document.getElementById('btnAtualizarPedidosLoja');
    if (!status || !token || carregandoPedidosWhatsAppLoja) return;
    carregandoPedidosWhatsAppLoja = true;
    if (botao) botao.disabled = true;
    status.textContent = 'Carregando pedidos recebidos…';
    try {
        const resposta = await apiFetch(`${API_URL}/meus-pedidos`, {
            headers: apiHeaders({ Authorization: `Bearer ${token}` })
        });
        const dados = await resposta.json().catch(() => []);
        if (!resposta.ok) throw new Error(Array.isArray(dados) ? 'Não foi possível carregar os pedidos.' : (dados.error || 'Não foi possível carregar os pedidos.'));
        const idLoja = String(usuarioLoja._id || usuarioLoja.id || '');
        const nomeLoja = String(usuarioLoja.nome || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const pedidosDaLoja = (Array.isArray(dados) ? dados : []).filter((pedido) =>
            pedido.tipoPedido === 'whatsapp' && (
                (idLoja && String(pedido.idLoja || '') === idLoja)
                || (!idLoja && String(pedido.lojaDona || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === nomeLoja)
            )
        );
        renderizarPedidosWhatsAppLoja(pedidosDaLoja);
        status.textContent = `${pedidosDaLoja.length} pedido(s) via WhatsApp da sua loja.`;
    } catch (erro) {
        status.textContent = erro.message || 'Falha ao consultar pedidos.';
    } finally {
        if (botao) botao.disabled = false;
        carregandoPedidosWhatsAppLoja = false;
    }
}

async function tratarAcaoPedidoWhatsAppLoja(evento) {
    const botao = evento.target.closest('.acao-pedido-whatsapp');
    if (!botao) return;
    const botaoTexto = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    try {
        const resposta = await apiFetch(`${API_URL}/pedidos/${encodeURIComponent(botao.dataset.id)}/confirmacao-whatsapp`, {
            method: 'PUT',
            headers: apiHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
            body: JSON.stringify({ acao: botao.dataset.acao })
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) throw new Error(dados.error || 'Não foi possível atualizar o pedido.');
        showToast(botao.dataset.acao === 'confirmar' ? 'Venda confirmada e registrada no painel de pedidos.' : 'Pedido cancelado.', 'success');
        await carregarPedidosWhatsAppLoja();
    } catch (erro) {
        showToast(erro.message || 'Falha ao atualizar o pedido.', 'error');
        botao.disabled = false;
        botao.textContent = botaoTexto;
    }
}

// --- SISTEMA DE TOAST NOTIFICATIONS ---
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? 'fa-check-circle' : (type === 'error' ? 'fa-exclamation-circle' : 'fa-info-circle');
    
    toast.innerHTML = `<i class="fas ${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.5s ease forwards';
        setTimeout(() => toast.remove(), 500);
    }, 5000); // Aumentado para 5 segundos para o lojista ter tempo de ler a nova venda
}

