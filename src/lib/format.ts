export const CATEGORIES = [
  "Tools",
  "Social",
  "Entertainment",
  "Education",
  "Productivity",
  "Games",
  "Music",
  "Photography",
  "Finance",
  "Health",
  "Shopping",
  "Travel",
  "Other",
] as const;

export const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

export function formatMB(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 2 : 1)} MB`;
}

export function formatCount(n: number) {
  return new Intl.NumberFormat("en-IN").format(n);
}
