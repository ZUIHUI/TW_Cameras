import assert from "node:assert/strict";
import test from "node:test";
import {
  addFavoriteCategory,
  createEmptyFavoriteCollection,
  deleteFavoriteCategory,
  favoriteCategoryLabel,
  favoriteCategoryNameError,
  matchesFavoriteCategoryFilter,
  parseFavoriteCollection,
  removeFavorite,
  renameFavoriteCategory,
  saveFavorite,
  serializeFavoriteCollection
} from "../src/favoriteStore";

test("legacy favorite arrays migrate to uncategorized version 2 items", () => {
  assert.deepEqual(parseFavoriteCollection(JSON.stringify(["camera-1", "camera-2", 3, "camera-1"])), {
    version: 2,
    categories: [],
    items: {
      "camera-1": null,
      "camera-2": null
    }
  });
});

test("version 2 favorites sanitize invalid categories and assignments", () => {
  const parsed = parseFavoriteCollection(JSON.stringify({
    version: 2,
    categories: [
      { id: "travel", name: "  旅行  " },
      { id: "duplicate", name: "旅行" },
      { id: "", name: "無效" }
    ],
    items: {
      "camera-1": "travel",
      "camera-2": "missing",
      "camera-3": 42
    }
  }));

  assert.deepEqual(parsed, {
    version: 2,
    categories: [{ id: "travel", name: "旅行" }],
    items: {
      "camera-1": "travel",
      "camera-2": null
    }
  });
  assert.deepEqual(parseFavoriteCollection("not-json"), createEmptyFavoriteCollection());
});

test("favorite collections serialize and parse without losing data", () => {
  const collection = {
    version: 2 as const,
    categories: [{ id: "daily", name: "每日查看" }],
    items: { "camera-1": "daily", "camera-2": null }
  };
  assert.deepEqual(parseFavoriteCollection(serializeFavoriteCollection(collection)), collection);
});

test("category names are trimmed, length limited, and unique", () => {
  const categories = [{ id: "daily", name: "每日查看" }];
  assert.equal(favoriteCategoryNameError("   ", categories), "請輸入分類名稱。");
  assert.equal(favoriteCategoryNameError("每日查看", categories), "已有相同名稱的分類。");
  assert.equal(favoriteCategoryNameError("每日查看", categories, "daily"), "");
  assert.match(favoriteCategoryNameError("二十一個字二十一個字二十一個字二十一個字二十一", categories), /20/);
});

test("favorites can be assigned, moved, and removed", () => {
  let collection = addFavoriteCategory(createEmptyFavoriteCollection(), "travel", "旅行");
  collection = saveFavorite(collection, "camera-1", "travel");
  assert.equal(favoriteCategoryLabel(collection, "camera-1"), "旅行");

  collection = saveFavorite(collection, "camera-1", null);
  assert.equal(favoriteCategoryLabel(collection, "camera-1"), "未分類");
  assert.equal(matchesFavoriteCategoryFilter(collection, "camera-1", undefined), true);
  assert.equal(matchesFavoriteCategoryFilter(collection, "camera-1", null), true);
  assert.equal(matchesFavoriteCategoryFilter(collection, "camera-1", "travel"), false);
  assert.equal(matchesFavoriteCategoryFilter(collection, "missing", undefined), false);

  collection = removeFavorite(collection, "camera-1");
  assert.equal("camera-1" in collection.items, false);
});

test("renaming and deleting a category keeps favorites safe", () => {
  let collection = addFavoriteCategory(createEmptyFavoriteCollection(), "travel", "旅行");
  collection = saveFavorite(collection, "camera-1", "travel");
  collection = renameFavoriteCategory(collection, "travel", "常用路線");
  assert.equal(favoriteCategoryLabel(collection, "camera-1"), "常用路線");

  collection = deleteFavoriteCategory(collection, "travel");
  assert.deepEqual(collection.categories, []);
  assert.equal(collection.items["camera-1"], null);
  assert.equal(favoriteCategoryLabel(collection, "camera-1"), "未分類");
});
