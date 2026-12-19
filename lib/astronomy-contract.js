/**
 * OrbitScope astronomy response contract.
 * Keeps provider-native fields intact while adding consistent provenance,
 * time basis, units, frame and explicit interpretation limits.
 */
export function withAstronomyContract(payload, context = {}) {
  const retrievedAt = payload.retrievedAt || payload.fetchedAt || new Date().toISOString();
  return {
    ...payload,
    schemaVersion: "1.0",
    provenance: {
      provider: context.provider || payload.source || "Unspecified provider",
      endpoint: context.endpoint || payload.sourceUrl || null,
      retrievedAt,
      attribution: context.attribution || null
    },
    measurementContext: {
      temporalBasis: context.temporalBasis || "provider-defined",
      epoch: context.epoch || null,
      coordinateFrame: context.coordinateFrame || null,
      units: context.units || {},
      uncertainty: context.uncertainty || "Not supplied by this response; do not infer.",
      limitations: context.limitations || []
    }
  };
}
