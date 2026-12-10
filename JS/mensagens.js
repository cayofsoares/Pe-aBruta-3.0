const API_URL = 'https://pe-abruta-3-0.onrender.com/api';
function apiFetch(url, options = {}) {
    const headers = {
        ...(options.headers || {}),
    };
    return fetch(url, { ...options, headers });
}

function obterTokenSessao() {
    const tokenDireto = sessionStorage.getItem('token');
    if (tokenDireto) return tokenDireto;
    for (const chave of ['usuario', 'usuarioLogado', 'lojaLogada', 'clienteLogado']) {
        try {
            const usuarioSalvo = JSON.parse(sessionStorage.getItem(chave) || '{}');
            const token = usuarioSalvo.token || usuarioSalvo.user?.token;
            if (token) return token;
        } catch (erro) {
            console.warn('Dados da sessão inválidos.');
        }
    }
    return '';
}

function obterPayloadToken() {
    const token = obterTokenSessao();
    try {
        let segmento = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        segmento += '='.repeat((4 - segmento.length % 4) % 4);
        const decodificado = atob(segmento);
        const textoUtf8 = decodeURIComponent(Array.from(decodificado, caractere => `%${caractere.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
        return JSON.parse(textoUtf8);
    } catch (erro) {
        return null;
    }
}

function headersAutenticados(headersAdicionais = {}) {
    const token = obterTokenSessao();
    return { ...headersAdicionais, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

let arquivosPendentesChat = [];
let timerChatToast = null;

function mostrarChatToast(mensagem, tipo = 'erro') {
    const toast = document.getElementById('chatToast');
    if (!toast) return;
    toast.textContent = mensagem;
    toast.className = `chat-toast visivel ${tipo === 'sucesso' ? 'sucesso' : 'erro'}`;
    clearTimeout(timerChatToast);
    timerChatToast = setTimeout(() => toast.classList.remove('visivel'), 4200);
}
// ==========================================
// CÉREBRO DO INBOX: VERSÃO MESTRE (BLINDADA)
// ==========================================

let contatoAtivo = null;
let meusContatos = [];
let lojasDoSistema = []; 
let parceirosPorId = new Map();

let usuarioAtualNome = "VISITANTE";
let tipoConta = "CLIENTE";

function escaparHTML(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, caractere => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[caractere]);
}

function formatarTextoComLinks(textoDaMensagem) {
    const textoSeguro = escaparHTML(textoDaMensagem);
    return textoSeguro.replace(/(https?:\/\/[^\s]+)/g, url =>
        `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color: var(--primary); text-decoration: underline; word-break: break-all;">${url}</a>`
    );
}

document.addEventListener('click', evento => {
    const linkProduto = evento.target.closest('#chatBox a[target="_blank"]');
    if (!linkProduto) return;

    let urlProduto;
    try {
        urlProduto = new URL(linkProduto.href, window.location.href);
    } catch (erro) {
        return;
    }

    if (urlProduto.origin !== window.location.origin || !/(^|\/)produto\.html$/i.test(urlProduto.pathname)) return;

    const usuarioRaw = sessionStorage.getItem('usuario');
    let usuario = null;
    try {
        usuario = usuarioRaw ? JSON.parse(usuarioRaw) : null;
    } catch (erro) {}

    const token = sessionStorage.getItem('token') || usuario?.token || usuario?.user?.token;
    if (!token || !usuarioRaw) return;

    const bridgeId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const bridgeKey = `pb_auth_bridge:${bridgeId}`;
    try {
        localStorage.setItem(bridgeKey, JSON.stringify({
            token,
            usuario: usuarioRaw,
            expiresAt: Date.now() + 60000
        }));
        urlProduto.searchParams.set('pbAuthBridge', bridgeId);
        linkProduto.href = urlProduto.href;
        window.setTimeout(() => localStorage.removeItem(bridgeKey), 60000);
    } catch (erro) {
        // Se o navegador bloquear o armazenamento temporário, preserve a sessão nesta aba.
        evento.preventDefault();
        window.location.href = urlProduto.href;
    }
});

// 1. IDENTIFICAÇÃO A PROVA DE FALHAS (Impede a tela de congelar)
const lojaRaw = sessionStorage.getItem('usuarioLogado') || sessionStorage.getItem('lojaLogada');
const clienteRaw = sessionStorage.getItem('clienteLogado') || sessionStorage.getItem('usuario');

if (lojaRaw) {
    tipoConta = "LOJA";
    try {
        let obj = JSON.parse(lojaRaw);
        usuarioAtualNome = (obj.razaoSocial || obj.nome || obj.name || "").toUpperCase();
    } catch(e) {
        usuarioAtualNome = lojaRaw.toUpperCase();
    }
} else if (clienteRaw) {
    tipoConta = "CLIENTE";
    try {
        let obj = JSON.parse(clienteRaw);
        usuarioAtualNome = (obj.nome || obj.name || "").toUpperCase();
    } catch(e) {
        usuarioAtualNome = clienteRaw.toUpperCase();
    }
}

if (!usuarioAtualNome || usuarioAtualNome.trim() === "") {
    usuarioAtualNome = "USUARIO_DESCONHECIDO";
}

window.onload = async function() {
    const dadosToken = obterPayloadToken();
    if (!dadosToken) {
        document.getElementById('aviso-login-mensagens').style.display = 'flex';
        return;
    }
    if (dadosToken.nome) usuarioAtualNome = dadosToken.nome.toUpperCase();
    if (String(dadosToken.tipo || '').toLowerCase() === 'loja') tipoConta = 'LOJA';
    else if (String(dadosToken.tipo || '').toLowerCase() === 'cliente') tipoConta = 'CLIENTE';
    const botaoOrcamento = document.getElementById('btnCriarOrcamento');
    if (botaoOrcamento) botaoOrcamento.style.display = tipoConta === 'LOJA' ? 'inline-flex' : 'none';
    document.getElementById('app-container').style.display = 'flex';

    if (tipoConta === "LOJA") {
        document.querySelector('.search-box').style.display = 'none'; 
    } else {
        await carregarParceirosDaAPI();
    }
    await carregarHistoricoDeContatos();

    const urlParams = new URLSearchParams(window.location.search);
    const idLojistaDaUrl = urlParams.get('lojista');
    const lojaDaUrl = (idLojistaDaUrl && parceirosPorId.get(idLojistaDaUrl.toLowerCase())) || urlParams.get('loja');
    const nomeProdutoDaUrl = urlParams.get('produto') || urlParams.get('ref');
    const pedidoIdDaUrl = urlParams.get('pedidoId');
    const mensagemInicial = urlParams.has('msg')
        ? (urlParams.get('msg') || '')
        : (pedidoIdDaUrl
            ? (nomeProdutoDaUrl
                ? `Olá! Gostaria de falar sobre o pedido #${pedidoIdDaUrl} referente ao produto ${nomeProdutoDaUrl}.`
                : `Olá! Gostaria de falar sobre o pedido #${pedidoIdDaUrl}.`)
            : (nomeProdutoDaUrl ? `Olá! Tenho interesse no produto: ${nomeProdutoDaUrl}` : ''));
    if (lojaDaUrl) {
        await abrirChat(lojaDaUrl);
    }
    if (urlParams.has('msg') || nomeProdutoDaUrl || pedidoIdDaUrl) {
        const campoMensagem = document.getElementById('inputMensagem');
        campoMensagem.value = mensagemInicial || '';
        campoMensagem.focus();
    }
};

// ==========================================
// INTEGRAÇÃO COM O BANCO DE DADOS (API)
// ==========================================

async function carregarParceirosDaAPI() {
    try {
        const response = await apiFetch(`${API_URL}/parceiros`);
        if (response.ok) {
            const data = await response.json();
            parceirosPorId.clear();
            lojasDoSistema = (data.lojas || [])
                .map(l => {
                    const nome = l.nome || l.razaoSocial || "";
                    const id = String(l._id || l.id || '').trim();
                    if (id && nome) parceirosPorId.set(id.toLowerCase(), nome);
                    return nome.toUpperCase();
                })
                .filter(nome => nome !== "" && nome !== usuarioAtualNome);
        }
    } catch (erro) { console.error("Erro ao carregar lojas."); }
}

async function carregarHistoricoDeContatos() {
    try {
        const url = `${API_URL}/lista-contatos/${encodeURIComponent(usuarioAtualNome)}`;
        const response = await apiFetch(url, { headers: headersAutenticados() });
        if (response.ok) {
            meusContatos = await response.json();
        }
    } catch (e) { console.error("Erro ao puxar contatos:", e); }
    renderizarListaLateral(meusContatos);
}

async function abrirChat(nomeContato) {
    contatoAtivo = nomeContato;
    
    if (tipoConta === "CLIENTE") document.getElementById('inputBusca').value = "";
    
    if (!meusContatos.includes(contatoAtivo)) {
        meusContatos.push(contatoAtivo);
    }
    renderizarListaLateral(meusContatos); 

    document.getElementById('estadoVazio').style.display = 'none';
    document.getElementById('chatHeader').style.display = 'flex';
    document.getElementById('chatBox').style.display = 'flex';
    document.getElementById('areaDigitacao').style.display = 'flex';

    document.getElementById('chatNomeLoja').innerText = nomeContato;
    document.getElementById('chatAvatar').innerText = nomeContato.charAt(0);

    const chatBox = document.getElementById('chatBox');
    chatBox.innerHTML = '<p style="text-align:center; color:#555; font-size: 12px; margin-top: 20px;">Carregando conversa...</p>';

    try {
        const url = `${API_URL}/mensagens/${encodeURIComponent(usuarioAtualNome)}/${encodeURIComponent(nomeContato)}`;
        const response = await apiFetch(url, { headers: headersAutenticados() });
        if (response.ok) {
            const mensagensDB = await response.json();
            renderizarBaloes(mensagensDB);
        } else {
            chatBox.innerHTML = '<p style="text-align:center; color:#ff4d00; font-size: 12px;">Erro interno do servidor.</p>';
        }
    } catch (erro) {
        chatBox.innerHTML = '<p style="text-align:center; color:#ff4d00; font-size: 12px;">Erro ao carregar mensagens.</p>';
    }
}

function converterArquivoParaBase64(arquivo) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result || '').split(',')[1] || '');
        leitor.onerror = () => reject(new Error(`Não foi possível ler ${arquivo.name}.`));
        leitor.readAsDataURL(arquivo);
    });
}

