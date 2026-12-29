// Returns the URL for a game's icon asset, safe under both '/' and '/Mika-Games/' base paths.
// Flow PNG swap: replace public/icons/<slug>.svg with public/icons/<slug>.png and change the extension here.
export function gameIconUrl(slug: string): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return `${base}icons/${slug}.svg`;
}
