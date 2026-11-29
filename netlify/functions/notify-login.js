exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return { statusCode: 500, body: 'Missing env vars' };
  }

  let body = {};
  try { body = JSON.parse(event.body || '{}'); } catch {}

  const { nome = 'Desconhecido', funcao = '', dispositivo = '' } = body;

  const agora = new Date();
  const hora = agora.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short', day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });

  const linhaFuncao = funcao ? `\n🎸 ${funcao}` : '';
  const linhaDispositivo = dispositivo ? `\n📱 ${dispositivo}` : '';

  const text = `🎵 *Cifrei*\n👤 *${nome}* entrou agora${linhaFuncao}${linhaDispositivo}\n🕐 ${hora}`;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' })
  });

  const data = await res.json();
  return {
    statusCode: data.ok ? 200 : 500,
    body: JSON.stringify(data)
  };
};