function atualizarResumoAnexos() {
    const resumo = document.getElementById('arquivosSelecionados');
    if (!resumo) return;
    resumo.textContent = arquivosPendentesChat.length
        ? arquivosPendentesChat.map(arquivo => arquivo.name).join(', ')
        : '';
}

async function enviarMensagem() {
    if (!contatoAtivo) {
        mostrarChatToast('Selecione uma conversa antes de enviar.');
        return;
    }

    const input = document.getElementById('inputMensagem');
    const texto = input.value.trim();
    if (!texto && arquivosPendentesChat.length === 0) return;

    const botaoEnviar = document.getElementById('btnEnviarMensagem');
    botaoEnviar.disabled = true;
    try {
        const anexos = await Promise.all(arquivosPendentesChat.map(async arquivo => ({
            nome: arquivo.name,
            tipo: arquivo.type,
            tamanho: arquivo.size,
            base64: await converterArquivoParaBase64(arquivo)
        })));
        const response = await apiFetch(`${API_URL}/mensagens`, {
            method: 'POST',
            headers: headersAutenticados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                destinatario: contatoAtivo,
                texto,
                tipoMensagem: anexos.length ? 'anexo' : 'texto',
                anexos
            })
        });
        const resultado = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(resultado.error || resultado.erro || 'Não foi possível enviar a mensagem.');

        input.value = '';
        arquivosPendentesChat = [];
        document.getElementById('inputAnexos').value = '';
        atualizarResumoAnexos();
        await abrirChat(contatoAtivo);
        await carregarHistoricoDeContatos();
    } catch (erro) {
        console.error('Erro ao enviar mensagem ou anexo:', erro);
        mostrarChatToast(erro.message || 'Não foi possível enviar a mensagem.');
    } finally {
        botaoEnviar.disabled = false;
    }
}

