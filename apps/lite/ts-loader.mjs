import path from "node:path";

/**
 * Minimal resolver for Apex packages written in TypeScript with extensionless
 * relative imports. Node's transform-types handles the syntax; this only adds
 * the missing `.ts` extension.
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !path.extname(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // Let the default resolver handle directories and assets.
    }
  }
  return nextResolve(specifier, context);
}
