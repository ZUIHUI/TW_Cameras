import { Check, FolderHeart, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  addFavoriteCategory,
  deleteFavoriteCategory,
  favoriteCategoryNameError,
  favoriteCategoryNameMaxLength,
  type FavoriteCollection,
  removeFavorite,
  renameFavoriteCategory,
  saveFavorite
} from "../favoriteStore";
import type { Camera } from "../types";

interface FavoriteCategoryDialogProps {
  camera?: Camera;
  collection: FavoriteCollection;
  onCancel: () => void;
  onCommit: (collection: FavoriteCollection) => void;
}

export function FavoriteCategoryDialog({
  camera,
  collection,
  onCancel,
  onCommit
}: FavoriteCategoryDialogProps) {
  const [draft, setDraft] = useState(collection);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    camera ? collection.items[camera.id] ?? null : null
  );
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryError, setNewCategoryError] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string>();
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingCategoryError, setEditingCategoryError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const newCategoryInputRef = useRef<HTMLInputElement>(null);
  const existingFavorite = Boolean(camera && camera.id in collection.items);
  const isAssignmentMode = Boolean(camera);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const timer = window.setTimeout(() => {
      const target = dialogRef.current?.querySelector<HTMLElement>(
        "input:checked, input:not([type='radio']), button:not([disabled])"
      );
      target?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      opener?.focus();
    };
  }, []);

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }

    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])"
      )
    ).filter((element) => !element.hasAttribute("hidden"));
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function createCategory(event: FormEvent) {
    event.preventDefault();
    const error = favoriteCategoryNameError(newCategoryName, draft.categories);
    if (error) {
      setNewCategoryError(error);
      newCategoryInputRef.current?.focus();
      return;
    }

    const categoryId = createCategoryId();
    const next = addFavoriteCategory(draft, categoryId, newCategoryName);
    setDraft(next);
    setNewCategoryName("");
    setNewCategoryError("");
    if (isAssignmentMode) setSelectedCategoryId(categoryId);
  }

  function startEditingCategory(categoryId: string, name: string) {
    setEditingCategoryId(categoryId);
    setEditingCategoryName(name);
    setEditingCategoryError("");
  }

  function finishEditingCategory() {
    if (!editingCategoryId) return;
    const error = favoriteCategoryNameError(editingCategoryName, draft.categories, editingCategoryId);
    if (error) {
      setEditingCategoryError(error);
      return;
    }

    setDraft((current) => renameFavoriteCategory(current, editingCategoryId, editingCategoryName));
    setEditingCategoryId(undefined);
    setEditingCategoryName("");
    setEditingCategoryError("");
  }

  function removeCategory(categoryId: string) {
    setDraft((current) => deleteFavoriteCategory(current, categoryId));
    if (selectedCategoryId === categoryId) setSelectedCategoryId(null);
    if (editingCategoryId === categoryId) {
      setEditingCategoryId(undefined);
      setEditingCategoryError("");
    }
  }

  function commitDialog() {
    if (camera) {
      onCommit(saveFavorite(draft, camera.id, selectedCategoryId));
      return;
    }
    onCommit(draft);
  }

  return (
    <div
      className="favorite-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      role="presentation"
    >
      <div
        aria-labelledby="favorite-dialog-title"
        aria-modal="true"
        className="favorite-dialog"
        onKeyDown={handleDialogKeyDown}
        ref={dialogRef}
        role="dialog"
      >
        <header className="favorite-dialog-header">
          <div className="favorite-dialog-heading">
            <FolderHeart size={21} />
            <div>
              <h2 id="favorite-dialog-title">{camera ? "收藏分類" : "管理收藏分類"}</h2>
              {camera && <p>{camera.title}</p>}
            </div>
          </div>
          <button aria-label="關閉分類視窗" className="icon-button" onClick={onCancel} title="關閉" type="button">
            <X size={18} />
          </button>
        </header>

        <div className="favorite-dialog-content">
          {camera && (
            <fieldset className="favorite-category-options">
              <legend>選擇一個分類</legend>
              <label className={selectedCategoryId === null ? "favorite-category-option active" : "favorite-category-option"}>
                <input
                  checked={selectedCategoryId === null}
                  name="favorite-category"
                  onChange={() => setSelectedCategoryId(null)}
                  type="radio"
                />
                <span>
                  <strong>未分類</strong>
                  <small>先收藏，之後再整理</small>
                </span>
              </label>
              {draft.categories.map((category) => (
                <label
                  className={selectedCategoryId === category.id ? "favorite-category-option active" : "favorite-category-option"}
                  key={category.id}
                >
                  <input
                    checked={selectedCategoryId === category.id}
                    name="favorite-category"
                    onChange={() => setSelectedCategoryId(category.id)}
                    type="radio"
                  />
                  <span>
                    <strong>{category.name}</strong>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {!camera && (
            <div className="favorite-category-manager" aria-label="自訂分類清單">
              {draft.categories.length === 0 && (
                <p className="favorite-dialog-empty">目前沒有自訂分類。你仍可使用「未分類」。</p>
              )}
              {draft.categories.map((category) => (
                <div className="favorite-category-manager-row" key={category.id}>
                  {editingCategoryId === category.id ? (
                    <div className="favorite-category-edit-block">
                      <input
                        aria-invalid={Boolean(editingCategoryError)}
                        aria-label={`重新命名 ${category.name}`}
                        maxLength={favoriteCategoryNameMaxLength}
                        onChange={(event) => {
                          setEditingCategoryName(event.target.value);
                          if (editingCategoryError) setEditingCategoryError("");
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            finishEditingCategory();
                          }
                        }}
                        value={editingCategoryName}
                      />
                      {editingCategoryError && <small className="field-error">{editingCategoryError}</small>}
                    </div>
                  ) : (
                    <span className="favorite-category-manager-name">{category.name}</span>
                  )}
                  <div className="favorite-category-manager-actions">
                    {editingCategoryId === category.id ? (
                      <button aria-label="儲存分類名稱" className="icon-button compact" onClick={finishEditingCategory} type="button">
                        <Check size={16} />
                      </button>
                    ) : (
                      <button
                        aria-label={`重新命名 ${category.name}`}
                        className="icon-button compact"
                        onClick={() => startEditingCategory(category.id, category.name)}
                        type="button"
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      aria-label={`刪除 ${category.name}`}
                      className="icon-button compact danger"
                      onClick={() => removeCategory(category.id)}
                      title="刪除後，點位會移到未分類"
                      type="button"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form className="favorite-category-create" onSubmit={createCategory}>
            <label htmlFor="new-favorite-category">新增自訂分類</label>
            <div className="favorite-category-create-row">
              <input
                aria-describedby={newCategoryError ? "new-favorite-category-error" : undefined}
                aria-invalid={Boolean(newCategoryError)}
                id="new-favorite-category"
                maxLength={favoriteCategoryNameMaxLength}
                onChange={(event) => {
                  setNewCategoryName(event.target.value);
                  if (newCategoryError) setNewCategoryError("");
                }}
                placeholder="例如：通勤、家人、旅遊"
                ref={newCategoryInputRef}
                type="text"
                value={newCategoryName}
              />
              <button className="action-button" type="submit">
                <Plus size={16} />
                新增
              </button>
            </div>
            {newCategoryError && <small className="field-error" id="new-favorite-category-error">{newCategoryError}</small>}
            <small className="field-hint">最多 {favoriteCategoryNameMaxLength} 個字，名稱不可重複。</small>
          </form>
        </div>

        <footer className="favorite-dialog-footer">
          {camera && existingFavorite ? (
            <button className="action-button danger" onClick={() => onCommit(removeFavorite(collection, camera.id))} type="button">
              <Trash2 size={16} />
              移除收藏
            </button>
          ) : <span />}
          <div className="favorite-dialog-primary-actions">
            <button className="action-button" onClick={onCancel} type="button">取消</button>
            <button className="action-button active" onClick={commitDialog} type="button">
              <Check size={16} />
              {camera ? "儲存收藏" : "儲存變更"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function createCategoryId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (typeof cryptoApi?.randomUUID === "function") return `favorite-${cryptoApi.randomUUID()}`;
  return `favorite-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
