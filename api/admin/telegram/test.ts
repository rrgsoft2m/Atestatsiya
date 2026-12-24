import {
  escapeHtml,
  extractBearer,
  sendTelegramHtml,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from '../../_lib/security.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!verifyAdminToken(extractBearer(req))) {
    res.status(401).json({ error: 'Admin avtorizatsiyasi talab qilinadi.' });
    return;
  }

  const nowStr = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  const msg = [
    `✅ <b>Attestatsiya Casebook — sinov xabari</b>`,
    ``,
    `Telegram bot guruhga muvaffaqiyatli ulandi!`,
    `O'qituvchilar testni yakunlashi bilan natijalar shu guruhga avtomatik yuboriladi.`,
    `🕒 ${escapeHtml(nowStr)}`,
  ].join('\n');

  const result = await sendTelegramHtml(msg);
  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.error });
    return;
  }
  res.status(200).json({ ok: true });
}
