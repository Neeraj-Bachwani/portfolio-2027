/**
 * The address of a file in one of the versioned folders of /public (next.config.ts).
 * The version is made from their contents at build time, so browsers may keep
 * the files for a year without asking again.
 */
export const asset = (path: string) => `${path}?v=${process.env.ASSETS}`;
