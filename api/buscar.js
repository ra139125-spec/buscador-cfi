/**
 * api/buscar.js — Função Serverless na Vercel (Capital Farm Insights)
 *
 * Integração corrigida com a API oficial do Catálogo BNDES CFI:
 * - Endpoint: https://gateway.apis.bndes.gov.br/catalogoCFI/web/itemfinanciavel/buscar
 * - Parâmetros: keyword, inicio, quantidade, exibeAgrupamentos
 * - Cabeçalhos: Origin e Referer de https://ws.bndes.gov.br (anti-bloqueio WAF)
 * - Plano B automático: Portal de Dados Abertos do BNDES (sem token)
 */

const CFI_BUSCA_URL =
  'https://gateway.apis.bndes.gov.br/catalogoCFI/web/itemfinanciavel/buscar';
const DADOS_ABERTOS_RESOURCE_ID = '7c1cc25f-f6a8-45c6-8c21-7377fdbcd167';

/**
 * Extrai texto com segurança mesmo quando o BNDES retorna um objeto aninhado
 * (ex.: { nome: "..." }, { descricao: "..." } ou { numero: "..." }).
 */
function extrairTexto(valor, fallback = '') {
  if (valor === null || valor === undefined) return fallback;
  if (typeof valor === 'string' || typeof valor === 'number') {
    const str = String(valor).trim();
    return str || fallback;
  }
  if (typeof valor === 'object') {
    const candidato =
      valor.nome ||
      valor.razaoSocial ||
      valor.descricao ||
      valor.numero ||
      valor.codigo ||
      valor.texto;
    if (candidato) return String(candidato).trim();
  }
  return fallback;
}

/**
 * Normaliza qualquer item vindo da API do BNDES CFI ou dos Dados Abertos
 * para o formato exato esperado pelo front-end (index.html).
 */
function normalizarItem(raw) {
  const codigoFiname = extrairTexto(
    raw.codigoFiname ??
      raw.codigo_finame ??
      raw.codigoCfi ??
      raw.codigo_cfi ??
      raw.codigo,
    '-'
  );

  const numeroNcm = extrairTexto(
    raw.numeroNcm ??
      raw.numero_ncm ??
      raw.codigoNcm ??
      raw.codigo_ncm ??
      raw.ncm,
    '-'
  );

  const nomeItem = extrairTexto(
    raw.nomeItem ??
      raw.nome_item ??
      raw.nomeComercial ??
      raw.descricaoItem ??
      raw.descricao_item ??
      raw.nome,
    'Equipamento BNDES CFI'
  );

  const modeloItem = extrairTexto(
    raw.modeloItem ?? raw.modelo_item ?? raw.modelo,
    ''
  );

  const fabricante = extrairTexto(
    raw.nomeFabricante ??
      raw.nome_fabricante ??
      raw.razaoSocialFabricante ??
      raw.razao_social ??
      raw.fabricante,
    'Fabricante não informado'
  );

  const posicaoCadastral = extrairTexto(
    raw.posicaoCadastral ??
      raw.posicao_cadastral ??
      raw.situacaoItem ??
      raw.situacao_item ??
      raw.situacao,
    'Financiável'
  );

  const categoria = extrairTexto(
    raw.categoria ??
      raw.nomeCategoria ??
      raw.familia ??
      raw.grupo ??
      raw.segmento,
    'Catálogo CFI'
  );

  const descricaoBase = extrairTexto(
    raw.descricao ??
      raw.especificacao ??
      raw.descricaoTecnica ??
      raw.descricao_tecnica,
    ''
  );

  const descricao =
    descricaoBase || (modeloItem ? `${nomeItem} — Modelo: ${modeloItem}` : nomeItem);

  const urlFoto =
    raw.urlFoto ||
    raw.url_foto ||
    (raw.possuiImagem !== false && codigoFiname !== '-'
      ? `https://gateway.apis.bndes.gov.br/catalogoCFI/web/itemfinanciavel/${encodeURIComponent(codigoFiname)}/foto`
      : null);

  return {
    codigoFiname,
    numeroNcm,
    nomeItem,
    modeloItem,
    fabricante,
    posicaoCadastral,
    categoria,
    descricao,
    possuiImagem: raw.possuiImagem !== false,
    urlFoto
  };
}

