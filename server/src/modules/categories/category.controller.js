import {
  getCategoryByIdentifier,
  listCategories as listCategoriesService,
} from './category.service.js';
import { parseCategoryIdentifier } from './category.validator.js';

export async function listCategories(req, res, next) {
  try {
    const categories = await listCategoriesService();
    return res.status(200).json({
      status: 'ok',
      message: 'Categories retrieved',
      data: { categories },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCategory(req, res, next) {
  try {
    const identifier = parseCategoryIdentifier(req.params.identifier);
    const category = await getCategoryByIdentifier(identifier);
    return res.status(200).json({
      status: 'ok',
      message: 'Category retrieved',
      data: { category },
    });
  } catch (error) {
    return next(error);
  }
}
