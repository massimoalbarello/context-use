import {
  type CollectionFilter,
  type CollectionProperty,
  type CollectionQuery,
  InvalidTemporalCoverageError,
  MAX_COLLECTION_TITLE_LENGTH,
  MEMBER_TYPES,
  parseTemporalCoverage,
} from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui/popover';
import { ArrowDown, ArrowUp, ArrowUpDown, ListFilter, Search } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import {
  calendarDateRangeExpression,
  temporalCoverageExpression,
} from '../../lib/temporal-coverage';
import { DateRangeFilter } from '../knowledge/date-range-filter';
import { KeywordFilter } from '../knowledge/keyword-filter';
import { TableHead } from '../ui/table';
import { propertyIcons } from './collection-properties';
import { ColumnHandle, type ColumnOrder, useColumnDrop } from './column-order';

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
    <fieldset className="grid min-w-0 gap-2">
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

function selectedInterval(filter?: CollectionFilter) {
  if (filter?.operator !== 'overlaps') {
    return;
  }
  try {
    const { bounds } = parseTemporalCoverage(filter.value);
    if (bounds.end !== null) {
      return {
        from: temporalCoverageExpression(new Date(bounds.start)),
        to: temporalCoverageExpression(new Date(bounds.end - 1)),
      };
    }
  } catch (error) {
    if (!(error instanceof InvalidTemporalCoverageError)) {
      throw error;
    }
  }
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
  const property = field.key;
  const first = filters[0];
  const from = filters.find((f) => f.operator === 'onOrAfter');
  const to = filters.find((f) => f.operator === 'onOrBefore');
  return (
    <>
      {field.type === 'category' && (
        <Choices
          title="Options"
          options={field.options}
          values={first?.operator === 'in' ? first.value : []}
          onChange={(value) => apply(value.length ? [{ property, operator: 'in', value }] : [])}
        />
      )}
      {field.type === 'date' && (
        <DateRangeFilter
          title="Date range"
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
      )}
      {field.type === 'pageInterval' && (
        <DateRangeFilter
          title="Overlaps date range"
          value={selectedInterval(first)}
          onApply={(range) =>
            apply(
              range
                ? [{ property, operator: 'overlaps', value: calendarDateRangeExpression(range) }]
                : [],
            )
          }
        />
      )}
      <div className={cn('flex gap-1', field.type !== 'text' && 'border-t pt-3')}>
        {(['isEmpty', 'isNotEmpty'] as const).map((operator) => {
          const active = first?.operator === operator;
          return (
            <Button
              key={operator}
              type="button"
              size="sm"
              variant={active ? 'secondary' : 'outline'}
              aria-pressed={active}
              onClick={() => apply(active ? [] : [{ property, operator }])}
            >
              {operator === 'isEmpty' ? 'Is empty' : 'Is not empty'}
            </Button>
          );
        })}
      </div>
    </>
  );
}

const popoverClass =
  'grid max-h-[min(var(--available-height),calc(100dvh-1rem))] w-72 max-w-[calc(100vw-1rem)] grid-cols-1 gap-3 overflow-y-auto p-3';