/**
 * Consulta a API oficial do Catálogo BNDES CFI usando a URL e os cabeçalhos
 * reais do portal ws.bndes.gov.br.
 */
async function buscarNaApiCfi(termo, inicio = 0, quantidade = 48) {
  const baseUrl = process.env.BNDES_API_URL || CFI_BUSCA_URL;
  const params = new URLSearchParams({
    keyword: termo,
    inicio: String(inicio),
    quantidade: String(quantidade),
    exibeAgrupamentos: 'true'
  });

  const url = `${baseUrl}?${params.toString()}`;

  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    Origin: 'https://ws.bndes.gov.br',
    Referer: 'https://ws.bndes.gov.br/',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site'
  };

  if (process.env.BNDES_API_TOKEN) {
    headers.Authorization = `Bearer ${process.env.BNDES_API_TOKEN}`;
  }

  const resp = await fetch(url, { method: 'GET', headers });
  if (!resp.ok) {
    throw new Error(`API BNDES CFI retornou HTTP ${resp.status}`);
  }

  const json = await resp.json();

  // Identifica a lista de itens independentemente da chave de agrupamento usada pelo gateway
  const listaBruta = Array.isArray(json)
    ? json
    : json.itens ||
      json.itensFinanciaveis ||
      json.content ||
      json.items ||
      json.resultados ||
      json.dados ||
      json.records ||
      [];

  return {
    total: json.total || json.totalElements || listaBruta.length,
    items: listaBruta.map(normalizarItem)
  };
}

/**
 * Fallback automático: Portal de Dados Abertos do BNDES (não sofre bloqueio WAF).
 */
async function buscarNosDadosAbertos(termo, quantidade = 48) {
  const params = new URLSearchParams({
    resource_id: DADOS_ABERTOS_RESOURCE_ID,
    q: termo,
    limit: String(quantidade)
  });

  const url = `https://dadosabertos.bndes.gov.br/api/3/action/datastore_search?${params.toString()}`;

  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'CapitalFarmInsights/1.0'
    }
  });

  if (!resp.ok) {
    throw new Error(`Dados Abertos BNDES retornou HTTP ${resp.status}`);
  }

  const json = await resp.json();
  if (!json.success || !json.result || !Array.isArray(json.result.records)) {
    throw new Error('Formato inesperado na API de Dados Abertos do BNDES');
  }

  return {
    total: json.result.total || json.result.records.length,
    items: json.result.records.map(normalizarItem)
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const termo = String(req.query.q || req.query.keyword || '').trim();
  const inicio = Math.max(0, parseInt(req.query.inicio, 10) || 0);
  const quantidade = Math.min(100, Math.max(1, parseInt(req.query.quantidade, 10) || 48));

  if (!termo) {
    return res.status(200).json({ fonte: 'vazio', total: 0, items: [] });
  }

  // 1. Tenta primeiro a API oficial do Catálogo CFI (ws.bndes.gov.br)
  try {
    const resultadoCfi = await buscarNaApiCfi(termo, inicio, quantidade);
    return res.status(200).json({
      fonte: 'bndes-cfi-api',
      total: resultadoCfi.total,
      items: resultadoCfi.items
    });
  } catch (errCfi) {
    console.warn('Falha na API direta BNDES CFI, acionando Dados Abertos:', errCfi.message);

    // 2. Fallback automático para os Dados Abertos do BNDES
    try {
      const resultadoAberto = await buscarNosDadosAbertos(termo, quantidade);
      return res.status(200).json({
        fonte: 'bndes-dados-abertos',
        avisoCfi: errCfi.message,
        total: resultadoAberto.total,
        items: resultadoAberto.items
      });
    } catch (errAberto) {
      return res.status(502).json({
        erro: 'Não foi possível consultar as APIs oficiais do BNDES no momento.',
        detalheCfi: errCfi.message,
        detalheDadosAbertos: errAberto.message
      });
    }
  }
}
