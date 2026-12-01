import { env } from '../config/env';
import { PaymentResult, MobbexCheckoutPayload } from '@papes-confort/shared';
import { Order, OrderItem } from '@prisma/client';

const MOBBEX_API = 'https://api.mobbex.com/p';

export interface CreateMobbexCheckoutArgs {
  order: Order;
  items: OrderItem[];
  returnUrl: string;
  webhookUrl: string;
  customerIdentification?: string | null;
  timeoutMinutes?: number;
}

export async function createMobbexCheckout(
  args: CreateMobbexCheckoutArgs
): Promise<{ checkoutId: string; url: string }> {
  const { order, items, returnUrl, webhookUrl, customerIdentification, timeoutMinutes } = args;

  if (!env.MOBBEX_API_KEY || !env.MOBBEX_ACCESS_TOKEN) {
    throw new Error('Credenciales de Mobbex (API Key / Access Token) no configuradas en el servidor.');
  }

  const timeout = timeoutMinutes || env.MOBBEX_TIMEOUT_MINUTES || 15;

  const checkoutItems = items.map((item) => ({
    description: `${item.productNameSnapshot} (SKU: ${item.skuSnapshot})`,
    quantity: item.quantity,
    total: Number(Number(item.total).toFixed(2)),
  }));

  if (Number(order.shippingCost) > 0) {
    checkoutItems.push({
      description: 'Costo de Envío - Envío local a domicilio',
      quantity: 1,
      total: Number(Number(order.shippingCost).toFixed(2)),
    });
  }

  const cleanIdentification = customerIdentification
    ? customerIdentification.replace(/\D/g, '')
    : undefined;

  const isPublicHttpsUrl = (value?: string): boolean => {
    if (!value) return false;
    try {
      const parsed = new URL(value);
      const isLocal =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '0.0.0.0';
      return parsed.protocol === 'https:' && !isLocal;
    } catch {
      return false;
    }
  };

  const payload: MobbexCheckoutPayload = {
    total: Number(Number(order.total).toFixed(2)),
    currency: 'ARS',
    reference: order.orderNumber,
    description: `Pedido ${order.orderNumber} - Papes Confort`,
    customer: {
      email: order.customerEmail,
      name: order.customerName,
      ...(cleanIdentification ? { identification: cleanIdentification } : {}),
      ...(order.customerPhone ? { phone: order.customerPhone } : {}),
      ...(order.customerId ? { uid: order.customerId } : {}),
    },
    items: checkoutItems,
    ...(isPublicHttpsUrl(returnUrl) ? { return_url: returnUrl } : {}),
    ...(isPublicHttpsUrl(webhookUrl) ? { webhook: webhookUrl } : {}),
    test: env.MOBBEX_TEST_MODE,
    timeout,
    webhooksType: 'intermediateAndFinal',
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${MOBBEX_API}/checkout`, {
      method: 'POST',
      headers: {
        'x-api-key': env.MOBBEX_API_KEY,
        'x-access-token': env.MOBBEX_ACCESS_TOKEN,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-lang': 'es',
        'User-Agent': 'PapesConfort/1.0',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const rawText = await response.text();
    let data: any = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (!response.ok || !data || data.result === false) {
      const errorMsg =
        data?.error ||
        data?.status?.message ||
        data?.message ||
        (response.status === 403
          ? 'Acceso denegado por la pasarela (verificá que la entidad esté activa y la aplicación autorizada en Mobbex)'
          : rawText.slice(0, 200) || 'Error desconocido al crear checkout en Mobbex');
      throw new Error(`Error Mobbex (${response.status}): ${errorMsg}`);
    }

    const checkoutData = data.data;
    if (!checkoutData?.id || !checkoutData?.url) {
      throw new Error('Mobbex no retornó un checkoutId o URL válido');
    }

    return {
      checkoutId: checkoutData.id,
      url: checkoutData.url,
    };
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('Timeout al comunicarse con Mobbex API (15s excedidos)');
    }
    throw error;
  }
}

export async function getCheckoutStatus(
  checkoutId: string
): Promise<{ statusCode: number; approved: boolean; reference?: string; rawData?: any }> {
  if (!env.MOBBEX_API_KEY || !env.MOBBEX_ACCESS_TOKEN) {
    throw new Error('Credenciales de Mobbex no configuradas');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${MOBBEX_API}/checkout/status?id=${encodeURIComponent(checkoutId)}`, {
      method: 'GET',
      headers: {
        'x-api-key': env.MOBBEX_API_KEY,
        'x-access-token': env.MOBBEX_ACCESS_TOKEN,
        Accept: 'application/json',
        'x-lang': 'es',
        'User-Agent': 'PapesConfort/1.0',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json() as any;

    if (!response.ok || !data) {
      throw new Error(`Error consultando estado en Mobbex (${response.status})`);
    }

    const statusCode = Number(
      data?.data?.payment?.status?.code ??
      data?.data?.status?.code ??
      0
    );
    const approved = [200, 201, 300, 301].includes(statusCode);
    const reference =
      data?.data?.checkout?.reference ||
      data?.data?.payment?.reference ||
      data?.data?.reference;

    return {
      statusCode,
      approved,
      reference,
      rawData: data?.data,
    };
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('Timeout consultando estado de Mobbex');
    }
    throw error;
  }
}

export function mapMobbexStatus(code: number | string): PaymentResult {
  const numericCode = Number(code);
  if ([200, 201, 300, 301].includes(numericCode)) {
    return PaymentResult.APPROVED;
  }
  if ([1, 2, 3, 100, 210, 302].includes(numericCode)) {
    return PaymentResult.PENDING;
  }
  return PaymentResult.REJECTED;
}

export async function validateWebhook(checkoutId: string, reference: string): Promise<boolean> {
  try {
    const status = await getCheckoutStatus(checkoutId);
    if (status.reference && status.reference !== reference) {
      return false;
    }
    return status.statusCode > 0;
  } catch (error) {
    console.error(`[Mobbex] Error validando webhook para checkoutId ${checkoutId}:`, error);
    return false;
  }
}
