import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { createBankAccountSchema, updateBankAccountSchema } from '../../schemas';
import {
  ApiResponse,
  BankAccountDto,
  CreateBankAccountPayload,
  UpdateBankAccountPayload,
  UserRole,
} from '@papes-confort/shared';
import {
  getAllBankAccounts,
  createBankAccount,
  updateBankAccount,
  activateBankAccount,
  deleteBankAccount,
} from '../../services/bankAccount.service';

const router = Router();

router.use(requireAuth);
router.use(requireRole([UserRole.ADMIN, UserRole.SUPER_ADMIN]));

// Listado de cuentas bancarias
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await getAllBankAccounts();
    res.json({ success: true, data } as ApiResponse<BankAccountDto[]>);
  } catch (error) {
    next(error);
  }
});

// Alta de cuenta bancaria
router.post(
  '/',
  validateBody(createBankAccountSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await createBankAccount(req.body as CreateBankAccountPayload);
      res.status(201).json({ success: true, data } as ApiResponse<BankAccountDto>);
    } catch (error) {
      next(error);
    }
  }
);

// Edición de cuenta bancaria
router.put(
  '/:id',
  validateBody(updateBankAccountSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await updateBankAccount(req.params.id, req.body as UpdateBankAccountPayload);
      res.json({ success: true, data } as ApiResponse<BankAccountDto>);
    } catch (error: unknown) {
      const err = error as Error & { statusCode?: number };
      if (err.statusCode) {
        res.status(err.statusCode).json({ success: false, error: err.message });
        return;
      }
      next(error);
    }
  }
);

// Activar cuenta bancaria como principal para transferencias
router.patch('/:id/activate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await activateBankAccount(req.params.id);
    res.json({ success: true, data } as ApiResponse<BankAccountDto>);
  } catch (error: unknown) {
    const err = error as Error & { statusCode?: number };
    if (err.statusCode) {
      res.status(err.statusCode).json({ success: false, error: err.message });
      return;
    }
    next(error);
  }
});

// Baja de cuenta bancaria
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await deleteBankAccount(req.params.id);
    res.json({ success: true, data } as ApiResponse<{ id: string }>);
  } catch (error: unknown) {
    const err = error as Error & { statusCode?: number };
    if (err.statusCode) {
      res.status(err.statusCode).json({ success: false, error: err.message });
      return;
    }
    next(error);
  }
});

export default router;
