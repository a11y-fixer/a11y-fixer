// Scope the conformance ledger to a single installation.
//
// The ledger is keyed by subject (`repo:<id>|…`), with no installation column;
// an installation owns a subject iff it owns the subject's repo. Both the
// dashboard ledger page and the machine read API (#106) MUST filter to the
// installation's repos before building the read model, or a caller authorized
// for one installation could read another's conformance state. Keeping that
// filter here ensures both surfaces scope identically.
import type { Store } from '../db/store.js';
import { repoIdOfSubjectKey } from './claim.js';

/** The subject keys whose repo is owned by the installation. */
export async function installationSubjectKeys(
  store: Store,
  installationId: number,
): Promise<string[]> {
  const repos = await store.listRepos(installationId);
  const owned = new Set(repos.map((r) => r.repoId));
  const allKeys = await store.listSubjectKeys();
  return allKeys.filter((k) => {
    const repoId = repoIdOfSubjectKey(k);
    return repoId !== null && owned.has(repoId);
  });
}
