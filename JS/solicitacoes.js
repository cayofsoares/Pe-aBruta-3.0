const API_URL = 'https://pe-abruta-3-0.onrender.com/api';
let categoriasDoBanco = [];
let temporizadorToastSolicitacao = null;

function apiFetch(url, options = {}) {
    return fetch(url, { ...options, headers: { ...(options.headers || {}) } });
}

function mostrarAvisoSolicitacao(mensagem, tipo = 'info') {
    let aviso = document.getElementById('aviso-solicitacao');
    if (!aviso) {
        aviso = document.createElement('div');
        aviso.id = 'aviso-solicitacao';
        aviso.className = 'aviso-solicitacao';
        aviso.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
        document.body.appendChild(aviso);
    }
    aviso.classList.toggle('erro', tipo === 'error');
    aviso.textContent = mensagem;
    clearTimeout(temporizadorToastSolicitacao);
    temporizadorToastSolicitacao = setTimeout(() => aviso.remove(), 4800);
}

function normalizarDigitosTelefone(valor) {
    let digitos = String(valor || '').replace(/\D/g, '');
    if (digitos.startsWith('55') && digitos.length >= 12) digitos = digitos.slice(2);
    return digitos.slice(0, 11);
}

function formatarWhatsApp(valor) {
    const digitos = normalizarDigitosTelefone(valor);
    if (digitos.length <= 2) return digitos ? `(${digitos}` : '';
    const ddd = digitos.slice(0, 2);
    const numero = digitos.slice(2);
    if (numero.length <= 4) return `(${ddd}) ${numero}`;
    if (numero.length <= 8) return `(${ddd}) ${numero.slice(0, 4)}-${numero.slice(4)}`;
    return `(${ddd}) ${numero.slice(0, 5)}-${numero.slice(5, 9)}`;
}

function mascaraCEP(input) {
    if (!input) return '';
    const digitos = String(input.value || '').replace(/\D/g, '').slice(0, 8);
    input.value = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
    return digitos;
}

async function buscarCEP(valor) {
    const cep = String(valor || '').replace(/\D/g, '');
    if (!cep) return;
    if (!/^\d{8}$/.test(cep)) {
        mostrarAvisoSolicitacao('O CEP precisa ter 8 números. Você também pode preencher cidade e UF manualmente.', 'error');
        return;
    }

    const campoRua = document.getElementById('ruaCliente');
    const campoCidade = document.getElementById('cidadeCliente');
    const campoUF = document.getElementById('ufCliente');
    try {
        const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
        const dados = await resposta.json();
        if (!resposta.ok || dados.erro) throw new Error('CEP não encontrado.');
        if (campoRua && dados.logradouro) campoRua.value = [dados.logradouro, dados.bairro].filter(Boolean).join(', ');
        if (campoCidade) campoCidade.value = dados.localidade || '';
        if (campoUF) campoUF.value = String(dados.uf || '').toUpperCase();
        [campoRua, campoCidade, campoUF].filter(Boolean).forEach(atualizarEstadoCampo);
    } catch (erro) {
        mostrarAvisoSolicitacao('Não encontramos esse CEP. Confira os números ou informe sua cidade e UF manualmente.', 'error');
    }
}

function atualizarEstadoCampo(campo) {
    if (!campo) return;
    campo.classList.toggle('campo-preenchido', Boolean(String(campo.value || '').trim()));
}

function atualizarDicaCategoria() {
    const select = document.getElementById('categoriaVeiculo');
    const dica = document.getElementById('dicaCategoria');
    if (!select || !dica) return;
    const categoria = categoriasDoBanco.find((item) => item.nome === select.value);
    dica.textContent = categoria?.descricao ? `Dica: ${categoria.descricao}` : '';
    atualizarEstadoCampo(select);
}

async function carregarCategoriasDoBanco() {
    const select = document.getElementById('categoriaVeiculo');
    if (!select) return;
    select.replaceChildren(new Option('Carregando categorias…', ''));
    try {
        const resposta = await apiFetch(`${API_URL}/categorias`);
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || !Array.isArray(dados.categorias)) {
            throw new Error(dados.error || `Falha ao carregar categorias (HTTP ${resposta.status}).`);
        }
        categoriasDoBanco = dados.categorias.filter((categoria) => categoria?.nome);
        const opcoes = categoriasDoBanco.map((categoria) => new Option(categoria.nome, categoria.nome));
        select.replaceChildren(new Option('Selecione uma categoria', ''), ...opcoes);
    } catch (erro) {
        select.replaceChildren(new Option('Categorias indisponíveis — tente recarregar', ''));
        console.warn('Não foi possível carregar as categorias:', erro.message);
    }
}

function lerArquivoComoBase64(arquivo) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve({ nome: arquivo.name, tipo: arquivo.type, base64: leitor.result });
        leitor.onerror = () => reject(new Error(`Não foi possível ler o arquivo ${arquivo.name}.`));
        leitor.readAsDataURL(arquivo);
    });
}

function mostrarNomesArquivos(input) {
    const status = document.getElementById('file-names');
    const zona = input?.closest('.upload-zone');
    if (!input || !status) return;
    const arquivos = Array.from(input.files || []);
    if (!arquivos.length) {
        status.textContent = 'Nenhum arquivo anexado.';
        zona?.classList.remove('tem-arquivos');
        return;
    }
    status.textContent = `${arquivos.length} arquivo(s): ${arquivos.map((arquivo) => arquivo.name).join(', ')}`;
    zona?.classList.add('tem-arquivos');
}

