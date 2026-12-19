import { useMemo, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { InventoryItem } from '../types/ada';
import { normalizeText } from '../lib/matching';
import { getPhoto } from '../lib/photoDb';
import { createId, formatDateFr } from '../lib/storage';
import { EmptyState } from './EmptyState';

interface InventoryViewProps {
  items: InventoryItem[];
  categories: string[];
  onOpenScanModal: () => void;
  onAddManualItem: (item: InventoryItem, customCategory?: string) => void;
  onUpdateItem: (item: InventoryItem, customCategory?: string) => void;
  onAdjustQuantity: (itemId: string, delta: number) => void;
  onDeleteItem: (itemId: string) => void;
}

export function InventoryView({
  items,
  categories,
  onOpenScanModal,
  onAddManualItem,
  onUpdateItem,
  onAdjustQuantity,
  onDeleteItem,
}: InventoryViewProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState(categories[0] ?? 'Électronique');
  const [formCustomCategory, setFormCustomCategory] = useState('');
  const [formQty, setFormQty] = useState(1);
  const [formLocation, setFormLocation] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const [previewPhoto, setPreviewPhoto] = useState<{
    title: string;
    label?: string;
    dataUrl: string | null;
    loading: boolean;
  } | null>(null);

  const uniqueLocations = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.location?.trim()) set.add(item.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [items]);

  const filteredItems = useMemo(() => {
    const normQuery = normalizeText(query);
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (locationFilter !== 'all') {
        if (locationFilter === '__NONE__') {
          if (item.location?.trim()) return false;
        } else if ((item.location ?? '').trim() !== locationFilter) {
          return false;
        }
      }
      if (!normQuery) return true;
      const haystack = normalizeText(
        `${item.name} ${item.category} ${item.location ?? ''} ${item.notes ?? ''}`,
      );
      return haystack.includes(normQuery);
    });
  }, [items, query, categoryFilter, locationFilter]);

  const totalUnits = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0),
    [items],
  );

  const openAddModal = () => {
    setEditingItem(null);
    setFormName('');
    setFormCategory(categories[0] ?? 'Électronique');
    setFormCustomCategory('');
    setFormQty(1);
    setFormLocation('');
    setFormNotes('');
    setEditorOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormCategory(categories.includes(item.category) ? item.category : '__CUSTOM__');
    setFormCustomCategory(categories.includes(item.category) ? '' : item.category);
    setFormQty(item.quantity);
    setFormLocation(item.location ?? '');
    setFormNotes(item.notes ?? '');
    setEditorOpen(true);
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const isCustom = formCategory === '__CUSTOM__';
    const resolvedCategory = isCustom
      ? formCustomCategory.trim() || 'Autre'
      : formCategory;
    const now = new Date().toISOString();

    if (editingItem) {
      onUpdateItem(
        {
          ...editingItem,
          name: formName.trim(),
          category: resolvedCategory,
          quantity: Math.max(0, Math.round(formQty) || 0),
          location: formLocation.trim() || undefined,
          notes: formNotes.trim() || undefined,
          updatedAt: now,
        },
        isCustom && formCustomCategory.trim() ? formCustomCategory.trim() : undefined,
      );
    } else {
      onAddManualItem(
        {
          id: createId('inv'),
          name: formName.trim(),
          category: resolvedCategory,
          quantity: Math.max(0, Math.round(formQty) || 0),
          location: formLocation.trim() || undefined,
          notes: formNotes.trim() || undefined,
          addedAt: now,
          updatedAt: now,
        },
        isCustom && formCustomCategory.trim() ? formCustomCategory.trim() : undefined,
      );
    }
    setEditorOpen(false);
  };

  const handleViewPhoto = async (item: InventoryItem) => {
    if (!item.photoId) return;
    setPreviewPhoto({
      title: item.name,
      label: item.photoLabel,
      dataUrl: null,
      loading: true,
    });
    const dataUrl = await getPhoto(item.photoId);
    setPreviewPhoto({
      title: item.name,
      label: item.photoLabel,
      dataUrl,
      loading: false,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Inventaire</h1>
          <p className="mt-1 text-sm text-[#94A3B8] tabular-nums">
            {items.length} {items.length > 1 ? 'références' : 'référence'} · {totalUnits}{' '}
            {totalUnits > 1 ? 'unités en stock' : 'unité en stock'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0B1220] px-3.5 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Ajouter manuellement
          </button>
        </div>
      </div>

      {items.length > 0 ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher une pièce, catégorie ou boîte…"
              className="h-10 w-full rounded-lg border border-[#1E293B] bg-[#0B1220] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrer par catégorie"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 text-sm text-[#CBD5E1] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value="all">Toutes les catégories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par emplacement"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="h-10 rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 text-sm text-[#CBD5E1] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value="all">Tous les emplacements</option>
              <option value="__NONE__">Sans emplacement</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title="Votre inventaire est encore vide"
          description="Prenez ou importez une photo de vos composants, outils ou pièces informatiques. Vous validerez chaque ligne avant son ajout."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenScanModal}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                Analyser une photo
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Ajout manuel
              </button>
            </div>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" aria-hidden="true" />}
          title="Aucun résultat"
          description="Aucune pièce ne correspond à votre recherche ou aux filtres sélectionnés."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategoryFilter('all');
                setLocationFilter('all');
              }}
              className="min-h-[38px] rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-1.5 text-sm font-medium text-[#CBD5E1] hover:text-white"
            >
              Réinitialiser les filtres
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220]/85">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E293B] bg-[#0F172A]/70 text-xs font-medium text-[#94A3B8]">
                  <th className="px-4 py-3">Pièce</th>
                  <th className="w-40 px-4 py-3">Catégorie</th>
                  <th className="w-40 px-4 py-3">Emplacement</th>
                  <th className="w-36 px-4 py-3 text-right">Quantité</th>
                  <th className="w-28 px-4 py-3">Ajoutée le</th>
                  <th className="w-28 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="h-12 transition-colors hover:bg-[#0F172A]/60"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#F8FAFC]">{item.name}</p>
                      {(item.notes || item.confidence !== undefined) ? (
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {item.notes ? item.notes : null}
                          {item.notes && item.confidence !== undefined ? ' · ' : null}
                          {item.confidence !== undefined ? (
                            <span className="font-mono tabular-nums">
                              Confiance {item.confidence}%
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[#CBD5E1]">{item.category}</td>
                    <td className="px-4 py-3 text-[#94A3B8]">
                      {item.location ? item.location : <span className="text-[#475569]">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, -1)}
                          disabled={item.quantity <= 0}
                          aria-label={`Retirer une unité de ${item.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#1E293B] bg-[#060B14] text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white disabled:opacity-35"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span
                          className={`min-w-[2.25rem] text-right font-mono text-sm font-medium tabular-nums ${
                            item.quantity === 0 ? 'text-[#F87171]' : 'text-[#F8FAFC]'
                          }`}
                        >
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, 1)}
                          aria-label={`Ajouter une unité de ${item.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#1E293B] bg-[#060B14] text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                      {formatDateFr(item.addedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {item.photoId ? (
                          <button
                            type="button"
                            onClick={() => void handleViewPhoto(item)}
                            aria-label={`Voir la photo de ${item.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#38BDF8]/15 hover:text-[#38BDF8]"
                          >
                            <ImageIcon className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label={`Modifier ${item.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={`Supprimer ${item.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modale ajout / édition */}
      {editorOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-editor-title"
        >
          <form
            onSubmit={handleSaveEditor}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#1E293B] px-6 py-4">
              <h2 id="inv-editor-title" className="text-lg font-semibold text-[#F8FAFC]">
                {editingItem ? 'Modifier la pièce' : 'Ajouter une pièce'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Fermer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#1E293B]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label htmlFor="inv-name" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                  Nom de la pièce
                </label>
                <input
                  id="inv-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex. : Résistance 220 Ω 1/4 W"
                  className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="inv-category" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                    Catégorie
                  </label>
                  <select
                    id="inv-category"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#38BDF8] focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Nouvelle catégorie…</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-qty" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                    Quantité en stock
                  </label>
                  <input
                    id="inv-qty"
                    type="number"
                    min={0}
                    required
                    value={formQty}
                    onChange={(e) => setFormQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 font-mono text-sm tabular-nums text-[#F8FAFC] focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>
              </div>

              {formCategory === '__CUSTOM__' ? (
                <div>
                  <label htmlFor="inv-custom-cat" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                    Nom de la nouvelle catégorie
                  </label>
                  <input
                    id="inv-custom-cat"
                    type="text"
                    required
                    value={formCustomCategory}
                    onChange={(e) => setFormCustomCategory(e.target.value)}
                    placeholder="Ex. : Capteurs, Alimentation, Optique…"
                    className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="inv-location" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                  Emplacement physique (optionnel)
                </label>
                <input
                  id="inv-location"
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="Ex. : Boîte A2, Tiroir résistances, Étagère 1"
                  className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="inv-notes" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                  Notes / référence (optionnel)
                </label>
                <input
                  id="inv-notes"
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Ex. : tolérance 5%, connecteur JST-PH"
                  className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#1E293B] bg-[#060B14]/70 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[40px] rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
              >
                {editingItem ? 'Enregistrer' : 'Ajouter au stock'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Aperçu photo */}
      {previewPhoto ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1E293B] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#F8FAFC]">{previewPhoto.title}</h3>
                {previewPhoto.label ? (
                  <p className="text-xs text-[#64748B]">{previewPhoto.label}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Fermer l’aperçu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#1E293B]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-h-[260px] items-center justify-center bg-[#060B14] p-4">
              {previewPhoto.loading ? (
                <span className="text-sm text-[#94A3B8]">Chargement de la photo…</span>
              ) : previewPhoto.dataUrl ? (
                <img
                  src={previewPhoto.dataUrl}
                  alt={previewPhoto.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[70vh] w-auto rounded-lg object-contain"
                />
              ) : (
                <span className="text-sm text-[#94A3B8]">
                  La miniature locale de cette photo n’est plus disponible.
                </span>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
