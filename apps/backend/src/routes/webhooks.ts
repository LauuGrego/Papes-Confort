import { Router, Request, Response } from 'express';
import { MobbexWebhookPayload } from '@papes-confort/shared';
import { validateWebhook, mapMobbexStatus } from '../services/mobbex.service';
import { applyPaymentResult } from '../services/order.service';
import { mobbexWebhookSchema } from '../schemas';

const router = Router();

// POST /api/webhooks/mobbex (PÚBLICO)
router.post('/mobbex', (req: Request, res: Response) => {
  const parsed = mobbexWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn('[Mobbex Webhook] Malformed payload received:', parsed.error.message);
    res.status(400).json({ error: 'Payload de webhook inválido' });
    return;
  }

  // 1. Responder inmediatamente a Mobbex con 200 { result: true } para ack
  res.status(200).json({ result: true });

  // 2. Procesar el webhook de forma asíncrona mediante setImmediate
  setImmediate(async () => {
    try {
      const payload = req.body as MobbexWebhookPayload & { id?: string; uid?: string; reference?: string };
      console.log('[Mobbex Webhook] Payload recibido:', JSON.stringify(payload));

      const checkoutId =
        payload.data?.checkout?.uid ||
        payload.data?.checkout?.id ||
        payload.checkout?.uid ||
        payload.checkout?.id ||
        payload.uid ||
        payload.id;

      const operations = payload.operations || payload.data?.operations || [];
      const primaryOp = operations[0];
      const paymentNode = payload.data?.payment || primaryOp?.payment;

      const reference =
        payload.data?.checkout?.reference ||
        payload.checkout?.reference ||
        paymentNode?.reference ||
        payload.reference;

      if (!checkoutId && !reference) {
        console.warn('[Mobbex Webhook] Webhook ignorado: no contiene checkoutId ni reference válidos.');
        return;
      }

      if (checkoutId && reference) {
        const isValid = await validateWebhook(checkoutId, reference);
        if (!isValid) {
          console.warn(`[Mobbex Webhook] Validación de webhook falló para checkoutId: ${checkoutId}, reference: ${reference}`);
        }
      }

      // Extraer estado: pago estándar (data.payment.status.code), legacy (operations[0]) o vencimiento de checkout (data.status.code / 401)
      const rawStatusCode =
        paymentNode?.status?.code ??
        payload.data?.status?.code ??
        (payload.type === 'checkout:expired' || payload.type === 'checkout.expired' ? 401 : undefined) ??
        401;

      const statusCode = Number(rawStatusCode);
      const paymentId = paymentNode?.id;
      const cardBrand =
        payload.data?.payment?.source?.name ||
        primaryOp?.card?.brand?.name;
      const installments =
        payload.data?.payment?.source?.installment?.count ??
        (primaryOp as any)?.checkout?.installments;

      const paymentResult = mapMobbexStatus(statusCode);
      const targetReference = reference || checkoutId!;

      console.log(
        `[Mobbex Webhook] Aplicando resultado para ${targetReference}: status ${statusCode} -> ${paymentResult}`
      );

      await applyPaymentResult(targetReference, paymentResult, {
        paymentId,
        installments: typeof installments === 'number' ? installments : undefined,
        cardBrand,
        paymentStatus: String(statusCode),
      });

      console.log(`[Mobbex Webhook] Resultado aplicado exitosamente para orden ${targetReference}`);
    } catch (err: any) {
      console.error('[Mobbex Webhook] Error procesando webhook asíncrono:', err.message);
    }
  });
});

export default router;