// ==========================================
// FUNÇÕES VISUAIS DA TELA
// ==========================================

function filtrarParceiros() {
    if (tipoConta === "LOJA") return;

    const termo = document.getElementById('inputBusca').value.toUpperCase().trim();
    if (termo === "") {
        renderizarListaLateral(meusContatos);
        return;
    }

    const resultados = lojasDoSistema.filter(loja => loja.includes(termo));
    renderizarListaLateral(resultados, true);
}

function renderizarListaLateral(lista, isPesquisa = false) {
    const painel = document.getElementById('listaParceiros');
    painel.innerHTML = '';

    if (lista.length === 0) {
        const txt = isPesquisa ? "Nenhuma loja encontrada." : "Nenhuma conversa ativa.";
        painel.innerHTML = `<p style="text-align:center; color:#555; margin-top: 20px; font-size:12px;">${txt}</p>`;
        return;
    }

    lista.forEach(nomeContato => {
        const nomeSeguro = String(nomeContato || 'Contato');
        const item = document.createElement('div');
        item.className = `store-item ${contatoAtivo === nomeSeguro ? 'ativo' : ''}`;
        
        item.onclick = () => {
            if (isPesquisa) document.getElementById('inputBusca').value = ""; 
            abrirChat(nomeSeguro);
        };

        const subtexto = isPesquisa ? "Nova Negociação" : "Toque para abrir";
        const avatar = document.createElement('div');
        avatar.className = 'store-avatar';
        avatar.textContent = nomeSeguro.charAt(0);
        const info = document.createElement('div');
        info.className = 'store-info';
        const titulo = document.createElement('h4');
        titulo.textContent = nomeSeguro;
        const descricao = document.createElement('p');
        descricao.style.color = '#00cc66';
        descricao.textContent = subtexto;
        info.append(titulo, descricao);
        item.append(avatar, info);
        painel.appendChild(item);
    });
}

