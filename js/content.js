// İçerik yükleyici. Her dil content/<kod>/ klasöründe aynı biçimde durur;
// yeni dil eklemek için yalnızca JSON dosyaları eklenir, kod değişmez.

const cache = new Map();

async function getJSON(path) {
  if (cache.has(path)) return cache.get(path);
  const p = fetch(path).then((r) => {
    if (!r.ok) throw new Error(`${path} yüklenemedi`);
    return r.json();
  });
  cache.set(path, p);
  try {
    return await p;
  } catch (e) {
    cache.delete(path);
    throw e;
  }
}

export async function loadMeta() {
  return getJSON('content/languages.json');
}

// Bir dilin bütün kursunu (seviyeler + üniteler) yükler.
export async function loadCourse(code) {
  const course = await getJSON(`content/${code}/course.json`);
  const levels = await Promise.all(
    course.levels.map(async (lv) => ({
      ...lv,
      unitData: await Promise.all(lv.units.map((u) => getJSON(`content/${code}/units/${u}.json`))),
    })),
  );
  const units = levels.flatMap((l) => l.unitData);
  return { code, levels, units, byId: Object.fromEntries(units.map((u) => [u.id, u])) };
}

export function hasContent(course) {
  return course && course.units.length > 0;
}
