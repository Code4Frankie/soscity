import { createMemoryRepos } from '../../src/repositories/memory.js';
import { runRepoContract } from '../helpers/repoContract.js';

runRepoContract('memory', async () => createMemoryRepos());
