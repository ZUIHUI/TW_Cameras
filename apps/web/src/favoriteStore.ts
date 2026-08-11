export const favoriteStorageKey = "taiwan-live-cam:favorites";
export const favoriteCategoryNameMaxLength = 20;

export interface FavoriteCategory {
  id: string;
  name: string;
}

export interface FavoriteCollection {
  version: 2;
  categories: FavoriteCategory[];
  items: Record<string, string | null>;
}

export type FavoriteCategoryFilter = string | null | undefined;

export function createEmptyFavoriteCollection(): FavoriteCollection {
  return {
    version: 2,
    categories: [],
    items: {}
  };
}

export function parseFavoriteCollection(raw: string | null): FavoriteCollection {
  if (!raw) return createEmptyFavoriteCollection();

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (Array.isArray(parsed)) {
      const items: Record<string, null> = {};
      for (const cameraId of parsed) {
        if (typeof cameraId === "string" && cameraId) {
          items[cameraId] = null;
        }
      }
      return {
        version: 2,
        categories: [],
        items
      };
    }

    if (!isRecord(parsed) || parsed.version !== 2 || !Array.isArray(parsed.categories) || !isRecord(parsed.items)) {
      return createEmptyFavoriteCollection();
    }

    const categories: FavoriteCategory[] = [];
    const categoryIds = new Set<string>();
    const categoryNames = new Set<string>();

    for (const candidate of parsed.categories) {
      if (!isRecord(candidate) || typeof candidate.id !== "string" || typeof candidate.name !== "string") {
        continue;
      }

      const id = candidate.id.trim();
      const name = normalizeFavoriteCategoryName(candidate.name);
      const nameKey = name.toLocaleLowerCase("zh-TW");
      if (!id || !name || name.length > favoriteCategoryNameMaxLength || categoryIds.has(id) || categoryNames.has(nameKey)) {
        continue;
      }

      categories.push({ id, name });
      categoryIds.add(id);
      categoryNames.add(nameKey);
    }

    const items: Record<string, string | null> = {};
    for (const [cameraId, categoryId] of Object.entries(parsed.items)) {
      if (!cameraId || (categoryId !== null && typeof categoryId !== "string")) continue;
      items[cameraId] = typeof categoryId === "string" && categoryIds.has(categoryId) ? categoryId : null;
    }

    return {
      version: 2,
      categories,
      items
    };
  } catch {
    return createEmptyFavoriteCollection();
  }
}

export function serializeFavoriteCollection(collection: FavoriteCollection): string {
  return JSON.stringify(collection);
}

export function normalizeFavoriteCategoryName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function favoriteCategoryNameError(
  value: string,
  categories: FavoriteCategory[],
  excludedCategoryId?: string
): string {
  const name = normalizeFavoriteCategoryName(value);
  if (!name) return "請輸入分類名稱。";
  if (name.length > favoriteCategoryNameMaxLength) return `分類名稱不可超過 ${favoriteCategoryNameMaxLength} 個字。`;

  const nameKey = name.toLocaleLowerCase("zh-TW");
  if (categories.some((category) => category.id !== excludedCategoryId && category.name.toLocaleLowerCase("zh-TW") === nameKey)) {
    return "已有相同名稱的分類。";
  }

  return "";
}

export function addFavoriteCategory(
  collection: FavoriteCollection,
  id: string,
  name: string
): FavoriteCollection {
  const normalizedId = id.trim();
  const normalizedName = normalizeFavoriteCategoryName(name);
  if (
    !normalizedId ||
    collection.categories.some((category) => category.id === normalizedId) ||
    favoriteCategoryNameError(normalizedName, collection.categories)
  ) return collection;

  return {
    ...collection,
    categories: [...collection.categories, { id: normalizedId, name: normalizedName }]
  };
}

export function renameFavoriteCategory(
  collection: FavoriteCollection,
  categoryId: string,
  name: string
): FavoriteCollection {
  const normalizedName = normalizeFavoriteCategoryName(name);
  if (favoriteCategoryNameError(normalizedName, collection.categories, categoryId)) return collection;
  if (!collection.categories.some((category) => category.id === categoryId)) return collection;

  return {
    ...collection,
    categories: collection.categories.map((category) =>
      category.id === categoryId ? { ...category, name: normalizedName } : category
    )
  };
}

export function deleteFavoriteCategory(
  collection: FavoriteCollection,
  categoryId: string
): FavoriteCollection {
  if (!collection.categories.some((category) => category.id === categoryId)) return collection;

  const items = Object.fromEntries(
    Object.entries(collection.items).map(([cameraId, assignedCategoryId]) => [
      cameraId,
      assignedCategoryId === categoryId ? null : assignedCategoryId
    ])
  );

  return {
    ...collection,
    categories: collection.categories.filter((category) => category.id !== categoryId),
    items
  };
}

export function saveFavorite(
  collection: FavoriteCollection,
  cameraId: string,
  categoryId: string | null
): FavoriteCollection {
  if (!cameraId) return collection;
  const validCategoryId = categoryId && collection.categories.some((category) => category.id === categoryId)
    ? categoryId
    : null;

  return {
    ...collection,
    items: {
      ...collection.items,
      [cameraId]: validCategoryId
    }
  };
}

export function removeFavorite(collection: FavoriteCollection, cameraId: string): FavoriteCollection {
  if (!(cameraId in collection.items)) return collection;
  const items = { ...collection.items };
  delete items[cameraId];
  return {
    ...collection,
    items
  };
}

export function favoriteCategoryLabel(collection: FavoriteCollection, cameraId: string): string {
  const categoryId = collection.items[cameraId];
  if (!categoryId) return "未分類";
  return collection.categories.find((category) => category.id === categoryId)?.name ?? "未分類";
}

export function matchesFavoriteCategoryFilter(
  collection: FavoriteCollection,
  cameraId: string,
  filter: FavoriteCategoryFilter
): boolean {
  if (!(cameraId in collection.items)) return false;
  return filter === undefined || collection.items[cameraId] === filter;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
