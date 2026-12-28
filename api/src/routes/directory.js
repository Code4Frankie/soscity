import { validateQuery } from '../validators/validate.js';
import { searchQuery } from '../validators/directory.js';
import { goodId } from '../middleware/goodId.js';

/** Public search. Only verified providers and visible listings ever come back. */
export function registerDirectoryRoutes(route, { directory }) {
  route('get', '/providers', 'public', validateQuery(searchQuery), async (req, res) => {
    res.json(await directory.search(req.validated));
  });

  route('get', '/providers/:id', 'public', goodId, async (req, res) => {
    res.json(await directory.get(req.params.id));
  });
}
