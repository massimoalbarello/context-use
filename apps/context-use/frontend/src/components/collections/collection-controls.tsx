import {
  type Collection,
  type CollectionFilter,
  type CollectionProperty,
  type CollectionQuery,
  MAX_COLLECTION_TITLE_LENGTH,
  MEMBER_TYPES,
} from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useId } from 'react';
import { DateRangeFilter } from '../knowledge/date-range-filter';
import { KeywordFilter } from '../knowledge/keyword-filter';
import { KnowledgeFilterPopover } from '../knowledge/knowledge-filter-popover';

function Choices<T extends string>({
  title,
  options,
  values,
  onChange,
}: {
  title: string;
  options: readonly T[];
  values: T[];
  onChange: (values: T[]) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 break-words font-medium text-xs">{title}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => {
          const active = values.includes(option);
          return (
            <Button
              key={option}
              type="button"
              variant={active ? 'secondary' : 'outline'}
              aria-pressed={active}
              size="sm"
              className="max-w-full"
              onClick={() =>
                onChange(active ? values.filter((value) => value !== option) : [...values, option])
              }
            >
              <span className="truncate">{option}</span>
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PropertyFilter({
  field,
  filters,
  apply,
}: {
  field: CollectionProperty;
  filters: CollectionFilter[];
  apply: (filters: CollectionFilter[]) => void;
}) {
  const inputId = useId();
  const property = field.key;
  const first = filters[0];
  if (field.type === 'category') {
    return (
      <Choices
        title={field.title}
        options={field.options}
        values={first?.operator === 'in' ? first.value : []}
        onChange={(value) => apply(value.length ? [{ property, operator: 'in', value }] : [])}
      />
    );
  }
  if (field.type === 'date') {
    const from = filters.find((f) => f.operator === 'onOrAfter');
    const to = filters.find((f) => f.operator === 'onOrBefore');
    return (
      <DateRangeFilter
        title={field.title}
        value={
          from && to && 'value' in from && 'value' in to
            ? { from: String(from.value), to: String(to.value) }
            : undefined
        }
        onApply={(range) =>
          apply(
            range
              ? [
                  { property, operator: 'onOrAfter', value: range.from },
                  { property, operator: 'onOrBefore', value: range.to },
                ]
              : [],
          )
        }
      />
    );
  }
  return (
    <KeywordFilter
      inputId={inputId}
      value={first?.operator === 'contains' ? first.value : ''}
      placeholder={`${field.title} contains`}
      maxLength={MAX_COLLECTION_TITLE_LENGTH}
      onApply={(value) => apply(value ? [{ property, operator: 'contains', value }] : [])}
    />
  );
}

export function CollectionControls({
  collection,
  query,
  onChange,
}: {
  collection: Collection;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
}) {
  const inputId = useId();
  const filters = query.filters ?? [];
  const filtered = Boolean(filters.length || query.resourceTypes);
  return (
    <div className="flex items-center gap-2">
      <KeywordFilter
        inputId={inputId}
        value={query.search ?? ''}
        placeholder="Search names and titles"
        maxLength={MAX_COLLECTION_TITLE_LENGTH}
        onApply={(search) => onChange({ ...query, search: search || undefined })}
      />
      {filtered && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onChange({ ...query, filters: undefined, resourceTypes: undefined })}
        >
          Clear filters
        </Button>
      )}
      <KnowledgeFilterPopover title="Filter collection" filtered={filtered}>
        <Choices
          title="Resource type"
          options={MEMBER_TYPES}
          values={query.resourceTypes ?? []}
          onChange={(types) =>
            onChange({ ...query, resourceTypes: types.length ? types : undefined })
          }
        />
        {collection.properties.map((field) => (
          <PropertyFilter
            key={field.key}
            field={field}
            filters={filters.filter((f) => f.property === field.key)}
            apply={(next) => {
              const updated = [...filters.filter((f) => f.property !== field.key), ...next];
              onChange({ ...query, filters: updated.length ? updated : undefined });
            }}
          />
        ))}
      </KnowledgeFilterPopover>
    </div>
  );
}
