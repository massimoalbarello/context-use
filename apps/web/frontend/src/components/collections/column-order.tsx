import type { CollectionProperty } from '@context-use/context-use/client';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui/popover';
import { ArrowLeft, ArrowRight, GripVertical } from 'lucide-react';
import { type ReactNode, useState } from 'react';

export type ColumnOrder = {
  fields: CollectionProperty[];
  pending: boolean;
  move: (indices: { from: number; to: number }) => void;
};

function DragPreview({ fields }: Pick<ColumnOrder, 'fields'>) {
  const { active } = useDndContext();
  const field = fields.find((field) => field.key === active?.id);
  return (
    <DragOverlay dropAnimation={null}>
      {field && (
        <div className="flex h-7 w-max max-w-56 cursor-grabbing items-center gap-1 rounded-lg border bg-popover px-2 font-medium text-popover-foreground text-sm shadow-md">
          <GripVertical className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{field.title}</span>
        </div>
      )}
    </DragOverlay>
  );
}

export function ColumnDragArea({ order, children }: { order: ColumnOrder; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  return (
    <DndContext
      sensors={sensors}
      modifiers={[({ transform }) => ({ ...transform, y: 0 })]}
      autoScroll={{ canScroll: (node) => node.scrollWidth > node.clientWidth }}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) {
          order.move({
            from: order.fields.findIndex((field) => field.key === active.id),
            to: order.fields.findIndex((field) => field.key === over.id),
          });
        }
      }}
    >
      {children}
      <DragPreview fields={order.fields} />
    </DndContext>
  );
}

export function useColumnDrop({
  field,
  order,
}: {
  field?: CollectionProperty;
  order?: ColumnOrder;
}) {
  const { active, isOver, setNodeRef } = useDroppable({ id: field?.key ?? '', disabled: !order });
  const dragging = field && active?.id === field.key;
  const target = isOver && !dragging && field && order;
  const before =
    target &&
    order.fields.indexOf(field) < order.fields.findIndex((item) => item.key === active?.id);
  return {
    ref: setNodeRef,
    className: cn(
      dragging && 'bg-muted/50',
      target &&
        'relative bg-muted text-foreground before:absolute before:inset-y-1 before:w-0.5 before:rounded-full before:bg-foreground',
      target && (before ? 'before:left-0' : 'before:right-0'),
    ),
  };
}

export function ColumnHandle({ field, order }: { field: CollectionProperty; order: ColumnOrder }) {
  const [open, setOpen] = useState(false);
  const { listeners, setNodeRef } = useDraggable({ id: field.key, disabled: order.pending });
  const index = order.fields.indexOf(field);
  const label = `Reorder ${field.title}`;
  function move(to: number) {
    setOpen(false);
    order.move({ from: index, to });
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={setNodeRef}
        {...listeners}
        disabled={order.pending}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            title={`Drag to reorder ${field.title} or click for options`}
            className="-mr-1 cursor-grab touch-none opacity-0 focus-visible:opacity-100 active:cursor-grabbing group-hover/column:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
          />
        }
      >
        <GripVertical className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className="grid w-36 gap-0.5 p-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="justify-start"
          disabled={index === 0}
          onClick={() => move(index - 1)}
        >
          <ArrowLeft aria-hidden="true" /> Move left
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="justify-start"
          disabled={index === order.fields.length - 1}
          onClick={() => move(index + 1)}
        >
          <ArrowRight aria-hidden="true" /> Move right
        </Button>
      </PopoverContent>
    </Popover>
  );
}
