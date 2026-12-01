import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '@papes-confort/database';
import * as bankAccountService from './bankAccount.service';
import { createBankAccountSchema } from '../schemas';

vi.mock('@papes-confort/database', () => ({
  prisma: {
    bankAccount: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

describe('BankAccountService & Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('valida CBU de 22 dígitos numéricos y rechaza formatos inválidos', () => {
    const valid = createBankAccountSchema.safeParse({
      bankName: 'Banco Nación',
      accountHolder: 'Papes Confort',
      alias: 'PAPES.CONFORT',
      cbu: '0110599520000001234567',
      isActive: true,
    });
    expect(valid.success).toBe(true);

    const invalid = createBankAccountSchema.safeParse({
      bankName: 'Banco Nación',
      accountHolder: 'Papes Confort',
      alias: 'PAPES.CONFORT',
      cbu: '12345',
    });
    expect(invalid.success).toBe(false);
  });

  it('al crear una cuenta marcada como activa, desactiva las demás dentro de la transacción', async () => {
    const now = new Date();
    const txMock = {
      bankAccount: {
        count: vi.fn().mockResolvedValue(1),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({
          id: 'acc-2',
          bankName: 'Banco Entre Ríos',
          accountHolder: 'Papes Confort',
          alias: 'PAPES.BER',
          cbu: '3860001001000012345678',
          isActive: true,
          createdAt: now,
          updatedAt: now,
          _count: { orders: 0 },
        }),
      },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb(txMock));

    const created = await bankAccountService.createBankAccount({
      bankName: 'Banco Entre Ríos',
      accountHolder: 'Papes Confort',
      alias: 'PAPES.BER',
      cbu: '3860001001000012345678',
      isActive: true,
    });

    expect(txMock.bankAccount.updateMany).toHaveBeenCalledWith({
      where: { isActive: true },
      data: { isActive: false },
    });
    expect(created.isActive).toBe(true);
    expect(created.id).toBe('acc-2');
  });

  it('al activar una cuenta existente, desactiva las demás y deja solo la elegida activa', async () => {
    const now = new Date();
    vi.mocked(prisma.bankAccount.findUnique).mockResolvedValue({ id: 'acc-2' } as any);
    const txMock = {
      bankAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({
          id: 'acc-2',
          bankName: 'Mercado Pago',
          accountHolder: 'Alejandro Papes',
          alias: 'PAPES.MP',
          cbu: '0000003100012345678901',
          isActive: true,
          createdAt: now,
          updatedAt: now,
          _count: { orders: 0 },
        }),
      },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb(txMock));

    const result = await bankAccountService.activateBankAccount('acc-2');

    expect(txMock.bankAccount.updateMany).toHaveBeenCalledWith({
      where: { id: { not: 'acc-2' }, isActive: true },
      data: { isActive: false },
    });
    expect(txMock.bankAccount.update).toHaveBeenCalledWith({
      where: { id: 'acc-2' },
      data: { isActive: true },
      include: { _count: { select: { orders: true } } },
    });
    expect(result.isActive).toBe(true);
  });

  it('impide eliminar una cuenta bancaria que tiene pedidos asociados (409 Conflict)', async () => {
    vi.mocked(prisma.bankAccount.findUnique).mockResolvedValue({
      id: 'acc-1',
      _count: { orders: 3 },
    } as any);

    await expect(bankAccountService.deleteBankAccount('acc-1')).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(prisma.bankAccount.delete).not.toHaveBeenCalled();
  });
});