function construirDataUrlAnexo(anexo) {
    const tiposPermitidos = new Set([
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]);
    const tipo = String(anexo?.tipo || '').toLowerCase();
    const base64 = String(anexo?.base64 || '').replace(/\s/g, '');
    if (!tiposPermitidos.has(tipo) || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || !base64) return '';
    return `data:${tipo};base64,${base64}`;
}

function renderizarAnexosMensagem(anexos) {
    const area = document.createElement('div');
    area.className = 'mensagem-anexos';
    (Array.isArray(anexos) ? anexos : []).forEach(anexo => {
        const dataUrl = construirDataUrlAnexo(anexo);
        if (!dataUrl) return;
        const nome = String(anexo.nome || 'Arquivo anexado');
        if (String(anexo.tipo).startsWith('image/')) {
            const botao = document.createElement('button');
            botao.type = 'button';
            botao.className = 'anexo-imagem-botao';
            botao.dataset.lightboxSrc = dataUrl;
            botao.dataset.lightboxNome = nome;
            botao.setAttribute('aria-label', `Ampliar ${nome}`);
            const imagem = document.createElement('img');
            imagem.src = dataUrl;
            imagem.alt = nome;
            imagem.loading = 'lazy';
            imagem.decoding = 'async';
            botao.appendChild(imagem);
            area.appendChild(botao);
            return;
        }

        const cartao = document.createElement('div');
        cartao.className = 'anexo-arquivo-card';
        const icone = document.createElement('i');
        icone.className = String(anexo.tipo) === 'application/pdf' ? 'fas fa-file-pdf' : 'fas fa-file-alt';
        icone.setAttribute('aria-hidden', 'true');
        const nomeArquivo = document.createElement('span');
        nomeArquivo.className = 'anexo-arquivo-nome';
        nomeArquivo.textContent = nome;
        const acoes = document.createElement('div');
        acoes.className = 'anexo-arquivo-acoes';
        const abrir = document.createElement('a');
        abrir.href = dataUrl;
        abrir.target = '_blank';
        abrir.rel = 'noopener noreferrer';
        abrir.textContent = 'Abrir';
        const baixar = document.createElement('a');
        baixar.href = dataUrl;
        baixar.download = nome;
        baixar.textContent = 'Baixar';
        acoes.append(abrir, baixar);
        cartao.append(icone, nomeArquivo, acoes);
        area.appendChild(cartao);
    });
    return area;
}