async function enviarSolicitacao(evento) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const botao = form.querySelector('[type="submit"]');
    const campoNome = document.getElementById('nomeSolicitante');
    const campoWhatsApp = document.getElementById('whatsappSolicitante');
    const campoCategoria = document.getElementById('categoriaVeiculo');
    const campoPeca = document.getElementById('tituloSolicitacao');
    const campoDescricao = document.getElementById('descricaoSolicitacao');
    const campoCEP = document.getElementById('cepCliente');
    const campoCidade = document.getElementById('cidadeCliente');
    const campoUF = document.getElementById('ufCliente');
    const campoRua = document.getElementById('ruaCliente');
    const campoReferencia = document.getElementById('referenciaCliente');
    const campoArquivos = document.getElementById('midiaSolicitacao');

    if (!form.reportValidity()) return;
    if (!campoNome || !campoWhatsApp || !campoCategoria || !campoPeca || !campoDescricao || !campoCidade || !campoUF) {
        mostrarAvisoSolicitacao('O formulário não carregou por completo. Atualize a página e tente novamente.', 'error');
        return;
    }
    if (normalizarDigitosTelefone(campoWhatsApp.value).length < 10) {
        campoWhatsApp.focus();
        mostrarAvisoSolicitacao('Informe um WhatsApp com DDD e número válidos.', 'error');
        return;
    }

    const arquivos = Array.from(campoArquivos?.files || []);
    const tamanhoTotal = arquivos.reduce((total, arquivo) => total + arquivo.size, 0);
    if (arquivos.length > 5 || arquivos.some((arquivo) => arquivo.size > 6 * 1024 * 1024) || tamanhoTotal > 20 * 1024 * 1024) {
        mostrarAvisoSolicitacao('Anexe até 5 arquivos, com no máximo 6 MB cada e 20 MB no total.', 'error');
        return;
    }

    const textoOriginal = botao?.textContent || 'ENVIAR PEDIDO PARA AS LOJAS';
    if (botao) {
        botao.disabled = true;
        botao.textContent = 'ENVIANDO SEU PEDIDO…';
    }

    try {
        const arquivosBase64 = await Promise.all(arquivos.map(lerArquivoComoBase64));
        const payload = {
            nome: campoNome.value.trim(),
            whatsapp: normalizarDigitosTelefone(campoWhatsApp.value),
            peca: campoPeca.value.trim(),
            categoria: campoCategoria.value,
            descricao: campoDescricao.value.trim(),
            cep: campoCEP?.value.trim() || '',
            cidade: campoCidade.value.trim(),
            uf: campoUF.value.trim().toUpperCase(),
            rua: campoRua?.value.trim() || '',
            referencia: campoReferencia?.value.trim() || '',
            arquivos: arquivosBase64
        };
        const resposta = await apiFetch(`${API_URL}/solicitacoes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) throw new Error(dados.error || 'Não foi possível enviar seu pedido.');

        form.reset();
        form.querySelectorAll('.campo-preenchido').forEach((campo) => campo.classList.remove('campo-preenchido'));
        const statusArquivos = document.getElementById('file-names');
        if (statusArquivos) statusArquivos.textContent = 'Nenhum arquivo anexado.';
        document.querySelector('.upload-zone')?.classList.remove('tem-arquivos');
        const dica = document.getElementById('dicaCategoria');
        if (dica) dica.textContent = '';
        const sucesso = document.getElementById('alertaSucesso');
        if (sucesso) {
            sucesso.classList.add('mostrar');
            setTimeout(() => sucesso.classList.remove('mostrar'), 5200);
        } else {
            mostrarAvisoSolicitacao('Pedido enviado às lojas. Elas poderão chamar você pelo WhatsApp.');
        }
    } catch (erro) {
        console.warn('Não foi possível concluir o envio da solicitação:', erro.message);
        mostrarAvisoSolicitacao(erro.message || 'Não foi possível enviar seu pedido.', 'error');
    } finally {
        if (botao?.isConnected) {
            botao.disabled = false;
            botao.textContent = textoOriginal;
        }
    }
}

function inicializarFormularioSolicitacao() {
    const form = document.getElementById('formSolicitacao');
    if (!form) return;
    const telefone = document.getElementById('whatsappSolicitante');
    const cep = document.getElementById('cepCliente');
    const selectCategoria = document.getElementById('categoriaVeiculo');

    form.addEventListener('submit', enviarSolicitacao);
    form.querySelectorAll('input:not([type="file"]), select, textarea').forEach((campo) => {
        atualizarEstadoCampo(campo);
        campo.addEventListener('input', () => atualizarEstadoCampo(campo));
        campo.addEventListener('change', () => atualizarEstadoCampo(campo));
    });
    telefone?.addEventListener('input', () => {
        const posicaoAnterior = telefone.selectionStart;
        telefone.value = formatarWhatsApp(telefone.value);
        atualizarEstadoCampo(telefone);
        if (posicaoAnterior !== null) telefone.setSelectionRange(telefone.value.length, telefone.value.length);
    });
    cep?.addEventListener('input', () => mascaraCEP(cep));
    cep?.addEventListener('blur', () => void buscarCEP(cep.value));
    selectCategoria?.addEventListener('change', atualizarDicaCategoria);
    document.getElementById('midiaSolicitacao')?.addEventListener('change', (evento) => mostrarNomesArquivos(evento.currentTarget));

    void carregarCategoriasDoBanco();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarFormularioSolicitacao, { once: true });
} else {
    inicializarFormularioSolicitacao();
}
