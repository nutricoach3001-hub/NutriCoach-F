import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { EmptyState } from '../EmptyState/EmptyState';
import { api } from '../../data/api';
import './DietPlanEditor.css';

export interface DietPlanRow {
  time: string;
  meal: string;
  foodItem: string;
  suggestedQuantity: string;
}

export interface DietPlanData {
  _id?: string;
  client?: string | null;
  title?: string;
  rows?: DietPlanRow[];
  hydration?: string;
  caution?: string;
  principles?: string[];
  beginner?: string;
  intermediate?: string;
  advanced?: string;
  weightLoss?: string;
  fileUrl?: string | null;
  updatedAt?: string;
}

interface DietPlanDraft {
  title: string;
  rows: DietPlanRow[];
  hydration: string;
  caution: string;
  principles: string[];
}

interface DietPlanEditorProps {
  clientId?: string;
  initialPlan?: DietPlanData | null;
  readOnly?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

const DEFAULT_EMPTY_ROWS = 5;

const createEmptyRow = (): DietPlanRow => ({
  time: '',
  meal: '',
  foodItem: '',
  suggestedQuantity: ''
});

const ensureRows = (rows?: DietPlanRow[]): DietPlanRow[] => {
  if (rows && rows.length > 0) {
    return rows.map((r) => ({
      time: r.time || '',
      meal: r.meal || '',
      foodItem: r.foodItem || '',
      suggestedQuantity: r.suggestedQuantity || ''
    }));
  }
  return Array.from({ length: DEFAULT_EMPTY_ROWS }, createEmptyRow);
};

const toDraft = (plan: DietPlanData | null | undefined, padEmpty = false): DietPlanDraft => ({
  title: plan?.title || '',
  rows: padEmpty ? ensureRows(plan?.rows) : (plan?.rows || []).map((r) => ({
    time: r.time || '',
    meal: r.meal || '',
    foodItem: r.foodItem || '',
    suggestedQuantity: r.suggestedQuantity || ''
  })),
  hydration: plan?.hydration || '',
  caution: plan?.caution || '',
  principles: (plan?.principles || []).map((p) => p || '')
});

const normalizeForCompare = (draft: DietPlanDraft) =>
  JSON.stringify({
    title: draft.title.trim(),
    rows: draft.rows
      .map((r) => ({
        time: r.time.trim(),
        meal: r.meal.trim(),
        foodItem: r.foodItem.trim(),
        suggestedQuantity: r.suggestedQuantity.trim()
      }))
      .filter((r) => r.time || r.meal || r.foodItem || r.suggestedQuantity),
    hydration: draft.hydration.trim(),
    caution: draft.caution.trim(),
    principles: draft.principles.map((p) => p.trim()).filter(Boolean)
  });

export const hasStructuredDietPlan = (plan: DietPlanData | null | undefined): boolean => {
  if (!plan) return false;
  if ((plan.title || '').trim() || (plan.hydration || '').trim() || (plan.caution || '').trim()) {
    return true;
  }
  if ((plan.principles || []).some((p) => (p || '').trim())) return true;
  return (plan.rows || []).some(
    (r) =>
      (r.time || '').trim() ||
      (r.meal || '').trim() ||
      (r.foodItem || '').trim() ||
      (r.suggestedQuantity || '').trim()
  );
};

const LEGACY_SECTIONS: Array<{ key: keyof DietPlanData; label: string }> = [
  { key: 'beginner', label: 'Beginner (1–7 Days)' },
  { key: 'intermediate', label: 'Intermediate (8–20 Days)' },
  { key: 'advanced', label: 'Advanced (21+ Days)' },
  { key: 'weightLoss', label: 'Weight Loss Challenge' }
];

export const DietPlanEditor: React.FC<DietPlanEditorProps> = ({
  clientId,
  initialPlan = null,
  readOnly = false,
  onDirtyChange
}) => {
  const [plan, setPlan] = useState<DietPlanData | null>(initialPlan);
  const [draft, setDraft] = useState<DietPlanDraft>(() => toDraft(initialPlan, false));
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(!readOnly && !!clientId);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const activeRequestRef = useRef(0);

  const loadClientPlan = async (targetClientId: string) => {
    const reqId = ++activeRequestRef.current;
    setIsLoading(true);
    setError(null);
    setSuccess(null);
    setIsEditing(false);
    setPlan(null);
    setDraft(toDraft(null, false));
    try {
      const res = await api.getClientDietPlan(targetClientId);
      if (reqId !== activeRequestRef.current) return;
      const fetched: DietPlanData | null = res?.data || null;
      setPlan(fetched);
      setDraft(toDraft(fetched, false));
    } catch (err: any) {
      if (reqId !== activeRequestRef.current) return;
      setError(err?.message || 'Failed to load diet plan.');
    } finally {
      if (reqId === activeRequestRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (readOnly) {
      setPlan(initialPlan);
      setDraft(toDraft(initialPlan, false));
      setIsLoading(false);
      setIsEditing(false);
      return;
    }
    if (!clientId) {
      setPlan(null);
      setDraft(toDraft(null, false));
      setIsLoading(false);
      setIsEditing(false);
      return;
    }
    loadClientPlan(clientId);
  }, [clientId, readOnly, initialPlan]);

  const savedSnapshot = useMemo(() => normalizeForCompare(toDraft(plan, false)), [plan]);
  const isDirty = isEditing && normalizeForCompare(draft) !== savedSnapshot;

  useEffect(() => {
    if (readOnly) return;
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange, readOnly]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const hasStructured = hasStructuredDietPlan(plan);
  const legacyEntries = LEGACY_SECTIONS
    .map(({ key, label }) => ({ label, text: String(plan?.[key] || '').trim() }))
    .filter((entry) => entry.text.length > 0);
  const hasAnyPlan = hasStructured || legacyEntries.length > 0 || Boolean(plan?.fileUrl);

  const startEditing = () => {
    setDraft(toDraft(plan, true));
    setError(null);
    setSuccess(null);
    setIsEditing(true);
  };

  const handleCancel = () => {
    if (isDirty && !window.confirm('Discard unsaved diet plan changes?')) return;
    setDraft(toDraft(plan, false));
    setError(null);
    setIsEditing(false);
  };

  const updateCell = (rowIndex: number, field: keyof DietPlanRow, value: string) => {
    setSuccess(null);
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((row, idx) => (idx === rowIndex ? { ...row, [field]: value } : row))
    }));
  };

