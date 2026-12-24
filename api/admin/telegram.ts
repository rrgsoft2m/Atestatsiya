import {
  extractBearer,
  getTelegramEnv,
  maskToken,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (!verifyAdminToken(extractBearer(req))) {
    res.status(401).json({ error: 'Admin avtorizatsiyasi talab qilinadi.' });
    return;
  }

  if (req.method === 'GET') {
    const cfg = getTelegramEnv();
    res.status(200).json({
      configured: cfg.configured,
      envControlled: true,
      maskedToken: maskToken(cfg.botToken),
      chatId: cfg.chatId,
      autoSend: true,
      groupLabel: cfg.groupLabel,
    });
    return;
  }

  res.status(400).json({
    error:
      "Vercel muhitida Telegram sozlamalari Environment Variables (TELEGRAM_BOT_TOKEN va TELEGRAM_CHAT_ID) orqali kiritiladi.",
  });
}