function renderizarCartaoOrcamento(msg, tipoBalao) {
    const dados = msg.orcamento || {};
    const cartao = document.createElement('section');
    cartao.className = 'orcamento-card-chat';
    const cabecalho = document.createElement('div');
    cabecalho.className = 'orcamento-card-cabecalho';
    const titulo = document.createElement('strong');
    titulo.textContent = 'Orçamento da loja';
    const status = document.createElement('span');
    const statusNormalizado = String(dados.status || 'enviado').toLowerCase();
    status.className = `orcamento-status ${statusNormalizado}`;
    status.textContent = ({ enviado: 'Aguardando resposta', aprovado: 'Aprovado pelo cliente', recusado: 'Recusado pelo cliente' })[statusNormalizado] || 'Em análise';
    cabecalho.append(titulo, status);

    const descricao = document.createElement('p');
    descricao.className = 'orcamento-descricao';
    descricao.textContent = dados.descricao || msg.texto || '';
    const valor = document.createElement('p');
    valor.className = 'orcamento-valor';
    const valorNumerico = Number(dados.valorTotal);
    valor.textContent = Number.isFinite(valorNumerico)
        ? valorNumerico.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : 'Valor não informado';
    const semTaxa = document.createElement('small');
    semTaxa.className = 'orcamento-sem-taxa';
    semTaxa.textContent = 'Valor total informado pela loja, sem taxa da plataforma. A aprovação registra o aceite no chat, mas não cria pedido nem cobrança automática.';
    cartao.append(cabecalho, descricao, valor, semTaxa);

    if (dados.prazo) {
        const prazo = document.createElement('p');
        prazo.className = 'orcamento-detalhe';
        prazo.textContent = `Prazo: ${dados.prazo}`;
        cartao.appendChild(prazo);
    }
    if (dados.observacoes) {
        const observacoes = document.createElement('p');
        observacoes.className = 'orcamento-detalhe';
        observacoes.textContent = `Observações: ${dados.observacoes}`;
        cartao.appendChild(observacoes);
    }

    if (tipoBalao === 'recebida' && tipoConta === 'CLIENTE' && statusNormalizado === 'enviado') {
        const acoes = document.createElement('div');
        acoes.className = 'orcamento-acoes-chat';
        const aprovar = document.createElement('button');
        aprovar.type = 'button';
        aprovar.className = 'orcamento-aprovar';
        aprovar.dataset.respostaOrcamento = 'aprovar';
        aprovar.dataset.mensagemId = String(msg._id || '');
        aprovar.textContent = 'Aprovar orçamento';
        const recusar = document.createElement('button');
        recusar.type = 'button';
        recusar.className = 'orcamento-recusar';
        recusar.dataset.respostaOrcamento = 'recusar';
        recusar.dataset.mensagemId = String(msg._id || '');
        recusar.textContent = 'Não aceitar';
        const responder = document.createElement('button');
        responder.type = 'button';
        responder.className = 'orcamento-responder';
        responder.dataset.responderChat = 'true';
        responder.textContent = 'Responder no chat';
        acoes.append(aprovar, recusar, responder);
        cartao.appendChild(acoes);
    }
    return cartao;
}

