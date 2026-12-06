import { Router } from 'express';
import { getCategory, listCategories } from './category.controller.js';

const router = Router();

router.get('/', listCategories);
router.get('/:identifier', getCategory);

export default router;
