'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FolderTree, Layers, Plus, Tag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

export default function CategoriesPage() {
  const { user } = useAuth();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const queryClient = useQueryClient();

  const hierarchyQuery = useQuery({
    queryKey: ['catalog-hierarchy'],
    queryFn: resources.catalogHierarchy,
  });

  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedColId, setSelectedColId] = useState<string>('');
  const [newDeptName, setNewDeptName] = useState('');
  const [newColName, setNewColName] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const createDeptMutation = useMutation({
    mutationFn: () => resources.createDepartment({ name: newDeptName.trim() }),
    onSuccess: (created) => {
      setNewDeptName('');
      setErrorMsg(null);
      setSelectedDeptId(created.id);
      setSelectedColId('');
      queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not create department');
    },
  });

  const createColMutation = useMutation({
    mutationFn: () => {
      if (!activeDept?.id) throw new Error('Select a department first');
      return resources.createCollection({ departmentId: activeDept.id, name: newColName.trim() });
    },
    onSuccess: (created) => {
      setNewColName('');
      setErrorMsg(null);
      setSelectedColId(created.id);
      queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not create collection');
    },
  });

  const createSubMutation = useMutation({
    mutationFn: () => {
      if (!activeDept?.id) throw new Error('Select a department first');
      return resources.createSubcategory({
        departmentId: activeDept.id,
        collectionId: activeCol?.id || undefined,
        name: newSubName.trim(),
      });
    },
    onSuccess: () => {
      setNewSubName('');
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not create subcategory');
    },
  });

  if (hierarchyQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading 3-level catalog hierarchy..." />
      </PageContainer>
    );
  }
  if (hierarchyQuery.isError) {
    return (
      <PageContainer>
        <ErrorState description="Catalog hierarchy could not be loaded." />
      </PageContainer>
    );
  }

  const departments = hierarchyQuery.data?.departments ?? [];
  const activeDept = departments.find((d) => d.id === selectedDeptId) ?? departments[0] ?? null;
  const collections = activeDept?.collections ?? [];
  const activeCol = collections.find((c) => c.id === selectedColId) ?? collections[0] ?? null;
  const subcategories = activeCol?.subcategories ?? [];

  return (
    <PageContainer>
      <PageHeader
        title="Catalog Hierarchy (Departments · Collections · Subcategories)"
        description="Organize products into a 3-level taxonomy for fast POS cascading filters and Excel bulk uploads."
        eyebrow="Catalog Structure"
      />

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Column 1: Departments */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Layers className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-black text-foreground">1. Departments ({departments.length})</h2>
              <p className="text-[13px] text-muted-foreground">e.g. iPhones, Accessories, Grocery</p>
            </div>
          </div>

          {!isSalesperson && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newDeptName.trim()) createDeptMutation.mutate();
              }}
              className="flex gap-2"
            >
              <input
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                placeholder="New department name..."
                className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-xs"
              />
              <button
                disabled={createDeptMutation.isPending || !newDeptName.trim()}
                className="h-9 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground disabled:opacity-50 inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>
          )}

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {departments.map((dept) => {
              const selected = activeDept?.id === dept.id;
              return (
                <div
                  key={dept.id}
                  onClick={() => {
                    setSelectedDeptId(dept.id);
                    setSelectedColId('');
                  }}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition-all ${
                    selected
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background hover:border-primary/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{dept.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {dept.collections.length} collections · {dept._count?.products ?? 0} items
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isSalesperson && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Archive department "${dept.name}"?`)) {
                            resources.archiveDepartment(dept.id).then(() =>
                              queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] }),
                            );
                          }
                        }}
                        className="rounded-lg p-1 text-muted-foreground hover:text-rose-600"
                        title="Archive department"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>
              );
            })}
            {departments.length === 0 && (
              <p className="text-xs text-muted-foreground py-6 text-center">No departments yet.</p>
            )}
          </div>
        </section>

        {/* Column 2: Collections / Series */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderTree className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-foreground truncate">
                2. Collections ({collections.length})
              </h2>
              <p className="text-[13px] text-muted-foreground truncate">
                Inside: <strong className="text-foreground">{activeDept?.name ?? 'Select Department'}</strong>
              </p>
            </div>
          </div>

          {!isSalesperson && activeDept && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newColName.trim()) createColMutation.mutate();
              }}
              className="flex gap-2"
            >
              <input
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="e.g. 17 Series, 18 Series..."
                className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-xs"
              />
              <button
                disabled={createColMutation.isPending || !newColName.trim()}
                className="h-9 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground disabled:opacity-50 inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>
          )}

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {collections.map((col) => {
              const selected = activeCol?.id === col.id;
              return (
                <div
                  key={col.id}
                  onClick={() => setSelectedColId(col.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition-all ${
                    selected
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background hover:border-primary/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{col.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(col.subcategories ?? []).length} subcategories · {col._count?.products ?? 0} items
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isSalesperson && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Archive collection "${col.name}"?`)) {
                            resources.archiveCollection(col.id).then(() =>
                              queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] }),
                            );
                          }
                        }}
                        className="rounded-lg p-1 text-muted-foreground hover:text-rose-600"
                        title="Archive collection"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>
              );
            })}
            {activeDept && collections.length === 0 && (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No collections in {activeDept.name} yet.
              </p>
            )}
          </div>
        </section>

        {/* Column 3: Subcategories */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Tag className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-foreground truncate">
                3. Subcategories ({subcategories.length})
              </h2>
              <p className="text-[13px] text-muted-foreground truncate">
                Inside: <strong className="text-foreground">{activeCol?.name ?? 'Select Collection'}</strong>
              </p>
            </div>
          </div>

          {!isSalesperson && activeDept && activeCol && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newSubName.trim()) createSubMutation.mutate();
              }}
              className="flex gap-2"
            >
              <input
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="e.g. Pro Max, Pro, Standard..."
                className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-xs"
              />
              <button
                disabled={createSubMutation.isPending || !newSubName.trim()}
                className="h-9 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground disabled:opacity-50 inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>
          )}

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {subcategories.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5"
              >
                <span className="text-xs font-bold text-foreground truncate">{sub.name}</span>
                {!isSalesperson && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Archive subcategory "${sub.name}"?`)) {
                        resources.archiveSubcategory(sub.id).then(() =>
                          queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] }),
                        );
                      }
                    }}
                    className="rounded-lg p-1 text-muted-foreground hover:text-rose-600"
                    title="Archive subcategory"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {activeCol && subcategories.length === 0 && (
              <p className="text-xs text-muted-foreground py-6 text-center">
                Optional — add subcategories under {activeCol.name} if needed.
              </p>
            )}
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