function renderizarBaloes(mensagens) {
    const chatBox = document.getElementById('chatBox');
    chatBox.innerHTML = '';

    const avisoSistema = document.createElement('div');
    avisoSistema.className = 'aviso-expiracao-chat';
    avisoSistema.innerHTML = '<i class="fas fa-clock" aria-hidden="true"></i> As mensagens desta conversa serão apagadas automaticamente após 24 horas.';
    chatBox.appendChild(avisoSistema);

    if (!mensagens.length) {
        const vazio = document.createElement('div');
        vazio.className = 'chat-sem-mensagens';
        vazio.textContent = `Inicie a conversa com ${contatoAtivo}.`;
        chatBox.appendChild(vazio);
        return;
    }

    mensagens.forEach(msg => {
        const tipo = String(msg.remetente || '').toUpperCase() === usuarioAtualNome.toUpperCase() ? 'enviada' : 'recebida';
        const data = new Date(msg.dataEnvio);
        const horaFormatada = Number.isNaN(data.getTime()) ? '' : data.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const balao = document.createElement('article');
        balao.className = `mensagem ${tipo}`;

        if (msg.tipoMensagem === 'orcamento' && msg.orcamento) {
            balao.appendChild(renderizarCartaoOrcamento(msg, tipo));
        } else if (msg.texto && !(msg.tipoMensagem === 'anexo' && msg.texto === 'Arquivo(s) anexado(s).')) {
            const texto = document.createElement('p');
            texto.className = 'mensagem-texto';
            texto.innerHTML = formatarTextoComLinks(msg.texto);
            balao.appendChild(texto);
        }

        if (Array.isArray(msg.anexos) && msg.anexos.length) balao.appendChild(renderizarAnexosMensagem(msg.anexos));
        const hora = document.createElement('span');
        hora.className = 'hora';
        hora.textContent = horaFormatada;
        balao.appendChild(hora);
        chatBox.appendChild(balao);
    });
    chatBox.scrollTop = chatBox.scrollHeight;
}

async function responderOrcamento(botao) {
    botao.disabled = true;
    try {
        const resposta = await apiFetch(`${API_URL}/mensagens/${encodeURIComponent(botao.dataset.mensagemId)}/orcamento-resposta`, {
            method: 'PUT',
            headers: headersAutenticados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ acao: botao.dataset.respostaOrcamento })
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) throw new Error(dados.error || 'Não foi possível registrar sua resposta ao orçamento.');
        await abrirChat(contatoAtivo);
        mostrarChatToast(botao.dataset.respostaOrcamento === 'aprovar' ? 'Orçamento marcado como aprovado.' : 'Orçamento recusado.', 'sucesso');
    } catch (erro) {
        console.error('Erro ao responder ao orçamento:', erro);
        mostrarChatToast(erro.message || 'Não foi possível responder ao orçamento.');
        botao.disabled = false;
    }
}

function verificarEnter(event) {
    if (event.key === 'Enter') enviarMensagem();
}

document.getElementById('btnAnexarArquivo')?.addEventListener('click', () => {
    if (!contatoAtivo) {
        mostrarChatToast('Abra uma conversa antes de anexar arquivos.');
        return;
    }
    document.getElementById('inputAnexos').click();
});

document.getElementById('inputAnexos')?.addEventListener('change', evento => {
    const permitidos = new Set([
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]);
    const selecionados = Array.from(evento.target.files || []);
    let total = 0;
    arquivosPendentesChat = [];
    for (const arquivo of selecionados) {
        const tipo = String(arquivo.type || '').toLowerCase();
        if (!permitidos.has(tipo)) {
            mostrarChatToast(`O formato de “${arquivo.name}” não é permitido.`);
            continue;
        }
        if (arquivo.size <= 0 || arquivo.size > 4 * 1024 * 1024) {
            mostrarChatToast(`“${arquivo.name}” excede o limite de 4 MB ou está vazio.`);
            continue;
        }
        if (arquivosPendentesChat.length >= 5 || total + arquivo.size > 5 * 1024 * 1024) {
            mostrarChatToast('Cada mensagem aceita até 5 arquivos, com total máximo de 5 MB.');
            break;
        }
        arquivosPendentesChat.push(arquivo);
        total += arquivo.size;
    }
    atualizarResumoAnexos();
    evento.target.value = '';
});

document.getElementById('btnCriarOrcamento')?.addEventListener('click', () => {
    if (tipoConta !== 'LOJA' || !contatoAtivo) {
        mostrarChatToast('Abra a conversa com um cliente para criar um orçamento.');
        return;
    }
    const modal = document.getElementById('modalOrcamento');
    modal.hidden = false;
    modal.classList.add('aberto');
    modal.querySelector('[name="descricao"]').focus();
});

document.querySelectorAll('[data-fechar-modal="orcamento"]').forEach(botao => {
    botao.addEventListener('click', () => {
        const modal = document.getElementById('modalOrcamento');
        modal.hidden = true;
        modal.classList.remove('aberto');
    });
});