  const addRow = () => {
    setDraft((prev) => ({ ...prev, rows: [...prev.rows, createEmptyRow()] }));
  };

  const removeRow = (rowIndex: number) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.length > 1 ? prev.rows.filter((_, idx) => idx !== rowIndex) : [createEmptyRow()]
    }));
  };

  const addPrinciple = () => {
    setDraft((prev) => ({ ...prev, principles: [...prev.principles, ''] }));
  };

  const updatePrinciple = (idx: number, value: string) => {
    setSuccess(null);
    setDraft((prev) => ({
      ...prev,
      principles: prev.principles.map((p, i) => (i === idx ? value : p))
    }));
  };

  const removePrinciple = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      principles: prev.principles.filter((_, i) => i !== idx)
    }));
  };

  const handleSave = async () => {
    if (!clientId) return;
    const cleanedRows = draft.rows
      .map((r) => ({
        time: r.time.trim(),
        meal: r.meal.trim(),
        foodItem: r.foodItem.trim(),
        suggestedQuantity: r.suggestedQuantity.trim()
      }))
      .filter((r) => r.time || r.meal || r.foodItem || r.suggestedQuantity);
    const cleanedPrinciples = draft.principles.map((p) => p.trim()).filter(Boolean);
    const cleanedTitle = draft.title.trim();
    const cleanedHydration = draft.hydration.trim();
    const cleanedCaution = draft.caution.trim();

    if (
      cleanedRows.length === 0 &&
      cleanedPrinciples.length === 0 &&
      !cleanedTitle &&
      !cleanedHydration &&
      !cleanedCaution &&
      legacyEntries.length === 0 &&
      !plan?.fileUrl
    ) {
      setError('Please add at least one diet plan entry before saving.');
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.uploadDietPlan({
        clientId,
        title: cleanedTitle,
        rows: cleanedRows,
        hydration: cleanedHydration,
        caution: cleanedCaution,
        principles: cleanedPrinciples
      });
      if (res?.success) {
        const saved: DietPlanData = res.data;
        setPlan(saved);
        setDraft(toDraft(saved, false));
        setIsEditing(false);
        setSuccess('Diet plan saved successfully.');
      } else {
        setError(res?.message || 'Failed to save diet plan.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save diet plan.');
    } finally {
      setIsSaving(false);
    }
  };

  const displayRows = isEditing ? draft.rows : (plan?.rows || []);
  const displayPrinciples = isEditing
    ? draft.principles
    : (plan?.principles || []).filter((p) => (p || '').trim());

  const content = (
    <>
      {error && (
        <div className="diet-sheet-banner error" role="alert">
          {error}
          {!isEditing && !readOnly && clientId && (
            <Button variant="secondary" size="sm" onClick={() => loadClientPlan(clientId)}>
              Retry
            </Button>
          )}
        </div>
      )}
      {success && (
        <div className="diet-sheet-banner success" role="status">
          {success}
        </div>
      )}

      {plan?.fileUrl && !readOnly && (
        <div className="diet-sheet-pdf-bar">
          <div>
            <strong>Attached PDF Diet Sheet</strong>
            <div className="diet-sheet-subtitle">Previously uploaded PDF linked to this client.</div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => window.open(plan.fileUrl!, '_blank')}>
            Open PDF
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="diet-sheet-subtitle">Loading diet plan...</div>
      ) : !isEditing && !hasStructured ? (
        readOnly ? null : (
          <EmptyState
            icon="🥗"
            title={hasAnyPlan ? 'No table diet plan created yet' : 'No diet plan created yet'}
            subtitle={
              hasAnyPlan
                ? 'Add a structured meal plan table for this client. Existing attachments and legacy notes below are preserved.'
                : 'Create a structured diet plan table exclusively for this client.'
            }
            ctaLabel="Add Diet Plan"
            onCta={startEditing}
          />
        )
      ) : (
        <>
          <div className="diet-sheet-scroll">
            <table className={`diet-sheet-table${isEditing ? ' editing' : ''}`}>
              <colgroup>
                <col className="diet-sheet-col-time" />
                <col className="diet-sheet-col-meal" />
                <col className="diet-sheet-col-food" />
                <col className="diet-sheet-col-qty" />
                {isEditing && <col className="diet-sheet-col-action" />}
              </colgroup>
              <thead>
                {(isEditing || (plan?.title || '').trim()) && (
                  <tr>
                    <th
                      colSpan={isEditing ? 5 : 4}
                      className={`diet-sheet-title-cell${isEditing ? ' editing' : ''}`}
                    >
                      {isEditing ? (
                        <input
                          type="text"
                          className="diet-sheet-cell-input diet-sheet-title-input"
                          aria-label="Diet plan title"
                          placeholder="Plan title (optional)"
                          value={draft.title}
                          onChange={(e) => {
                            setSuccess(null);
                            setDraft((prev) => ({ ...prev, title: e.target.value }));
                          }}
                        />
                      ) : (
                        plan?.title
                      )}
                    </th>
                  </tr>
                )}
                <tr className="diet-sheet-cols">
                  <th>Time</th>
                  <th>Meal</th>
                  <th>Food Items</th>
                  <th>Suggested Quantity</th>
                  {isEditing && <th aria-label="Row actions" />}
                </tr>
              </thead>
              <tbody>
                {displayRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="diet-sheet-view-cell" style={{ textAlign: 'center', color: 'var(--grey-500)' }}>
                      No meal rows added.
                    </td>
                  </tr>
                ) : (
                  displayRows.map((row, idx) => (
                    <tr key={idx}>
                      {isEditing ? (
                        <>
                          <td>
                            <input
                              type="text"
                              className="diet-sheet-cell-input"
                              aria-label={`Row ${idx + 1} Time`}
                              value={row.time}
                              onChange={(e) => updateCell(idx, 'time', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="diet-sheet-cell-input"
                              aria-label={`Row ${idx + 1} Meal`}
                              value={row.meal}
                              onChange={(e) => updateCell(idx, 'meal', e.target.value)}
                            />
                          </td>
                          <td>
                            <textarea
                              rows={1}
                              className="diet-sheet-cell-input"
                              aria-label={`Row ${idx + 1} Food Items`}
                              value={row.foodItem}
                              onChange={(e) => updateCell(idx, 'foodItem', e.target.value)}
                            />
                          </td>
                          <td>
                            <textarea
                              rows={1}
                              className="diet-sheet-cell-input"
                              aria-label={`Row ${idx + 1} Suggested Quantity`}
                              value={row.suggestedQuantity}
                              onChange={(e) => updateCell(idx, 'suggestedQuantity', e.target.value)}
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="diet-sheet-row-delete"
                              title="Remove row"
                              aria-label={`Remove row ${idx + 1}`}
                              disabled={draft.rows.length <= 1}
                              onClick={() => removeRow(idx)}
                            >
                              ×
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="diet-sheet-view-cell">{row.time}</td>
                          <td className="diet-sheet-view-cell">{row.meal}</td>
                          <td className="diet-sheet-view-cell">{row.foodItem}</td>
                          <td className="diet-sheet-view-cell">{row.suggestedQuantity}</td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {isEditing && (
            <div className="diet-sheet-toolbar">
              <Button variant="secondary" size="sm" onClick={addRow}>
                + Add Row
              </Button>
            </div>
          )}

          {(isEditing || (plan?.hydration || '').trim() || (plan?.caution || '').trim()) && (
            <div className="diet-sheet-notes">
              {(isEditing || (plan?.hydration || '').trim()) && (
                <div className="diet-sheet-note-row">
                  <div className="diet-sheet-note-label">Hydration:</div>
                  {isEditing ? (
                    <input
                      type="text"
                      className="diet-sheet-cell-input"
                      aria-label="Hydration"
                      value={draft.hydration}
                      onChange={(e) => {
                        setSuccess(null);
                        setDraft((prev) => ({ ...prev, hydration: e.target.value }));
                      }}
                    />
                  ) : (
                    <div className="diet-sheet-view-cell">{plan?.hydration}</div>
                  )}
                </div>
              )}
              {(isEditing || (plan?.caution || '').trim()) && (
                <div className="diet-sheet-note-row">
                  <div className="diet-sheet-note-label caution">Caution:</div>
                  {isEditing ? (
                    <input
                      type="text"
                      className="diet-sheet-cell-input"
                      aria-label="Caution"
                      value={draft.caution}
                      onChange={(e) => {
                        setSuccess(null);
                        setDraft((prev) => ({ ...prev, caution: e.target.value }));
                      }}
                    />
                  ) : (
                    <div className="diet-sheet-view-cell" style={{ color: 'var(--danger)' }}>{plan?.caution}</div>
                  )}
                </div>
              )}
            </div>
          )}

          {(isEditing || displayPrinciples.length > 0) && (
            <div className="diet-sheet-principles">
              <div className="diet-sheet-principles-header">
                <span>Important Diet Principles</span>
                {isEditing && (
                  <Button variant="secondary" size="sm" onClick={addPrinciple}>
                    + Add Principle
                  </Button>
                )}
              </div>
              {displayPrinciples.length === 0 ? (
                <div className="diet-sheet-view-cell" style={{ color: 'var(--grey-500)', fontSize: '0.85rem' }}>
                  No principles added.
                </div>
              ) : (
                displayPrinciples.map((principle, idx) => (
                  <div key={idx} className="diet-sheet-principle-row">
                    <div className="diet-sheet-principle-num">{idx + 1}.</div>
                    {isEditing ? (
                      <>
                        <input
                          type="text"
                          className="diet-sheet-cell-input"
                          aria-label={`Principle ${idx + 1}`}
                          value={principle}
                          onChange={(e) => updatePrinciple(idx, e.target.value)}
                        />
                        <button
                          type="button"
                          className="diet-sheet-row-delete"
                          title="Remove principle"
                          aria-label={`Remove principle ${idx + 1}`}
                          onClick={() => removePrinciple(idx)}
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <div className="diet-sheet-view-cell" style={{ gridColumn: 'span 2' }}>
                        {principle}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {!readOnly && legacyEntries.length > 0 && (
        <details className="diet-sheet-legacy">
          <summary>Legacy Text Plan ({legacyEntries.length})</summary>
          {legacyEntries.map((entry) => (
            <div key={entry.label} className="diet-sheet-legacy-item">
              <strong>{entry.label}</strong>
              <div style={{ marginTop: '0.25rem' }}>{entry.text}</div>
            </div>
          ))}
        </details>
      )}
    </>
  );

  if (readOnly) {
    return <div>{content}</div>;
  }

  return (
    <div className="main-card diet-sheet-card">
      <div className="diet-sheet-header">
        <div>
          <h4>Diet Plan</h4>
          <p className="diet-sheet-subtitle">
            Structured meal plan exclusively for this client.
          </p>
        </div>
        {!isLoading && (
          <div className="diet-sheet-actions">
            {isEditing ? (
              <>
                <Button variant="secondary" size="sm" onClick={handleCancel} disabled={isSaving}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={handleSave} disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </Button>
              </>
            ) : hasStructured ? (
              <Button variant="secondary" size="sm" onClick={startEditing}>
                Edit Diet Plan
              </Button>
            ) : null}
          </div>
        )}
      </div>
      {content}
    </div>
  );
};
