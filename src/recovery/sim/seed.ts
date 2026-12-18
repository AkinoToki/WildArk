import type { AnchorCandidate, DepositDef } from './types';
import { GENERATOR_VERSION, WORLD_CONFIG } from './types';

/**
 * Unsigned 32-bit FNV-1a over UTF-8 bytes. Pure JS without Node Buffer so it
 * works identically in Node, Vitest, and browser offline HTML builds.
 */
export function fnv1a32(input: string): number {
  const bytes = new TextEncoder().encode(input);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash = Math.imul(hash ^ bytes[i], 16777619) >>> 0;
  }
  return hash >>> 0;
}

export interface LayoutPlacement {
  deposit: DepositDef;
  anchor: AnchorCandidate;
}

export interface LayoutResolution {
  placements: LayoutPlacement[];
  usedFallback: boolean;
  diagnostic?: string;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Deterministic anchor assignment per Plan §3.3:
 * Sort eligible anchors for each deposit by unsigned FNV-1a 32-bit score of
 * `${generatorVersion}|${seed}|${regionId}|${deposit.id}|${anchor.id}` ascending,
 * tie-breaking by anchor.id byte order. Independent of candidate enumeration order.
 * If fewer than `deposits.length` anchors pass eligibility, falls back as a whole
 * group to `fallbackIds` (if all fallback anchors exist and are eligible).
 * Returns null if even the fallback trio cannot be placed.
 */
export function resolveStarterLayout(
  seed: number,
  anchors: readonly AnchorCandidate[],
  deposits: readonly DepositDef[] = WORLD_CONFIG.deposits as DepositDef[],
  fallbackIds: readonly string[] = WORLD_CONFIG.fallbackAnchorIds,
  regionId: string = WORLD_CONFIG.regionId,
  generatorVersion: number = GENERATOR_VERSION
): LayoutResolution | null {
  if (!Number.isSafeInteger(seed)) {
    return null;
  }

  // Deduplicate anchors by id deterministically
  const byId = new Map<string, AnchorCandidate>();
  for (const anchor of anchors) {
    if (!byId.has(anchor.id)) {
      byId.set(anchor.id, anchor);
    }
  }

  const eligible = [...byId.values()].filter((a) => a.ok);

  if (eligible.length >= deposits.length) {
    const used = new Set<string>();
    const placements: LayoutPlacement[] = [];

    for (const deposit of deposits) {
      const candidates = eligible.filter((a) => !used.has(a.id));
      if (candidates.length === 0) break;

      const scoreOf = (anchor: AnchorCandidate) =>
        fnv1a32(`${generatorVersion}|${seed}|${regionId}|${deposit.id}|${anchor.id}`);

      candidates.sort((a, b) => scoreOf(a) - scoreOf(b) || compareLex(a.id, b.id));
      const chosen = candidates[0];
      used.add(chosen.id);
      placements.push({ deposit, anchor: chosen });
    }

    if (placements.length === deposits.length) {
      return { placements, usedFallback: false };
    }
  }

  // Fallback as a whole group to author-verified anchor trio
  const fallbackUnique = [...new Set(fallbackIds)];
  if (fallbackUnique.length >= deposits.length) {
    const fallbackAnchors: AnchorCandidate[] = [];
    for (let i = 0; i < deposits.length; i++) {
      const candidate = byId.get(fallbackUnique[i]);
      if (!candidate || !candidate.ok) {
        return null;
      }
      fallbackAnchors.push(candidate);
    }
    return {
      placements: deposits.map((deposit, index) => ({
        deposit,
        anchor: fallbackAnchors[index],
      })),
      usedFallback: true,
      diagnostic: `候选锚点不足(${eligible.length}/${deposits.length})，已整体回退至验证预案`,
    };
  }

  return null;
}