function ColumnSearch({
  field,
  value,
  onApply,
}: {
  field?: CollectionProperty;
  value: string;
  onApply: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const inputId = useId();
  const label = `Search ${field?.title ?? 'Name'}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant={value ? 'secondary' : 'ghost'}
            aria-label={label}
            aria-pressed={Boolean(value)}
            title={value ? `${label} for “${value}”` : label}
          />
        }
      >
        <Search className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={label} className={popoverClass}>
        <KeywordFilter
          inputId={inputId}
          value={value}
          placeholder={label}
          maxLength={MAX_COLLECTION_TITLE_LENGTH}
          onApply={(next) => {
            onApply(next);
            if (next) {
              setOpen(false);
            }
          }}
        />
        {field?.type === 'date' && (
          <p className="text-muted-foreground text-xs">
            Enter a date or part of one, such as 2026-12 or 2026-12-15.
          </p>
        )}
        {field?.type === 'pageInterval' && (
          <p className="text-muted-foreground text-xs">
            Search the interval as entered, such as 2026-03. Use the date filter to find overlapping
            intervals.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ColumnFilter({
  title,
  active,
  clear,
  children,
}: {
  title: string;
  active: boolean;
  clear: () => void;
  children: ReactNode;
}) {
  const label = `Filter ${title}`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant={active ? 'secondary' : 'ghost'}
            aria-label={label}
            title={label}
            aria-pressed={active}
          />
        }
      >
        <ListFilter aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className={popoverClass}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="break-words font-medium text-sm">{label}</h2>
          {active && (
            <Button type="button" size="xs" variant="ghost" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function ColumnSort({
  title,
  direction,
  onChange,
}: {
  title: string;
  direction?: 'asc' | 'desc';
  onChange: (direction?: 'asc' | 'desc') => void;
}) {
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown;
  const next = direction === 'desc' ? undefined : direction === 'asc' ? 'desc' : 'asc';
  return (
    <Button
      type="button"
      size="icon-sm"
      variant={direction ? 'secondary' : 'ghost'}
      aria-label={`Sort by ${title}`}
      title={
        next ? `Sort by ${title} ${next === 'asc' ? 'ascending' : 'descending'}` : 'Clear sort'
      }
      onClick={() => onChange(next)}
    >
      <Icon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

type ColumnProps = {
  field?: CollectionProperty;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
};

function ColumnActions({ field, query, onChange, sort }: ColumnProps & { sort: ReactNode }) {
  if (!field) {
    return (
      <>
        <ColumnFilter
          title="Name"
          active={Boolean(query.resourceTypes?.length)}
          clear={() => onChange({ ...query, resourceTypes: undefined })}
        >
          <Choices
            title="Resource type"
            options={MEMBER_TYPES}
            values={query.resourceTypes ?? []}
            onChange={(types) =>
              onChange({ ...query, resourceTypes: types.length ? types : undefined })
            }
          />
        </ColumnFilter>
        {sort}
        <ColumnSearch
          value={query.search ?? ''}
          onApply={(value) => onChange({ ...query, search: value || undefined })}
        />
      </>
    );
  }
  const filters = query.filters ?? [];
  const others = filters.filter((f) => f.property !== field.key);
  const matches = filters.filter((f) => f.property === field.key);
  const selected = matches.filter((f) => f.operator !== 'contains');
  const keyword = matches.find((f) => f.operator === 'contains');
  function apply(column: CollectionFilter[]) {
    const updated = [...others, ...column];
    onChange({ ...query, filters: updated.length ? updated : undefined });
  }
  function applyFilter(next: CollectionFilter[]) {
    apply(keyword ? [...next, keyword] : next);
  }
  return (
    <>
      <ColumnFilter title={field.title} active={selected.length > 0} clear={() => applyFilter([])}>
        <PropertyFilter field={field} filters={selected} apply={applyFilter} />
      </ColumnFilter>
      {sort}
      <ColumnSearch
        field={field}
        value={keyword?.operator === 'contains' ? keyword.value : ''}
        onApply={(value) =>
          apply(
            value ? [...selected, { property: field.key, operator: 'contains', value }] : selected,
          )
        }
      />
    </>
  );
}

export function CollectionColumnHeader({
  field,
  query,
  onChange,
  order,
}: ColumnProps & { order?: ColumnOrder }) {
  const title = field?.title ?? 'Name';
  const property = field?.key ?? null;
  const Icon = field && propertyIcons[field.type];
  const direction = query.sort?.property === property ? query.sort.direction : undefined;
  const drop = useColumnDrop({ field, order });
  return (
    <TableHead
      ref={drop.ref}
      aria-label={title}
      aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'}
      className={cn(
        'text-inherit',
        field ? 'group/column min-w-36 border-l' : 'min-w-36 sm:min-w-48',
        drop.className,
      )}
    >
      <div className="flex max-w-72 items-center max-sm:[&>button]:size-6">
        {Icon && <Icon aria-hidden="true" className="mr-1 size-4 shrink-0" />}
        <span className="mr-2 truncate" title={title}>
          {title}
        </span>
        <ColumnActions
          field={field}
          query={query}
          onChange={onChange}
          sort={
            <ColumnSort
              title={title}
              direction={direction}
              onChange={(next) =>
                onChange({ ...query, sort: next ? { property, direction: next } : undefined })
              }
            />
          }
        />
        {field && order && <ColumnHandle field={field} order={order} />}
      </div>
    </TableHead>
  );
}
