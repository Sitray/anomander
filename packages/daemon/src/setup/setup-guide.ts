import { strings } from '@anomander/protocol';
import { LOGIN_ACCOUNTS } from '../auth/telegram-login.ts';
import type { Config, ModelId } from '../config.ts';

// R-28: what the daemon still needs from `.env` to reach a model. Model gaps are found once at
// start, since only a restart rereads `.env`; connection gaps on every message, so a login
// (R-27) completes setup without one (a complete setup is kept 30 s, `cachedSetupGaps`).

type ModelVariable = 'ANOMANDER_MODEL' | 'ANOMANDER_VISION_MODEL';

export type SetupGap =
  | { kind: 'model_unset' }
  | { kind: 'model_unknown'; variable: ModelVariable; model: string }
  | { kind: 'provider_unconnected'; providerId: string };

export type ResolvedModels<M> =
  | { ready: true; model: M; visionModel: M; providerIds: readonly string[] }
  | {
      ready: false;
      gaps: readonly SetupGap[];
      /**
       * S1 (0.2 audit): both models are named, but pi-ai's catalogue lacks at least one (`gaps`
       * are all `model_unknown`). What it still has is here, so the daemon can keep its store and
       * the jobs that need no model; absent while a model is unset, when only the guide runs.
       */
      named?: { model: M | undefined; visionModel: M | undefined; providerIds: readonly string[] };
    };

const named = ({ provider, id }: ModelId) => `${provider}/${id}`;

/** Resolves both models of `config` with `getModel` (pi-ai's `models.getModel`), or its gaps. */
export const resolveModels = <M>(
  config: Pick<Config, 'model' | 'visionModel'>,
  getModel: (provider: string, id: string) => M | undefined,
): ResolvedModels<M> => {
  const { model, visionModel } = config;
  if (model === undefined || visionModel === undefined) {
    return { ready: false, gaps: [{ kind: 'model_unset' }] };
  }
  const text = getModel(model.provider, model.id);
  const vision = getModel(visionModel.provider, visionModel.id);
  const providerIds = [...new Set([model.provider, visionModel.provider])];
  if (text === undefined || vision === undefined) {
    const unknown = (variable: ModelVariable, id: ModelId): SetupGap[] => [
      { kind: 'model_unknown', variable, model: named(id) },
    ];
    return {
      ready: false,
      gaps: [
        ...(text === undefined ? unknown('ANOMANDER_MODEL', model) : []),
        ...(vision === undefined ? unknown('ANOMANDER_VISION_MODEL', visionModel) : []),
      ],
      named: { model: text, visionModel: vision, providerIds },
    };
  }
  return { ready: true, model: text, visionModel: vision, providerIds };
};

/** S1 (0.2 audit): the models of `gaps` pi-ai's catalogue lacks, as the setup names them, once. */
export const unknownModels = (gaps: readonly SetupGap[]): string[] => [
  ...new Set(gaps.flatMap((gap) => (gap.kind === 'model_unknown' ? [gap.model] : []))),
];

export interface ConnectionGapsDeps {
  providerIds: readonly string[];
  /** pi-ai's `models.checkAuth`: `undefined` when the provider has no login and no API key. */
  checkAuth: (providerId: string) => Promise<unknown>;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

/**
 * The providers with neither a login nor an API key. A provider whose check fails, such as an
 * unreadable credential file, is not a gap: the processor call reports that failure instead.
 */
export const createConnectionGaps =
  ({ providerIds, checkAuth, logger }: ConnectionGapsDeps) =>
  async (): Promise<readonly SetupGap[]> => {
    const gaps: SetupGap[] = [];
    for (const providerId of providerIds) {
      try {
        if ((await checkAuth(providerId)) === undefined) {
          gaps.push({ kind: 'provider_unconnected', providerId });
        }
      } catch (error) {
        logger.warn('Could not check a provider connection', { providerId, error });
      }
    }
    return gaps;
  };

/** T14: a complete setup is not checked again for this long… */
export const SETUP_CHECK_CACHE_MS = 30_000;
/** …and a check that takes longer is given up: setup counts as complete, as when a check fails. */
export const SETUP_CHECK_TIMEOUT_MS = 5_000;

export interface CachedSetupGapsDeps {
  /** The gaps as `createConnectionGaps` finds them. */
  check: () => Promise<readonly SetupGap[]>;
  /** Milliseconds since the epoch. */
  now: () => number;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
  timeoutMs?: number;
}

/**
 * `check`, bounded by a timeout and run once for every caller that asks while it runs. A result
 * with no gaps is kept for `SETUP_CHECK_CACHE_MS`; a gap is checked again on the next message, so
 * a login (R-27) still completes setup at once (R-28 AC4).
 */
export const cachedSetupGaps = ({
  check,
  now,
  logger,
  timeoutMs = SETUP_CHECK_TIMEOUT_MS,
}: CachedSetupGapsDeps): (() => Promise<readonly SetupGap[]>) => {
  let completeUntil = Number.NEGATIVE_INFINITY;
  let running: Promise<readonly SetupGap[]> | undefined;
  const bounded = async (): Promise<readonly SetupGap[]> => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<'late'>((resolve) => {
      timer = setTimeout(() => resolve('late'), timeoutMs);
    });
    try {
      const gaps = await Promise.race([check(), late]);
      if (gaps !== 'late') return gaps;
      logger.warn('Could not check the setup in time', { timeoutMs });
      return [];
    } finally {
      clearTimeout(timer);
    }
  };
  return () => {
    if (now() < completeUntil) return Promise.resolve([]);
    running ??= bounded()
      .then((gaps) => {
        if (gaps.length === 0) completeUntil = now() + SETUP_CHECK_CACHE_MS;
        return gaps;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
};

const accountOf = (providerId: string) =>
  LOGIN_ACCOUNTS.find((account) => account.providerId === providerId)?.label ?? providerId;

const lineOf = (gap: SetupGap): string => {
  switch (gap.kind) {
    case 'model_unset':
      return strings.setupModelUnset();
    case 'model_unknown':
      return strings.setupModelUnknown(gap.variable, gap.model);
    case 'provider_unconnected':
      return strings.setupProviderUnconnected(accountOf(gap.providerId));
  }
};

/** S-70 with one line per gap (R-28 AC3). */
export const setupGuide = (gaps: readonly SetupGap[]): string =>
  strings.setupGuide(gaps.map(lineOf));

const appLineOf = (gap: SetupGap): string => {
  switch (gap.kind) {
    case 'model_unset':
      return strings.appSetupModelUnset();
    case 'model_unknown':
      return strings.appSetupModelUnknown(gap.model);
    case 'provider_unconnected':
      return strings.appSetupProviderUnconnected(accountOf(gap.providerId));
  }
};

/**
 * DK-23 AC5: the guide in the desktop app's chat, S-70 with S-171 to S-173: the window is where
 * the setup is made, never `.env` or `/login`. Both models are chosen in the same screen, so an
 * unknown model named twice is said once.
 */
export const appSetupGuide = (gaps: readonly SetupGap[]): string =>
  strings.setupGuide([...new Set(gaps.map(appLineOf))]);

/** The same gaps for the log, in English (R-28 AC3). */
export const describeGap = (gap: SetupGap): string => {
  switch (gap.kind) {
    case 'model_unset':
      return 'ANOMANDER_MODEL and ANOMANDER_VISION_MODEL must both be set';
    case 'model_unknown':
      return `${gap.variable} names a model pi-ai does not know: ${gap.model}`;
    case 'provider_unconnected':
      return `provider ${gap.providerId} has no login and no API key: use /login or set its key`;
  }
};