document.getElementById('modalOrcamento')?.addEventListener('click', evento => {
    if (evento.target.id !== 'modalOrcamento') return;
    evento.currentTarget.hidden = true;
    evento.currentTarget.classList.remove('aberto');
});

document.getElementById('formOrcamento')?.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (!contatoAtivo || tipoConta !== 'LOJA') {
        mostrarChatToast('Selecione a conversa de um cliente para enviar o orçamento.');
        return;
    }
    const formulario = evento.currentTarget;
    const campos = new FormData(formulario);
    const orcamento = {
        descricao: String(campos.get('descricao') || '').trim(),
        valorTotal: Number(campos.get('valorTotal')),
        prazo: String(campos.get('prazo') || '').trim(),
        observacoes: String(campos.get('observacoes') || '').trim()
    };
    if (!orcamento.descricao || !Number.isFinite(orcamento.valorTotal) || orcamento.valorTotal <= 0) {
        mostrarChatToast('Informe a descrição e um valor total válido.');
        return;
    }

    const botao = document.getElementById('btnEnviarOrcamento');
    botao.disabled = true;
    try {
        const response = await apiFetch(`${API_URL}/mensagens`, {
            method: 'POST',
            headers: headersAutenticados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                destinatario: contatoAtivo,
                texto: orcamento.descricao,
                tipoMensagem: 'orcamento',
                orcamento
            })
        });
        const resultado = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(resultado.error || 'Não foi possível enviar o orçamento.');
        formulario.reset();
        const modal = document.getElementById('modalOrcamento');
        modal.hidden = true;
        modal.classList.remove('aberto');
        await abrirChat(contatoAtivo);
        await carregarHistoricoDeContatos();
        mostrarChatToast('Orçamento enviado para o cliente.', 'sucesso');
    } catch (erro) {
        console.error('Erro ao enviar orçamento:', erro);
        mostrarChatToast(erro.message || 'Não foi possível enviar o orçamento.');
    } finally {
        botao.disabled = false;
    }
});

document.getElementById('chatBox')?.addEventListener('click', evento => {
    const imagem = evento.target.closest('[data-lightbox-src]');
    if (imagem) {
        document.getElementById('imagemAmpliadaChat').src = imagem.dataset.lightboxSrc;
        document.getElementById('imagemAmpliadaChat').alt = imagem.dataset.lightboxNome || 'Imagem ampliada';
        document.getElementById('nomeImagemChat').textContent = imagem.dataset.lightboxNome || '';
        const lightbox = document.getElementById('modalImagemChat');
        lightbox.hidden = false;
        lightbox.classList.add('aberto');
        return;
    }

    const botaoResposta = evento.target.closest('[data-resposta-orcamento]');
    if (botaoResposta) {
        responderOrcamento(botaoResposta);
        return;
    }
    if (evento.target.closest('[data-responder-chat]')) {
        const campo = document.getElementById('inputMensagem');
        campo.value = 'Olá! Tenho uma dúvida sobre o orçamento enviado. ';
        campo.focus();
    }
});

document.querySelectorAll('[data-fechar-modal="imagem"]').forEach(botao => {
    botao.addEventListener('click', () => {
        const lightbox = document.getElementById('modalImagemChat');
        lightbox.hidden = true;
        lightbox.classList.remove('aberto');
        document.getElementById('imagemAmpliadaChat').removeAttribute('src');
    });
});

document.getElementById('modalImagemChat')?.addEventListener('click', evento => {
    if (evento.target.id !== 'modalImagemChat') return;
    evento.currentTarget.hidden = true;
    evento.currentTarget.classList.remove('aberto');
    document.getElementById('imagemAmpliadaChat').removeAttribute('src');
});

document.addEventListener('keydown', evento => {
    if (evento.key !== 'Escape') return;
    document.querySelectorAll('.chat-modal-overlay.aberto, .chat-lightbox.aberto').forEach(modal => {
        modal.hidden = true;
        modal.classList.remove('aberto');
    });
    document.getElementById('imagemAmpliadaChat')?.removeAttribute('src');
});
