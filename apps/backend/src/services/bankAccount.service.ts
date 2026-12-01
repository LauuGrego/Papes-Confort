import { prisma } from '@papes-confort/database';
import {
  BankAccountDto,
  CreateBankAccountPayload,
  UpdateBankAccountPayload,
} from '@papes-confort/shared';

// Mapeo a DTO
function mapBankAccountToDto(account: {
  id: string;
  alias: string;
  cbu: string;
  bankName: string;
  accountHolder: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count?: { orders: number };
}): BankAccountDto {
  return {
    id: account.id,
    alias: account.alias,
    cbu: account.cbu,
    bankName: account.bankName,
    accountHolder: account.accountHolder,
    isActive: account.isActive,
    ordersCount: account._count?.orders ?? 0,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

// Consultas
export async function getAllBankAccounts(): Promise<BankAccountDto[]> {
  const accounts = await prisma.bankAccount.findMany({
    select: {
      id: true,
      alias: true,
      cbu: true,
      bankName: true,
      accountHolder: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { orders: true },
      },
    },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
  });

  return accounts.map(mapBankAccountToDto);
}

// Creación
export async function createBankAccount(
  payload: CreateBankAccountPayload
): Promise<BankAccountDto> {
  const created = await prisma.$transaction(async (tx) => {
    const existingCount = await tx.bankAccount.count();
    const shouldActivate = payload.isActive ?? existingCount === 0;

    if (shouldActivate) {
      await tx.bankAccount.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });
    }

    return tx.bankAccount.create({
      data: {
        bankName: payload.bankName.trim(),
        accountHolder: payload.accountHolder.trim(),
        alias: payload.alias.trim(),
        cbu: payload.cbu.replace(/\s+/g, ''),
        isActive: shouldActivate,
      },
      include: {
        _count: { select: { orders: true } },
      },
    });
  });

  return mapBankAccountToDto(created);
}

// Actualización
export async function updateBankAccount(
  id: string,
  payload: UpdateBankAccountPayload
): Promise<BankAccountDto> {
  const existing = await prisma.bankAccount.findUnique({ where: { id } });
  if (!existing) {
    const err = new Error('Cuenta bancaria no encontrada') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (payload.isActive === true) {
      await tx.bankAccount.updateMany({
        where: { id: { not: id }, isActive: true },
        data: { isActive: false },
      });
    }

    return tx.bankAccount.update({
      where: { id },
      data: {
        ...(payload.bankName !== undefined ? { bankName: payload.bankName.trim() } : {}),
        ...(payload.accountHolder !== undefined
          ? { accountHolder: payload.accountHolder.trim() }
          : {}),
        ...(payload.alias !== undefined ? { alias: payload.alias.trim() } : {}),
        ...(payload.cbu !== undefined ? { cbu: payload.cbu.replace(/\s+/g, '') } : {}),
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      },
      include: {
        _count: { select: { orders: true } },
      },
    });
  });

  return mapBankAccountToDto(updated);
}

// Selección exclusiva de cuenta activa para transferencias
export async function activateBankAccount(id: string): Promise<BankAccountDto> {
  const existing = await prisma.bankAccount.findUnique({ where: { id } });
  if (!existing) {
    const err = new Error('Cuenta bancaria no encontrada') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const activated = await prisma.$transaction(async (tx) => {
    await tx.bankAccount.updateMany({
      where: { id: { not: id }, isActive: true },
      data: { isActive: false },
    });

    return tx.bankAccount.update({
      where: { id },
      data: { isActive: true },
      include: {
        _count: { select: { orders: true } },
      },
    });
  });

  return mapBankAccountToDto(activated);
}

// Eliminación
export async function deleteBankAccount(id: string): Promise<{ id: string }> {
  const existing = await prisma.bankAccount.findUnique({
    where: { id },
    include: {
      _count: { select: { orders: true } },
    },
  });

  if (!existing) {
    const err = new Error('Cuenta bancaria no encontrada') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  if (existing._count.orders > 0) {
    const err = new Error(
      'No se puede eliminar esta cuenta bancaria porque tiene pedidos asociados. Podés seleccionar otra cuenta como activa.'
    ) as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  await prisma.bankAccount.delete({ where: { id } });
  return { id };
}
