import { describe, it, expect } from 'vitest';
import { PaymentResult } from '@papes-confort/shared';
import { mapMobbexStatus } from './mobbex.service';
import { mobbexWebhookSchema } from '../schemas';

describe('Mobbex Integration - Status Mapping & Webhook Schema', () => {
  it('mapea códigos aprobados (200, 201, 300, 301) a PaymentResult.APPROVED', () => {
    expect(mapMobbexStatus(200)).toBe(PaymentResult.APPROVED);
    expect(mapMobbexStatus('200')).toBe(PaymentResult.APPROVED);
    expect(mapMobbexStatus(201)).toBe(PaymentResult.APPROVED);
    expect(mapMobbexStatus(300)).toBe(PaymentResult.APPROVED);
    expect(mapMobbexStatus(301)).toBe(PaymentResult.APPROVED);
  });

  it('mapea códigos intermedios o en espera (1, 2, 3, 100, 210, 302) a PaymentResult.PENDING', () => {
    expect(mapMobbexStatus(1)).toBe(PaymentResult.PENDING);
    expect(mapMobbexStatus('2')).toBe(PaymentResult.PENDING);
    expect(mapMobbexStatus(3)).toBe(PaymentResult.PENDING);
    expect(mapMobbexStatus(100)).toBe(PaymentResult.PENDING);
    expect(mapMobbexStatus(210)).toBe(PaymentResult.PENDING);
    expect(mapMobbexStatus(302)).toBe(PaymentResult.PENDING);
  });

  it('mapea códigos rechazados, expirados o cancelados (400, 401, 402, 410, 601) a PaymentResult.REJECTED', () => {
    expect(mapMobbexStatus(400)).toBe(PaymentResult.REJECTED);
    expect(mapMobbexStatus('401')).toBe(PaymentResult.REJECTED);
    expect(mapMobbexStatus(402)).toBe(PaymentResult.REJECTED);
    expect(mapMobbexStatus(410)).toBe(PaymentResult.REJECTED);
    expect(mapMobbexStatus(601)).toBe(PaymentResult.REJECTED);
  });

  it('valida el payload estándar de webhook de Checkout de Mobbex (data.payment y data.checkout.uid)', () => {
    const payload = {
      type: 'checkout',
      data: {
        result: true,
        payment: {
          id: 'xcnAQ5dDO',
          reference: 'PC-20261125-1234',
          status: {
            code: '200',
            text: 'Aprobada',
            message: 'El pago se ha realizado correctamente.',
          },
          source: {
            type: 'card',
            name: 'Visa',
            installment: {
              description: '3 Cuotas',
              count: 3,
              amount: 45000,
            },
          },
        },
        checkout: {
          uid: '12345-checkout-uuid-xyz',
          total: 135000,
          currency: 'ARS',
          reference: 'PC-20261125-1234',
        },
      },
    };

    const parsed = mobbexWebhookSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
  });

  it('valida el payload especial de webhook de expiración de Checkout de Mobbex', () => {
    const expiredPayload = {
      type: 'checkout:expired',
      data: {
        result: false,
        status: {
          code: '401',
          text: 'Expirado',
        },
        checkout: {
          uid: '12345-checkout-uuid-xyz',
          reference: 'PC-20261125-1234',
        },
      },
    };

    const parsed = mobbexWebhookSchema.safeParse(expiredPayload);
    expect(parsed.success).toBe(true);
  });
});
