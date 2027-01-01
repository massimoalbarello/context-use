import { useSearch } from '@tanstack/react-router';
import { createContext, type MouseEvent, useContext } from 'react';
import { useNarrowWorkspace } from '../../lib/hooks/use-narrow-workspace';
import {
  type ResourceSearch,
  type ResourceSelection,
  resourceSearch,
  selectedResource,
} from '../../lib/resource-selection';

export function useResourceSelection() {
  const narrow = useNarrowWorkspace();
  const state = resourceSearch(useSearch({ strict: false }));
  const selection = selectedResource(state);
  return { narrow, state, selection, expanded: Boolean(selection && (state.expanded || narrow)) };
}

export const ResourceNavigation = createContext<{
  selection?: ResourceSelection;
  onSelect: (selection: ResourceSelection & Pick<ResourceSearch, 'view'>) => void;
} | null>(null);

export function previewLinkProps(onSelect?: () => void) {
  return {
    preload: onSelect ? (false as const) : undefined,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (
        !onSelect ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      onSelect();
    },
  };
}

export function useResourceLink(selection: ResourceSelection & Pick<ResourceSearch, 'view'>) {
  const navigation = useContext(ResourceNavigation);
  return {
    ...previewLinkProps(navigation ? () => navigation.onSelect(selection) : undefined),
    selected: navigation
      ? navigation.selection?.kind === selection.kind &&
        navigation.selection?.readableId === selection.readableId
      : undefined,
  };
}
