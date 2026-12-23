import { Plus, RefreshCw, ServerOff, Search, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GoalCard } from '../components/GoalCard';
import { GoalEditSheet } from '../components/GoalEditSheet';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Spinner } from '../components/ui/spinner';
import { useGoalContext } from '../contexts/GoalContext';
import { GoalScope } from '../types';

type ScopeFilter = 'ALL' | GoalScope;

const SCOPE_OPTIONS: { value: ScopeFilter; label: string }[] = [
  { value: 'ALL', label: 'All Goals' },
  { value: 'YEARLY', label: 'Yearly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'STANDALONE', label: 'Standalone' },
];

export const GoalsPage = () => {
  const { goals, loading, error, fetchGoals, refreshGoals } = useGoalContext();
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  const handleRetry = async () => {
    setIsRetrying(true);
    await refreshGoals();
    setIsRetrying(false);
  };

  const filteredGoals = useMemo(() => {
    let result = goals;

    // Filter by scope
    if (scopeFilter !== 'ALL') {
      result = result.filter((g) => g.scope === scopeFilter);
    }

    // Filter by search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (g) => g.title.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q)
      );
    }

    return result;
  }, [goals, scopeFilter, searchQuery]);

  // Group goals by scope for the "ALL" view
  const groupedGoals = useMemo(() => {
    if (scopeFilter !== 'ALL') return null;

    const groups: { scope: GoalScope; label: string; goals: typeof goals }[] = [];
    const scopeOrder: GoalScope[] = ['YEARLY', 'MONTHLY', 'WEEKLY', 'STANDALONE'];

    for (const scope of scopeOrder) {
      const scopeGoals = filteredGoals.filter((g) => g.scope === scope);
      if (scopeGoals.length > 0) {
        const option = SCOPE_OPTIONS.find((o) => o.value === scope);
        groups.push({
          scope,
          label: option?.label || scope,
          goals: scopeGoals,
        });
      }
    }

    return groups;
  }, [filteredGoals, scopeFilter]);

  // Scope counts for badges
  const scopeCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: goals.length };
    for (const g of goals) {
      counts[g.scope] = (counts[g.scope] || 0) + 1;
    }
    return counts;
  }, [goals]);

  return (
    <main className="page-stack">
      <div className="toolbar">
        <h1>Goals</h1>
        <button className="primary-btn" onClick={() => setShowAddModal(true)}>
          <Plus size={18} />
          New goal
        </button>
      </div>
      <div className="toolbar goal-toolbar">
        <label className="search-box">
          <Search size={18} />
          <input
            type="search"
            aria-label="Search goals"
            placeholder="Search goals"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by scope"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value as ScopeFilter)}
        >
          {SCOPE_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label} ({scopeCounts[value] || 0})
            </option>
          ))}
        </select>
        <div className="segments" role="group" aria-label="Goal scope">
          {SCOPE_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              aria-pressed={scopeFilter === value}
              onClick={() => setScopeFilter(value)}
            >
              {label} {scopeCounts[value] || 0}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <Alert variant="destructive">
          <ServerOff />
          <AlertTitle>Couldn’t load goals</AlertTitle>
          <AlertDescription>
            <Button variant="outline" onClick={handleRetry} disabled={isRetrying}>
              <RefreshCw />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {loading && !goals.length && (
        <div className="empty" role="status">
          <Spinner />
          Loading goals…
        </div>
      )}
      {groupedGoals?.map((group) => (
        <section key={group.scope}>
          <h2 className="mb-3">{group.label} goals</h2>
          <div className="card-grid">
            {group.goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} onUpdate={refreshGoals} />
            ))}
          </div>
        </section>
      ))}
      {!groupedGoals && (
        <div className="card-grid">
          {filteredGoals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} onUpdate={refreshGoals} />
          ))}
        </div>
      )}
      {!loading && !error && !filteredGoals.length && (
        <div className="surface empty">
          <Target /> {goals.length ? 'No goals match these filters.' : 'No goals yet.'}
          {!!goals.length && (
            <button
              className="text-primary"
              onClick={() => {
                setScopeFilter('ALL');
                setSearchQuery('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      <GoalEditSheet
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSave={() => {
          void refreshGoals();
          setShowAddModal(false);
        }}
      />
    </main>
  );
};
