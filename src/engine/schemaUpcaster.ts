import { SCHEMA_VERSION } from '../types/domain';

export type SupportedSchemaVersion = 1 | 2 | 3;

export interface UpcastResult {
  data: Record<string, unknown>;
  fromVersion: number;
  toVersion: SupportedSchemaVersion;
  stepsApplied: string[];
  warnings: string[];
}

function upcastV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  return { ...raw, schemaVersion: 2 };
}

function upcastV2ToV3(raw: Record<string, unknown>): Record<string, unknown> {
  return { ...raw, schemaVersion: 3 };
}

/**
 * Pure chained schema upcaster (V1 -> V2 -> V3) with compile-time exhaustiveness.
 * Never mutates the input object and never rewrites raw observations or baseline data.
 */
export function upcastProjectSchema(
  raw: Record<string, unknown>,
  targetVersion: SupportedSchemaVersion = SCHEMA_VERSION as SupportedSchemaVersion,
): UpcastResult {
  const warnings: string[] = [];
  const rawSv = raw.schemaVersion;
  const parsed = typeof rawSv === 'number' && Number.isFinite(rawSv) ? Math.floor(rawSv) : 1;

  if (parsed > targetVersion) {
    warnings.push(`Project was saved with a newer schema (v${parsed}); unknown fields were ignored.`);
    return {
      data: { ...raw },
      fromVersion: parsed,
      toVersion: targetVersion,
      stepsApplied: [],
      warnings,
    };
  }

  let cur: SupportedSchemaVersion = parsed <= 1 ? 1 : parsed === 2 ? 2 : 3;
  let data: Record<string, unknown> = { ...raw };
  const stepsApplied: string[] = [];

  while (cur < targetVersion) {
    switch (cur) {
      case 1:
        data = upcastV1ToV2(data);
        stepsApplied.push('V1->V2');
        cur = 2;
        break;
      case 2:
        data = upcastV2ToV3(data);
        stepsApplied.push('V2->V3');
        cur = 3;
        break;
      case 3:
        break;
      default: {
        const _exhaustive: never = cur;
        return _exhaustive;
      }
    }
  }

  return {
    data,
    fromVersion: parsed,
    toVersion: targetVersion,
    stepsApplied,
    warnings,
  };
}
