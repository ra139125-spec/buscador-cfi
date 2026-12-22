export default async function handler(req, res) {
  const { keyword = '', inicio = 0, quantidade = 100 } = req.query;

  if (!keyword.trim()) {
    return res.status(400).json({ error: 'Informe um termo de busca.' });
  }

  const url = `https://gateway.apis.bndes.gov.br/catalogoCFI/web/itemfinanciavel/buscar?keyword=${encodeURIComponent(keyword)}&inicio=${inicio}&quantidade=${quantidade}&exibeAgrupamentos=false`;

  try {
    const response = await fetch(url, {
      headers: {
        'accept': 'application/json, text/plain, */*',
        'origin': 'https://ws.bndes.gov.br',
        'referer': 'https://ws.bndes.gov.br/',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: 'Erro ao consultar a API do BNDES.' });
    }

    const data = await response.json();
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: 'Falha na conexão com o BNDES.', details: error.message });
  }
}
